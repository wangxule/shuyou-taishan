/**
 * E NPC population core (task-80) — pure TypeScript, engine-free, deterministic.
 *
 * Data: world-src/npc/e-npc-roster.json (schemaVersion e-npc-roster-1)
 *   24 looks / 6 professions / 5 named NPCs / 30-instance street cast.
 *
 * Responsibilities
 *   1. validateNpcRoster / assertNpcRosterValid — structural validation of the roster.
 *   2. generateNpcPopulation — deterministic cast: named fixed, ambient from
 *      profession.areaIds slot pools; look assignment is balanced least-used so all
 *      24 looks are covered; shift templates cycle per profession.
 *   3. npcActivityAtMinute / getNpcActivityAt / isStreetVisibleActivity — the daily
 *      schedule read model (uses the same five activity ids as gameplay/npcSchedule).
 *   4. buildNpcCoverage — per-minute street-market visible counts; proves the
 *      "same time >= 12 visible" target (sustained 09:00-17:00 by default).
 *   5. classifyNpcLod / stabilizeNpcLodTier / buildNpcVisiblePool — distance LOD
 *      tiers, hysteresis, per-tier budgets, max-visible cap, named-first ranking.
 *   6. planNpcAvoidance — lateral personal-space / player-bubble avoidance.
 *   7. toNpcScheduleBook — bridge to the existing npcSchedule core
 *      (NpcScheduleDefinition[], rest = fallback).
 *   8. summarizeNpcPopulation — one-call audit of all E targets.
 *
 * Design rules: no DOM, no Babylon, no Date.now(), no Math.random(); inputs are
 * never mutated; instance ids are stable for a given roster (seed only changes
 * look tie-breaks and per-instance seeds, never slots or shifts).
 */

import { NPC_ACTIVITIES, type NpcActivity, type NpcScheduleDefinition } from '../gameplay/npcSchedule.ts'
import { MINUTES_PER_DAY, formatClock, parseClockMinutes } from '../world/timeWeather.ts'

// ---------------------------------------------------------------------------
// 1. Constants and literal unions
// ---------------------------------------------------------------------------

export const NPC_ROSTER_SCHEMA_VERSION = 'e-npc-roster-1' as const
export const NPC_POPULATION_VERSION = 1 as const

/** The four LOD outcomes, nearest to farthest. "culled" = not rendered. */
export const NPC_LOD_TIERS = ['full', 'reduced', 'billboard', 'culled'] as const
export type NpcLodTier = (typeof NPC_LOD_TIERS)[number]
/** Tiers that are actually rendered (everything except culled). */
export type NpcRenderedLodTier = Exclude<NpcLodTier, 'culled'>

/**
 * Activities that count as "visible in the street market": the NPC is at their
 * street post (stall), eating nearby (meal) or packing up (closeStall).
 * mountain (off up the mountain) and rest (off duty) are not visible.
 */
export const STREET_VISIBLE_ACTIVITIES = ['stall', 'meal', 'closeStall'] as const
export type NpcStreetActivity = (typeof STREET_VISIBLE_ACTIVITIES)[number]

export const NPC_LOOK_BUILDS = ['female', 'male', 'youth'] as const
export type NpcLookBuild = (typeof NPC_LOOK_BUILDS)[number]

export const NPC_AGE_BANDS = ['teen', 'adult', 'elder'] as const
export type NpcAgeBand = (typeof NPC_AGE_BANDS)[number]

export const NPC_CONTENT_ORIGINS = ['c-street-slice', 'e-new'] as const
export type NpcContentOrigin = (typeof NPC_CONTENT_ORIGINS)[number]

/** Ambient instance ids look like npc.e.amb.<professionId>.<nn>. */
export const NPC_AMBIENT_ID_PREFIX = 'npc.e.amb.'

export const NPC_COVERAGE_DEFAULT_STEP_MINUTES = 15
export const NPC_COVERAGE_DEFAULT_MIN_VISIBLE = 12

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/
const EPSILON = 1e-9

// ---------------------------------------------------------------------------
// 2. Roster types (mirror of world-src/npc/e-npc-roster.json)
// ---------------------------------------------------------------------------

export interface NpcLookPalette {
  primary: string
  secondary: string
  accent: string
}

export interface NpcLook {
  id: string
  label: string
  professionId: string
  build: NpcLookBuild
  ageBand: NpcAgeBand
  heightM: number
  silhouette: string
  palette: NpcLookPalette
  garments: { head: string; top: string; bottom: string; shoes: string }
  props: string[]
  tags: string[]
}

export interface NpcProfession {
  id: string
  label: string
  blurb: string
  workActivity: NpcActivity
  walkSpeedMps: number
  lookIds: string[]
  areaIds: string[]
  shiftTemplateIds: string[]
  dialogueTopic: string
}

export interface NpcNamedNpc {
  npcId: string
  name: string
  title: string
  professionId: string
  lookId: string
  zoneId: string
  slotId: string
  shiftTemplateId: string
  dialogueRef: string | null
  contentOrigin: NpcContentOrigin
  hook: string
  tags: string[]
}

export interface NpcSlot {
  id: string
  s: number
  lateralM: number
}

export interface NpcZone {
  id: string
  label: string
  order: number
  sRange: [number, number]
  slots: NpcSlot[]
}

export interface NpcShiftWindow {
  from: string
  to: string
  activity: NpcActivity
}

export interface NpcShiftTemplate {
  id: string
  label: string
  professionIds: string[]
  windows: NpcShiftWindow[]
}

export interface NpcLodTierSpec {
  tier: NpcRenderedLodTier
  maxDistanceM: number
  budget: number
  description?: string
}

export interface NpcLodConfig {
  viewDistanceM: number
  maxVisible: number
  minStreetVisible: number
  hysteresisM: number
  tiers: NpcLodTierSpec[]
  culledTier?: string
  note?: string
}

export interface NpcAvoidanceConfig {
  agentRadiusM: number
  personalSpaceM: number
  playerBubbleM: number
  lookAheadM: number
  sidestepM: number
  maxLateralM: number
  slowSpeedScale: number
  holdSpeedScale: number
  minSpawnGapM: number
  note?: string
}

export interface NpcRosterTargets {
  lookCount: number
  professionCount: number
  namedCount: number
  streetMarketMinConcurrentVisible: number
  streetMarketSustainedWindow: [string, string]
}

export interface NpcRosterArea {
  routeId: string
  sMin: number
  sMax: number
  note?: string
}

export interface NpcRosterMarket {
  id: string
  label: string
  zoneIds: string[]
  visibleActivities: string[]
  note?: string
}

export interface NpcRosterPopulationConfig {
  seed: number
  size: number
  distribution: Record<string, number>
  namedCount?: number
  ambientCount?: number
  policies?: Record<string, string>
  instanceId?: Record<string, string>
}

export interface NpcRoster {
  schemaVersion: typeof NPC_ROSTER_SCHEMA_VERSION
  id: string
  title: string
  status: string
  updatedAt?: string
  owner?: string
  references?: string[]
  targets: NpcRosterTargets
  area: NpcRosterArea
  market: NpcRosterMarket
  zones: NpcZone[]
  looks: NpcLook[]
  professions: NpcProfession[]
  named: NpcNamedNpc[]
  shiftTemplates: NpcShiftTemplate[]
  population: NpcRosterPopulationConfig
  lod: NpcLodConfig
  avoidance: NpcAvoidanceConfig
  notes?: string[]
}

// ---------------------------------------------------------------------------
// 3. Generated population types
// ---------------------------------------------------------------------------

export interface NpcInstance {
  /** Stable unique id, also the npcId used in NpcScheduleDefinition.npcId. */
  instanceId: string
  npcId: string
  /** Personal name for named NPCs; null for ambient. */
  name: string | null
  /** Role / display title (for named: the existing dialogue speaker; for ambient: look label). */
  title: string
  named: boolean
  professionId: string
  lookId: string
  zoneId: string
  slotId: string
  s: number
  lateralM: number
  shiftTemplateId: string
  /** Per-instance deterministic seed (idle offsets, look variation ...). */
  seed: number
}

export interface NpcPopulation {
  version: typeof NPC_POPULATION_VERSION
  rosterId: string
  seed: number
  size: number
  instances: NpcInstance[]
  namedIds: string[]
}

export interface NpcGenerateOptions {
  /** Override roster.population.seed. Must be a finite number. */
  seed?: number
}

// ---------------------------------------------------------------------------
// 4. Small pure helpers
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value)
}

function isNpcActivity(value: unknown): value is NpcActivity {
  return typeof value === 'string' && (NPC_ACTIVITIES as readonly string[]).includes(value)
}

function isNpcLodTier(value: unknown): value is NpcLodTier {
  return typeof value === 'string' && (NPC_LOD_TIERS as readonly string[]).includes(value)
}

function isStreetVisibleActivity(activity: NpcActivity | string): activity is NpcStreetActivity {
  return (STREET_VISIBLE_ACTIVITIES as readonly string[]).includes(activity)
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
}

/** FNV-1a 32-bit string hash (deterministic, no dependency). */
export function hashNpcSeed(text: string): number {
  let hash = 2166136261 >>> 0
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619) >>> 0
  }
  return hash >>> 0
}

/** mulberry32 seeded PRNG — used only for deterministic look tie-breaking. */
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

function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const out = items.slice()
  const rng = mulberry32(seed)
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = out[i]
    out[i] = out[j]
    out[j] = tmp
  }
  return out
}

/** Normalise a minute-of-day to [0, 1440); throws RangeError for non-finite input. */
export function normalizeNpcMinute(minuteOfDay: number): number {
  if (!isFiniteNumber(minuteOfDay)) throw new RangeError('normalizeNpcMinute(): minuteOfDay must be a finite number')
  const whole = Math.floor(minuteOfDay)
  return ((whole % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY
}

function normalizeSeedValue(value: unknown, label: string): number {
  if (!isFiniteNumber(value)) throw new RangeError(label + ': seed must be a finite number')
  return Math.trunc(value) >>> 0
}

// ---------------------------------------------------------------------------
// 5. Roster validation
// ---------------------------------------------------------------------------

/**
 * Validate a roster JSON value. Returns a list of human-readable issues;
 * an empty list means the roster is structurally valid.
 */
export function validateNpcRoster(value: unknown): string[] {
  const issues: string[] = []
  if (!isRecord(value)) return ['roster: expected an object']

  if (value.schemaVersion !== NPC_ROSTER_SCHEMA_VERSION) {
    issues.push('schemaVersion: expected "' + NPC_ROSTER_SCHEMA_VERSION + '", got ' + JSON.stringify(value.schemaVersion))
  }
  if (!isNonEmptyString(value.id)) issues.push('id: expected a non-empty string')
  if (!isNonEmptyString(value.title)) issues.push('title: expected a non-empty string')
  if (value.status !== 'design-level') issues.push('status: expected "design-level"')

  // ---- targets -----------------------------------------------------------
  let targets: Record<string, unknown> | null = null
  if (!isRecord(value.targets)) {
    issues.push('targets: expected an object')
  } else {
    targets = value.targets
    for (const key of ['lookCount', 'professionCount', 'namedCount', 'streetMarketMinConcurrentVisible'] as const) {
      if (!isInteger(targets[key]) || (targets[key] as number) < 0) {
        issues.push('targets.' + key + ': expected a non-negative integer')
      }
    }
    const win = targets.streetMarketSustainedWindow
    if (!Array.isArray(win) || win.length !== 2) {
      issues.push('targets.streetMarketSustainedWindow: expected [fromHHMM, toHHMM]')
    } else {
      const a = parseClockMinutes(win[0])
      const b = parseClockMinutes(win[1])
      if (a === null || b === null || a >= b) {
        issues.push('targets.streetMarketSustainedWindow: expected two valid HH:MM with from < to')
      }
    }
  }

  // ---- area --------------------------------------------------------------
  if (!isRecord(value.area)) {
    issues.push('area: expected an object')
  } else {
    if (!isNonEmptyString(value.area.routeId)) issues.push('area.routeId: expected a non-empty string')
    if (!isFiniteNumber(value.area.sMin) || !isFiniteNumber(value.area.sMax) || (value.area.sMin as number) >= (value.area.sMax as number)) {
      issues.push('area: sMin / sMax must be finite numbers with sMin < sMax')
    }
  }
  const areaSMin = isRecord(value.area) && isFiniteNumber(value.area.sMin) ? (value.area.sMin as number) : null
  const areaSMax = isRecord(value.area) && isFiniteNumber(value.area.sMax) ? (value.area.sMax as number) : null

  // ---- zones / slots -----------------------------------------------------
  const zoneIds = new Set<string>()
  const slotById = new Map<string, { zoneId: string; slot: NpcSlot }>()
  const slotsInRange: Array<{ s: number; lateralM: number }> = []
  if (!Array.isArray(value.zones) || value.zones.length === 0) {
    issues.push('zones: expected a non-empty array')
  } else {
    for (let zi = 0; zi < value.zones.length; zi += 1) {
      const zone = value.zones[zi]
      const zp = 'zones[' + zi + ']'
      if (!isRecord(zone)) {
        issues.push(zp + ': expected an object')
        continue
      }
      if (!isNonEmptyString(zone.id)) issues.push(zp + '.id: expected a non-empty string')
      else if (zoneIds.has(zone.id)) issues.push(zp + '.id: duplicate zone id "' + zone.id + '"')
      else zoneIds.add(zone.id)
      if (!isNonEmptyString(zone.label)) issues.push(zp + '.label: expected a non-empty string')
      if (!isInteger(zone.order)) issues.push(zp + '.order: expected an integer')
      const range = zone.sRange
      if (!Array.isArray(range) || range.length !== 2 || !isFiniteNumber(range[0]) || !isFiniteNumber(range[1]) || range[0] >= range[1]) {
        issues.push(zp + '.sRange: expected [sMin, sMax] with sMin < sMax')
      } else if (areaSMin !== null && areaSMax !== null) {
        if (range[0] < areaSMin - EPSILON || range[1] > areaSMax + EPSILON) {
          issues.push(zp + '.sRange: outside area sMin/sMax')
        }
      }
      if (!Array.isArray(zone.slots) || zone.slots.length === 0) {
        issues.push(zp + '.slots: expected a non-empty array')
        continue
      }
      for (let si = 0; si < zone.slots.length; si += 1) {
        const slot = zone.slots[si]
        const sp = zp + '.slots[' + si + ']'
        if (!isRecord(slot)) {
          issues.push(sp + ': expected an object')
          continue
        }
        if (!isNonEmptyString(slot.id)) issues.push(sp + '.id: expected a non-empty string')
        else if (slotById.has(slot.id)) issues.push(sp + '.id: duplicate slot id "' + slot.id + '"')
        if (!isFiniteNumber(slot.s)) issues.push(sp + '.s: expected a finite number')
        if (!isFiniteNumber(slot.lateralM)) issues.push(sp + '.lateralM: expected a finite number')
        if (isFiniteNumber(slot.s) && Array.isArray(range) && range.length === 2 && isFiniteNumber(range[0]) && isFiniteNumber(range[1])) {
          if (slot.s < range[0] - EPSILON || slot.s > range[1] + EPSILON) {
            issues.push(sp + '.s: outside zone sRange [' + range[0] + ', ' + range[1] + ']')
          }
        }
        if (isNonEmptyString(slot.id) && isFiniteNumber(slot.s) && isFiniteNumber(slot.lateralM)) {
          if (!slotById.has(slot.id)) {
            slotById.set(slot.id, {
              zoneId: isNonEmptyString(zone.id) ? zone.id : '',
              slot: { id: slot.id, s: slot.s, lateralM: slot.lateralM },
            })
          }
          slotsInRange.push({ s: slot.s, lateralM: slot.lateralM })
        }
      }
    }
  }

  // ---- professions (before looks so look.professionId can be checked) ----
  const professionIds = new Set<string>()
  const professionById = new Map<string, Record<string, unknown>>()
  if (!Array.isArray(value.professions) || value.professions.length === 0) {
    issues.push('professions: expected a non-empty array')
  } else {
    for (let pi = 0; pi < value.professions.length; pi += 1) {
      const prof = value.professions[pi]
      const pp = 'professions[' + pi + ']'
      if (!isRecord(prof)) {
        issues.push(pp + ': expected an object')
        continue
      }
      if (!isNonEmptyString(prof.id)) issues.push(pp + '.id: expected a non-empty string')
      else if (professionIds.has(prof.id)) issues.push(pp + '.id: duplicate profession id "' + prof.id + '"')
      else professionIds.add(prof.id)
      if (isNonEmptyString(prof.id) && !professionById.has(prof.id)) professionById.set(prof.id, prof)
      if (!isNonEmptyString(prof.label)) issues.push(pp + '.label: expected a non-empty string')
      if (!isNonEmptyString(prof.blurb)) issues.push(pp + '.blurb: expected a non-empty string')
      if (!isNpcActivity(prof.workActivity)) issues.push(pp + '.workActivity: expected one of ' + NPC_ACTIVITIES.join('/'))
      if (!isFiniteNumber(prof.walkSpeedMps) || (prof.walkSpeedMps as number) <= 0) {
        issues.push(pp + '.walkSpeedMps: expected a positive finite number')
      }
      if (!isNonEmptyString(prof.dialogueTopic)) issues.push(pp + '.dialogueTopic: expected a non-empty string')
      if (!Array.isArray(prof.lookIds)) issues.push(pp + '.lookIds: expected an array')
      if (!Array.isArray(prof.areaIds) || prof.areaIds.length === 0) {
        issues.push(pp + '.areaIds: expected a non-empty array')
      } else {
        for (let i = 0; i < prof.areaIds.length; i += 1) {
          if (!isNonEmptyString(prof.areaIds[i]) || !zoneIds.has(prof.areaIds[i] as string)) {
            issues.push(pp + '.areaIds[' + i + ']: unknown zone ' + JSON.stringify(prof.areaIds[i]))
          }
        }
      }
      if (!Array.isArray(prof.shiftTemplateIds) || prof.shiftTemplateIds.length === 0) {
        issues.push(pp + '.shiftTemplateIds: expected a non-empty array')
      }
    }
  }

  // ---- looks -------------------------------------------------------------
  const lookIds = new Set<string>()
  const lookProfession = new Map<string, string>()
  const silhouetteSeen = new Set<string>()
  if (!Array.isArray(value.looks) || value.looks.length === 0) {
    issues.push('looks: expected a non-empty array')
  } else {
    for (let li = 0; li < value.looks.length; li += 1) {
      const look = value.looks[li]
      const lp = 'looks[' + li + ']'
      if (!isRecord(look)) {
        issues.push(lp + ': expected an object')
        continue
      }
      if (!isNonEmptyString(look.id)) issues.push(lp + '.id: expected a non-empty string')
      else if (lookIds.has(look.id)) issues.push(lp + '.id: duplicate look id "' + look.id + '"')
      else lookIds.add(look.id)
      if (!isNonEmptyString(look.label)) issues.push(lp + '.label: expected a non-empty string')
      if (!isNonEmptyString(look.silhouette)) issues.push(lp + '.silhouette: expected a non-empty string')
      else if (silhouetteSeen.has(look.silhouette)) issues.push(lp + '.silhouette: duplicate silhouette "' + look.silhouette + '"')
      else silhouetteSeen.add(look.silhouette)
      if (!isNonEmptyString(look.professionId) || !professionIds.has(look.professionId)) {
        issues.push(lp + '.professionId: unknown profession ' + JSON.stringify(look.professionId))
      } else if (isNonEmptyString(look.id)) {
        lookProfession.set(look.id, look.professionId)
      }
      if (!(NPC_LOOK_BUILDS as readonly string[]).includes(look.build as string)) {
        issues.push(lp + '.build: expected one of ' + NPC_LOOK_BUILDS.join('/'))
      }
      if (!(NPC_AGE_BANDS as readonly string[]).includes(look.ageBand as string)) {
        issues.push(lp + '.ageBand: expected one of ' + NPC_AGE_BANDS.join('/'))
      }
      if (!isFiniteNumber(look.heightM) || (look.heightM as number) < 1.2 || (look.heightM as number) > 1.95) {
        issues.push(lp + '.heightM: expected a finite height in 1.2..1.95 m')
      }
      if (!isRecord(look.palette)) {
        issues.push(lp + '.palette: expected { primary, secondary, accent }')
      } else {
        for (const key of ['primary', 'secondary', 'accent'] as const) {
          if (typeof look.palette[key] !== 'string' || !HEX_COLOR.test(look.palette[key] as string)) {
            issues.push(lp + '.palette.' + key + ': expected #RRGGBB')
          }
        }
      }
      if (!isRecord(look.garments)) {
        issues.push(lp + '.garments: expected { head, top, bottom, shoes }')
      } else {
        for (const key of ['head', 'top', 'bottom', 'shoes'] as const) {
          if (!isNonEmptyString(look.garments[key])) issues.push(lp + '.garments.' + key + ': expected a non-empty string')
        }
      }
      if (!Array.isArray(look.props) || look.props.length === 0 || !look.props.every(isNonEmptyString)) {
        issues.push(lp + '.props: expected a non-empty array of strings')
      }
      if (!Array.isArray(look.tags) || !look.tags.every(isNonEmptyString)) {
        issues.push(lp + '.tags: expected an array of strings')
      }
    }
  }
  // profession.lookIds must reference real looks of that profession
  if (Array.isArray(value.professions)) {
    for (let pi = 0; pi < value.professions.length; pi += 1) {
      const prof = value.professions[pi]
      if (!isRecord(prof) || !Array.isArray(prof.lookIds)) continue
      const seen = new Set<string>()
      for (let i = 0; i < prof.lookIds.length; i += 1) {
        const id = prof.lookIds[i]
        if (!isNonEmptyString(id) || !lookIds.has(id)) {
          issues.push('professions[' + pi + '].lookIds[' + i + ']: unknown look ' + JSON.stringify(id))
        } else if (seen.has(id)) {
          issues.push('professions[' + pi + '].lookIds[' + i + ']: duplicate look id "' + id + '"')
        } else {
          seen.add(id)
          const owner = lookProfession.get(id)
          if (owner !== undefined && owner !== prof.id) {
            issues.push('professions[' + pi + '].lookIds[' + i + ']: look "' + id + '" belongs to profession "' + owner + '"')
          }
        }
      }
    }
  }

  // ---- shift templates ---------------------------------------------------
  const templateById = new Map<string, Record<string, unknown>>()
  if (!Array.isArray(value.shiftTemplates) || value.shiftTemplates.length === 0) {
    issues.push('shiftTemplates: expected a non-empty array')
  } else {
    for (let ti = 0; ti < value.shiftTemplates.length; ti += 1) {
      const tpl = value.shiftTemplates[ti]
      const tp = 'shiftTemplates[' + ti + ']'
      if (!isRecord(tpl)) {
        issues.push(tp + ': expected an object')
        continue
      }
      if (!isNonEmptyString(tpl.id)) issues.push(tp + '.id: expected a non-empty string')
      else if (templateById.has(tpl.id)) issues.push(tp + '.id: duplicate shift template id "' + tpl.id + '"')
      else templateById.set(tpl.id, tpl)
      if (!isNonEmptyString(tpl.label)) issues.push(tp + '.label: expected a non-empty string')
      if (!Array.isArray(tpl.professionIds) || tpl.professionIds.length === 0) {
        issues.push(tp + '.professionIds: expected a non-empty array')
      } else {
        for (let i = 0; i < tpl.professionIds.length; i += 1) {
          if (!isNonEmptyString(tpl.professionIds[i]) || !professionIds.has(tpl.professionIds[i] as string)) {
            issues.push(tp + '.professionIds[' + i + ']: unknown profession ' + JSON.stringify(tpl.professionIds[i]))
          }
        }
      }
      if (!Array.isArray(tpl.windows) || tpl.windows.length === 0) {
        issues.push(tp + '.windows: expected a non-empty array')
        continue
      }
      let prevTo = -1
      for (let wi = 0; wi < tpl.windows.length; wi += 1) {
        const w = tpl.windows[wi]
        const wp = tp + '.windows[' + wi + ']'
        if (!isRecord(w)) {
          issues.push(wp + ': expected an object')
          continue
        }
        if (!isNpcActivity(w.activity)) issues.push(wp + '.activity: expected one of ' + NPC_ACTIVITIES.join('/'))
        const from = parseClockMinutes(w.from)
        const to = parseClockMinutes(w.to)
        if (from === null) issues.push(wp + '.from: expected 24h "HH:MM"')
        if (to === null) issues.push(wp + '.to: expected 24h "HH:MM"')
        if (from !== null && to !== null) {
          if (from >= to) issues.push(wp + ': window must be same-day (from < to); rest is the implicit fallback')
          if (from === prevTo) {
            // contiguous is fine
          } else if (from < prevTo) {
            issues.push(wp + ': overlaps previous window')
          }
          prevTo = to
        }
      }
    }
  }
  // profession.shiftTemplateIds must exist and list the profession
  if (Array.isArray(value.professions)) {
    for (let pi = 0; pi < value.professions.length; pi += 1) {
      const prof = value.professions[pi]
      if (!isRecord(prof) || !Array.isArray(prof.shiftTemplateIds)) continue
      for (let i = 0; i < prof.shiftTemplateIds.length; i += 1) {
        const tid = prof.shiftTemplateIds[i]
        const tpl = isNonEmptyString(tid) ? templateById.get(tid) : undefined
        if (tpl === undefined) {
          issues.push('professions[' + pi + '].shiftTemplateIds[' + i + ']: unknown shift template ' + JSON.stringify(tid))
        } else if (Array.isArray(tpl.professionIds) && !(tpl.professionIds as unknown[]).includes(prof.id)) {
          issues.push('professions[' + pi + '].shiftTemplateIds[' + i + ']: template "' + tid + '" does not list this profession')
        }
      }
    }
  }

  // ---- named NPCs --------------------------------------------------------
  const namedIds = new Set<string>()
  const namedSlotIds = new Set<string>()
  if (!Array.isArray(value.named) || value.named.length === 0) {
    issues.push('named: expected a non-empty array')
  } else {
    for (let ni = 0; ni < value.named.length; ni += 1) {
      const n = value.named[ni]
      const np = 'named[' + ni + ']'
      if (!isRecord(n)) {
        issues.push(np + ': expected an object')
        continue
      }
      if (!isNonEmptyString(n.npcId)) issues.push(np + '.npcId: expected a non-empty string')
      else if (namedIds.has(n.npcId)) issues.push(np + '.npcId: duplicate npcId "' + n.npcId + '"')
      else namedIds.add(n.npcId)
      if (!isNonEmptyString(n.name)) issues.push(np + '.name: expected a non-empty string')
      if (!isNonEmptyString(n.title)) issues.push(np + '.title: expected a non-empty string')
      if (!isNonEmptyString(n.hook)) issues.push(np + '.hook: expected a non-empty string')
      if (!(NPC_CONTENT_ORIGINS as readonly string[]).includes(n.contentOrigin as string)) {
        issues.push(np + '.contentOrigin: expected one of ' + NPC_CONTENT_ORIGINS.join('/'))
      }
      if (n.dialogueRef !== null && !isNonEmptyString(n.dialogueRef)) {
        issues.push(np + '.dialogueRef: expected a string or null')
      }
      if (!Array.isArray(n.tags) || !n.tags.every(isNonEmptyString)) issues.push(np + '.tags: expected an array of strings')
      if (!isNonEmptyString(n.professionId) || !professionIds.has(n.professionId)) {
        issues.push(np + '.professionId: unknown profession ' + JSON.stringify(n.professionId))
      }
      if (!isNonEmptyString(n.lookId) || !lookIds.has(n.lookId)) {
        issues.push(np + '.lookId: unknown look ' + JSON.stringify(n.lookId))
      } else {
        const lp = lookProfession.get(n.lookId as string)
        if (lp !== undefined && lp !== n.professionId) {
          issues.push(np + '.lookId: look "' + n.lookId + '" belongs to profession "' + lp + '"')
        }
      }
      const slotEntry = isNonEmptyString(n.slotId) ? slotById.get(n.slotId) : undefined
      if (slotEntry === undefined) {
        issues.push(np + '.slotId: unknown slot ' + JSON.stringify(n.slotId))
      } else {
        if (namedSlotIds.has(n.slotId as string)) issues.push(np + '.slotId: slot "' + n.slotId + '" already used by another named NPC')
        namedSlotIds.add(n.slotId as string)
        if (slotEntry.zoneId !== n.zoneId) {
          issues.push(np + '.zoneId: "' + String(n.zoneId) + '" does not match slot zone "' + slotEntry.zoneId + '"')
        }
      }
      if (!isNonEmptyString(n.zoneId) || !zoneIds.has(n.zoneId)) {
        issues.push(np + '.zoneId: unknown zone ' + JSON.stringify(n.zoneId))
      }
      const tpl = isNonEmptyString(n.shiftTemplateId) ? templateById.get(n.shiftTemplateId) : undefined
      if (tpl === undefined) {
        issues.push(np + '.shiftTemplateId: unknown shift template ' + JSON.stringify(n.shiftTemplateId))
      } else if (Array.isArray(tpl.professionIds) && !(tpl.professionIds as unknown[]).includes(n.professionId)) {
        issues.push(np + '.shiftTemplateId: template "' + n.shiftTemplateId + '" does not list profession "' + String(n.professionId) + '"')
      }
    }
  }

  // ---- population --------------------------------------------------------
  if (!isRecord(value.population)) {
    issues.push('population: expected an object')
  } else {
    const pop = value.population
    if (!isFiniteNumber(pop.seed)) issues.push('population.seed: expected a finite number')
    if (!isInteger(pop.size) || (pop.size as number) <= 0) issues.push('population.size: expected a positive integer')
    if (!isRecord(pop.distribution)) {
      issues.push('population.distribution: expected an object of professionId -> count')
    } else {
      let sum = 0
      for (const pid of Object.keys(pop.distribution)) {
        const count = pop.distribution[pid]
        if (!professionIds.has(pid)) issues.push('population.distribution.' + pid + ': unknown profession')
        if (!isInteger(count) || (count as number) < 0) issues.push('population.distribution.' + pid + ': expected a non-negative integer')
        else sum += count as number
      }
      for (const pid of professionIds) {
        if (pop.distribution[pid] === undefined) issues.push('population.distribution: missing profession "' + pid + '"')
      }
      if (isInteger(pop.size) && sum !== pop.size) {
        issues.push('population.distribution: counts sum to ' + sum + ', expected population.size ' + String(pop.size))
      }
      // named count per profession cannot exceed its distribution
      const namedPerProf: Record<string, number> = {}
      if (Array.isArray(value.named)) {
        for (const n of value.named) {
          if (isRecord(n) && isNonEmptyString(n.professionId)) namedPerProf[n.professionId] = (namedPerProf[n.professionId] ?? 0) + 1
        }
      }
      for (const pid of Object.keys(namedPerProf)) {
        if (isInteger(pop.distribution[pid]) && namedPerProf[pid] > (pop.distribution[pid] as number)) {
          issues.push('population.distribution.' + pid + ': named count ' + namedPerProf[pid] + ' exceeds distribution ' + pop.distribution[pid])
        }
      }
    }
    if (Array.isArray(value.named) && isInteger(pop.namedCount) && pop.namedCount !== value.named.length) {
      issues.push('population.namedCount: ' + pop.namedCount + ' does not match named.length ' + value.named.length)
    }
    if (isInteger(pop.size) && Array.isArray(value.named) && isInteger(pop.ambientCount) && pop.ambientCount !== (pop.size as number) - value.named.length) {
      issues.push('population.ambientCount: expected population.size - named.length = ' + ((pop.size as number) - value.named.length))
    }
  }

  // ---- targets consistency ----------------------------------------------
  if (targets !== null) {
    if (Array.isArray(value.looks) && isInteger(targets.lookCount) && targets.lookCount !== value.looks.length) {
      issues.push('targets.lookCount: ' + targets.lookCount + ' does not match looks.length ' + value.looks.length)
    }
    if (Array.isArray(value.professions) && isInteger(targets.professionCount) && targets.professionCount !== value.professions.length) {
      issues.push('targets.professionCount: ' + targets.professionCount + ' does not match professions.length ' + value.professions.length)
    }
    if (Array.isArray(value.named) && isInteger(targets.namedCount) && targets.namedCount !== value.named.length) {
      issues.push('targets.namedCount: ' + targets.namedCount + ' does not match named.length ' + value.named.length)
    }
  }

  // ---- market ------------------------------------------------------------
  if (!isRecord(value.market)) {
    issues.push('market: expected an object')
  } else {
    const m = value.market
    if (!Array.isArray(m.zoneIds) || m.zoneIds.length === 0) issues.push('market.zoneIds: expected a non-empty array')
    else {
      for (let i = 0; i < m.zoneIds.length; i += 1) {
        if (!isNonEmptyString(m.zoneIds[i]) || !zoneIds.has(m.zoneIds[i] as string)) {
          issues.push('market.zoneIds[' + i + ']: unknown zone ' + JSON.stringify(m.zoneIds[i]))
        }
      }
    }
    if (!Array.isArray(m.visibleActivities) || m.visibleActivities.length === 0) {
      issues.push('market.visibleActivities: expected a non-empty array')
    } else {
      for (let i = 0; i < m.visibleActivities.length; i += 1) {
        if (!isStreetVisibleActivity(m.visibleActivities[i] as string)) {
          issues.push('market.visibleActivities[' + i + ']: expected one of ' + STREET_VISIBLE_ACTIVITIES.join('/'))
        }
      }
    }
  }

  // ---- lod ---------------------------------------------------------------
  if (!isRecord(value.lod)) {
    issues.push('lod: expected an object')
  } else {
    const lod = value.lod
    if (!isFiniteNumber(lod.viewDistanceM) || (lod.viewDistanceM as number) <= 0) issues.push('lod.viewDistanceM: expected a positive number')
    if (!isInteger(lod.maxVisible) || (lod.maxVisible as number) <= 0) issues.push('lod.maxVisible: expected a positive integer')
    if (!isInteger(lod.minStreetVisible) || (lod.minStreetVisible as number) < 0) issues.push('lod.minStreetVisible: expected a non-negative integer')
    if (!isFiniteNumber(lod.hysteresisM) || (lod.hysteresisM as number) < 0) issues.push('lod.hysteresisM: expected a non-negative number')
    if (!Array.isArray(lod.tiers) || lod.tiers.length !== 3) {
      issues.push('lod.tiers: expected exactly three tiers (full, reduced, billboard)')
    } else {
      let last = 0
      let budgetSum = 0
      for (let i = 0; i < lod.tiers.length; i += 1) {
        const t = lod.tiers[i]
        const tp = 'lod.tiers[' + i + ']'
        if (!isRecord(t)) {
          issues.push(tp + ': expected an object')
          continue
        }
        const expectedTier = (['full', 'reduced', 'billboard'] as const)[i]
        if (t.tier !== expectedTier) issues.push(tp + '.tier: expected "' + expectedTier + '"')
        if (!isFiniteNumber(t.maxDistanceM) || (t.maxDistanceM as number) <= last) {
          issues.push(tp + '.maxDistanceM: expected increasing positive distance')
        } else last = t.maxDistanceM as number
        if (!isInteger(t.budget) || (t.budget as number) < 0) issues.push(tp + '.budget: expected a non-negative integer')
        else budgetSum += t.budget as number
      }
      if (isFiniteNumber(lod.viewDistanceM) && isFiniteNumber(lod.tiers[2]?.maxDistanceM) && (lod.tiers[2].maxDistanceM as number) > (lod.viewDistanceM as number)) {
        issues.push('lod.viewDistanceM: must be >= the billboard maxDistanceM')
      }
      if (isInteger(lod.maxVisible) && isInteger(lod.tiers[0]?.budget) && isInteger(lod.tiers[1]?.budget) && isInteger(lod.tiers[2]?.budget)) {
        if (budgetSum < (lod.maxVisible as number)) {
          issues.push('lod: tier budgets sum (' + budgetSum + ') is smaller than lod.maxVisible (' + lod.maxVisible + ')')
        }
      }
    }
    if (targets !== null && isInteger(targets.streetMarketMinConcurrentVisible) && lod.minStreetVisible !== targets.streetMarketMinConcurrentVisible) {
      issues.push('lod.minStreetVisible: must equal targets.streetMarketMinConcurrentVisible')
    }
  }

  // ---- avoidance ---------------------------------------------------------
  if (!isRecord(value.avoidance)) {
    issues.push('avoidance: expected an object')
  } else {
    const a = value.avoidance
    for (const key of ['agentRadiusM', 'personalSpaceM', 'playerBubbleM', 'lookAheadM', 'sidestepM', 'maxLateralM', 'slowSpeedScale', 'holdSpeedScale', 'minSpawnGapM'] as const) {
      if (!isFiniteNumber(a[key]) || (a[key] as number) < 0) issues.push('avoidance.' + key + ': expected a non-negative finite number')
    }
    if (isFiniteNumber(a.personalSpaceM) && isFiniteNumber(a.playerBubbleM) && (a.playerBubbleM as number) < (a.personalSpaceM as number)) {
      issues.push('avoidance.playerBubbleM: expected >= personalSpaceM')
    }
    if (isFiniteNumber(a.personalSpaceM) && isFiniteNumber(a.agentRadiusM) && (a.personalSpaceM as number) < 2 * (a.agentRadiusM as number)) {
      issues.push('avoidance.personalSpaceM: expected >= 2 * agentRadiusM')
    }
    if (isFiniteNumber(a.lookAheadM) && isFiniteNumber(a.sidestepM) && (a.lookAheadM as number) <= (a.sidestepM as number)) {
      issues.push('avoidance.lookAheadM: expected > sidestepM')
    }
    if (isFiniteNumber(a.maxLateralM)) {
      for (let i = 0; i < slotsInRange.length; i += 1) {
        if (Math.abs(slotsInRange[i].lateralM) > (a.maxLateralM as number) + EPSILON) {
          issues.push('zones: slot lateralM ' + slotsInRange[i].lateralM + ' exceeds avoidance.maxLateralM ' + a.maxLateralM)
          break
        }
      }
    }
  }

  return issues
}

/** Throw a readable Error when a roster is invalid. */
export function assertNpcRosterValid(value: unknown): asserts value is NpcRoster {
  const issues = validateNpcRoster(value)
  if (issues.length > 0) throw new Error('Invalid NPC roster:\n - ' + issues.join('\n - '))
}

// ---------------------------------------------------------------------------
// 6. Deterministic generator
// ---------------------------------------------------------------------------

function findSlot(roster: NpcRoster, slotId: string): NpcSlot {
  for (const zone of roster.zones) {
    for (const slot of zone.slots) if (slot.id === slotId) return slot
  }
  throw new Error('npcPopulation: unknown slot "' + slotId + '"')
}

/**
 * Generate the full street cast for a roster.
 *
 * Deterministic:
 *   - named instances use named.slotId, named.shiftTemplateId and named.lookId;
 *   - ambient instances are appended per profession in roster.professions order;
 *     each takes the next unused slot from profession.areaIds (zone order as
 *     listed, slot order as stored) and cycles profession.shiftTemplateIds;
 *   - look assignment is balanced least-used (named look counts as 1), ties are
 *     broken by a seeded shuffle -> all 24 looks are covered for any seed.
 *   - seed affects only look tie-breaks and the per-instance seed field; slots and
 *     shifts stay fixed, so street coverage is seed-invariant.
 *
 * The input roster is never mutated.
 */
export function generateNpcPopulation(roster: NpcRoster, options: NpcGenerateOptions = {}): NpcPopulation {
  assertNpcRosterValid(roster)
  const seed = normalizeSeedValue(options.seed === undefined ? roster.population.seed : options.seed, 'generateNpcPopulation')

  const zoneById = new Map(roster.zones.map((z) => [z.id, z]))
  const professionById = new Map(roster.professions.map((p) => [p.id, p]))
  const lookById = new Map(roster.looks.map((l) => [l.id, l]))
  const slotZone = new Map<string, string>()
  for (const zone of roster.zones) for (const slot of zone.slots) slotZone.set(slot.id, zone.id)

  const usedSlotIds = new Set<string>()
  const instances: NpcInstance[] = []
  const namedIds: string[] = []

  // 6.1 named instances (data order) ----------------------------------------
  for (const n of roster.named) {
    const slot = findSlot(roster, n.slotId)
    if (usedSlotIds.has(slot.id)) throw new Error('npcPopulation: named slot reused: ' + slot.id)
    usedSlotIds.add(slot.id)
    namedIds.push(n.npcId)
    instances.push({
      instanceId: n.npcId,
      npcId: n.npcId,
      name: n.name,
      title: n.title,
      named: true,
      professionId: n.professionId,
      lookId: n.lookId,
      zoneId: n.zoneId,
      slotId: slot.id,
      s: slot.s,
      lateralM: slot.lateralM,
      shiftTemplateId: n.shiftTemplateId,
      seed: hashNpcSeed(roster.id + '|' + n.npcId + '|' + seed) >>> 0,
    })
  }

  // 6.2 per-profession look usage (named looks count 1) ---------------------
  const lookUse = new Map<string, number>()
  for (const look of roster.looks) lookUse.set(look.id, 0)
  for (const n of roster.named) lookUse.set(n.lookId, (lookUse.get(n.lookId) ?? 0) + 1)
  const namedPerProfession = new Map<string, number>()
  for (const n of roster.named) namedPerProfession.set(n.professionId, (namedPerProfession.get(n.professionId) ?? 0) + 1)

  // 6.3 ambient instances, per profession in roster order -------------------
  for (const prof of roster.professions) {
    const total = roster.population.distribution[prof.id] ?? 0
    const ambientCount = total - (namedPerProfession.get(prof.id) ?? 0)
    if (ambientCount < 0) throw new Error('npcPopulation: named count exceeds distribution for ' + prof.id)
    if (ambientCount === 0) continue

    // candidate slots: profession.areaIds order, then that zone's slot order
    const candidateSlots: NpcSlot[] = []
    for (const areaId of prof.areaIds) {
      const zone = zoneById.get(areaId)
      if (zone === undefined) throw new Error('npcPopulation: unknown area zone ' + areaId)
      let added = 0
      for (const slot of zone.slots) {
        if (usedSlotIds.has(slot.id)) continue
        candidateSlots.push(slot)
        added += 1
      }
      if (added === 0) {
        // zone full: keep scanning the next area (coverage is checked at the end)
      }
    }
    if (candidateSlots.length < ambientCount) {
      throw new Error(
        'npcPopulation: not enough free slots for profession "' + prof.id + '" (need ' + ambientCount + ', have ' + candidateSlots.length + ')',
      )
    }

    const lookOrder = seededShuffle(prof.lookIds, hashNpcSeed(roster.id + '|looks|' + prof.id + '|' + seed))
    for (let i = 0; i < ambientCount; i += 1) {
      const slot = candidateSlots[i]
      usedSlotIds.add(slot.id)

      // balanced least-used look: lowest usage first; seeded order breaks ties
      let chosenLook = lookOrder[0]
      let chosenUse = lookUse.get(chosenLook) ?? 0
      for (const lookId of lookOrder) {
        const use = lookUse.get(lookId) ?? 0
        if (use < chosenUse) {
          chosenLook = lookId
          chosenUse = use
        }
      }
      if (chosenLook === undefined) throw new Error('npcPopulation: profession "' + prof.id + '" has no looks')
      lookUse.set(chosenLook, (lookUse.get(chosenLook) ?? 0) + 1)

      const templateId = prof.shiftTemplateIds[i % prof.shiftTemplateIds.length]
      const nn = String(i + 1).padStart(2, '0')
      const instanceId = NPC_AMBIENT_ID_PREFIX + prof.id + '.' + nn
      const look = lookById.get(chosenLook)
      instances.push({
        instanceId,
        npcId: instanceId,
        name: null,
        title: look === undefined ? prof.label : look.label,
        named: false,
        professionId: prof.id,
        lookId: chosenLook,
        zoneId: slotZone.get(slot.id) ?? '',
        slotId: slot.id,
        s: slot.s,
        lateralM: slot.lateralM,
        shiftTemplateId: templateId,
        seed: hashNpcSeed(roster.id + '|' + instanceId + '|' + seed) >>> 0,
      })
    }
  }

  if (instances.length !== roster.population.size) {
    throw new Error(
      'npcPopulation: generated ' + instances.length + ' instances, expected population.size ' + roster.population.size,
    )
  }
  if (new Set(instances.map((x) => x.instanceId)).size !== instances.length) {
    throw new Error('npcPopulation: duplicate instanceId generated')
  }
  return {
    version: NPC_POPULATION_VERSION,
    rosterId: roster.id,
    seed,
    size: instances.length,
    instances,
    namedIds,
  }
}

// ---------------------------------------------------------------------------
// 7. Schedule read model
// ---------------------------------------------------------------------------

/**
 * Activity of a shift template at a minute of day. Windows are half-open
 * [from, to); anything outside every window falls back to rest.
 */
export function npcActivityAtMinute(template: NpcShiftTemplate, minuteOfDay: number): NpcActivity {
  const minute = normalizeNpcMinute(minuteOfDay)
  for (const w of template.windows) {
    const from = parseClockMinutes(w.from)
    const to = parseClockMinutes(w.to)
    if (from === null || to === null) continue
    if (minute >= from && minute < to) return w.activity
  }
  return 'rest'
}

/** Activity of a generated instance at a minute of day. */
export function getNpcActivityAt(instance: NpcInstance, roster: NpcRoster, minuteOfDay: number): NpcActivity {
  const template = roster.shiftTemplates.find((t) => t.id === instance.shiftTemplateId)
  if (template === undefined) throw new Error('getNpcActivityAt(): unknown shiftTemplateId "' + instance.shiftTemplateId + '"')
  return npcActivityAtMinute(template, minuteOfDay)
}

/** True when the activity counts as visible in the street market. */
export function isNpcStreetVisible(activity: NpcActivity | string): boolean {
  return isStreetVisibleActivity(activity)
}

/** True when an instance is street-visible at the given minute. */
export function isNpcStreetVisibleAt(instance: NpcInstance, roster: NpcRoster, minuteOfDay: number): boolean {
  return isNpcStreetVisible(getNpcActivityAt(instance, roster, minuteOfDay))
}

/** Count of street-visible instances at a minute (whole street, no camera culling). */
export function countNpcStreetVisible(population: NpcPopulation, roster: NpcRoster, minuteOfDay: number): number {
  let count = 0
  for (const inst of population.instances) {
    if (isNpcStreetVisibleAt(inst, roster, minuteOfDay)) count += 1
  }
  return count
}

// ---------------------------------------------------------------------------
// 8. Street-market coverage (the "same time >= 12 visible" target)
// ---------------------------------------------------------------------------

export interface NpcCoverageOptions {
  /** Sample step in minutes. Default 15. */
  stepMinutes?: number
  /** Inclusive sample start (minute of day). Default 0. */
  fromMinute?: number
  /** Exclusive sample end (minute of day). Default 1440. */
  toMinute?: number
}

export interface NpcCoverageSample {
  minuteOfDay: number
  clockText: string
  streetVisible: number
  stallOnly: number
  byActivity: Record<NpcActivity, number>
  byZone: Record<string, number>
  visibleProfessions: string[]
  visibleNamedIds: string[]
}

export interface NpcCoverageWindow {
  fromMinute: number
  toMinute: number
  fromClock: string
  toClock: string
}

export interface NpcCoverageSummary {
  stepMinutes: number
  fromMinute: number
  toMinute: number
  samples: NpcCoverageSample[]
  peakVisible: number
  peakMinuteOfDay: number
  peakStallOnly: number
  minVisible: number
  minMinuteOfDay: number
  /** Longest contiguous sampled run at >= minStreetVisible (sample steps). */
  sustainedWindow: NpcCoverageWindow | null
  /** Target window from roster.targets.streetMarketSustainedWindow. */
  targetWindow: NpcCoverageWindow | null
  /** Minimum streetVisible among samples inside the target window. */
  targetMinVisible: number
  targetSamples: number
  /** Every sample inside the target window is >= minStreetVisible. */
  sustainedMeetsTarget: boolean
  /** peakVisible >= minStreetVisible (a moment with enough visible NPCs exists). */
  meetsStreetMinimum: boolean
}

/**
 * Sample the day and count street-visible NPCs.
 * Default: every 15 min over 00:00-24:00; peak and sustained window are derived.
 */
export function buildNpcCoverage(
  population: NpcPopulation,
  roster: NpcRoster,
  options: NpcCoverageOptions = {},
): NpcCoverageSummary {
  const step = options.stepMinutes ?? NPC_COVERAGE_DEFAULT_STEP_MINUTES
  if (!isInteger(step) || step <= 0 || step > MINUTES_PER_DAY) throw new RangeError('buildNpcCoverage(): stepMinutes must be a positive integer <= 1440')
  const fromMinute = options.fromMinute ?? 0
  const toMinute = options.toMinute ?? MINUTES_PER_DAY
  if (!isFiniteNumber(fromMinute) || !isFiniteNumber(toMinute) || fromMinute < 0 || toMinute > MINUTES_PER_DAY || fromMinute >= toMinute) {
    throw new RangeError('buildNpcCoverage(): expected 0 <= fromMinute < toMinute <= 1440')
  }
  const minStreetVisible = roster.lod.minStreetVisible
  const templates = new Map(roster.shiftTemplates.map((t) => [t.id, t]))
  const zoneIds = roster.zones.map((z) => z.id)
  const hasNamed = new Set(population.instances.filter((i) => i.named).map((i) => i.instanceId))

  // pre-resolve templates for instances
  const tplOf = population.instances.map((i) => {
    const t = templates.get(i.shiftTemplateId)
    if (t === undefined) throw new Error('buildNpcCoverage(): unknown shiftTemplateId "' + i.shiftTemplateId + '"')
    return t
  })

  const samples: NpcCoverageSample[] = []
  for (let minute = fromMinute; minute < toMinute; minute += step) {
    const byActivity = {} as Record<NpcActivity, number>
    for (const a of NPC_ACTIVITIES) byActivity[a] = 0
    const byZone: Record<string, number> = {}
    for (const z of zoneIds) byZone[z] = 0
    let streetVisible = 0
    let stallOnly = 0
    const profSet = new Set<string>()
    const namedSet = new Set<string>()

    for (let i = 0; i < population.instances.length; i += 1) {
      const inst = population.instances[i]
      const activity = npcActivityAtMinute(tplOf[i], minute)
      byActivity[activity] += 1
      if (!isNpcStreetVisible(activity)) continue
      streetVisible += 1
      if (activity === 'stall') stallOnly += 1
      profSet.add(inst.professionId)
      if (hasNamed.has(inst.instanceId)) namedSet.add(inst.instanceId)
      byZone[inst.zoneId] = (byZone[inst.zoneId] ?? 0) + 1
    }

    samples.push({
      minuteOfDay: minute,
      clockText: formatClock(minute),
      streetVisible,
      stallOnly,
      byActivity,
      byZone,
      visibleProfessions: Array.from(profSet).sort(),
      visibleNamedIds: Array.from(namedSet).sort(),
    })
  }

  let peakVisible = -1
  let peakMinuteOfDay = 0
  let peakStallOnly = 0
  let minVisible = Infinity
  let minMinuteOfDay = 0
  for (const s of samples) {
    if (s.streetVisible > peakVisible) {
      peakVisible = s.streetVisible
      peakMinuteOfDay = s.minuteOfDay
    }
    if (s.stallOnly > peakStallOnly) peakStallOnly = s.stallOnly
    if (s.streetVisible < minVisible) {
      minVisible = s.streetVisible
      minMinuteOfDay = s.minuteOfDay
    }
  }
  if (peakVisible < 0) {
    peakVisible = 0
    minVisible = 0
  }

  // longest contiguous sampled run >= minStreetVisible
  let bestStart = -1
  let bestEnd = -1
  let curStart = -1
  for (let i = 0; i < samples.length; i += 1) {
    const good = samples[i].streetVisible >= minStreetVisible
    if (good && curStart < 0) curStart = i
    if ((!good || i === samples.length - 1) && curStart >= 0) {
      const endIdx = good ? i : i - 1
      if (bestStart < 0 || endIdx - curStart > bestEnd - bestStart) {
        bestStart = curStart
        bestEnd = endIdx
      }
      curStart = -1
    }
  }
  const sustainedWindow: NpcCoverageWindow | null =
    bestStart < 0
      ? null
      : {
          fromMinute: samples[bestStart].minuteOfDay,
          toMinute: Math.min(toMinute, samples[bestEnd].minuteOfDay + step),
          fromClock: formatClock(samples[bestStart].minuteOfDay),
          toClock: formatClock(Math.min(toMinute, samples[bestEnd].minuteOfDay + step)),
        }

  // target window from roster.targets
  let targetWindow: NpcCoverageWindow | null = null
  let targetMinVisible = 0
  let targetSamples = 0
  let sustainedMeetsTarget = false
  const win = roster.targets.streetMarketSustainedWindow
  const wFrom = parseClockMinutes(win?.[0])
  const wTo = parseClockMinutes(win?.[1])
  if (wFrom !== null && wTo !== null && wTo > wFrom) {
    targetWindow = { fromMinute: wFrom, toMinute: wTo, fromClock: formatClock(wFrom), toClock: formatClock(wTo) }
    const inside = samples.filter((s) => s.minuteOfDay >= wFrom && s.minuteOfDay < wTo)
    targetSamples = inside.length
    targetMinVisible = inside.length === 0 ? 0 : Math.min(...inside.map((s) => s.streetVisible))
    sustainedMeetsTarget = inside.length > 0 && targetMinVisible >= minStreetVisible
  }

  return {
    stepMinutes: step,
    fromMinute,
    toMinute,
    samples,
    peakVisible,
    peakMinuteOfDay,
    peakStallOnly,
    minVisible,
    minMinuteOfDay,
    sustainedWindow,
    targetWindow,
    targetMinVisible,
    targetSamples,
    sustainedMeetsTarget,
    meetsStreetMinimum: peakVisible >= minStreetVisible,
  }
}

// ---------------------------------------------------------------------------
// 9. LOD classification, hysteresis, visible pool
// ---------------------------------------------------------------------------

/** Distance-only LOD tier (no hysteresis, no budgets). */
export function classifyNpcLod(distanceM: number, lod: Pick<NpcLodConfig, 'tiers'>): NpcLodTier {
  if (!isFiniteNumber(distanceM)) return 'culled'
  for (const tier of lod.tiers) {
    if (distanceM <= tier.maxDistanceM) return tier.tier
  }
  return 'culled'
}

/** Index of a LOD tier in NPC_LOD_TIERS (full=0 .. culled=3); -1 if unknown. */
export function npcLodTierIndex(tier: NpcLodTier | string): number {
  return (NPC_LOD_TIERS as readonly string[]).indexOf(tier)
}

/**
 * Hysteresis-aware tier for a candidate whose previous tier is known.
 *
 * Rules (h = hysteresisM):
 *   - to move to a FARTHER tier, distance must exceed the current tier's
 *     maxDistanceM + h (promotion is sticky);
 *   - to move to a NEARER tier, distance must fall below the previous tier's
 *     boundary - h (demotion is sticky);
 *   - from culled, re-enter only when distance <= billboard max - h.
 * An unknown previous tier falls back to plain distance classification.
 */
export function stabilizeNpcLodTier(currentTier: NpcLodTier | string | null | undefined, distanceM: number, lod: NpcLodConfig): NpcLodTier {
  const candidate = classifyNpcLod(distanceM, lod)
  const c = currentTier === null || currentTier === undefined ? -1 : npcLodTierIndex(currentTier)
  if (c < 0) return candidate
  if (!isFiniteNumber(distanceM)) return 'culled'
  const h = lod.hysteresisM
  const candidateIdx = npcLodTierIndex(candidate)

  if (c === 3) {
    // culled: re-enter only when clearly inside the billboard range
    const lastMax = lod.tiers[lod.tiers.length - 1].maxDistanceM
    return distanceM <= lastMax - h ? candidate : 'culled'
  }
  if (candidateIdx > c) {
    const boundary = lod.tiers[c].maxDistanceM + h
    return distanceM > boundary ? candidate : NPC_LOD_TIERS[c]
  }
  if (candidateIdx < c) {
    const boundary = lod.tiers[c - 1].maxDistanceM - h
    return distanceM < boundary ? candidate : NPC_LOD_TIERS[c]
  }
  return NPC_LOD_TIERS[c]
}

export interface NpcVisiblePoolRequest {
  /** Camera street arc-length s (m). */
  s: number
  /** Camera lateral offset (m); default 0. */
  lateralM?: number
  /** Minute of day; null/undefined = treat every instance as street-visible. */
  minuteOfDay?: number | null
  /** Override roster.lod.viewDistanceM. */
  viewDistanceM?: number
  /** Override roster.lod.maxVisible. */
  maxVisible?: number
  /** Previous frame instanceId -> tier, enables hysteresis. */
  previousTiers?: Readonly<Record<string, string>> | null
  /** Named NPCs sort ahead of ambient within the view. Default true. */
  preferNamed?: boolean
}

export interface NpcPoolEntry {
  instanceId: string
  name: string | null
  title: string
  named: boolean
  professionId: string
  lookId: string
  zoneId: string
  s: number
  lateralM: number
  distanceM: number
  activity: NpcActivity | null
  tier: NpcRenderedLodTier
  rank: number
}

export type NpcHiddenReason = 'off-shift' | 'out-of-range' | 'budget' | 'culled'

export interface NpcHiddenEntry {
  instanceId: string
  reason: NpcHiddenReason
  distanceM: number | null
  activity: NpcActivity | null
}

export interface NpcVisiblePool {
  version: typeof NPC_POPULATION_VERSION
  centerS: number
  centerLateralM: number
  minuteOfDay: number | null
  clockText: string | null
  viewDistanceM: number
  maxVisible: number
  minStreetVisible: number
  entries: NpcPoolEntry[]
  byTier: Record<NpcRenderedLodTier, string[]>
  hidden: NpcHiddenEntry[]
  counts: {
    full: number
    reduced: number
    billboard: number
    visible: number
    inView: number
    streetVisible: number
    hidden: number
  }
  /** entries.length >= lod.minStreetVisible. */
  meetsStreetMinimum: boolean
}

/** Euclidean street-space distance: arc-length gap + lateral gap. */
export function npcStreetDistance(a: { s: number; lateralM?: number }, b: { s: number; lateralM?: number }): number {
  const dl = (a.lateralM ?? 0) - (b.lateralM ?? 0)
  const ds = a.s - b.s
  return Math.sqrt(ds * ds + dl * dl)
}

/**
 * Build the visible NPC pool for one camera sample.
 *
 * Pipeline:
 *   1. on-shift filter (activity is street-visible) unless minuteOfDay is null;
 *   2. viewDistanceM filter (street-space distance from the camera s);
 *   3. ranking: named first (if preferNamed), then distance ascending;
 *   4. maxVisible cap (the rest are hidden with reason "budget");
 *   5. LOD tier from distance (hysteresis when previousTiers given), with
 *      per-tier budgets enforced by demoting to the next lower tier; candidates
 *      that cannot fit any tier are hidden with reason "budget"/"culled".
 *
 * Deterministic and pure. The input population/roster are never mutated.
 */
export function buildNpcVisiblePool(population: NpcPopulation, roster: NpcRoster, request: NpcVisiblePoolRequest): NpcVisiblePool {
  if (!isRecord(request) || !isFiniteNumber(request.s)) throw new RangeError('buildNpcVisiblePool(): request.s must be a finite number')
  const lod = roster.lod
  const centerS = request.s
  const centerLateralM = request.lateralM ?? 0
  if (!isFiniteNumber(centerLateralM)) throw new RangeError('buildNpcVisiblePool(): request.lateralM must be finite')
  const minute = request.minuteOfDay === undefined || request.minuteOfDay === null ? null : normalizeNpcMinute(request.minuteOfDay)
  const viewDistanceM = request.viewDistanceM ?? lod.viewDistanceM
  const maxVisible = request.maxVisible ?? lod.maxVisible
  if (!isFiniteNumber(viewDistanceM) || viewDistanceM <= 0) throw new RangeError('buildNpcVisiblePool(): viewDistanceM must be > 0')
  if (!isInteger(maxVisible) || maxVisible < 0) throw new RangeError('buildNpcVisiblePool(): maxVisible must be a non-negative integer')
  const preferNamed = request.preferNamed !== false

  interface Candidate {
    inst: NpcInstance
    distanceM: number
    activity: NpcActivity | null
  }

  const candidates: Candidate[] = []
  const hidden: NpcHiddenEntry[] = []
  let streetVisible = 0

  for (const inst of population.instances) {
    const activity = minute === null ? null : getNpcActivityAt(inst, roster, minute)
    const onStreet = activity === null || isNpcStreetVisible(activity)
    if (onStreet) streetVisible += 1
    const distanceM = npcStreetDistance({ s: inst.s, lateralM: inst.lateralM }, { s: centerS, lateralM: centerLateralM })
    if (!onStreet) {
      hidden.push({ instanceId: inst.instanceId, reason: 'off-shift', distanceM, activity })
      continue
    }
    if (distanceM > viewDistanceM) {
      hidden.push({ instanceId: inst.instanceId, reason: 'out-of-range', distanceM, activity })
      continue
    }
    candidates.push({ inst, distanceM, activity })
  }

  candidates.sort((a, b) => {
    if (preferNamed && a.inst.named !== b.inst.named) return a.inst.named ? -1 : 1
    if (a.distanceM !== b.distanceM) return a.distanceM - b.distanceM
    return a.inst.instanceId < b.inst.instanceId ? -1 : a.inst.instanceId > b.inst.instanceId ? 1 : 0
  })

  const inView = candidates.length
  const shortlist = candidates.slice(0, maxVisible)
  for (let i = maxVisible; i < candidates.length; i += 1) {
    hidden.push({ instanceId: candidates[i].inst.instanceId, reason: 'budget', distanceM: candidates[i].distanceM, activity: candidates[i].activity })
  }

  const budget: Record<NpcRenderedLodTier, number> = { full: 0, reduced: 0, billboard: 0 }
  for (const spec of lod.tiers) budget[spec.tier] = spec.budget
  const used: Record<NpcRenderedLodTier, number> = { full: 0, reduced: 0, billboard: 0 }
  const entries: NpcPoolEntry[] = []
  const byTier: Record<NpcRenderedLodTier, string[]> = { full: [], reduced: [], billboard: [] }
  const prevTiers = request.previousTiers ?? null

  for (let rank = 0; rank < shortlist.length; rank += 1) {
    const c = shortlist[rank]
    const prev = prevTiers !== null && prevTiers[c.inst.instanceId] !== undefined ? prevTiers[c.inst.instanceId] : null
    const desired = prev !== null && isNpcLodTier(prev) ? stabilizeNpcLodTier(prev, c.distanceM, lod) : classifyNpcLod(c.distanceM, lod)
    if (desired === 'culled') {
      hidden.push({ instanceId: c.inst.instanceId, reason: 'culled', distanceM: c.distanceM, activity: c.activity })
      continue
    }
    let startIdx = npcLodTierIndex(desired)
    let assigned: NpcRenderedLodTier | null = null
    for (let ti = startIdx; ti < 3; ti += 1) {
      const tier = NPC_LOD_TIERS[ti] as NpcRenderedLodTier
      if (used[tier] < budget[tier]) {
        used[tier] += 1
        assigned = tier
        break
      }
    }
    if (assigned === null) {
      hidden.push({ instanceId: c.inst.instanceId, reason: 'budget', distanceM: c.distanceM, activity: c.activity })
      continue
    }
    const entry: NpcPoolEntry = {
      instanceId: c.inst.instanceId,
      name: c.inst.name,
      title: c.inst.title,
      named: c.inst.named,
      professionId: c.inst.professionId,
      lookId: c.inst.lookId,
      zoneId: c.inst.zoneId,
      s: c.inst.s,
      lateralM: c.inst.lateralM,
      distanceM: c.distanceM,
      activity: c.activity,
      tier: assigned,
      rank,
    }
    entries.push(entry)
    byTier[assigned].push(entry.instanceId)
  }

  return {
    version: NPC_POPULATION_VERSION,
    centerS,
    centerLateralM,
    minuteOfDay: minute,
    clockText: minute === null ? null : formatClock(minute),
    viewDistanceM,
    maxVisible,
    minStreetVisible: lod.minStreetVisible,
    entries,
    byTier,
    hidden,
    counts: {
      full: used.full,
      reduced: used.reduced,
      billboard: used.billboard,
      visible: entries.length,
      inView,
      streetVisible,
      hidden: hidden.length,
    },
    meetsStreetMinimum: entries.length >= lod.minStreetVisible,
  }
}

// ---------------------------------------------------------------------------
// 10. Avoidance (lateral personal-space / player-bubble yielding)
// ---------------------------------------------------------------------------

export interface NpcAvoidanceActor {
  instanceId: string
  /** Street arc-length s (m). */
  s: number
  /** Lateral offset (m); positive = right of the centreline. */
  lateralM: number
  /** Travel direction: +1 increasing s, -1 decreasing s, 0 = standing. */
  dir?: -1 | 0 | 1
  isPlayer?: boolean
}

export type NpcAvoidanceAction = 'continue' | 'sidestep-left' | 'sidestep-right' | 'slow' | 'hold' | 'yield-player'

export interface NpcAvoidancePlan {
  instanceId: string
  action: NpcAvoidanceAction
  /** Signed lateral offset to add to the current lateralM (+ = right). */
  lateralOffsetM: number
  /** Clamped absolute lateral target (m). */
  targetLateralM: number
  /** Walk speed multiplier: 1 = keep; slowSpeedScale / holdSpeedScale < 1. */
  speedScale: number
  /** The actor that triggered the plan (null for continue). */
  blockingId: string | null
  /** Along-s gap to the blocker (m, >= 0), or null. */
  gapM: number | null
}

/**
 * Plan one local avoidance step for an NPC on the street corridor.
 *
 * Pure, deterministic, lateral-only (never changes s or the path):
 *   - only actors ahead within lookAheadM and with |lateral gap| < clearance
 *     matter (clearance = playerBubbleM for the player, personalSpaceM otherwise);
 *   - the nearest such blocker drives the plan;
 *   - candidate lateral targets are generated from each conflicting actor
 *     (actor.lateralM +/- (clearance + 0.1)) and from self +/- sidestepM, all
 *     clamped to +/-maxLateralM; a candidate is "clear" when it is outside every
 *     ahead actor's clearance;
 *   - the cheapest clear candidate wins (smallest |offset|; ties go to the side
 *     away from the blocker, then to the roomier side). Nothing clear -> slow,
 *     or hold when the blocker is already inside personalSpaceM;
 *   - any plan triggered by the player is action "yield-player" (lateral if
 *     clear, else slow/hold).
 */
export function planNpcAvoidance(
  self: NpcAvoidanceActor,
  others: readonly NpcAvoidanceActor[],
  config: NpcAvoidanceConfig,
): NpcAvoidancePlan {
  if (!isRecord(self) || !isFiniteNumber(self.s) || !isFiniteNumber(self.lateralM)) {
    throw new RangeError('planNpcAvoidance(): self must have finite s and lateralM')
  }
  const dir = self.dir === 1 || self.dir === -1 ? self.dir : 0
  const idle: NpcAvoidancePlan = {
    instanceId: self.instanceId,
    action: 'continue',
    lateralOffsetM: 0,
    targetLateralM: self.lateralM,
    speedScale: 1,
    blockingId: null,
    gapM: null,
  }

  interface AheadActor {
    actor: NpcAvoidanceActor
    ahead: number
    clearance: number
  }
  const aheadActors: AheadActor[] = []
  for (const other of others) {
    if (!isRecord(other) || other.instanceId === self.instanceId) continue
    if (!isFiniteNumber(other.s) || !isFiniteNumber(other.lateralM)) continue
    const ds = other.s - self.s
    const ahead = dir === 0 ? Math.abs(ds) : ds * dir
    if (ahead <= 0 || ahead > config.lookAheadM) continue
    const clearance = other.isPlayer === true ? config.playerBubbleM : config.personalSpaceM
    if (Math.abs(other.lateralM - self.lateralM) >= clearance) {
      // not a conflict now, but still keep as a hazard for candidate checks
      aheadActors.push({ actor: other, ahead, clearance })
      continue
    }
    aheadActors.push({ actor: other, ahead, clearance })
  }

  const conflicts = aheadActors.filter((a) => Math.abs(a.actor.lateralM - self.lateralM) < a.clearance)
  if (conflicts.length === 0) return idle

  conflicts.sort((a, b) => (a.ahead !== b.ahead ? a.ahead - b.ahead : a.actor.instanceId < b.actor.instanceId ? -1 : 1))
  const blocking = conflicts[0]
  const blockingIsPlayer = blocking.actor.isPlayer === true

  const isClear = (target: number): boolean => {
    for (const a of aheadActors) {
      if (Math.abs(a.actor.lateralM - target) < a.clearance) return false
    }
    return true
  }

  // Candidate lateral targets.
  const candidateSet = new Set<number>()
  const addCandidate = (target: number): void => {
    if (!isFiniteNumber(target)) return
    const clamped = clamp(target, -config.maxLateralM, config.maxLateralM)
    candidateSet.add(Math.round(clamped * 1000) / 1000)
  }
  addCandidate(self.lateralM + config.sidestepM)
  addCandidate(self.lateralM - config.sidestepM)
  for (const c of conflicts) {
    addCandidate(c.actor.lateralM + c.clearance + 0.1)
    addCandidate(c.actor.lateralM - c.clearance - 0.1)
  }

  const awaySign = blocking.actor.lateralM > self.lateralM ? -1 : blocking.actor.lateralM < self.lateralM ? 1 : 0
  const roomPlus = config.maxLateralM - self.lateralM
  const roomMinus = self.lateralM + config.maxLateralM
  const roomSign = roomPlus > roomMinus ? 1 : roomMinus > roomPlus ? -1 : hashNpcSeed(self.instanceId) % 2 === 0 ? 1 : -1

  let best: { target: number; cost: number; clear: boolean } | null = null
  for (const target of Array.from(candidateSet).sort((a, b) => a - b)) {
    const cost = Math.abs(target - self.lateralM)
    const clear = isClear(target)
    if (!clear) continue
    if (best === null) {
      best = { target, cost, clear }
      continue
    }
    if (cost < best.cost - EPSILON) {
      best = { target, cost, clear }
    } else if (Math.abs(cost - best.cost) <= EPSILON) {
      // tie: prefer the side away from the blocker, then the roomier side
      const tSign = target > self.lateralM ? 1 : target < self.lateralM ? -1 : 0
      const bSign = best.target > self.lateralM ? 1 : best.target < self.lateralM ? -1 : 0
      const tAway = awaySign !== 0 ? tSign === awaySign : tSign === roomSign
      const bAway = awaySign !== 0 ? bSign === awaySign : bSign === roomSign
      if (tAway && !bAway) best = { target, cost, clear }
    }
  }

  const gapM = Math.round(blocking.ahead * 1000) / 1000

  if (best !== null) {
    const offset = Math.round((best.target - self.lateralM) * 1000) / 1000
    const sign = offset > 0 ? 1 : offset < 0 ? -1 : 0
    if (blockingIsPlayer) {
      return {
        instanceId: self.instanceId,
        action: 'yield-player',
        lateralOffsetM: offset,
        targetLateralM: best.target,
        speedScale: config.slowSpeedScale,
        blockingId: blocking.actor.instanceId,
        gapM,
      }
    }
    return {
      instanceId: self.instanceId,
      action: sign > 0 ? 'sidestep-right' : 'sidestep-left',
      lateralOffsetM: offset,
      targetLateralM: best.target,
      speedScale: 1,
      blockingId: blocking.actor.instanceId,
      gapM,
    }
  }

  // No clear lateral candidate: slow, or hold when already inside personal space.
  if (blockingIsPlayer) {
    const tooClose = blocking.ahead <= config.personalSpaceM
    return {
      instanceId: self.instanceId,
      action: 'yield-player',
      lateralOffsetM: 0,
      targetLateralM: self.lateralM,
      speedScale: tooClose ? config.holdSpeedScale : config.slowSpeedScale,
      blockingId: blocking.actor.instanceId,
      gapM,
    }
  }
  const tooClose = blocking.ahead <= config.personalSpaceM
  return {
    instanceId: self.instanceId,
    action: tooClose ? 'hold' : 'slow',
    lateralOffsetM: 0,
    targetLateralM: self.lateralM,
    speedScale: tooClose ? config.holdSpeedScale : config.slowSpeedScale,
    blockingId: blocking.actor.instanceId,
    gapM,
  }
}

// ---------------------------------------------------------------------------
// 11. Spawn-spacing checks
// ---------------------------------------------------------------------------

export interface NpcSpawnOverlap {
  a: string
  b: string
  distanceM: number
}

/** All instance pairs closer than minGapM in street space (s, lateralM). */
export function findNpcSpawnOverlaps(instances: readonly NpcInstance[], minGapM: number): NpcSpawnOverlap[] {
  if (!isFiniteNumber(minGapM) || minGapM < 0) throw new RangeError('findNpcSpawnOverlaps(): minGapM must be >= 0')
  const out: NpcSpawnOverlap[] = []
  for (let i = 0; i < instances.length; i += 1) {
    for (let j = i + 1; j < instances.length; j += 1) {
      const d = npcStreetDistance(instances[i], instances[j])
      if (d < minGapM) out.push({ a: instances[i].instanceId, b: instances[j].instanceId, distanceM: d })
    }
  }
  out.sort((x, y) => x.distanceM - y.distanceM || (x.a < y.a ? -1 : 1))
  return out
}

/** Smallest pairwise street-space distance among instances (Infinity for < 2). */
export function minNpcSpawnGap(instances: readonly NpcInstance[]): number {
  let min = Infinity
  for (let i = 0; i < instances.length; i += 1) {
    for (let j = i + 1; j < instances.length; j += 1) {
      const d = npcStreetDistance(instances[i], instances[j])
      if (d < min) min = d
    }
  }
  return min
}

// ---------------------------------------------------------------------------
// 12. Bridge to gameplay/npcSchedule
// ---------------------------------------------------------------------------

/**
 * Convert the generated cast into the existing npcSchedule definition shape:
 * one definition per instance, npcId = instanceId, rules = template windows
 * (priority 10), fallback "rest". The existing tickNpcSchedules /
 * evaluateNpcSchedule can consume this book without modification.
 */
export function toNpcScheduleBook(population: NpcPopulation, roster: NpcRoster): NpcScheduleDefinition[] {
  const tplById = new Map(roster.shiftTemplates.map((t) => [t.id, t]))
  return population.instances.map((inst) => {
    const tpl = tplById.get(inst.shiftTemplateId)
    if (tpl === undefined) throw new Error('toNpcScheduleBook(): unknown shiftTemplateId "' + inst.shiftTemplateId + '"')
    return {
      npcId: inst.instanceId,
      name: inst.name ?? inst.title,
      fallback: 'rest' as NpcActivity,
      rules: tpl.windows.map((w, i) => ({
        id: tpl.id + '#' + i,
        activity: w.activity,
        from: w.from,
        to: w.to,
        priority: 10,
      })),
    }
  })
}

// ---------------------------------------------------------------------------
// 13. Summary / target audit
// ---------------------------------------------------------------------------

export interface NpcPopulationSummary {
  size: number
  namedCount: number
  distinctLooks: number
  distinctProfessions: number
  lookUsage: Record<string, number>
  professionCounts: Record<string, number>
  zoneCounts: Record<string, number>
  coverage: {
    peakStreetVisible: number
    peakMinuteOfDay: number
    peakStallOnly: number
    sustainedWindow: NpcCoverageWindow | null
    targetWindow: NpcCoverageWindow | null
    targetMinVisible: number
    targetSamples: number
    sustainedMeetsTarget: boolean
    meetsStreetMinimum: boolean
  }
  targets: {
    looks: boolean
    professions: boolean
    named: boolean
    streetMarketVisible: boolean
    sustainedWindow: boolean
  }
  meetsTargets: boolean
}

/**
 * One-call audit of the E roster targets against a generated population:
 * 24 looks used, 6 professions present, 5 named NPCs, street-visible peak >=
 * 12 (and sustained through the target window).
 */
export function summarizeNpcPopulation(population: NpcPopulation, roster: NpcRoster): NpcPopulationSummary {
  const lookUsage: Record<string, number> = {}
  for (const look of roster.looks) lookUsage[look.id] = 0
  const professionCounts: Record<string, number> = {}
  for (const prof of roster.professions) professionCounts[prof.id] = 0
  const zoneCounts: Record<string, number> = {}
  for (const zone of roster.zones) zoneCounts[zone.id] = 0
  let namedCount = 0

  for (const inst of population.instances) {
    lookUsage[inst.lookId] = (lookUsage[inst.lookId] ?? 0) + 1
    professionCounts[inst.professionId] = (professionCounts[inst.professionId] ?? 0) + 1
    zoneCounts[inst.zoneId] = (zoneCounts[inst.zoneId] ?? 0) + 1
    if (inst.named) namedCount += 1
  }

  const distinctLooks = Object.values(lookUsage).filter((n) => n > 0).length
  const distinctProfessions = Object.values(professionCounts).filter((n) => n > 0).length
  const coverage = buildNpcCoverage(population, roster)

  const targets = {
    looks: distinctLooks === roster.targets.lookCount && roster.targets.lookCount === roster.looks.length,
    professions: distinctProfessions === roster.targets.professionCount && roster.targets.professionCount === roster.professions.length,
    named: namedCount === roster.targets.namedCount,
    streetMarketVisible: coverage.meetsStreetMinimum,
    sustainedWindow: coverage.sustainedMeetsTarget,
  }

  return {
    size: population.instances.length,
    namedCount,
    distinctLooks,
    distinctProfessions,
    lookUsage,
    professionCounts,
    zoneCounts,
    coverage: {
      peakStreetVisible: coverage.peakVisible,
      peakMinuteOfDay: coverage.peakMinuteOfDay,
      peakStallOnly: coverage.peakStallOnly,
      sustainedWindow: coverage.sustainedWindow,
      targetWindow: coverage.targetWindow,
      targetMinVisible: coverage.targetMinVisible,
      targetSamples: coverage.targetSamples,
      sustainedMeetsTarget: coverage.sustainedMeetsTarget,
      meetsStreetMinimum: coverage.meetsStreetMinimum,
    },
    targets,
    meetsTargets: targets.looks && targets.professions && targets.named && targets.streetMarketVisible && targets.sustainedWindow,
  }
}
