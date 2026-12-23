#!/usr/bin/env node
/**
 * B4 nav v1 — build the cross-cell waypoint graphs for EVERY Shuyou Taishan route.
 *
 * Inputs (read-only):
 *   public/data/world.v2.json                    (routes full 66 + street 3 + stairs 11 cells)
 *   public/data/generated/full-profile.json      (route full: 13-col corridor profile, arc s)
 *   public/data/corridor/profile.json            (route stairs: legacy 13-col corridor profile, source s)
 *   public/data/generated/street.normalized.json (route street: normalized centreline + lane points)
 *   public/data/collision/<cell>.collider-proxy.json (ground ramp lats/dys -> corridor half width)
 *
 * Outputs:
 *   public/data/generated/nav/manifest.json + cells/full-*.nav.json         (route full, 66)
 *   public/data/generated/nav/street/manifest.json + street/cells/*.nav.json (route street, 3)
 *   public/data/generated/nav/stairs/manifest.json + stairs/cells/*.nav.json (route stairs, 11)
 *
 * Usage:
 *   node scripts/build-nav-graph.mjs            # (re)write the nav data for all routes
 *   node scripts/build-nav-graph.mjs --check    # verify on-disk output is up to date
 *   node scripts/build-nav-graph.mjs --out <dir> --world <json>
 *   node scripts/build-nav-graph.mjs --route street   # one route only (debug)
 *
 * Deterministic: no timestamps / random values. Running twice yields identical bytes.
 *
 * The graph is an undirected multi-lane waypoint graph:
 *   station = one route-geometry row (full-profile row / corridor-profile row in the
 *             stairs s-range / normalized street lane point)
 *   node    = station × one of 3 lateral lanes [-1.6, 0, +1.6] m
 *   edges   = along (same lane, next station), lateral (same station, adjacent lane),
 *             diagonal (next station, adjacent lane: |Δlane| = 1), portal (next cell).
 * Portal edges are stored in the manifest; per-cell blocks carry only intra-cell edges.
 *
 * Node ids are LOCAL to a route: id = localStationIndex * 3 + lane. Every route graph
 * is contiguous 0..N-1 (full 39,126; street 738; stairs 9,801). Use (routeId, nodeId)
 * as the global key (see src/nav/navWorld.ts).
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULTS = {
  world: path.join(REPO_ROOT, 'public', 'data', 'world.v2.json'),
  out: path.join(REPO_ROOT, 'public', 'data', 'generated', 'nav'),
}

const NAV_GRAPH_SCHEMA = 'nav-graph-v1'
const NAV_CELL_SCHEMA = 'nav-cell-v1'
const NAV_LANES = [-1.6, 0, 1.6]
const EDGE_KINDS = ['along', 'lateral', 'diagonal', 'portal']
const EPS = 1e-9

/** Build / check order and the output sub-directory for each route's nav artifacts. */
export const NAV_ROUTE_ORDER = ['full', 'street', 'stairs']
export const NAV_ROUTE_SUBDIR = { full: '', street: 'street', stairs: 'stairs' }

/**
 * B4 integration: world.v2 carries navigation layers + route.navigation metadata
 * that are derived from these manifests, so hashing the raw world file would be
 * circular (world -> nav manifest -> world). The nav source is therefore the
 * canonical projection below: world.v2 with every route.navigation removed and every
 * cell.layers.navigation reset to null (cell.contentHash + world.contentHash
 * recomputed the same way build-world does). It is byte-identical to the pre-nav
 * canonical world and stable across navigation attach/detach (for all routes).
 */
export const NAV_SOURCE_PROJECTION = 'nav-source-v1'

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

function sha16(text) {
  return createHash('sha256').update(text).digest('hex').slice(0, 16)
}

/**
 * Strip B4 navigation from a world manifest and return the canonical nav-source
 * projection (text + sha256 + contentHash + bytes). Pure / deterministic.
 */
export function navSourceProjection(worldJson) {
  const w = JSON.parse(JSON.stringify(worldJson))
  // W37: the top-level `interiors` block (6 interior cells) is not part of the route nav source;
  // strip it exactly like scripts/validate-world.mjs navProjectionSource so the B4 nav manifests stay valid.
  if (w.interiors !== undefined) delete w.interiors
  let strippedNavLayers = 0
  let strippedRouteMetadata = 0
  for (const route of w.routes ?? []) {
    if (route && Object.prototype.hasOwnProperty.call(route, 'navigation')) {
      // Restore the pre-nav streaming gate declaration recorded by the attach step
      // (requiredLayers/legacyRequired), then drop the navigation metadata itself.
      const prev = route.navigation?.preNavStreaming
      if (prev && typeof prev === 'object') route.streaming = JSON.parse(JSON.stringify(prev))
      else if (prev === null) delete route.streaming
      delete route.navigation
      strippedRouteMetadata += 1
    }
    for (const cell of route?.cells ?? []) {
      if (cell?.layers && cell.layers.navigation !== null && cell.layers.navigation !== undefined) {
        cell.layers.navigation = null
        cell.contentHash = sha16(JSON.stringify(cell.layers))
        strippedNavLayers += 1
      }
    }
  }
  if (strippedNavLayers > 0 || strippedRouteMetadata > 0) w.contentHash = sha16(JSON.stringify(w.routes ?? []))
  const text = JSON.stringify(w, null, 2) + '\n'
  const buf = Buffer.from(text, 'utf8')
  return {
    projection: NAV_SOURCE_PROJECTION,
    text,
    bytes: buf.length,
    sha256: sha256(buf),
    contentHash: w.contentHash ?? null,
    strippedNavLayers,
    strippedRouteMetadata,
  }
}

function round(v, digits) {
  const m = 10 ** digits
  const r = Math.round(v * m) / m
  return Object.is(r, -0) ? 0 : r
}

function round3(v) {
  return round(v, 3)
}

function quantile(sorted, q) {
  if (sorted.length === 0) return null
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * q)))
  return sorted[idx]
}

function relPath(target) {
  return path.relative(REPO_ROOT, target).split(path.sep).join('/')
}

function isFiniteNum(v) {
  return typeof v === 'number' && Number.isFinite(v)
}

function parseArgs(argv) {
  const opts = { ...DEFAULTS, check: false, help: false, route: null }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--check') opts.check = true
    else if (arg === '--help' || arg === '-h') opts.help = true
    else if (arg === '--world' || arg === '--out' || arg === '--route') {
      const value = argv[i + 1]
      if (!value) throw new Error('missing value for ' + arg)
      if (arg === '--route') opts.route = value
      else opts[arg.slice(2)] = path.resolve(value)
      i += 1
    } else {
      throw new Error('unknown argument: ' + arg)
    }
  }
  if (opts.route !== null && !NAV_ROUTE_ORDER.includes(opts.route)) throw new Error('unknown route: ' + opts.route)
  return opts
}

/** Route-level cell s-ranges: contiguous, ordered, anchored to route.sMin/sMax. */
function assertRouteCells(route) {
  const cells = route.cells
  if (!Array.isArray(cells) || cells.length < 1) throw new Error('world.v2: route "' + route.id + '" has no cells')
  for (let i = 0; i < cells.length; i += 1) {
    const c = cells[i]
    if (!Array.isArray(c.s) || c.s.length !== 2 || !(c.s[1] > c.s[0])) throw new Error('bad cell s range: ' + c.id)
    if (i > 0 && Math.abs(c.s[0] - cells[i - 1].s[1]) > 1e-6) throw new Error('non-contiguous cell boundary before ' + c.id)
  }
  if (Math.abs(cells[0].s[0] - route.sMin) > 1e-6) throw new Error('route ' + route.id + ': sMin != first cell s[0]')
  if (Math.abs(cells[cells.length - 1].s[1] - route.sMax) > 1e-6) throw new Error('route ' + route.id + ': sMax != last cell s[1]')
  return cells
}

/**
 * Read the collision ground ramp lats/dys + half width for a route. The route's
 * corridor half-width is the largest |lat| across its ground ramps (full/stairs 2.3 m,
 * street 2.7 m). All ground ramps of one route must agree on the cross-section.
 */
// W44 follow-up (lead ruling 2026-12-21): the nav lane-following corridor half-width is a NAV
// config, NOT the collision ramp width. W44 widened the full route-ground collision ramp to 13
// columns (±6.5 m) to match the visual deck; the nav corridor stays the route-following lane
// limit used before W44 (full/stairs 2.3 m, street 2.7 m). Do not derive it from ramp lats.
const NAV_CORRIDOR_HALF_WIDTH_M = { full: 2.3, stairs: 2.3, street: 2.7 }

function readGroundCrossSection(route, worldPath) {
  const dataDir = path.dirname(worldPath)
  let halfWidth = 0
  let cross = null
  const perCell = []
  for (const cell of route.cells) {
    const rec = cell.layers?.collision?.records?.[0]
    if (!rec?.url) continue
    const doc = JSON.parse(fs.readFileSync(path.resolve(dataDir, rec.url), 'utf8'))
    let found = false
    // W31 union: union colliders also carry additive world surfaces (city-street-ground lats 7.25, exit connectors);
    // the route corridor cross-section comes from the route's own ramp kinds only (same rule as validate-world).
    const unionDoc = cell.layers?.collision?.union !== undefined || String(doc.generator || '').includes('walkable-union')
    const routeKinds = new Set(['route-ground', 'street-ground', 'stair-ramp'])
    for (const p of doc.proxies || []) {
      if (p.semantic === 'ground' && p.shape?.type === 'ramp' && Array.isArray(p.shape.lats) && (!unionDoc || routeKinds.has(p.kind))) {
        halfWidth = Math.max(halfWidth, ...p.shape.lats.map((v) => Math.abs(v)))
        const lats = p.shape.lats
        const dys = p.shape.dys
        if (Array.isArray(dys)) {
          if (cross === null) cross = { lats: [...lats], dys: [...dys] }
          else if (route.id !== 'full' && (JSON.stringify(cross.lats) !== JSON.stringify(lats) || JSON.stringify(cross.dys) !== JSON.stringify(dys))) {
            // W44 follow-up: full route may mix 13-col (wide) and 3-col (W37 interior-protected) ramps;
            // full nav cross-section comes from guide.crossSectionDy, not from the collision ramp.
            throw new Error('route ' + route.id + ': collision ground cross-section differs between cells (' + cell.id + ')')
          }
        }
        found = true
      }
    }
    perCell.push({ cellId: cell.id, ground: found })
  }
  if (!(halfWidth > 0)) throw new Error('route ' + route.id + ': collision ground half-width unavailable')
  const navHalfWidth = NAV_CORRIDOR_HALF_WIDTH_M[route.id] ?? halfWidth
  return { halfWidth: navHalfWidth, collisionHalfWidth: halfWidth, cross, perCell }
}

/** Interpolate a piecewise cross-section dy at lateral offset u (metres, +right). */
function makeCrossSectionDy(lats, cdy) {
  if (!Array.isArray(lats) || !Array.isArray(cdy) || lats.length !== cdy.length || lats.length < 2) {
    throw new Error('cross-section lats/crossSectionDy missing or mismatched')
  }
  return function crossSectionDyAt(u) {
    if (u <= lats[0]) return cdy[0]
    if (u >= lats[lats.length - 1]) return cdy[cdy.length - 1]
    for (let j = 0; j < lats.length - 1; j += 1) {
      if (u >= lats[j] && u <= lats[j + 1]) {
        const t = (u - lats[j]) / (lats[j + 1] - lats[j])
        return cdy[j] + (cdy[j + 1] - cdy[j]) * t
      }
    }
    return cdy[cdy.length - 1]
  }
}

/**
 * Load the authoritative station geometry for a route.
 *   full    -> every full-profile.json row (arc-length s, 13-col cross section)
 *   stairs  -> corridor/profile.json rows inside [route.sMin, route.sMax] (source s)
 *   street  -> street.normalized.json lane.points (1 m grid, repaired centreline),
 *              cross-section dy from the collision ground ramp (lats [-2.7,0,2.7], dys [0,0.035,0])
 */
function loadRouteGeometry(route, worldPath) {
  const dataDir = path.dirname(worldPath)
  const guidePath = path.resolve(dataDir, route.guide.url)
  const guideBuf = fs.readFileSync(guidePath)
  const guideSha = sha256(guideBuf)
  if (isFiniteNum(route.guide.bytes) && route.guide.bytes !== guideBuf.length) {
    throw new Error('route ' + route.id + ': guide.bytes ' + route.guide.bytes + ' != ' + guideBuf.length)
  }
  if (route.guide.sha256 && !guideSha.startsWith(String(route.guide.sha256))) {
    throw new Error('route ' + route.id + ': guide.sha256 (' + route.guide.sha256 + ') does not match guide file sha256 (' + guideSha.slice(0, 16) + '…)')
  }
  const guide = JSON.parse(guideBuf.toString('utf8'))
  const ground = readGroundCrossSection(route, worldPath)
  const base = { guidePath, guideBuf, guideSha, guide, ground }

  if (route.id === 'full' || route.id === 'stairs') {
    const a = guide.arrays
    if (!a || !Array.isArray(a.s)) throw new Error('route ' + route.id + ': guide arrays.s missing')
    const n = a.s.length
    for (const key of ['s', 'x', 'y', 'z', 'tx', 'tz']) {
      if (!Array.isArray(a[key]) || a[key].length !== n) throw new Error('route ' + route.id + ': guide arrays.' + key + ' missing or wrong length')
    }
    for (let i = 0; i < n; i += 1) {
      for (const key of ['s', 'x', 'y', 'z', 'tx', 'tz']) {
        if (!isFiniteNum(a[key][i])) throw new Error('route ' + route.id + ': non-finite arrays.' + key + ' at row ' + i)
      }
      if (i > 0 && a.s[i] < a.s[i - 1] - EPS) throw new Error('route ' + route.id + ': s must be non-decreasing (row ' + i + ')')
      if (Math.hypot(a.tx[i], a.tz[i]) <= 0.5) throw new Error('route ' + route.id + ': degenerate tangent at row ' + i)
    }
    const cdy = guide.crossSectionDy
    const lats = guide.lats
    const crossSectionDyAt = makeCrossSectionDy(lats, cdy)

    if (route.id === 'full') {
      if (Math.abs(a.s[0] - route.sMin) > 1e-6) throw new Error('full: guide s[0] != route.sMin')
      if (Math.abs(a.s[n - 1] - route.sMax) > 1e-6) throw new Error('full: guide sMax != route.sMax')
      const stations = new Array(n)
      for (let i = 0; i < n; i += 1) stations[i] = { s: a.s[i], x: a.x[i], y: a.y[i], z: a.z[i], tx: a.tx[i], tz: a.tz[i] }
      return {
        ...base, stations, crossSectionDyAt, sourceRowStart: 0, sourceRowEnd: n - 1, fileRows: n,
        profileLats: lats, profileDy: cdy,
        profileSource: {
          path: relPath(guidePath),
          url: route.guide.url,
          bytes: guideBuf.length,
          sha256: guideSha,
          rows: n,
          sMax: a.s[n - 1],
        },
      }
    }

    // stairs: corridor/profile.json covers the whole corridor; take the route's s slice only.
    let lo = -1
    let hi = -1
    for (let i = 0; i < n; i += 1) { if (a.s[i] >= route.sMin - EPS) { lo = i; break } }
    for (let i = n - 1; i >= 0; i -= 1) { if (a.s[i] <= route.sMax + EPS) { hi = i; break } }
    if (lo < 0 || hi < lo) throw new Error('stairs: corridor/profile.json has no rows inside the stairs s-range')
    if (Math.abs(a.s[lo] - route.sMin) > 1e-6) throw new Error('stairs: first selected profile row s=' + a.s[lo] + ' != route.sMin ' + route.sMin)
    if (Math.abs(a.s[hi] - route.sMax) > 1e-6) throw new Error('stairs: last selected profile row s=' + a.s[hi] + ' != route.sMax ' + route.sMax)
    if (lo > 0 && a.s[lo - 1] >= route.sMin - EPS) throw new Error('stairs: profile rows before slice start are inside the range')
    if (hi < n - 1 && a.s[hi + 1] <= route.sMax + EPS) throw new Error('stairs: profile rows after slice end are inside the range')
    const count = hi - lo + 1
    const stations = new Array(count)
    for (let j = 0; j < count; j += 1) {
      const i = lo + j
      stations[j] = { s: a.s[i], x: a.x[i], y: a.y[i], z: a.z[i], tx: a.tx[i], tz: a.tz[i] }
    }
    return {
      ...base, stations, crossSectionDyAt, sourceRowStart: lo, sourceRowEnd: hi, fileRows: n,
      profileLats: lats, profileDy: cdy,
      profileSource: {
        path: relPath(guidePath),
        url: route.guide.url,
        bytes: guideBuf.length,
        sha256: guideSha,
        rows: n,
        sMax: route.sMax,
        stationCount: count,
        slice: [lo, hi],
        fileSMax: a.s[n - 1],
      },
    }
  }

  if (route.id === 'street') {
    const lane = guide.lane
    if (!lane || !Array.isArray(lane.points)) throw new Error('street: guide.lane.points missing')
    const pts = lane.points
    if (pts.length < 2) throw new Error('street: lane.points is empty')
    const stations = new Array(pts.length)
    for (let i = 0; i < pts.length; i += 1) {
      const p = pts[i]
      if (!Array.isArray(p) || p.length !== 6 || !p.every(isFiniteNum)) throw new Error('street: malformed lane point ' + i)
      const [s, x, y, z, tx, tz] = p
      if (i > 0 && s < pts[i - 1][0] - EPS) throw new Error('street: lane s must be non-decreasing (point ' + i + ')')
      if (Math.hypot(tx, tz) <= 0.5) throw new Error('street: degenerate tangent at lane point ' + i)
      stations[i] = { s, x, y, z, tx, tz }
    }
    if (Math.abs(stations[0].s - route.sMin) > 1e-6) throw new Error('street: lane.points[0].s != route.sMin')
    if (Math.abs(stations[stations.length - 1].s - route.sMax) > 1e-6) throw new Error('street: lane.points[last].s != route.sMax')
    if (isFiniteNum(lane.fromS) && Math.abs(lane.fromS - route.sMin) > 1e-6) throw new Error('street: lane.fromS != route.sMin')
    if (isFiniteNum(lane.toS) && Math.abs(lane.toS - route.sMax) > 1e-6) throw new Error('street: lane.toS != route.sMax')
    if (!ground.cross) throw new Error('street: collision ground ramp cross-section (lats/dys) unavailable')
    const crossSectionDyAt = makeCrossSectionDy(ground.cross.lats, ground.cross.dys)
    return {
      ...base, stations, crossSectionDyAt, sourceRowStart: 0, sourceRowEnd: pts.length - 1, fileRows: pts.length,
      profileLats: ground.cross.lats, profileDy: ground.cross.dys,
      laneSource: {
        path: relPath(guidePath),
        url: route.guide.url,
        bytes: guideBuf.length,
        sha256: guideSha,
        schemaVersion: guide.schemaVersion ?? null,
        points: pts.length,
        sMin: route.sMin,
        sMax: route.sMax,
        halfWidthM: lane.halfWidthM ?? null,
        repaired: lane.repaired === true,
        crossSection: { source: 'collision ground ramp shape.lats/dys', lats: ground.cross.lats, dys: ground.cross.dys },
      },
    }
  }

  throw new Error('build-nav-graph: unsupported route id ' + route.id)
}

/**
 * Build the nav artifacts (manifest + per-cell blocks) for ONE route.
 * @returns {{ files: {rel:string,text:string}[], manifest: object, summary: object }}
 */
export function buildRouteNavArtifacts(route, { worldPath, worldJson, worldSource }) {
  const cells = assertRouteCells(route)
  // Route-scoped projection binding: same projection hash for every route, plus the
  // route's own cell count / s range (kept out of the shared projection object).
  const routeWorldSource = {
    ...worldSource,
    routeId: route.id,
    cells: route.cells.length,
    sMin: route.sMin,
    sMax: route.sMax,
  }
  void worldJson
  const geom = loadRouteGeometry(route, worldPath)
  const { stations, crossSectionDyAt } = geom
  const n = stations.length
  const NODE_LANES = NAV_LANES.length

  // ---------------------------------------------------- station -> cell partition
  // Half-open [s0, s1) per cell, last cell closed: every station belongs to exactly
  // one cell. Rows whose s lands exactly on a boundary go to the next cell.
  const cellRows = cells.map(() => [])
  let ci = 0
  for (let i = 0; i < n; i += 1) {
    while (ci < cells.length - 1 && stations[i].s >= cells[ci].s[1] - EPS) ci += 1
    if (stations[i].s < cells[ci].s[0] - EPS || stations[i].s > cells[ci].s[1] + EPS) {
      throw new Error('route ' + route.id + ': station ' + i + ' (s=' + stations[i].s + ') falls outside its cell ' + cells[ci].id)
    }
    cellRows[ci].push(i)
  }
  let expectRow = 0
  for (let k = 0; k < cells.length; k += 1) {
    if (cellRows[k].length === 0) throw new Error('route ' + route.id + ': cell has no stations: ' + cells[k].id)
    for (const r of cellRows[k]) {
      if (r !== expectRow) throw new Error('route ' + route.id + ': station rows not contiguous at cell ' + cells[k].id)
      expectRow += 1
    }
  }
  if (expectRow !== n) throw new Error('route ' + route.id + ': station partition lost rows: ' + expectRow + '/' + n)

  // ------------------------------------------------------------------------ nodes
  // Node id = local station index * 3 + laneIndex (route-local, contiguous 0..N-1).
  const allNodes = new Array(n * NODE_LANES)
  for (let i = 0; i < n; i += 1) {
    const st = stations[i]
    const tlen = Math.hypot(st.tx, st.tz)
    const nx = -st.tz / tlen
    const nz = st.tx / tlen
    for (let l = 0; l < NODE_LANES; l += 1) {
      const u = NAV_LANES[l]
      const node = {
        id: i * NODE_LANES + l,
        x: round3(st.x + u * nx),
        y: round3(st.y + crossSectionDyAt(u)),
        z: round3(st.z + u * nz),
        s: round3(st.s),
        lane: l,
      }
      for (const key of ['x', 'y', 'z', 's']) {
        if (!Number.isFinite(node[key])) throw new Error('route ' + route.id + ': non-finite node field ' + key + ' at station ' + i)
      }
      allNodes[node.id] = node
    }
  }

  const nodeAbsLane = new Float64Array(allNodes.length)
  {
    let maxOffsetError = 0
    for (let i = 0; i < n; i += 1) {
      const st = stations[i]
      const tlen = Math.hypot(st.tx, st.tz)
      const nx = -st.tz / tlen
      const nz = st.tx / tlen
      for (let l = 0; l < NODE_LANES; l += 1) {
        const nd = allNodes[i * NODE_LANES + l]
        const u = (nd.x - st.x) * nx + (nd.z - st.z) * nz
        nodeAbsLane[nd.id] = u
        maxOffsetError = Math.max(maxOffsetError, Math.abs(u - NAV_LANES[l]))
      }
    }
    if (maxOffsetError > 0.002) throw new Error('route ' + route.id + ': lane offset error too large: ' + maxOffsetError)
  }

  function edgeCost(from, to) {
    const p = allNodes[from]
    const q = allNodes[to]
    return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)
  }

  // ----------------------------------------------------------------- cell blocks
  const files = []
  const cellSummaries = []
  const blocks = []

  for (let k = 0; k < cells.length; k += 1) {
    const cell = cells[k]
    const rows = cellRows[k]
    const firstRow = rows[0]
    const lastRow = rows[rows.length - 1]
    const firstNodeId = firstRow * NODE_LANES
    const nodeCount = rows.length * NODE_LANES
    const nodes = allNodes.slice(firstNodeId, firstNodeId + nodeCount)
    if (nodes.length !== nodeCount) throw new Error('node slice mismatch in ' + cell.id)
    for (let i = 0; i < nodes.length; i += 1) {
      if (nodes[i].id !== firstNodeId + i) throw new Error('node id is not contiguous in ' + cell.id)
    }

    const edges = []
    for (const r of rows) {
      for (let l = 0; l < NODE_LANES - 1; l += 1) {
        const from = r * NODE_LANES + l
        const to = from + 1
        edges.push([from, to, edgeCost(from, to), 'lateral'])
      }
    }
    for (let j = 0; j < rows.length - 1; j += 1) {
      const r1 = rows[j]
      const r2 = rows[j + 1]
      if (r2 !== r1 + 1) throw new Error('non-consecutive station rows inside ' + cell.id)
      for (let l = 0; l < NODE_LANES; l += 1) {
        const from = r1 * NODE_LANES + l
        const to = r2 * NODE_LANES + l
        edges.push([from, to, edgeCost(from, to), 'along'])
      }
      for (let l = 0; l < NODE_LANES - 1; l += 1) {
        const a1 = r1 * NODE_LANES + l
        const b1 = r2 * NODE_LANES + l + 1
        const a2 = r1 * NODE_LANES + l + 1
        const b2 = r2 * NODE_LANES + l
        edges.push([a1, b1, edgeCost(a1, b1), 'diagonal'])
        edges.push([a2, b2, edgeCost(a2, b2), 'diagonal'])
      }
    }
    edges.sort((p, q) => p[0] - q[0] || p[1] - q[1] || (p[3] < q[3] ? -1 : p[3] > q[3] ? 1 : 0))

    const block = {
      schemaVersion: NAV_CELL_SCHEMA,
      routeId: route.id,
      cellId: cell.id,
      s: [cell.s[0], cell.s[1]],
      firstNodeId,
      lanes: [...NAV_LANES],
      nodes,
      edges,
    }
    const blockRel = 'cells/' + cell.id + '.nav.json'
    const blockText = JSON.stringify(block) + '\n'
    const blockBuf = Buffer.from(blockText, 'utf8')
    files.push({ rel: blockRel, text: blockText })
    blocks.push(block)

    cellSummaries.push({
      id: cell.id,
      s: [cell.s[0], cell.s[1]],
      block: blockRel,
      bytes: blockBuf.length,
      sha256: sha256(blockBuf),
      firstStation: firstRow,
      lastStation: lastRow,
      stationCount: rows.length,
      firstNodeId,
      lastNodeId: firstNodeId + nodeCount - 1,
      nodeCount,
      edgeCount: edges.length,
    })
  }

  // -------------------------------------------------------------------- portals
  const portals = []
  for (let k = 0; k < cells.length - 1; k += 1) {
    const left = cells[k]
    const right = cells[k + 1]
    const leftRows = cellRows[k]
    const rightRows = cellRows[k + 1]
    const lr = leftRows[leftRows.length - 1]
    const fr = rightRows[0]
    if (fr !== lr + 1) throw new Error('station rows not consecutive across boundary ' + left.id + ' -> ' + right.id)
    const fromNodeIds = [0, 1, 2].map((l) => lr * NODE_LANES + l)
    const toNodeIds = [0, 1, 2].map((l) => fr * NODE_LANES + l)
    const edges = []
    for (let aLane = 0; aLane < NODE_LANES; aLane += 1) {
      for (let bLane = 0; bLane < NODE_LANES; bLane += 1) {
        if (Math.abs(aLane - bLane) > 1) continue
        edges.push([fromNodeIds[aLane], toNodeIds[bLane], edgeCost(fromNodeIds[aLane], toNodeIds[bLane])])
      }
    }
    edges.sort((p, q) => p[0] - q[0] || p[1] - q[1])
    portals.push({
      id: 'portal-' + left.id + '--' + right.id,
      fromCell: left.id,
      toCell: right.id,
      s: left.s[1],
      fromNodeIds,
      toNodeIds,
      edges,
    })
  }

  // --------------------------------------------------------- validation / stats
  const allEdges = []
  for (const block of blocks) {
    for (const e of block.edges) allEdges.push({ from: e[0], to: e[1], cost: e[2], kind: e[3] })
  }
  let portalEdgeCount = 0
  for (const portal of portals) {
    for (const e of portal.edges) {
      allEdges.push({ from: e[0], to: e[1], cost: e[2], kind: 'portal' })
      portalEdgeCount += 1
    }
  }

  const nodeCount = allNodes.length
  const degree = new Int32Array(nodeCount)
  const seen = new Set()
  let duplicateEdges = 0
  let costErrors = 0
  let nonAdjacentEdges = 0
  let selfLoops = 0
  let nonPositiveCosts = 0
  let badLaneEdges = 0
  const edgesByKind = Object.fromEntries(EDGE_KINDS.map((k) => [k, 0]))

  for (const e of allEdges) {
    if (!Number.isInteger(e.from) || !Number.isInteger(e.to) || e.from < 0 || e.to < 0 || e.from >= nodeCount || e.to >= nodeCount) {
      throw new Error('route ' + route.id + ': edge endpoint out of range: ' + JSON.stringify(e))
    }
    if (e.from === e.to) selfLoops += 1
    if (!(e.cost > 0) || !Number.isFinite(e.cost)) nonPositiveCosts += 1
    if (!EDGE_KINDS.includes(e.kind)) throw new Error('unknown edge kind: ' + e.kind)
    edgesByKind[e.kind] += 1
    const lo = Math.min(e.from, e.to)
    const hi = Math.max(e.from, e.to)
    const key = lo + ':' + hi
    if (seen.has(key)) duplicateEdges += 1
    seen.add(key)
    degree[e.from] += 1
    degree[e.to] += 1

    const expectedCost = edgeCost(e.from, e.to)
    if (Math.abs(expectedCost - e.cost) > 1e-9) costErrors += 1
    const s1 = Math.floor(e.from / NODE_LANES)
    const s2 = Math.floor(e.to / NODE_LANES)
    if (Math.abs(s1 - s2) > 1) nonAdjacentEdges += 1
    else if (s1 === s2) {
      const l1 = e.from % NODE_LANES
      const l2 = e.to % NODE_LANES
      if (Math.abs(l1 - l2) !== 1) badLaneEdges += 1
    } else {
      const l1 = e.from % NODE_LANES
      const l2 = e.to % NODE_LANES
      if (Math.abs(l1 - l2) > 1) badLaneEdges += 1
    }
  }

  // connected components (union-find over all edges)
  const parent = new Int32Array(nodeCount)
  for (let i = 0; i < nodeCount; i += 1) parent[i] = i
  function find(x) {
    let r = x
    while (parent[r] !== r) r = parent[r]
    while (parent[x] !== r) {
      const nx = parent[x]
      parent[x] = r
      x = nx
    }
    return r
  }
  function union(x, y) {
    const rx = find(x)
    const ry = find(y)
    if (rx !== ry) parent[ry] = rx
  }
  for (const e of allEdges) union(e.from, e.to)
  const compSize = new Map()
  for (let i = 0; i < nodeCount; i += 1) {
    const r = find(i)
    compSize.set(r, (compSize.get(r) ?? 0) + 1)
  }
  const connectedComponents = compSize.size
  const largestComponentNodes = Math.max(...compSize.values())

  // edge lateral excursion relative to the interpolated centreline / lateral normal
  let maxEdgeLateral = 0
  let maxEdgeLateralAt = null
  for (const e of allEdges) {
    const r1 = Math.floor(e.from / NODE_LANES)
    const r2 = Math.floor(e.to / NODE_LANES)
    const p = allNodes[e.from]
    const q = allNodes[e.to]
    let worst = 0
    if (r1 === r2) {
      worst = Math.max(Math.abs(nodeAbsLane[e.from]), Math.abs(nodeAbsLane[e.to]))
    } else {
      const lo = Math.min(r1, r2)
      const hi = Math.max(r1, r2)
      for (let sample = 0; sample <= 8; sample += 1) {
        const t = sample / 8
        const c_x = stations[lo].x + (stations[hi].x - stations[lo].x) * t
        const c_z = stations[lo].z + (stations[hi].z - stations[lo].z) * t
        const nx = -stations[lo].tz * (1 - t) + -stations[hi].tz * t
        const nz = stations[lo].tx * (1 - t) + stations[hi].tx * t
        const nm = Math.hypot(nx, nz)
        const px = p.x + (q.x - p.x) * t
        const pz = p.z + (q.z - p.z) * t
        const u = ((px - c_x) * nx + (pz - c_z) * nz) / nm
        worst = Math.max(worst, Math.abs(u))
      }
    }
    if (worst > maxEdgeLateral) {
      maxEdgeLateral = worst
      maxEdgeLateralAt = e.from + '-' + e.to + ':' + e.kind
    }
  }

  const corridorHalfWidth = geom.ground.halfWidth

  // station spacing stats (arc length between consecutive stations)
  const positiveGaps = []
  let zeroGaps = 0
  for (let i = 1; i < n; i += 1) {
    const d = stations[i].s - stations[i - 1].s
    if (d < 1e-6) zeroGaps += 1
    else positiveGaps.push(d)
  }
  positiveGaps.sort((x, y) => x - y)

  let minDegree = Infinity
  let maxDegree = 0
  for (let i = 0; i < nodeCount; i += 1) {
    minDegree = Math.min(minDegree, degree[i])
    maxDegree = Math.max(maxDegree, degree[i])
  }

  const checks = {
    allPassed: false,
    cellCount: cells.length,
    stationCount: n,
    nodeCount,
    edgeCount: allEdges.length,
    edgesByKind,
    portalCount: portals.length,
    portalEdgeCount,
    connectedComponents,
    largestComponentNodes,
    minDegree,
    maxDegree,
    zeroGapRiserRows: zeroGaps,
    maxStationGapM: round(positiveGaps[positiveGaps.length - 1] ?? 0, 6),
    duplicateEdges,
    selfLoops,
    nonPositiveCosts,
    nonAdjacentEdges,
    badLaneEdges,
    costErrors,
    corridorHalfWidthM: round(corridorHalfWidth, 6),
    maxAbsLaneOffsetM: round(Math.max(...nodeAbsLane.map((v) => Math.abs(v))), 6),
    maxEdgeLateralM: round(maxEdgeLateral, 6),
    corridorMarginM: round(corridorHalfWidth - maxEdgeLateral, 6),
  }

  checks.allPassed =
    checks.connectedComponents === 1 &&
    checks.largestComponentNodes === nodeCount &&
    checks.duplicateEdges === 0 &&
    checks.selfLoops === 0 &&
    checks.nonPositiveCosts === 0 &&
    checks.nonAdjacentEdges === 0 &&
    checks.badLaneEdges === 0 &&
    checks.costErrors === 0 &&
    checks.corridorMarginM > 0 &&
    checks.minDegree >= 2 &&
    checks.portalCount === cells.length - 1 &&
    checks.portalEdgeCount === 7 * (cells.length - 1)

  if (!checks.allPassed) throw new Error('route ' + route.id + ' nav graph validation failed: ' + JSON.stringify(checks))

  const stats = {
    cells: cells.length,
    stations: n,
    nodes: nodeCount,
    edges: allEdges.length,
    edgesByKind,
    portals: portals.length,
    portalEdges: portalEdgeCount,
  }

  const stationSpacingM = {
    definition: route.id === 'street'
      ? 'arc-length gap between consecutive normalized street lane points (1 m grid; last gap 0.9 m)'
      : route.id === 'full'
        ? 'arc-length gap between consecutive full-profile rows; zero gap = stair riser row at equal s'
        : 'arc-length gap between consecutive corridor/profile.json rows in the stairs slice (zero gap = stair riser row at equal s)',
    positiveCount: positiveGaps.length,
    zeroGapCount: zeroGaps,
    min: round(positiveGaps[0] ?? 0, 6),
    p50: round(quantile(positiveGaps, 0.5) ?? 0, 6),
    p90: round(quantile(positiveGaps, 0.9) ?? 0, 6),
    p95: round(quantile(positiveGaps, 0.95) ?? 0, 6),
    p99: round(quantile(positiveGaps, 0.99) ?? 0, 6),
    max: round(positiveGaps[positiveGaps.length - 1] ?? 0, 6),
  }

  let sampling
  let sources
  if (route.id === 'full') {
    // Keep the route-full manifest byte-identical to the B4 S11 artifact.
    sampling = {
      method: 'one station per full-profile row; 3 lateral lanes at -1.6 / 0 / +1.6 m',
      lateralNormal: 'right-hand normal in XZ: (nx, nz) = (-tz, tx) / |t|',
      stationCount: n,
      laneOffsetsM: [...NAV_LANES],
      stationSpacingM,
      note: 'profile rows are kept as-is: ≈1 m in normal segments; stair tread rows 0.30–0.56 m and riser rows share s (dy 0.17–0.18 m). No extra resampling is applied.',
    }
    sources = {
      profile: geom.profileSource,
      world: routeWorldSource,
    }
  } else if (route.id === 'stairs') {
    sampling = {
      method: 'one station per corridor/profile.json row inside the stairs route s-range; 3 lateral lanes at -1.6 / 0 / +1.6 m',
      lateralNormal: 'right-hand normal in XZ: (nx, nz) = (-tz, tx) / |t|',
      stationCount: n,
      sourceSlice: [geom.sourceRowStart, geom.sourceRowEnd],
      laneOffsetsM: [...NAV_LANES],
      stationSpacingM,
      note: 'corridor/profile.json rows are kept as-is inside [route.sMin, route.sMax] = [8251.5, 8890.1]: stair tread rows 0.30–0.56 m and riser rows share s (dy 0.17–0.18 m). No extra resampling is applied.',
    }
    sources = {
      profile: geom.profileSource,
      world: routeWorldSource,
    }
  } else {
    sampling = {
      method: 'one station per street.normalized.json lane point (1 m grid, last gap 0.9 m); 3 lateral lanes at -1.6 / 0 / +1.6 m',
      lateralNormal: 'right-hand normal in XZ: (nx, nz) = (-tz, tx) / |t|',
      stationCount: n,
      laneOffsetsM: [...NAV_LANES],
      stationSpacingM,
      crossSection: { lats: geom.profileLats, dys: geom.profileDy, source: 'collision ground ramp shape.lats/dys' },
      note: 'street normalized lane centreline (repaired hairpin chord + 0.9 m tail extension) is authoritative; lateral y offsets follow the collision ground ramp cross-section.',
    }
    sources = {
      lane: geom.laneSource,
      world: routeWorldSource,
    }
  }

  const manifest = {
    schemaVersion: NAV_GRAPH_SCHEMA,
    routeId: route.id,
    routeTitle: route.title ?? null,
    generatedBy: 'scripts/build-nav-graph.mjs',
    units: 'metres',
    pointOrder: '[x, y, z]',
    lanes: [...NAV_LANES],
    sampling,
    sources,
    adjacency: {
      undirected: true,
      edges: {
        along: 'same lane, next station (j -> j+1)',
        lateral: 'same station, adjacent lane only',
        diagonal: 'next station, adjacent lane only (|Δlane| = 1)',
        portal: 'last station of cell k -> first station of cell k+1 (same or adjacent lane)',
      },
      portalEdgesPerBoundary: 7,
    },
    stats,
    checks,
    cells: cellSummaries,
    portals,
  }

  // Additive route-scoped metadata for the non-full routes (keeps full manifest identical to S11).
  if (route.id !== 'full') {
    manifest.routeKind = route.kind ?? null
    manifest.routeS = [route.sMin, route.sMax]
    manifest.stationIndex = route.id === 'stairs'
      ? 'station index = j-th corridor/profile.json row in the route slice (slice[0] + j)'
      : 'station index = street.normalized.json lane.points index'
    manifest.nodeIdFormula = 'id = localStationIndex * 3 + lane; route-local contiguous 0..N-1'
  }

  const manifestText = JSON.stringify(manifest, null, 2) + '\n'
  files.push({ rel: 'manifest.json', text: manifestText })

  return {
    files,
    manifest,
    summary: {
      routeId: route.id,
      outFiles: files.length,
      manifestBytes: Buffer.byteLength(manifestText, 'utf8'),
      stats,
      checks,
    },
  }
}

/**
 * Build all routes' nav artifacts in memory (one entry per route).
 * @returns {{ files: {rel:string,text:string}[], routes: Record<string,{manifest:object,summary:object,files:object[]}>, summary: object }}
 */
export function buildAllNavArtifacts({ world = DEFAULTS.world, worldJson: worldJsonOverride = null } = {}) {
  const worldJson = worldJsonOverride ?? JSON.parse(fs.readFileSync(world).toString('utf8'))
  const worldSource = navSourceProjection(worldJson)
  const worldSourceBlock = {
    path: relPath(world),
    bytes: worldSource.bytes,
    sha256: worldSource.sha256,
    contentHash: worldSource.contentHash,
    sourceProjection: NAV_SOURCE_PROJECTION,
    sourceProjectionNote: 'sha256/bytes/contentHash hash the nav-source projection: world.v2 with route.navigation removed and cell.layers.navigation reset to null (cell.contentHash/world.contentHash recomputed). Stable across attach/detach of the navigation layer; see navSourceProjection().',
  }

  const routeEntries = {}
  for (const routeId of NAV_ROUTE_ORDER) {
    const route = worldJson.routes?.find((r) => r.id === routeId)
    if (!route) throw new Error('world.v2: route "' + routeId + '" not found')
    const built = buildRouteNavArtifacts(route, { worldPath: world, worldJson, worldSource: worldSourceBlock })
    const sub = NAV_ROUTE_SUBDIR[routeId]
    const prefix = sub ? sub + '/' : ''
    const files = built.files.map((f) => ({ rel: prefix + f.rel, text: f.text }))
    routeEntries[routeId] = { ...built, files }
  }

  const files = NAV_ROUTE_ORDER.flatMap((id) => routeEntries[id].files)
  const summary = {
    routes: Object.fromEntries(NAV_ROUTE_ORDER.map((id) => [id, {
      cells: routeEntries[id].manifest.stats.cells,
      stations: routeEntries[id].manifest.stats.stations,
      nodes: routeEntries[id].manifest.stats.nodes,
      edges: routeEntries[id].manifest.stats.edges,
      portals: routeEntries[id].manifest.stats.portals,
      portalEdges: routeEntries[id].manifest.stats.portalEdges,
      manifestBytes: routeEntries[id].summary.manifestBytes,
    }])),
    totalFiles: files.length,
    totalBytes: files.reduce((sum, f) => sum + Buffer.byteLength(f.text, 'utf8'), 0),
    allPassed: NAV_ROUTE_ORDER.every((id) => routeEntries[id].manifest.checks.allPassed === true),
  }
  return { files, routes: routeEntries, summary }
}

function formatSummary(s) {
  const lines = ['nav graphs: ' + NAV_ROUTE_ORDER.length + ' routes | ' + s.totalFiles + ' files | ' + s.totalBytes + ' bytes']
  for (const id of NAV_ROUTE_ORDER) {
    const r = s.routes[id]
    lines.push('  ' + id + ': ' + r.cells + ' cells | ' + r.stations + ' stations | ' + r.nodes + ' nodes | ' + r.edges + ' edges | ' + r.portals + ' portals (' + r.portalEdges + ' edges) | manifest ' + r.manifestBytes + ' B')
  }
  return lines.join('\n')
}

function run() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help) {
    console.log('usage: node scripts/build-nav-graph.mjs [--check] [--out <dir>] [--world <json>] [--route full|street|stairs]')
    return 0
  }
  const t0 = Date.now()
  const all = buildAllNavArtifacts({ world: opts.world })
  let files = all.files
  let summary = all.summary
  if (opts.route) {
    const sub = NAV_ROUTE_SUBDIR[opts.route]
    const prefix = sub ? sub + '/' : ''
    files = files.filter((f) => f.rel.startsWith(prefix))
    summary = { ...summary, totalFiles: files.length, totalBytes: files.reduce((sum, f) => sum + Buffer.byteLength(f.text, 'utf8'), 0) }
  }
  const ms = Date.now() - t0

  if (opts.check) {
    const problems = []
    for (const f of files) {
      const target = path.join(opts.out, f.rel)
      if (!fs.existsSync(target)) problems.push('missing: ' + f.rel)
      else if (fs.readFileSync(target, 'utf8') !== f.text) problems.push('stale: ' + f.rel)
    }
    const expected = new Set(files.map((f) => f.rel))
    for (const sub of ['', 'street/', 'stairs/']) {
      const cellsDir = path.join(opts.out, sub + 'cells')
      if (!fs.existsSync(cellsDir)) continue
      for (const name of fs.readdirSync(cellsDir)) {
        const rel = sub + 'cells/' + name
        if (name.endsWith('.nav.json') && !expected.has(rel)) problems.push('unexpected: ' + rel)
      }
    }
    if (problems.length > 0) {
      console.error('[nav:build] --check FAILED (' + problems.length + ' problem(s))')
      for (const p of problems.slice(0, 20)) console.error('  - ' + p)
      return 1
    }
    console.log('[nav:build] --check OK: ' + files.length + ' files match a fresh deterministic build (' + ms + ' ms build)')
    console.log(formatSummary(summary))
    return 0
  }

  for (const sub of ['', 'street/', 'stairs/']) {
    if (files.some((f) => f.rel.startsWith(sub + 'cells/')) || sub === '') fs.mkdirSync(path.join(opts.out, sub + 'cells'), { recursive: true })
  }
  for (const f of files) {
    const target = path.join(opts.out, f.rel)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, f.text)
  }
  // Remove any stale nav blocks that are not part of the fresh build.
  const expected = new Set(files.map((f) => f.rel))
  for (const sub of ['', 'street/', 'stairs/']) {
    const cellsDir = path.join(opts.out, sub + 'cells')
    if (!fs.existsSync(cellsDir)) continue
    for (const name of fs.readdirSync(cellsDir)) {
      if (name.endsWith('.nav.json') && !expected.has(sub + 'cells/' + name)) fs.unlinkSync(path.join(cellsDir, name))
    }
  }
  console.log('[nav:build] wrote ' + files.length + ' files, ' + summary.totalBytes + ' bytes -> ' + relPath(opts.out) + ' (' + ms + ' ms)')
  console.log(formatSummary(summary))
  console.log('[nav:build] all checks passed: ' + summary.allPassed)
  return 0
}

const invokedDirectly = !!process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (invokedDirectly) {
  try {
    process.exitCode = run()
  } catch (err) {
    console.error('[nav:build] ERROR: ' + (err && err.stack ? err.stack : err))
    process.exitCode = 1
  }
}