/**
 * C route map panel (task-73): full-route 26-station map with s progress and a live
 * player marker. Pure model functions (buildMapModel / mapSvgPoint / mapSubPathD) are
 * DOM-free and unit-tested; MapPanel is the DOM adapter (no index.html / styles.css edits).
 */
import { keybindCodeLabel } from './keybindings.ts'
import { MAP_FULL_ROUTE_NAME, MAP_FULL_ROUTE_S_MAX, MAP_STATIONS, MAP_STATION_COUNT, type MapStationRecord } from './mapData.ts'

export type MapStationStatus = 'passed' | 'near' | 'ahead'

/** |s - station.s| <= this → the station is 'near' (current); beyond → passed / ahead. */
export const MAP_NEAR_RADIUS_M = 25
export const MAP_SVG_WIDTH = 240
export const MAP_SVG_HEIGHT = 430
export const MAP_SVG_PAD = 20

const CARDINALS = ['北', '东北', '东', '东南', '南', '西南', '西', '西北']
const STATION_STATUS_TEXT: Record<MapStationStatus, string> = { passed: '已过', near: '当前', ahead: '未至' }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const round1 = (v: number) => Math.round(v * 10) / 10
const round2 = (v: number) => Math.round(v * 100) / 100
/** 1e-6 tolerance: nominal last-station s (9887.018596) is 2e-7 above route sMax (9887.0185958). */
const S_EPS = 1e-6

const X_MIN = Math.min(...MAP_STATIONS.map((st) => st.x))
const X_MAX = Math.max(...MAP_STATIONS.map((st) => st.x))
const Z_MIN = Math.min(...MAP_STATIONS.map((st) => st.z))
const Z_MAX = Math.max(...MAP_STATIONS.map((st) => st.z))

export interface MapStationRef { id: string; name: string; s: number; deltaM: number }

export interface MapStationView extends MapStationRecord {
  /** passed = s-station.s > 25 m; near = within ±25 m; ahead = station.s-s > 25 m. */
  status: MapStationStatus
  /** player s minus station s (positive → already passed). */
  deltaM: number
  inZone: boolean
  nearest: boolean
}

export interface MapModelInput {
  routeId: string
  routeTitle: string
  sMin: number
  sMax: number
  s: number
  lateral: number
  x: number
  y: number
  z: number
  yaw: number
  mapKeyCode: string
}

export interface MapModel {
  routeId: string
  routeTitle: string
  s: number
  sMin: number
  sMax: number
  /** active-route progress 0..100 (percent of [sMin, sMax]). */
  percent: number
  fullS: number
  fullSMax: number
  fullPercent: number
  lateral: number
  x: number
  y: number
  z: number
  yaw: number
  yawDeg: number
  bearingDeg: number
  bearingLabel: string
  stationCount: number
  stations: MapStationView[]
  nearestStation: MapStationRef | null
  nextStation: MapStationRef | null
  passedCount: number
  nearCount: number
  zoneStations: MapStationRef[]
  playerSvg: { x: number; y: number }
  keyCode: string
  keyLabel: string
  fullRouteName: string
}

/** Project a world (x, z) onto the schematic SVG (start 岱庙 at the bottom → 日观峰 at the top). */
export function mapSvgPoint(x: number, z: number): { x: number; y: number } {
  const nx = clamp((x - X_MIN) / Math.max(1e-6, X_MAX - X_MIN), 0, 1)
  const ny = clamp((z - Z_MIN) / Math.max(1e-6, Z_MAX - Z_MIN), 0, 1)
  return { x: round2(MAP_SVG_PAD + nx * (MAP_SVG_WIDTH - 2 * MAP_SVG_PAD)), y: round2(MAP_SVG_PAD + ny * (MAP_SVG_HEIGHT - 2 * MAP_SVG_PAD)) }
}

/** Point on the station-polyline at full-route arc-length s (linear in s between stations). */
export function mapPointAtS(s: number): { x: number; y: number } {
  const at = clamp(Number.isFinite(s) ? s : 0, 0, MAP_FULL_ROUTE_S_MAX)
  const first = MAP_STATIONS[0]
  const last = MAP_STATIONS[MAP_STATIONS.length - 1]
  if (at <= first.s) return mapSvgPoint(first.x, first.z)
  if (at >= last.s - S_EPS) return mapSvgPoint(last.x, last.z)
  for (let i = 0; i < MAP_STATIONS.length - 1; i++) {
    const a = MAP_STATIONS[i]
    const b = MAP_STATIONS[i + 1]
    if (at >= a.s && at <= b.s) {
      const t = (at - a.s) / Math.max(1e-6, b.s - a.s)
      return mapSvgPoint(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)
    }
  }
  return mapSvgPoint(last.x, last.z)
}

function pathD(points: Array<{ x: number; y: number }>): string {
  if (!points.length) return ''
  if (points.length === 1) return 'M ' + points[0].x + ' ' + points[0].y + ' L ' + (points[0].x + 0.01) + ' ' + points[0].y
  return points.map((p, i) => (i === 0 ? 'M ' : 'L ') + p.x + ' ' + p.y).join(' ')
}

/** Station-polyline sub-path between two full-route s values (used for passed / zone highlight). */
export function mapSubPathD(s0: number, s1: number): string {
  const lo = clamp(Math.min(s0, s1), 0, MAP_FULL_ROUTE_S_MAX)
  const hi = clamp(Math.max(s0, s1), 0, MAP_FULL_ROUTE_S_MAX)
  const pts: Array<{ x: number; y: number }> = [mapPointAtS(lo)]
  for (const st of MAP_STATIONS) if (st.s > lo + S_EPS && st.s <= hi + S_EPS) pts.push(mapSvgPoint(st.x, st.z))
  pts.push(mapPointAtS(hi))
  return pathD(pts)
}

export const MAP_ROUTE_PATH_D = mapSubPathD(0, MAP_FULL_ROUTE_S_MAX)

/** Pure map view model: active-route s progress, 26 station states, player position / bearing. */
export function buildMapModel(input: MapModelInput): MapModel {
  const sMin = Number.isFinite(input.sMin) ? input.sMin : 0
  const sMax = Number.isFinite(input.sMax) && input.sMax > sMin ? input.sMax : MAP_FULL_ROUTE_S_MAX
  const s = Number.isFinite(input.s) ? input.s : 0
  const fullS = clamp(s, 0, MAP_FULL_ROUTE_S_MAX)
  const percent = round1(clamp((s - sMin) / Math.max(1e-6, sMax - sMin), 0, 1) * 100)
  const fullPercent = round1(clamp(fullS / MAP_FULL_ROUTE_S_MAX, 0, 1) * 100)
  const yaw = Number.isFinite(input.yaw) ? input.yaw : 0
  const yawDeg = (((yaw * 180) / Math.PI) % 360 + 360) % 360
  const bearingDeg = (180 - yawDeg + 360) % 360
  const stations: MapStationView[] = MAP_STATIONS.map((st) => {
    const deltaM = s - st.s
    const status: MapStationStatus = deltaM > MAP_NEAR_RADIUS_M ? 'passed' : deltaM < -MAP_NEAR_RADIUS_M ? 'ahead' : 'near'
    return { ...st, deltaM: round1(deltaM), status, inZone: st.s >= sMin - S_EPS && st.s <= sMax + S_EPS, nearest: false }
  })
  let nearestIdx = -1
  let nearestAbs = Infinity
  for (let i = 0; i < stations.length; i++) {
    const d = Math.abs(s - stations[i].s)
    if (d < nearestAbs) { nearestAbs = d; nearestIdx = i }
  }
  if (nearestIdx >= 0) stations[nearestIdx] = { ...stations[nearestIdx], nearest: true }
  const toRef = (st: MapStationView): MapStationRef => ({ id: st.id, name: st.name, s: st.s, deltaM: st.deltaM })
  const nearestStation = nearestIdx >= 0 ? toRef(stations[nearestIdx]) : null
  const nextRec = stations.find((st) => st.s > s + 1e-6) ?? stations[stations.length - 1]
  const nextStation = nextRec ? toRef(nextRec) : null
  const zoneStations = stations.filter((st) => st.inZone).map(toRef)
  const passedCount = stations.filter((st) => st.status === 'passed').length
  const nearCount = stations.filter((st) => st.status === 'near').length
  const keyCode = input.mapKeyCode || 'KeyM'
  return {
    routeId: input.routeId || 'unknown',
    routeTitle: input.routeTitle || input.routeId || '—',
    s, sMin, sMax, percent,
    fullS, fullSMax: MAP_FULL_ROUTE_S_MAX, fullPercent,
    lateral: Number.isFinite(input.lateral) ? input.lateral : 0,
    x: Number.isFinite(input.x) ? input.x : 0,
    y: Number.isFinite(input.y) ? input.y : 0,
    z: Number.isFinite(input.z) ? input.z : 0,
    yaw, yawDeg: round1(yawDeg), bearingDeg: round1(bearingDeg),
    bearingLabel: CARDINALS[Math.round(bearingDeg / 45) % 8],
    stationCount: MAP_STATION_COUNT,
    stations, nearestStation, nextStation, passedCount, nearCount, zoneStations,
    playerSvg: mapSvgPoint(Number.isFinite(input.x) ? input.x : 0, Number.isFinite(input.z) ? input.z : 0),
    keyCode, keyLabel: keybindCodeLabel(keyCode),
    fullRouteName: MAP_FULL_ROUTE_NAME,
  }
}

function escHtml(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** SVG inner markup: route polyline, zone band, passed prefix, 26 numbered nodes, player marker. */
export function buildMapSvgInner(model: MapModel): string {
  const out: string[] = []
  out.push('<path class="map-route-line" d="' + MAP_ROUTE_PATH_D + '"></path>')
  out.push('<path id="map-zone-path" class="map-zone-path" d="' + mapSubPathD(model.sMin, model.sMax) + '"></path>')
  out.push('<path id="map-passed-path" class="map-passed-path" d="' + mapSubPathD(0, model.fullS) + '"></path>')
  for (let i = 0; i < MAP_STATIONS.length; i++) {
    const st = MAP_STATIONS[i]
    const v = model.stations[i]
    const p = mapSvgPoint(st.x, st.z)
    const cls = 'map-node is-' + v.status + (v.nearest ? ' is-nearest' : '') + (v.inZone ? ' is-in-zone' : '')
    out.push('<g class="' + cls + '" data-station-id="' + st.id + '" data-station-state="' + v.status + '" data-map-station="' + st.id + '" role="button" aria-label="前往 ' + escHtml(st.name) + '" transform="translate(' + p.x + ' ' + p.y + ')"><title>' + st.order + '. ' + escHtml(st.name) + ' · ' + st.s.toFixed(1) + ' m</title><circle r="' + (v.nearest ? 8.2 : 6.4) + '"></circle><text text-anchor="middle" dy="2.5">' + st.order + '</text></g>')
  }
  out.push('<g id="map-player-marker" class="map-player-marker" data-s="' + model.s.toFixed(2) + '" data-x="' + model.x.toFixed(2) + '" data-z="' + model.z.toFixed(2) + '" transform="translate(' + model.playerSvg.x + ' ' + model.playerSvg.y + ')"><circle class="map-player-halo" r="15"></circle><circle class="map-player-dot" r="6.5"></circle><text text-anchor="middle" dy="3.1">你</text></g>')
  return out.join('')
}

/** Human text for a station delta (positive = already passed by that many metres). */
export function describeStationDelta(deltaM: number): string {
  if (Math.abs(deltaM) < 0.05) return '正好在站'
  return deltaM > 0 ? '已过 ' + deltaM.toFixed(1) + ' m' : '尚差 ' + Math.abs(deltaM).toFixed(1) + ' m'
}

export const MAP_UI_CSS = [
  '#map-layer { position: absolute; inset: 0; z-index: 45; display: grid; place-items: center; padding: 12px; overflow: auto; color: var(--ink, #f6eedc); font-family: var(--font-sans, "PingFang SC", "Microsoft YaHei", sans-serif); font-size: 13px; background: radial-gradient(circle at 50% 30%, rgba(12,22,28,.72), rgba(3,7,10,.92)); backdrop-filter: blur(6px); }',
  '#map-layer.is-hidden { display: none !important; }',
  '.map-card { width: min(1120px, 100%); max-height: calc(100vh - 24px); overflow: auto; border: 1px solid var(--line, rgba(238,222,190,.22)); border-top: 2px solid var(--gold, #e8c078); background: linear-gradient(180deg, #0d1a22, #0a151c); padding: 18px 24px 14px; box-shadow: 0 24px 80px rgba(0,0,0,.55); }',
  '.map-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1em; }',
  '.map-eyebrow { font-size: .72em; letter-spacing: .26em; color: var(--gold, #e8c078); font-weight: 600; }',
  '.map-title { margin: .22em 0 .1em; font: 500 1.95em/1.15 var(--font-serif, "Noto Serif SC", "Songti SC", serif); letter-spacing: .1em; color: #fbf3e1; }',
  '.map-sub { margin: 0 0 .55em; color: var(--muted, rgba(240,231,212,.68)); font-size: .86em; }',
  '.map-btn { border: 1px solid var(--line, rgba(238,222,190,.24)); background: rgba(8,16,22,.66); color: #f3ead6; padding: .5em .9em; font-size: .88em; cursor: pointer; }',
  '.map-btn:hover { border-color: var(--gold, #e7bd70); color: #fff3d3; }',
  '.map-btn kbd { border: 1px solid rgba(240,220,180,.32); background: rgba(0,0,0,.2); padding: 0 .3em; font-size: .9em; margin-left: .2em; }',
  '.map-progress { border: 1px solid var(--line, rgba(238,222,190,.2)); background: rgba(255,255,255,.025); padding: .55em .8em .5em; }',
  '.map-progress-head { display: flex; align-items: baseline; gap: .7em; font-size: .85em; }',
  '.map-progress-head strong { color: var(--gold, #e7bd70); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 1.06em; }',
  '.map-progress-head .map-pct { margin-left: auto; color: #fff3d3; font-weight: 650; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }',
  '.map-bar { height: 8px; margin: .42em 0 .35em; background: rgba(255,255,255,.08); overflow: hidden; }',
  '#map-progress-fill { display: block; height: 100%; width: 0; background: linear-gradient(90deg, #b8893f, #f3d694); transition: width .12s linear; }',
  '.map-progress-foot { display: flex; justify-content: space-between; gap: 1em; font-size: .76em; color: var(--muted, rgba(240,231,212,.68)); }',
  '.map-body { display: grid; grid-template-columns: 240px minmax(0, 1fr); gap: 16px; margin-top: 10px; align-items: start; }',
  '#map-svg { width: 240px; height: 430px; display: block; background: linear-gradient(180deg, rgba(20,36,48,.55), rgba(8,16,22,.6)); border: 1px solid var(--line, rgba(238,222,190,.16)); }',
  '.map-route-line { fill: none; stroke: rgba(240,226,200,.32); stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1 5; }',
  '.map-zone-path { fill: none; stroke: rgba(231,189,112,.34); stroke-width: 11; stroke-linecap: round; stroke-linejoin: round; }',
  '.map-passed-path { fill: none; stroke: #e7bd70; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }',
  '.map-node circle { fill: #0b151c; stroke: rgba(231,189,112,.55); stroke-width: 1.3; }',
  '.map-node text { fill: #cbb98f; font-size: 6.6px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; pointer-events: none; }',
  '.map-node.is-passed circle { fill: #5e4a25; stroke: #e7bd70; }',
  '.map-node.is-near circle { fill: #e7bd70; stroke: #fff1c9; }',
  '.map-node.is-near text { fill: #1d1608; font-weight: 700; }',
  '.map-node.is-nearest circle { stroke: #ffffff; stroke-width: 2; }',
  '.map-node.is-in-zone text { font-weight: 700; }',
  '.map-player-halo { fill: rgba(130,210,255,.16); stroke: rgba(130,210,255,.55); stroke-width: 1; }',
  '.map-player-dot { fill: #8fd3ff; stroke: #f4fbff; stroke-width: 1.4; }',
  '.map-player-marker text { fill: #06212e; font-size: 6.4px; font-weight: 700; }',
  '.map-legend { display: flex; flex-wrap: wrap; gap: .25em .75em; margin-top: .4em; font-size: .72em; color: var(--muted, rgba(240,231,212,.68)); }',
  '.map-dot { display: inline-block; width: .62em; height: .62em; margin-right: .28em; border-radius: 50%; background: #0b151c; border: 1px solid rgba(231,189,112,.6); vertical-align: middle; }',
  '.map-dot.is-player { background: #8fd3ff; border-color: #f4fbff; }',
  '.map-dot.is-near { background: #e7bd70; }',
  '.map-dot.is-passed { background: #5e4a25; }',
  '.map-side { min-width: 0; }',
  '.map-side-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: .2em 1em; align-items: baseline; font-size: .78em; color: var(--gold, #e7bd70); letter-spacing: .04em; margin: 0 0 .3em; }',
  '.map-side-head > span:first-child { white-space: nowrap; }',
  '#map-zone-stations { color: var(--muted, rgba(240,231,212,.68)); font-size: .92em; text-align: right; flex: 1 1 100%; }',
  '#map-stations { list-style: none; margin: 0; padding: 0; display: grid; grid-auto-flow: column; grid-template-rows: repeat(13, auto); grid-template-columns: 1fr 1fr; gap: 1px 12px; }',
  '.map-station { display: grid; grid-template-columns: 20px minmax(0, 1fr) auto auto auto; gap: 6px; align-items: center; padding: 1px 5px; border-left: 2px solid transparent; font-size: 12px; line-height: 1.62; color: rgba(240,231,212,.82); }',
  '.map-station { cursor: pointer; }',
  '.map-station:hover, .map-station:focus-visible { background: rgba(231,189,112,.16); color: #fff3d3; outline: 1px solid rgba(231,189,112,.55); outline-offset: -1px; }',
  '.map-station::after { content: "前往 →"; font-size: .72em; color: rgba(231,189,112,.8); white-space: nowrap; }',
  '.map-node { cursor: pointer; }',
  '.map-node:hover circle, .map-node:focus-visible circle { stroke: #fff3d3; stroke-width: 2.4; }',
  '.map-select-hint { margin: -.2em 0 .55em; color: var(--gold, #e7bd70); font-size: .82em; }',
  '.map-station-order { color: rgba(231,189,112,.65); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .86em; }',
  '.map-station-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
  '.map-station-s { color: rgba(240,231,212,.5); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .82em; }',
  '.map-station-status { font-size: .78em; min-width: 2.2em; text-align: right; color: rgba(240,231,212,.45); }',
  '.map-station[data-station-state="passed"] { color: rgba(240,231,212,.52); }',
  '.map-station[data-station-state="near"] { color: #fff3d3; background: rgba(231,189,112,.12); border-left-color: #e7bd70; }',
  '.map-station[data-station-state="near"] .map-station-status { color: #e7bd70; }',
  '.map-station.is-in-zone { background-image: linear-gradient(90deg, rgba(231,189,112,.08), transparent 70%); }',
  '.map-station.is-nearest .map-station-name { font-weight: 700; color: #fff3d3; }',
  '.map-foot { display: flex; justify-content: space-between; align-items: flex-end; gap: 1.2em; margin-top: 9px; padding-top: 8px; border-top: 1px solid var(--line, rgba(238,222,190,.18)); font-size: .8em; line-height: 1.7; }',
  '.map-foot-line { color: rgba(240,231,212,.8); }',
  '.map-foot-line b { color: var(--gold, #e7bd70); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }',
  '.map-key-hint { color: var(--muted, rgba(240,231,212,.68)); text-align: right; white-space: nowrap; }',
  '.map-key-hint kbd { border: 1px solid rgba(240,220,180,.32); background: rgba(0,0,0,.2); padding: 0 .3em; color: #e7bd70; }',
  'body:not(.is-playing) #map-open-btn { display: none; }',
  '.map-title-btn { margin-right: 14px; }',
  'body.a11y-high-contrast .map-card, body.a11y-high-contrast #map-svg { background: #04070a; border-color: #ffffff; }',
  'body.a11y-text-large #map-layer { font-size: 15px; }',
  '@media (max-width: 860px) { .map-body { grid-template-columns: 1fr; } #map-svg { width: 100%; height: auto; } .map-stations { grid-auto-flow: row; grid-template-columns: 1fr; grid-template-rows: none; } .map-foot { flex-direction: column; align-items: flex-start; } .map-key-hint { text-align: left; white-space: normal; } }',
].join('\n')

const MAP_STYLE_ID = 'c-map-ui-style'

export interface MapPanelCallbacks {
  onOpen(): void
  onClose(): void
  /** W1 (task-112): a station row or SVG node was activated → land there (tour / walk). */
  onSelectStation(stationId: string): void
}

/** DOM overlay for the route map (z=45, above HUD, below settings). Mounts its own CSS + HUD/title entries. */
export class MapPanel {
  private readonly cb: MapPanelCallbacks
  private root: HTMLElement | null = null
  private els: Record<string, HTMLElement> = {}
  private stationEls = new Map<string, HTMLElement>()
  private lastKey = ''

  constructor(callbacks: MapPanelCallbacks) { this.cb = callbacks }

  mount(): void {
    if (this.root) return
    if (!document.getElementById(MAP_STYLE_ID)) {
      const style = document.createElement('style')
      style.id = MAP_STYLE_ID
      style.textContent = MAP_UI_CSS
      document.head.appendChild(style)
    }
    const host = document.getElementById('stage') ?? document.body
    const root = document.createElement('section')
    root.id = 'map-layer'
    root.className = 'is-hidden'
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', '御道全图 · 二十六站')
    root.setAttribute('data-open', 'false')
    root.innerHTML = [
      '<div class="map-card">',
      '  <div class="map-head"><div><div class="map-eyebrow">数游泰山 · 御道全图</div><h2 class="map-title">泰山御道 · 26 站全图</h2></div>',
      '    <button id="map-close-btn" type="button" class="map-btn">关闭 <kbd>Esc</kbd></button></div>',
      '  <p class="map-sub" id="map-zone-title">—</p>',
      '  <p class="map-select-hint" id="map-select-hint">点击 26 站任一名字或图上节点，即可直达该站 —— 入景细看，或继续前行。</p>',
      '  <section class="map-progress" aria-label="御道进度">',
      '    <div class="map-progress-head"><span>御道进度</span><strong id="map-s-text">—</strong><span id="map-progress-pct" class="map-pct">—</span></div>',
      '    <div class="map-bar"><i id="map-progress-fill"></i></div>',
      '    <div class="map-progress-foot"><span id="map-full-progress-text">—</span><span id="map-counter">—</span></div>',
      '  </section>',
      '  <div class="map-body">',
      '    <div class="map-graph">',
      '      <svg id="map-svg" viewBox="0 0 240 430" role="img" aria-label="泰山御道 26 站路线示意图" data-station-count="26"></svg>',
      '      <div class="map-legend"><span><i class="map-dot is-player"></i>你在这里</span><span><i class="map-dot is-near"></i>附近站</span><span><i class="map-dot is-passed"></i>已过</span><span><i class="map-dot"></i>未至</span></div>',
      '    </div>',
      '    <div class="map-side">',
      '      <div class="map-side-head"><span>26 站 · 依里程先后</span><span id="map-zone-stations">—</span></div>',
      '      <ol id="map-stations" class="map-stations">',
        ...MAP_STATIONS.map((st) => '        <li class="map-station" role="button" tabindex="0" aria-label="前往 ' + escHtml(st.name) + '" data-map-station="' + st.id + '" data-station-id="' + st.id + '" data-station-order="' + st.order + '" data-station-s="' + st.s + '"><span class="map-station-order">' + String(st.order).padStart(2, '0') + '</span><span class="map-station-name">' + escHtml(st.name) + '</span><span class="map-station-s">' + st.s.toFixed(1) + ' m</span><span class="map-station-status">—</span></li>'),
      '      </ol>',
      '    </div>',
      '  </div>',
      '  <div class="map-foot"><div><div id="map-player-pos" class="map-foot-line">—</div><div id="map-nearest-station" class="map-foot-line">—</div></div><div id="map-key-hint" class="map-key-hint">—</div></div>',
      '</div>',
    ].join('')
    host.appendChild(root)
    this.root = root
    for (const el of root.querySelectorAll<HTMLElement>('[id]')) this.els[el.id] = el
    for (const el of root.querySelectorAll<HTMLElement>('#map-stations [data-station-id]')) {
      const id = el.getAttribute('data-station-id')
      if (id) this.stationEls.set(id, el)
    }
    root.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('#map-close-btn')) { this.cb.onClose(); return }
      // W1 (task-112): station rows and SVG nodes are the single travel entry point.
      const hit = target?.closest('#map-stations [data-station-id], #map-svg .map-node[data-station-id]') as HTMLElement | null
      const id = hit?.getAttribute('data-station-id')
      if (id) this.cb.onSelectStation(id)
    })
    root.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      const target = event.target as HTMLElement | null
      const hit = target?.closest('#map-stations [data-station-id]') as HTMLElement | null
      const id = hit?.getAttribute('data-station-id')
      // cancelBubble (not stopPropagation): the app DesktopInput keydown listener lives on window
      // and would otherwise map Enter/Space to a gameplay interaction after the map closes.
      if (id) { event.preventDefault(); event.cancelBubble = true; this.cb.onSelectStation(id) }
    })
    this.mountEntryButtons()
  }

  /** HUD 地图 button + title-screen 路线图 link (idempotent). */
  private mountEntryButtons(): void {
    const actions = document.querySelector('.top-actions')
    if (actions && !document.getElementById('map-open-btn')) {
      const btn = document.createElement('button')
      btn.id = 'map-open-btn'
      btn.type = 'button'
      btn.className = 'hud-btn'
      btn.textContent = '地图 M'
      btn.addEventListener('click', () => this.cb.onOpen())
      const before = document.getElementById('photo-open-btn') ?? document.getElementById('fullscreen-btn')
      if (before && before.parentElement === actions) actions.insertBefore(btn, before)
      else actions.appendChild(btn)
    }
    if (!document.getElementById('map-title-btn')) {
      const btn = document.createElement('button')
      btn.id = 'map-title-btn'
      btn.type = 'button'
      btn.className = 'quiet-link map-title-btn'
      btn.textContent = '御道全图'
      btn.addEventListener('click', () => this.cb.onOpen())
      const setBtn = document.getElementById('settings-title-btn')
      if (setBtn && setBtn.parentElement) setBtn.parentElement.insertBefore(btn, setBtn)
      else document.querySelector('.start-card')?.appendChild(btn)
    }
  }

  isOpen(): boolean { return !!this.root && !this.root.classList.contains('is-hidden') }

  show(model: MapModel): void {
    if (!this.root) this.mount()
    this.root?.classList.remove('is-hidden')
    this.root?.setAttribute('data-open', 'true')
    this.lastKey = ''
    this.render(model)
  }

  hide(): void {
    this.root?.classList.add('is-hidden')
    this.root?.setAttribute('data-open', 'false')
    this.lastKey = ''
  }

  /** Update only the HUD button label + key hint (called when keybinds change while the map is closed). */
  setKeyLabel(label: string): void {
    const btn = document.getElementById('map-open-btn')
    if (btn) btn.textContent = '地图 ' + label
    const hint = this.els['map-key-hint']
    if (hint) hint.textContent = '按 ' + label + ' 或 Esc 关闭 · 点击「关闭」也可'
  }

  /** Idempotent render from the app's map model (called on open and every HUD tick while open). */
  render(model: MapModel): void {
    if (!this.root) return
    const key = JSON.stringify(model)
    if (key === this.lastKey) return
    this.lastKey = key
    const setText = (id: string, text: string): void => { const el = this.els[id]; if (el) el.textContent = text }
    const zoneLabel = model.routeTitle || model.routeId
    setText('map-zone-title', '此刻所在：' + zoneLabel + ' · 里程 ' + model.sMin.toFixed(1) + ' – ' + model.sMax.toFixed(1) + ' m（全路线 ' + model.fullRouteName + ' ' + model.stationCount + ' 站）')
    setText('map-s-text', model.s.toFixed(1) + ' m / ' + model.sMax.toFixed(1) + ' m')
    setText('map-progress-pct', model.percent.toFixed(1) + '%')
    const fill = this.els['map-progress-fill']
    if (fill) fill.style.width = Math.max(0, Math.min(100, model.percent)) + '%'
    setText('map-full-progress-text', '全线已行 ' + model.s.toFixed(1) + ' / ' + model.fullSMax.toFixed(1) + ' m · ' + model.fullPercent.toFixed(1) + '%')
    setText('map-counter', '已过 ' + model.passedCount + ' / ' + model.stationCount + ' 站 · 附近 ' + model.nearCount + ' 站')
    setText('map-zone-stations', model.zoneStations.length ? '本路段 ' + model.zoneStations.length + ' 站：' + model.zoneStations.map((st) => st.name).join(' · ') : '本路段无站')
    setText('map-player-pos', '你在这里 · 面向 ' + model.bearingLabel + ' ' + Math.round(model.bearingDeg) + '° · 距中轴 ' + (model.lateral >= 0 ? '+' : '') + model.lateral.toFixed(2) + ' m · 坐标 ' + model.x.toFixed(1) + ', ' + model.y.toFixed(1) + ', ' + model.z.toFixed(1))
    const nearest = model.nearestStation
    const next = model.nextStation
    setText('map-nearest-station', nearest
      ? '最近：' + nearest.name + '（' + describeStationDelta(nearest.deltaM) + '）' + (next ? ' · 下一站：' + next.name + '（里数 ' + next.s.toFixed(1) + ' m）' : '')
      : '最近：—')
    this.setKeyLabel(model.keyLabel)
    setText('map-key-hint', '按 ' + model.keyLabel + ' 或 Esc 关闭 · 点击「关闭」也可')
    for (const st of model.stations) {
      const el = this.stationEls.get(st.id)
      if (!el) continue
      el.setAttribute('data-station-state', st.status)
      el.classList.toggle('is-in-zone', st.inZone)
      el.classList.toggle('is-nearest', st.nearest)
      if (st.nearest) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current')
      const status = el.querySelector('.map-station-status')
      if (status) status.textContent = STATION_STATUS_TEXT[st.status]
    }
    const svg = this.els['map-svg']
    if (svg) {
      svg.innerHTML = buildMapSvgInner(model)
      svg.setAttribute('data-player-s', model.s.toFixed(2))
      svg.setAttribute('data-playing-station', (model.nearestStation?.id ?? ''))
    }
    this.root.setAttribute('data-route-id', model.routeId)
    this.root.setAttribute('data-player-s', model.s.toFixed(2))
  }
}