/**
 * world.v3 panorama attraction contract — shared constants + cross-field validator.
 *
 * PANORAMA-MASTERPLAN §2.2: `attractions[]` is additive to world.v2 (schemaVersion world.v3).
 * One attraction per route station, stationId is the natural primary key. Every attraction
 * must reference the same stationId for visual / collision / navigation / gameplay / audio
 * (the `refs` map) and bind its content ids by convention:
 *   - visual lods:    landmarks/<stationId>/lod{0,1}.glb, hlod   (url relative to public/data)
 *   - collision:      landmarks/<stationId>/collision.json
 *   - navigation:     navigation.stationId === stationId, entry = route station anchor
 *   - gameplay:       stamp.d.<id> / int.d.<id>.stop / codex.d.station.<id> (d-mainline content)
 *   - audio:          audioZoneId === 'audio.' + stationId (reserved id; audio layer not delivered yet)
 *
 * Used by scripts/validate-world.mjs, scripts/validate-panorama-gate.mjs and the unit tests.
 * Pure (no writes, no process.exit). `world.v2` never enters this module.
 */
import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { resolve } from 'node:path'

export const ATTRACTION_CONTRACT = 'panorama-attractions-1'
export const ATTRACTION_SCHEMA_PATH = 'world-src/schema/attraction.schema.json'
export const WORLD_V3_SCHEMA_PATH = 'world-src/schema/world.v3.schema.json'
export const ATTRACTION_AREAS = Object.freeze(['山麓', '红门幽境', '中天云梯', '岱顶天街'])
export const ATTRACTION_STATUSES = Object.freeze(['contract-only', 'partial', 'ready'])
export const ATTRACTION_LOD_KEYS = Object.freeze(['lod0', 'lod1', 'hlod'])
export const ATTRACTION_ASSET_KEYS = Object.freeze(['lod0', 'lod1', 'hlod', 'collision'])
export const ATTRACTION_REF_KEYS = Object.freeze(['visual', 'collision', 'navigation', 'gameplay', 'audio'])
export const ATTRACTION_VIEW_REQUIRED = Object.freeze(['arrival', 'hero'])
export const ATTRACTION_ASSET_STATES = Object.freeze(['missing', 'staged', 'ready'])
export const AUDIO_ZONE_PREFIX = 'audio.'
export const LANDMARK_URL_PREFIX = 'landmarks/'

export const sha16 = (value) => createHash('sha256').update(value).digest('hex').slice(0, 16)
export const sha256 = (value) => createHash('sha256').update(value).digest('hex')
export const attractionsHash = (attractions) => sha16(JSON.stringify(attractions))

const HEX16 = /^[0-9a-f]{16}$/
const HEX64 = /^[0-9a-f]{64}$/
const isStr = (v) => typeof v === 'string' && v.length > 0
const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const isInt = (v) => Number.isInteger(v)
const arr3 = (v) => Array.isArray(v) && v.length === 3 && v.every(isNum)
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

const round1 = (n) => Math.round(n * 10) / 10

function assetSlot(a, key) {
  if (key === 'collision') return a?.collision
  return a?.lods?.[key]
}

function viewIds(a) {
  return new Set((Array.isArray(a?.views) ? a.views : []).map((v) => v?.id).filter(isStr))
}

/**
 * Derived readiness of one attraction record (declared `status` must equal this):
 *   contract-only: every asset slot missing, bounds null, views [] (linkage-only P0 record)
 *   ready:         lod0 + lod1 + hlod + collision all state=ready, bounds present,
 *                  views include arrival + hero
 *   partial:       anything in between (e.g. lod0/lod1 staged; hlod missing)
 */
export function deriveAttractionStatus(a) {
  const slots = ATTRACTION_ASSET_KEYS.map((k) => assetSlot(a, k))
  const anyAsset = slots.some((s) => s && s.state !== 'missing')
  const allReady = slots.every((s) => s && s.state === 'ready')
  const hasBounds = a?.bounds !== null && isPlainObject(a?.bounds)
  const views = Array.isArray(a?.views) ? a.views : []
  const ids = viewIds(a)
  const hasViews = ATTRACTION_VIEW_REQUIRED.every((id) => ids.has(id))
  if (!anyAsset && !hasBounds && views.length === 0) return 'contract-only'
  if (allReady && hasBounds && hasViews) return 'ready'
  return 'partial'
}

/**
 * Deterministic full-profile sample at arc s: linear interpolation between the bracketing
 * rows (exact rows are returned as-is). Used for stationAnchor and for the gate cross-check.
 * Returns { x, y, z, tx, tz, index, t } rounded to 6 decimals for x/y/z.
 */
export function sampleFullProfile(profileDoc, targetS) {
  const A = profileDoc.arrays
  const N = A.s.length
  const r6 = (n) => Math.round(n * 1e6) / 1e6
  let lo = 0, hi = N - 1
  while (lo < hi) { const mid = (lo + hi) >> 1; if (A.s[mid] < targetS) lo = mid + 1; else hi = mid }
  let i = lo
  if (i > 0 && A.s[i] !== targetS) {
    const prev = i - 1
    const ds = A.s[i] - A.s[prev]
    if (ds > 0) {
      const t = (targetS - A.s[prev]) / ds
      const lerp = (k) => A[k][prev] + (A[k][i] - A[k][prev]) * t
      return { x: r6(lerp('x')), y: r6(lerp('y')), z: r6(lerp('z')), tx: lerp('tx'), tz: lerp('tz'), index: prev, t }
    }
  }
  if (i >= N) i = N - 1
  return { x: r6(A.x[i]), y: r6(A.y[i]), z: r6(A.z[i]), tx: A.tx[i], tz: A.tz[i], index: i, t: 0 }
}

/** Heading in degrees, same convention as AvatarController: atan2(tx, tz), wrapped to [0,360). */
export function headingDeg(tx, tz) {
  const deg = (Math.atan2(tx, tz) * 180) / Math.PI
  return Math.round(((deg + 360) % 360) * 1000) / 1000
}

export function licenseStatusOf(license) {
  if (typeof license === 'string') return license.trim() || null
  if (isPlainObject(license)) {
    if (isStr(license.status)) return license.status
    if (isStr(license.licenseStatus)) return license.licenseStatus
  }
  return null
}

function validateBounds(b, label, err) {
  if (b === null || b === undefined) return
  if (!isPlainObject(b) || !arr3(b.min) || !arr3(b.max)) { err(label + ': bounds must be null or {min:[3],max:[3]}'); return }
  for (let k = 0; k < 3; k++) if (!(b.min[k] < b.max[k])) err(label + ': bounds min must be < max on axis ' + k)
  if (b.center !== undefined && !arr3(b.center)) err(label + ': bounds.center must be [x,y,z] when present')
  if (b.basis !== undefined && !isStr(b.basis)) err(label + ': bounds.basis must be a non-empty string when present')
}

function validateViews(a, label, err) {
  if (!Array.isArray(a.views)) { err(label + ': views[] missing'); return }
  const seen = new Set()
  for (let i = 0; i < a.views.length; i++) {
    const v = a.views[i]
    const vl = label + '.views[' + i + ']'
    if (!isPlainObject(v)) { err(vl + ': view must be an object'); continue }
    if (!isStr(v.id)) err(vl + ': id missing')
    else if (seen.has(v.id)) err(vl + ': duplicate view id ' + v.id)
    else seen.add(v.id)
    if (!arr3(v.position)) err(vl + ': position must be [x,y,z] numbers')
    if (!arr3(v.lookAt)) err(vl + ': lookAt must be [x,y,z] numbers')
    if (v.fovDeg !== undefined && (!isNum(v.fovDeg) || v.fovDeg <= 0 || v.fovDeg >= 179)) err(vl + ': fovDeg must be in (0,179) when present')
  }
  if (a.status === 'ready') {
    for (const id of ATTRACTION_VIEW_REQUIRED) if (!seen.has(id)) err(label + ': ready attraction must have a view id=' + id)
  }
  if (a.status === 'contract-only' && a.views.length !== 0) err(label + ': contract-only attraction must have views [] (no unmeasured view claims)')
}

async function validateAssetSlot(slot, label, opts, err, warn, counters, { requireTriangles = true } = {}) {
  const { dataDir = null, checkAssetFiles = true } = opts
  if (!isPlainObject(slot)) { err(label + ': missing state object'); return }
  if (!ATTRACTION_ASSET_STATES.includes(slot.state)) { err(label + ': state must be one of ' + ATTRACTION_ASSET_STATES.join('|') + ', got ' + JSON.stringify(slot.state)); return }
  counters[slot.state] = (counters[slot.state] ?? 0) + 1
  if (slot.state === 'missing') {
    for (const f of ['url', 'bytes', 'triangles', 'sha256']) {
      if (slot[f] !== null && slot[f] !== undefined) err(label + ': state=missing requires ' + f + '=null, got ' + JSON.stringify(slot[f]))
    }
    return
  }
  // state = staged | ready => the file contract is mandatory and hash-bound.
  if (!isStr(slot.url)) { err(label + ': state=' + slot.state + ' requires url'); return }
  if (slot.url.startsWith('/') || slot.url.includes('..') || /^[a-z]+:/i.test(slot.url)) err(label + ': url must be relative to public/data (no leading /, no .., no scheme): ' + slot.url)
  if (!isInt(slot.bytes) || slot.bytes <= 0) err(label + ': state=' + slot.state + ' requires positive integer bytes')
  if (requireTriangles) {
    if (slot.triangles === null || slot.triangles === undefined) err(label + ': lods require triangles when state=' + slot.state)
    else if (!isInt(slot.triangles) || slot.triangles < 0) err(label + ': triangles must be a non-negative integer')
  } else if (slot.triangles !== undefined && slot.triangles !== null && (!isInt(slot.triangles) || slot.triangles < 0)) {
    err(label + ': triangles must be a non-negative integer when present')
  }
  if (!HEX16.test(String(slot.sha256 ?? ''))) err(label + ': sha256 must be the 16-hex sha256 prefix (world.v2 layer record convention)')
  if (slot.sha256Full !== undefined && slot.sha256Full !== null && !HEX64.test(String(slot.sha256Full))) err(label + ': sha256Full must be 64 hex when present')
  if (!checkAssetFiles) return
  if (!dataDir) { warn(label + ': no dataDir given; asset file not checked'); return }
  const abs = resolve(dataDir, slot.url)
  let st
  try { st = await stat(abs) } catch { err(label + ': file missing ' + slot.url); return }
  if (st.size !== slot.bytes) err(label + ': bytes ' + slot.bytes + ' != actual ' + st.size + ' (' + slot.url + ')')
  try {
    const buf = await readFile(abs)
    const got = sha16(buf)
    if (got !== slot.sha256) err(label + ': sha256 mismatch (' + slot.url + '): ' + slot.sha256 + ' != ' + got)
    if (slot.sha256Full && sha256(buf) !== slot.sha256Full) err(label + ': sha256Full mismatch (' + slot.url + ')')
  } catch (e) { err(label + ': cannot read ' + slot.url + ': ' + e.message) }
}

/**
 * Cross-field validator for world.v3 attractions. Returns { errors, warnings, summary }.
 * Options: { dataDir, gameplay, checkAssetFiles = true }
 *   dataDir          base dir for relative asset urls (public/data)
 *   gameplay         parsed d-mainline.content.json (gameplay id binding, when available)
 *   checkAssetFiles  stat/hash every non-missing asset file (default true)
 */
export async function validateAttractions(world, stationsDoc, opts = {}) {
  const { gameplay = null } = opts
  const errors = []
  const warnings = []
  const err = (m) => errors.push(m)
  const warn = (m) => warnings.push(m)
  const stations = Array.isArray(stationsDoc?.stations) ? stationsDoc.stations : []
  if (!stations.length) err('attractions: stations doc has no stations[]')
  const stationById = new Map(stations.map((s) => [s.id, s]))
  const list = world?.attractions
  const summary = {
    contract: ATTRACTION_CONTRACT,
    count: 0, stationCount: stations.length, byStatus: {}, lodStates: {}, collisionStates: {},
    views: { total: 0, arrival: 0, hero: 0 }, audioZones: 0, navigation: { entries: 0, maxEntryNodeDistanceM: null },
    anchorGap: { maxM: null },
  }
  if (!Array.isArray(list)) { err('attractions[] missing'); return { errors, warnings, summary } }
  summary.count = list.length
  if (list.length !== stations.length) err('attractions: expected exactly ' + stations.length + ' (one per station), got ' + list.length)

  const seen = new Map()
  for (let i = 0; i < list.length; i++) {
    const a = list[i]
    const tag = 'attractions[' + i + ']' + (a && isStr(a.stationId) ? ' ' + a.stationId : '')
    if (!isPlainObject(a)) { err(tag + ': attraction must be an object'); continue }
    if (!isStr(a.stationId)) { err(tag + ': stationId missing'); continue }
    if (seen.has(a.stationId)) err(tag + ': duplicate stationId ' + a.stationId + ' (also attractions[' + seen.get(a.stationId) + '])')
    else seen.set(a.stationId, i)
    const st = stationById.get(a.stationId)
    if (!st) { err(tag + ': stationId ' + JSON.stringify(a.stationId) + ' is not in route-stations'); continue }
    if (a.id !== a.stationId) err(tag + ': id must equal stationId (natural primary key)')
    if (a.order !== st.order) err(tag + ': order ' + JSON.stringify(a.order) + ' != station.order ' + st.order)
    if (i !== st.order - 1) err(tag + ': array position ' + i + ' != station order ' + (st.order - 1) + ' (attractions must follow station order)')
    if (a.name !== st.name) err(tag + ': name ' + JSON.stringify(a.name) + ' != station.name ' + JSON.stringify(st.name))
    if (!isNum(a.s) || Math.abs(a.s - st.s) > 1e-6) err(tag + ': s ' + JSON.stringify(a.s) + ' != station.s ' + st.s)
    if (!ATTRACTION_AREAS.includes(a.area)) err(tag + ': area must be one of ' + ATTRACTION_AREAS.join('|') + ', got ' + JSON.stringify(a.area))
    if (a.area !== st.chapter) err(tag + ': area ' + JSON.stringify(a.area) + ' != route-stations chapter ' + JSON.stringify(st.chapter))
    if (!ATTRACTION_STATUSES.includes(a.status)) err(tag + ': status must be one of ' + ATTRACTION_STATUSES.join('|') + ', got ' + JSON.stringify(a.status))

    // anchor = landmark placement anchor (world coords); stationAnchor = full-profile point at station.s.
    const an = a.anchor
    if (!isPlainObject(an)) err(tag + ': anchor missing')
    else {
      for (const k of ['x', 'y', 'z', 'yawDeg', 'elevationM']) if (!isNum(an[k])) err(tag + ': anchor.' + k + ' must be a finite number')
      if (isNum(an.y) && isNum(an.elevationM) && Math.abs(an.y - an.elevationM) > 1e-6) err(tag + ': anchor.y ' + an.y + ' must equal anchor.elevationM ' + an.elevationM + ' (world y is elevation)')
      if (isNum(an.yawDeg) && Math.abs(an.yawDeg) > 360) err(tag + ': anchor.yawDeg out of [-360,360]')
    }
    const sa = a.stationAnchor
    if (!isPlainObject(sa)) err(tag + ': stationAnchor missing (full-profile sample at station.s)')
    else {
      for (const k of ['s', 'x', 'y', 'z', 'elevationM']) if (!isNum(sa[k])) err(tag + ': stationAnchor.' + k + ' must be a finite number')
      if (isNum(sa.s) && isNum(a.s) && Math.abs(sa.s - a.s) > 1e-6) err(tag + ': stationAnchor.s != attraction.s')
      if (isNum(sa.yawDeg) && Math.abs(sa.yawDeg) > 360) err(tag + ': stationAnchor.yawDeg out of [-360,360]')
      if (isNum(an?.x) && isNum(an?.z) && isNum(sa.x) && isNum(sa.z)) {
        const gap = Math.hypot(an.x - sa.x, an.z - sa.z)
        summary.anchorGap.maxM = summary.anchorGap.maxM === null ? gap : Math.max(summary.anchorGap.maxM, gap)
        if (gap > 250) warn(tag + ': anchor is ' + round1(gap) + ' m (xz) from stationAnchor — verify the placement prior')
      }
    }

    validateBounds(a.bounds, tag, err)
    if (a.status === 'ready' && (a.bounds === null || a.bounds === undefined)) err(tag + ': ready attraction requires numeric bounds')

    const lodStates = {}
    let slotsOk = true
    for (const k of ATTRACTION_LOD_KEYS) {
      const counters = {}
      await validateAssetSlot(a.lods?.[k], tag + '.lods.' + k, opts, err, warn, counters)
      lodStates[k] = Object.keys(counters).length ? Object.keys(counters)[0] : 'invalid'
      if (!isPlainObject(a.lods?.[k])) slotsOk = false
    }
    for (const k of Object.keys(lodStates)) summary.lodStates[k] = summary.lodStates[k] ?? {}
    for (const k of ATTRACTION_LOD_KEYS) { summary.lodStates[k][lodStates[k]] = (summary.lodStates[k][lodStates[k]] ?? 0) + 1 }
    const colCounters = {}
    await validateAssetSlot(a.collision, tag + '.collision', opts, err, warn, colCounters, { requireTriangles: false })
    const cs = Object.keys(colCounters)[0] ?? 'invalid'
    summary.collisionStates[cs] = (summary.collisionStates[cs] ?? 0) + 1
    if (!isPlainObject(a.collision)) slotsOk = false

    // §2.2 visual/collision same-station binding: non-missing asset urls MUST live under
    // landmarks/<stationId>/ (the file path itself names the same stationId as refs).
    for (const key of [...ATTRACTION_LOD_KEYS, 'collision']) {
      const slot = assetSlot(a, key)
      if (slot && slot.state !== 'missing' && isStr(slot.url) && !slot.url.startsWith(LANDMARK_URL_PREFIX + a.stationId + '/')) {
        err(tag + '.' + key + ': url must start with ' + LANDMARK_URL_PREFIX + a.stationId + '/, got ' + JSON.stringify(slot.url))
      }
    }

    validateViews(a, tag, err)
    const ids = viewIds(a)
    summary.views.total += Array.isArray(a.views) ? a.views.length : 0
    if (ids.has('arrival')) summary.views.arrival += 1
    if (ids.has('hero')) summary.views.hero += 1

    if (!isStr(a.audioZoneId)) err(tag + ': audioZoneId missing')
    else if (a.audioZoneId !== AUDIO_ZONE_PREFIX + a.stationId) err(tag + ': audioZoneId must be ' + AUDIO_ZONE_PREFIX + a.stationId + ', got ' + a.audioZoneId)

    // gameplay ids bind to the station through the existing d-mainline content.
    const gp = a.gameplay
    if (!isPlainObject(gp)) err(tag + ': gameplay missing')
    else {
      for (const k of ['stampId', 'stopId', 'storyId']) if (!isStr(gp[k])) err(tag + ': gameplay.' + k + ' missing')
      if (gp.stampId !== 'stamp.d.' + a.stationId) err(tag + ': gameplay.stampId must be stamp.d.' + a.stationId + ', got ' + JSON.stringify(gp.stampId))
      if (gp.stopId !== 'int.d.' + a.stationId + '.stop') err(tag + ': gameplay.stopId must be int.d.' + a.stationId + '.stop, got ' + JSON.stringify(gp.stopId))
      if (gp.storyId !== 'codex.d.station.' + a.stationId) err(tag + ': gameplay.storyId must be codex.d.station.' + a.stationId + ', got ' + JSON.stringify(gp.storyId))
      for (const [k, prefix] of [['sealInteractionId', 'int.d.' + a.stationId + '.seal'], ['stopDialogueId', 'dlg.d.' + a.stationId + '.stop'], ['stageId', 'stage.dmain.' + a.stationId]]) {
        if (gp[k] !== undefined && gp[k] !== prefix) err(tag + ': gameplay.' + k + ' must be ' + prefix + ' when present, got ' + JSON.stringify(gp[k]))
      }
      if (gameplay) {
        const stamps = Array.isArray(gameplay.stamps) ? gameplay.stamps : []
        const stamp = stamps.find((x) => x.id === gp.stampId)
        if (!stamp) err(tag + ': gameplay.stampId not found in d-mainline stamps: ' + gp.stampId)
        else if (stamp.stationId !== a.stationId) err(tag + ': gameplay.stampId ' + gp.stampId + ' belongs to station ' + stamp.stationId)
        const interactions = Array.isArray(gameplay.interactions) ? gameplay.interactions : []
        const stop = interactions.find((x) => x.id === gp.stopId)
        if (!stop) err(tag + ': gameplay.stopId not found in d-mainline interactions: ' + gp.stopId)
        if (gp.sealInteractionId !== undefined && !interactions.some((x) => x.id === gp.sealInteractionId)) err(tag + ': gameplay.sealInteractionId not found in d-mainline interactions: ' + gp.sealInteractionId)
        const dialogues = Array.isArray(gameplay.dialogues) ? gameplay.dialogues : []
        if (gp.stopDialogueId !== undefined && !dialogues.some((x) => x.id === gp.stopDialogueId)) err(tag + ': gameplay.stopDialogueId not found in d-mainline dialogues: ' + gp.stopDialogueId)
        const codex = Array.isArray(gameplay.codex) ? gameplay.codex : []
        const story = codex.find((x) => x.id === gp.storyId)
        if (!story) err(tag + ': gameplay.storyId not found in d-mainline codex: ' + gp.storyId)
        else if (story.category !== 'station') err(tag + ': gameplay.storyId must be a station codex entry (category=station)')
        const quests = Array.isArray(gameplay.quests) ? gameplay.quests : []
        if (gp.questId !== undefined && !quests.some((q) => q.id === gp.questId)) err(tag + ': gameplay.questId not found in d-mainline quests: ' + gp.questId)
        if (gp.stageId !== undefined) {
          const found = quests.some((q) => (q.stages ?? []).some((s) => s.id === gp.stageId))
          if (!found) err(tag + ': gameplay.stageId not found in d-mainline quest stages: ' + gp.stageId)
          else if (gp.questId !== undefined) {
            const q = quests.find((q) => q.id === gp.questId)
            if (q && !(q.stages ?? []).some((s) => s.id === gp.stageId)) err(tag + ': gameplay.stageId ' + gp.stageId + ' is not a stage of quest ' + gp.questId)
          }
        }
      }
    }

    // The §2.2 binding rule: visual/collision/navigation/gameplay/audio all name the same stationId.
    const refs = a.refs
    if (!isPlainObject(refs)) err(tag + ': refs missing (visual/collision/navigation/gameplay/audio -> stationId)')
    else for (const k of ATTRACTION_REF_KEYS) {
      if (refs[k] !== a.stationId) err(tag + ': refs.' + k + ' must equal stationId ' + a.stationId + ', got ' + JSON.stringify(refs[k]))
    }

    // Navigation binding: entry anchor = stationAnchor xyz, nearest nav-graph node optional.
    const nav = a.navigation
    if (nav !== undefined && nav !== null) {
      if (!isPlainObject(nav)) err(tag + ': navigation must be an object when present')
      else {
        if (nav.stationId !== a.stationId) err(tag + ': navigation.stationId must equal ' + a.stationId)
        if (!isStr(nav.routeId)) err(tag + ': navigation.routeId missing')
        if (!isNum(nav.s) || Math.abs(nav.s - a.s) > 1e-6) err(tag + ': navigation.s != attraction.s')
        if (!arr3(nav.entry)) err(tag + ': navigation.entry must be [x,y,z] numbers')
        if (isNum(sa?.x) && isNum(sa?.z) && arr3(nav.entry)) {
          const d = Math.hypot(nav.entry[0] - sa.x, nav.entry[2] - sa.z)
          if (d > 1e-3) err(tag + ': navigation.entry must equal stationAnchor x/z (gap ' + d.toFixed(3) + ' m)')
        }
        if (nav.entryNodeId !== undefined && nav.entryNodeId !== null && !isInt(nav.entryNodeId)) err(tag + ': navigation.entryNodeId must be an integer')
        if (nav.entryNodeDistanceM !== undefined && (!isNum(nav.entryNodeDistanceM) || nav.entryNodeDistanceM < 0)) err(tag + ': navigation.entryNodeDistanceM must be >= 0')
        summary.navigation.entries += 1
        if (isNum(nav.entryNodeDistanceM)) summary.navigation.maxEntryNodeDistanceM = summary.navigation.maxEntryNodeDistanceM === null ? nav.entryNodeDistanceM : Math.max(summary.navigation.maxEntryNodeDistanceM, nav.entryNodeDistanceM)
      }
    }

    // source / license: provenance is mandatory, never silently invented.
    const src = a.source
    if (!isPlainObject(src)) err(tag + ': source missing')
    else {
      if (src.inventoryId !== a.stationId) err(tag + ': source.inventoryId must equal ' + a.stationId)
      if (src.legacyHotspotId !== a.stationId) err(tag + ': source.legacyHotspotId must equal ' + a.stationId)
      if (!isStr(src.origin)) err(tag + ': source.origin missing')
      if (src.inventoryState !== null && src.inventoryState !== undefined && !['ready', 'fix', 'rebuild'].includes(src.inventoryState)) err(tag + ': source.inventoryState must be ready|fix|rebuild|null')
    }
    if (licenseStatusOf(a.license) === null) err(tag + ': license missing (string or {status})')

    if (a.status !== undefined && ATTRACTION_STATUSES.includes(a.status)) {
      const derived = deriveAttractionStatus(a)
      if (derived !== a.status) err(tag + ': declared status ' + a.status + ' != derived ' + derived + ' from asset/bounds/views state')
      summary.byStatus[a.status] = (summary.byStatus[a.status] ?? 0) + 1
    }
  }

  for (const st of stations) if (!seen.has(st.id)) err('attractions: missing attraction for station ' + st.id)
  summary.audioZones = new Set(list.map((a) => a?.audioZoneId).filter(isStr)).size
  if (summary.audioZones !== list.length) err('attractions: audioZoneId values must be unique (' + summary.audioZones + ' unique of ' + list.length + ')')

  if (world?.attractionsHash !== undefined) {
    const want = attractionsHash(list)
    if (world.attractionsHash !== want) err('world.attractionsHash mismatch: ' + JSON.stringify(world.attractionsHash) + ' != ' + want + ' (attractions changed without restaging)')
  }

  // anchorGap rounding for a stable report
  if (summary.anchorGap.maxM !== null) summary.anchorGap.maxM = round1(summary.anchorGap.maxM)
  if (summary.navigation.maxEntryNodeDistanceM !== null) summary.navigation.maxEntryNodeDistanceM = round1(summary.navigation.maxEntryNodeDistanceM)
  return { errors, warnings, summary }
}