import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js'
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { Color3 } from '@babylonjs/core/Maths/math.color.js'
import type { Scene } from '@babylonjs/core/scene.js'
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js'
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin.js'
import '@babylonjs/core/Physics/physicsEngineComponent.js'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js'
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import HavokPhysics from '@babylonjs/havok'
import { createRenderer, readQualityRequest, applyRenderScale, type QualityReport } from './quality'
import { DesktopInput, IDLE_INTENT, TIER_DIGIT_KEYS, type MoveIntent } from './input'
import { FixedStepClock, FIXED_DT } from './fixedStep'
import { NpcRuntime, npcActivityMarkerColor, type NpcRuntimeActivity, type NpcRuntimeSnapshot, type NpcRuntimeStartOptions } from './npcRuntime'
import { NpcPopulationRuntime, type NpcPopulationDebugView } from './npcPopulationRuntime'
import type { NpcRoster } from './npcPopulation'
import { PlayerController, EYE_HEIGHT, SPEED_TIER_ORDER, SPEED_TIERS, type PlayerSnapshot, type SpeedTier, type LandingEvent } from './playerController'
import { createHavokCameraRig, applyCameraPose, type CameraRig } from './cameraRig'
import { cameraForward, type CameraMode, type CameraPose } from './camera'
import type { ZoneRuntime, LoadStats } from './zone'
import { loadWorldDatabase, type WorldDatabase } from '../world/worldDatabase'
import { applyConsumerFilter, instantiateCollisionDocument, type CollisionCellInstance } from '../world/physicsWorld'
import type { ColliderProxyDocument } from '../world/colliderProxy'
import type { WorldAttraction } from '../world/worldContract'
import { GameRoot, type GameScreen } from '../core/gameRoot'
import { InputContextStack, type InputContextName } from '../core/inputContext'
import { SettingsService, DEFAULT_SETTINGS, applySettingsPatch, accessibilityClassNames, ACCESSIBILITY_CLASS_NAMES, deriveQualityPreset, qualityPresetDef, hudClassNames, HUD_CLASS_NAMES, type GameSettings, type SettingsPatch } from '../core/settings'
import { SaveService, newSaveState, AUTO_SLOT_ID, getDefaultSyncStorage, isValidSlotId } from '../core/saveService'
import type { SaveBackupSummary, SaveEnvelopeV2, SaveSlotSummary } from '../core/saveService'
import type { NavWorld } from '../nav/navWorld'
import gameplaySliceContent from '../../world-src/gameplay/c-street-slice.content.json'
import gameplayExtendJson from '../../world-src/gameplay/c-slice-extend.json'
import gameplayMainlineContent from '../../world-src/gameplay/d-mainline.content.json'
import gameplayInteriorsContent from '../../world-src/gameplay/w37-interiors.content.json'
import gameplayW36RouteLifeContent from '../../world-src/gameplay/w36-route-life.content.json'
import npcRosterJson from '../../world-src/npc/e-npc-roster.json'
import { normalizeGameplayState } from '../gameplay/index'
import type { DialogueOpResult, GameplayContent, GameplayState } from '../gameplay/index'
import type { ShopSide, TradeResult } from '../gameplay/shop'
import { GameplayController, NPC_SCHEDULE_VENDOR_ID, type GameplayInteractOutcome, type GameplayShopsView, type GameplayTimeWeatherClockInput, type GameplayTimeWeatherView, type GameplayView } from '../ui/gameplayController'
import type { NpcActivity, NpcScheduleNpcView, NpcScheduleView } from '../gameplay/npcSchedule'
import { GameplayUi, plainUiCopy } from '../ui/gameplayUi'
import type { InteriorChangeEvent, InteriorsSnapshot } from './interiorRuntime'
import { LayerContentConsumer, type LayerContentSnapshot } from './layerContent'
import { onW39LayerEvent, w39SetHlodCellVisible } from '../world/streamerLoaders'
import { mergeGameplayContent, type GameplayExtendFile } from '../ui/gameplayExtend'
import { AudioDirector, type AudioDirectorStatus } from '../audio/audioDirector'
import { AudioBus, type AudioVolumeSettings } from '../audio/audioBus'
import { AudioExperience, type AudioExperienceStatus } from '../audio/audioExperience'
import { AudioGuidePanel, type AudioGuidePanelDebug } from '../ui/audioGuidePanel'
import { PhotoController, PhotoModeUi, PHOTO_ARROW_YAW, PHOTO_ARROW_PITCH, PHOTO_DOLLY_STEP, PHOTO_STRAFE_STEP, type PhotoShot, type PhotoView } from '../ui/photoMode'
import { SettingsPanel, PauseMenu, type SettingsPanelContext, type PauseMenuContext } from '../ui/settingsPanel'
import { MapPanel, buildMapModel, type MapModel } from '../ui/mapPanel'
import { MAP_FULL_ROUTE_S_MAX, MAP_STATIONS, MAP_STATION_APPROACH_M } from '../ui/mapData'
import { keybindCodeLabel, resolveKeybindCode } from '../ui/keybindings'
import {
  SaveManager, buildSaveManagerModel, describeImportResult, nextActiveSlotAfterDelete,
  readActiveSlotId, saveExportFilename, saveSlotLabel, writeActiveSlotId,
  type SaveActionOutcome, type SaveExportOutcome, type SaveManagerView,
} from '../ui/saveManager'
import { createWeatherVisual, type WeatherVisual, type WeatherVisualSnapshot } from './weatherVisual'
import { createSceneryFx, disabledSceneryFxSnapshot, resolveSceneryFxConfig, type SceneryFx, type SceneryFxConfig, type SceneryFxSnapshot } from './sceneryFx'
import { evaluateLivingTaishan, livingTransition, type LivingEventView, type LivingWorldView } from './livingTaishan'
import { createLivingTaishanFx, loadLivingAnchors, type LivingTaishanAnchors, type LivingTaishanFx, type LivingTaishanFxSnapshot } from './livingTaishanFx'
import { LivingHud, type LivingHudStateSnapshot } from '../ui/livingHud'
import { createLandscapeBackdrop, landscapeCameraMaxZ, resolveLandscapeConfig, LANDSCAPE_FAR_CLIP_M, type LandscapeBackdrop, type LandscapeBackdropSnapshot, type LandscapeConfig, type LandscapeTier } from './landscapeBackdrop'
import { createRoadsideVegetation, type RoadsideVegetation, type RoadsideVegetationSnapshot } from './roadsideVegetation'
import type { TimeWeatherView } from '../world/timeWeather'
import { loadAvatarVisual, shouldShowAvatar, type AvatarVisual, type AvatarVisualSnapshot, type FootIKSnapshot } from './avatarVisual'
import { nearestWorshipSite, type AvatarWorshipSite } from './avatarGesture'
import { AvatarFootsteps, footstepSurfaceForContext, type AvatarFootstepsSnapshot } from './avatarFootsteps'
import { loadAttractionRegistry, sha16 as sha16Text, type AttractionRegistry, type AttractionRegistryOverview, type AttractionSummary } from '../attractions/attractionRegistry'
import { TourDirector, cameraPose as buildTourCameraPose, type TourCameraPose, type TourEnterOptions, type TourMode, type TourSetViewOptions, type TourSnapshot } from '../attractions/tourDirector'
import { LandmarkRuntime, type LandmarkRuntimeView } from '../attractions/landmarkRuntime'
import { decideSiteStream, siteStreamDecisionSummary, SITE_STREAM_DEFAULTS, type SiteStreamDecision, type SiteStreamSummary } from '../attractions/siteStream'
import { siteArrivalLandingFor, type SiteArrivalLanding } from '../attractions/siteArrivalLandings'
import { TourOverlay } from '../ui/tourOverlay'
import { ENTRY_VISTA, ENTRY_VISTA_DRIFT_MS, ENTRY_VISTA_HANDOFF_MS, entryVistaEnabledFor, entryVistaEstablishingPose, entryVistaOwnsCamera, type EntryVistaPhase } from '../attractions/entryVista'
import { EntryVistaRouteLine, type EntryVistaRouteLineSnapshot } from '../attractions/entryVistaRouteLine'
import { EntryVistaOverlay } from '../ui/entryVistaOverlay'
import { mountTaishanPrologue, updateTaishanPrologue, taishanPrologueSnapshot } from '../ui/taishanPrologue'
import { StationArrivalCine, buildStationArrivalInfo, type StationArrivalCineSnapshot } from '../ui/stationArrivalCine'
import {
  MOUNTAIN_OVERVIEW_CINE, MountainOverviewCinePlayback, buildMountainOverviewCine, type OverviewCineEndReason,
  type OverviewCinePlan, type OverviewCinePose, type OverviewCineSource,
} from '../attractions/mountainOverviewCine'
import { MountainOverviewHlods } from '../attractions/mountainOverviewHlods'
import { MountainOverviewOverlay, type MountainOverviewOverlayMode } from '../ui/mountainOverviewOverlay'
import { TravelGuard, edgeProbeAhead, edgeProbeAllowsGround, landingOffsets, PHYSICAL_ROAM_SKIP_KINDS, type TravelGuardSafe, type TravelGuardStatus } from './travelGuard'
import { createCityStreet, type CityStreetRuntime, type CityStreetSnapshot } from './cityStreet'
import { createStreetCMainline, type StreetCMainlineRuntime, type StreetCMainlineSnapshot } from './streetCMainline'
import { HikeModeController, type HikeHost, type HikeRuntimeSnapshot, type HikeDebugInfo } from '../ui/hikeMode'
import { HikeHashRouter, isHikeHash, parseHikeHash, windowHashEnvironment, hikeHashForStop, type HikeHashRoute } from '../ui/hikeHash'
import { hikeFovDegToRad, clampHikeSensitivity } from '../ui/hikeModel'

/** Design-level C slice content (task-62): data only, bound to the street route's s axis. */
const C_SLICE_CONTENT = gameplaySliceContent as unknown as GameplayContent
/** C extend (task-65): design-level timeWeather/shop/wallet content, merged additively. */
const C_SLICE_EXTEND = gameplayExtendJson as unknown as GameplayExtendFile
const C_SLICE_ALL_CONTENT = mergeGameplayContent(C_SLICE_CONTENT, C_SLICE_EXTEND.gameplay)
const C_SLICE_SHOPS = C_SLICE_EXTEND.shops
const C_SLICE_WALLET_INITIAL = C_SLICE_EXTEND.walletInitial ?? {}
/** Deterministic world-clock seed for the C slice (1 game minute per real second). */
const C_SLICE_TIME_SEED = 20261220
/** Night/moonlight feedback (2026-12-20): with 昼夜流转 off the clock pins to this bright morning. */
const TIME_CYCLE_PIN_HOUR = 10
/** D mainline (task-78): design-level four-chapter mainline anchored to the FULL route arc-s axis. */
const D_MAINLINE_CONTENT = gameplayMainlineContent as unknown as GameplayContent
/** W37 (task-154): 6 interior-cell content pack (codex/items/quest/interactions) merged additively into both gameplay modes. */
const W37_INTERIORS_CONTENT = gameplayInteriorsContent as unknown as GameplayContent
const D_MAINLINE_W37_CONTENT = mergeGameplayContent(D_MAINLINE_CONTENT, W37_INTERIORS_CONTENT)
const C_SLICE_W37_CONTENT = mergeGameplayContent(C_SLICE_ALL_CONTENT, W37_INTERIORS_CONTENT)
/** W36 (task-153): route-life content pack — 8 side quests + 259 POIs on the FULL arc-s axis, merged additively into the mainline.
 *  Wired 2026-12-21 after the W42 review found the W36 ledger was data-only (no src reference). */
const W36_ROUTE_LIFE_CONTENT = gameplayW36RouteLifeContent as unknown as GameplayContent
const D_MAINLINE_W37_W36_CONTENT = mergeGameplayContent(D_MAINLINE_W37_CONTENT, W36_ROUTE_LIFE_CONTENT)
/** E NPC population (task-83): design-level 30-instance roster, bound to the street route s axis. */
const E_NPC_ROSTER = npcRosterJson as unknown as NpcRoster

export interface GameplayDebugInfo {
  screen: GameScreen
  s: number
  /** Task-78: which content pack the mounted controller is bound to (cslice = street, dmain = full route). */
  mode: 'cslice' | 'dmain'
  /** Prompt / dialogue / quest journal view from GameplayController. */
  view: GameplayView
  /** Deep-copied full GameplayState (flags / counters / inventory / stamps / codex / talked / shops / quests). */
  state: GameplayState
  /** AudioDirector (AudioBus) status: started, contextState, ducks, cueCounts. */
  audio: AudioDirectorStatus | null
  /** True when the localStorage save currently carries a gameplay snapshot. */
  saved: boolean
}

export interface PerfSummary {
  renderFrames: number
  simTicks: number
  elapsedSec: number
  avgFps: number
  p50FrameMs: number
  p95FrameMs: number
  p99FrameMs: number
  droppedTicks: number
  maxFrameMs: number
}

export interface WorldState {
  zone: string
  ready: boolean
  started: boolean
  locked: boolean
  x: number
  y: number
  z: number
  s: number
  lateral: number
  speed: number
  grounded: boolean
  yaw: number
  pitch: number
  tick: number
  fallRespawns: number
  quality: QualityReport
  stats: LoadStats
  timeToReadyMs: number
  timeToFirstInteractiveMs: number | null
  routeMaxS: number
  streaming: ReturnType<NonNullable<ZoneRuntime['streamingInfo']>> | null
  screen: GameScreen
  inputContext: InputContextName
  /** B5: speed tier used by the last interactive step (null = legacy two-speed path). */
  speedTier: SpeedTier | null
  /** B5: interactive movement runs the five-tier model (T toggles; ?tier=legacy opts out). */
  tierMode: boolean
  /** B5: active camera rig mode (V toggles; ?camera=third starts in third person). */
  cameraMode: CameraMode
  /** B5: jumps started since load (coyote / buffered jumps included). */
  jumpCount: number
  /** B5: true only for the tick on which the player landed. */
  landed: boolean
  /** B5: landing events observed during interactive fixed ticks. */
  landingCount: number
}

export interface SimResult {
  ok: boolean
  reachedStopAt: boolean
  startS: number
  endS: number
  requestedSeconds: number
  simulatedTicks: number
  minY: number
  maxY: number
  groundedTicks: number
  ungroundedTicks: number
  fallRespawns: number
  trace: SimTraceRow[]
  stuck: boolean
  stuckAtS: number | null
  /** Simulation clock used by the walk: fixed 60 Hz physics ticks. */
  tickHz: number
  /** Frame pacing for robustness variants (null = one tick per loop iteration, no frame clock). */
  frameFps: number | null
  /** Number of display frames consumed by the frame clock (equals simulatedTicks without fps). */
  frames: number
  /** Ticks dropped by the fixed-step frame clock (must stay 0 for the 33 fps variant). */
  clockDroppedTicks: number
  /** True for a single continuous out-and-back walk (0 -> stopAt -> returnStopAt) with no teleport. */
  roundTrip: boolean
  reachedTurn: boolean
  turnS: number | null
  turnTick: number | null
  forwardTicks: number
  returnTicks: number
  /** B5: tier requested via SimOptions.speedTier (null = legacy two-speed autopilot). */
  speedTier: SpeedTier | null
}

/** One per-tick trace row. `tick` is 1-based within the simulate() call. */
export interface SimTraceRow {
  tick: number
  t: number
  s: number
  x: number
  y: number
  z: number
  lateral: number
  grounded: boolean
  speed: number
  cell: string | null
}

export interface SimOptions {
  run?: boolean
  stopAt?: number
  lookAhead?: number
  direction?: 1 | -1
  /** Record a trace row every N ticks (default 60 = one per simulated second; 1 = per-tick). */
  traceEvery?: number
  /** Display frame pacing in fps; physics ticks stay fixed at 60 Hz via FixedStepClock. */
  fps?: number
  /** Walk to stopAt, then turn around immediately and walk back to returnStopAt in the same call. */
  roundTrip?: boolean
  returnStopAt?: number
  /**
   * B5 opt-in: run the autopilot with this five-tier speed tier (continuous accel/decel).
   * Omit to keep the legacy two-speed walk used by the B1/B2 evidence chain.
   */
  speedTier?: SpeedTier
}

/** B5: last solved camera pose (for HUD + e2e assertions). */
export interface B5CameraDebug {
  mode: CameraMode
  position: { x: number; y: number; z: number }
  target: { x: number; y: number; z: number }
  pivot: { x: number; y: number; z: number }
  armLength: number
  desiredArmLength: number
  blocked: boolean
  hitDistance: number | null
}

export interface B5DebugInfo {
  tierMode: boolean
  baseTier: SpeedTier
  speedTier: SpeedTier | null
  cameraMode: CameraMode
  camera: B5CameraDebug | null
  landingCount: number
  lastLanding: LandingRecord | null
  jumpCount: number
}

export interface LandingRecord {
  tick: number
  speed: number
  x: number
  y: number
  z: number
  airTime: number
  bufferedJump: boolean
}

/** B4 NPC runtime (task-60): app-level debug view returned by window.__openworld.npc(). */
export interface NpcMarkerDebug {
  name: string
  enabled: boolean
  x: number
  y: number
  z: number
  yOffsetM: number
  /** C NPC schedule (task-70): activity the marker is tinted for (null without a schedule). */
  activity: NpcActivity | null
  activityLabel: string | null
  /** RGB 0..1 tint applied to the marker material. */
  color: [number, number, number] | null
}

export interface NpcDebugInfo extends NpcRuntimeSnapshot {
  /** True while the NPC runtime object exists (see active for a loaded walker path). */
  enabled: boolean
  /** Whether the app fixed-tick loop is advancing the walker (npcPause() clears this). */
  autoStep: boolean
  /** Minimal route marker mesh synced to the walker (sphere at position.y + yOffsetM). */
  marker: NpcMarkerDebug | null
}

export interface SettingsDebugInfo {
  settings: GameSettings
  defaults: GameSettings
  stored: boolean
  panelOpen: boolean
  pauseOpen: boolean
  mapOpen: boolean
  /** F save manager (task-87): overlay open + the active slot now used by persistProgress/load. */
  saveManagerOpen: boolean
  activeSlotId: string
  effective: {
    cameraMode: CameraMode
    cameraFov: number
    inputSensitivity: number
    invertY: boolean
    qualityRequested: string
    qualityTier: string
    qualityBackend: string
    qualityNote: string
    volume: AudioVolumeSettings | null
    accessibilityClasses: string[]
    /** task-99 panorama experience: applied effective values. */
    qualityPreset: string
    renderScale: number
    basePixelRatio: number
    effectivePixelRatio: number
    hardwareScaling: number
    renderWidth: number
    renderHeight: number
    cameraMaxZ: number
    landmarkLodDistanceM: number | null
    npcViewDistanceM: number | null
    showTimeWeatherHud: boolean
    timeWeatherHudVisible: boolean
    /** user feedback 2026-12-20: time/weather/moonlight toggles + what they did to the live state. */
    timeCycleEnabled: boolean
    weatherEnabled: boolean
    moonlightEnabled: boolean
    timeCyclePinned: boolean
    weatherSettingForcedClear: boolean
  }
}

export interface PhotoDownloadResult {
  ok: boolean
  filename?: string
  bytes?: number
  reason?: string
}

/** C map (task-73): map panel state + game-route s progress / 26 stations / live player marker. */
export interface MapDebugInfo extends MapModel {
  open: boolean
}
/** W1 (task-112): result of one map → station travel (safe landing + guided arrival / walk fallback). */
export interface MapTravelResult {
  ok: boolean
  stationId: string
  mode: 'tour' | 'walk' | 'error'
  s: number
  x: number
  y: number
  z: number
  grounded: boolean
  fallRespawns: number
  error?: string
}

/** F save manager UI (task-87): panel state + live slot/backup view. */
export interface SaveManagerDebugInfo extends SaveManagerView {
  open: boolean
}

/** Panorama P1 batch1 (task-100): multi-station landmark collision view (one entry per declared ready collision). */
export interface LandmarkCollisionStationView {
  stationId: string
  loaded: boolean
  proxies: number
  error: string | null
}
export interface LandmarkCollisionView {
  loaded: boolean
  proxies: number
  error: string | null
  stations: LandmarkCollisionStationView[]
  loadedStations: number
  expectedStations: number
}

/** Panorama P1 (task-94): full debug snapshot returned by window.__openworld.tour() / tourSnapshot(). */
export interface PanoramaTourSnapshot extends TourSnapshot {
  enabled: boolean
  panoramaError: string | null
  landmark: LandmarkRuntimeView | null
  /** Landmark collision proxies (daimiao courtyard + batch1 estimated obstacles): per-station view + totals. */
  collision: LandmarkCollisionView | null
  screen: GameScreen
  player: { s: number; x: number; y: number; z: number }
  photo: { active: boolean; shots: number }
  registry: AttractionRegistryOverview | null
  /** W24 (task-142): s-window site streaming state (visual LOD0/1/HLOD + collision). */
  siteStream: SiteStreamDebugInfo | null
}

/** W25/W9: terrain corridor collision (physical roam) load state. */
export interface TerrainCollisionDebugInfo {
  ready: boolean
  docs: number
  proxies: number
  triangles: number
  bytes: number
  error: string | null
}

/** W24 (task-142): s-window site streaming state (window.__openworld.siteStream()). */
export interface SiteStreamDebugInfo {
  enabled: boolean
  currentS: number
  window: { loadWindowS: number; unloadWindowS: number; maxResident: number }
  /** Station ids the stream wants resident (loaded or loading). */
  resident: string[]
  /** Station ids whose load is still in flight. */
  loading: string[]
  /** Station ids present in the landmark runtime as ready/partial. */
  loadedVisual: string[]
  /** Station ids whose collision instance is loaded. */
  loadedCollision: string[]
  /** Last decision's desired ids (nearest-first, pinned first). */
  desired: string[]
  /** W46: stations whose LOD0 is baked into a merged cell chunk (siteStream skips their visual load). */
  mergedStations: string[]
  lastDecision: SiteStreamSummary | null
  failed: Record<string, string>
  ticks: number
  loads: number
  unloads: number
  lastActionAt: number | null
}

/** Panorama P1 tour API (window.__openworld.tour): callable snapshot + the mode/view verbs. */
export interface TourApi {
  (): PanoramaTourSnapshot | null
  list(): AttractionSummary[]
  snapshot(): PanoramaTourSnapshot | null
  enterStation(stationId: string, opts?: TourEnterOptions): Promise<PanoramaTourSnapshot>
  goTo(stationId: string, opts?: TourEnterOptions): Promise<PanoramaTourSnapshot>
  leave(): PanoramaTourSnapshot | null
  exit(): PanoramaTourSnapshot | null
  setView(viewId: string, opts?: TourSetViewOptions): PanoramaTourSnapshot | null
  nextView(): PanoramaTourSnapshot | null
  prevView(): PanoramaTourSnapshot | null
  startTour(stationId?: string): Promise<PanoramaTourSnapshot>
  setMode(mode: TourMode): PanoramaTourSnapshot | null
  overview(open?: boolean): PanoramaTourSnapshot | null
  orbitBy(yawDeg: number, pitchDeg: number): PanoramaTourSnapshot | null
  setOrbit(yawDeg: number, pitchDeg: number): PanoramaTourSnapshot | null
  photo(): boolean
  exitPhoto(): boolean
  capture(): PhotoShot | null
  landmark(): LandmarkRuntimeView | null
  collision(): LandmarkCollisionView | null
}

/** Panorama P1 avatar (task-96): load lifecycle state exposed by window.__openworld.avatar(). */
export type AvatarLoadState = 'idle' | 'loading' | 'ready' | 'error' | 'disposed'

/** Scene-level proof that the avatar is attached, enabled and inside the rendered frame. */
export interface AvatarSceneInfo {
  root: string | null
  rootEnabled: boolean
  /** Geometry meshes (getTotalVertices() > 0) parented under the avatar root. */
  geometryMeshes: number
  /** Meshes enabled through the root + own flags (isEnabled() true). */
  enabledMeshes: number
  /** Subset of enabled meshes in scene.getActiveMeshes() after the last render. */
  activeMeshes: number
  /** Skeleton joints under the avatar's meshes. */
  bones: number
  /** Projected screen-space AABB of the avatar's world bounds (render pixels) + on-screen verdict. */
  screenBox: { x0: number; y0: number; x1: number; y1: number; onScreen: boolean } | null
}

/** Panorama P1 avatar debug view (task-96): AvatarVisual snapshot + app wiring/visibility facts. */
export interface AvatarDebugInfo extends AvatarVisualSnapshot {
  loadState: AvatarLoadState
  error: string | null
  /** True when the app's visibility rule currently shows the avatar (third person; not photo/tour). */
  shouldBeVisible: boolean
  scene: AvatarSceneInfo | null
}

/** Panorama P2 (task-104): runtime override for the dynamic scenery FX pool. */
export interface SceneryFxRuntimePatch {
  enabled?: boolean
  density?: number
}

/** Panorama P2 (task-106): runtime visibility override for the Taishan backdrop + roadside vegetation. */
export interface LandscapeRuntimePatch {
  enabled?: boolean
  terrain?: boolean
  vegetation?: boolean
}

/** Panorama P2 (task-106): app-level debug view returned by window.__openworld.landscape(). */
export interface LandscapeDebugInfo {
  version: 1
  enabled: boolean
  active: boolean
  config: LandscapeConfig
  tier: LandscapeTier
  cameraClipMaxZ: number
  terrain: LandscapeBackdropSnapshot['terrain']
  haze: LandscapeBackdropSnapshot['haze'] | null
  vegetation: RoadsideVegetationSnapshot | null
  visible: { terrain: boolean; vegetation: boolean }
  buildMs: number
  error: string | null
  errors: string[]
}

export interface OpenWorldApi {
  state(): WorldState
  simulate(seconds: number, opts?: SimOptions): Promise<SimResult>
  teleportAtS(s: number, lateral?: number): WorldState
  /** Dev/e2e helper: teleport to an explicit world XZ (optionally y); yaw is kept. */
  teleportAtPoint(x: number, z: number, y?: number): WorldState
  setView(yaw: number, pitch?: number): void
  reset(): void
  perf(): PerfSummary
  quality(): QualityReport
  loadStats(): LoadStats
  errors(): string[]
  startForTest(): void
  /** B3 v2 only (dev/e2e builds): raw WorldStreamer snapshot + legacy event projection. */
  streamer(): unknown | null
  /** B3: retry a failed cell (or every failed cell) in the WorldStreamer runtime. */
  retryStreaming(cellId?: string): boolean
  /** B4 NavWorld (lazy): load all-route nav graphs + return connectivity / seam summary. */
  navSummary(): Promise<unknown>
  /** B4 NavWorld (lazy): A* between two arc-lengths on one route (default: active route). */
  navQuery(q: { routeId?: string; fromS: number; toS: number; fromLane?: number; toLane?: number }): Promise<unknown>
  /** B4 NavWorld (lazy): route-aware path query (seam bridges allow cross-route paths). */
  navAcross(q: {
    from: { routeId?: string; s?: number; nodeId?: number; lane?: number }
    to: { routeId?: string; s?: number; nodeId?: number; lane?: number }
    seams?: boolean
    seamPenaltyM?: number
  }): Promise<unknown>
  /** B5: tier/camera mode plus last solved camera pose and landing telemetry. */
  b5(): B5DebugInfo
  /** B5: switch camera mode directly (same path as the V key / cameraRig.setMode). */
  setCameraMode(mode: CameraMode): CameraMode
  toggleCameraMode(): CameraMode
  /** B5: enable/disable the five-tier model for interactive movement (same as the T key). */
  setTierMode(enabled: boolean): boolean
  /** B5: pick a base tier (enables tier mode), or null to go back to the legacy two-speed path. */
  setSpeedTier(tier: SpeedTier | null): WorldState
  /** B4 NPC runtime (task-60): current walker snapshot (null before ?npc= or npcStart()). */
  npc(): NpcDebugInfo | null
  /** B4: start an NPC walk on a real NavWorld path (route findPathBetweenS, or kind:'across' seams). */
  npcStart(options?: NpcRuntimeStartOptions): Promise<NpcDebugInfo | null>
  /** B4: deterministic debug/e2e stepping — advance the walker by N fixed ticks synchronously. */
  npcStep(ticks?: number): NpcDebugInfo | null
  /** B4: stop/resume app fixed-tick loop stepping (deterministic boundary assertions). */
  npcPause(): NpcDebugInfo | null
  npcResume(): NpcDebugInfo | null
  /** B4: clear the NPC walker and hide its marker. */
  npcStop(): NpcDebugInfo | null
  /** E NPC population (task-83): street-default roster runtime debug view (null outside street or ?npcs=0). */
  npcPopulation(): NpcPopulationDebugView | null
  /** E NPC population: toggle the whole population runtime. */
  npcPopulationSetEnabled(enabled: boolean): boolean
  /** E NPC population: override the visible cap (null restores roster.lod.maxVisible). */
  npcPopulationSetMaxVisible(maxVisible: number | null): NpcPopulationDebugView | null
  /** E NPC population: drop LOD hysteresis and re-classify the next frame from distance. */
  npcPopulationResetLod(): NpcPopulationDebugView | null
  /** C slice (task-62): gameplay prompt/dialogue/journal view + audio status. null outside street. */
  gameplay(): GameplayDebugInfo | null
  /** C slice: same path as pressing G — use the current prompt (blocked → hint, no state change). */
  gameplayInteract(): GameplayInteractOutcome | null
  /** C slice: choose a dialogue option by id (same path as clicking it). */
  gameplayChoose(choiceId: string): DialogueOpResult | null
  /** C slice: Enter — advance a choice-less dialogue node. */
  gameplayAdvance(): DialogueOpResult | null
  /** C slice: Esc — cancel dialogue without onEnd / talk objective. */
  gameplayCancel(): DialogueOpResult | null
  /** C slice (e2e helper): teleport to an interaction's authored s (uses the real guide). */
  gameplayTeleport(interactionId: string): WorldState | null
  /** C slice: force a save (pagehide / pointer-unlock also persist). */
  gameplaySave(reason?: string): boolean
  /** C extend (task-65): time/weather HUD view + runtime.setTime/setWeather sync diagnostics. */
  gameplayTimeWeather(): GameplayTimeWeatherView | null
  /** C extend: scripted clock jump (debug/e2e makes time-gated offers deterministic). */
  gameplaySetTime(input: number | GameplayTimeWeatherClockInput): GameplayTimeWeatherView | null
  /** C extend: scripted weather override; durationMinutes omitted = indefinite. */
  gameplaySetWeather(weather: string, durationMinutes?: number): GameplayTimeWeatherView | null
  /** C extend: release a forced weather override back to the autonomous schedule. */
  gameplayClearWeather(): GameplayTimeWeatherView | null
  /** C NPC schedule (task-70): current schedule view (activity / rule / transitions / byActivity). */
  gameplayNpcSchedule(): NpcScheduleView | null
 /** C weather visual (task-67): live scene sun/ambient/fog/sky/wetness snapshot (null outside street gameplay). */
 weatherVisual(): WeatherVisualSnapshot | null
  /** Panorama P2 (task-104): dynamic scenery FX snapshot (cloud sea / mist / sun shafts / birds / leaves / snow), null without timeWeather. */
  sceneryFx(): SceneryFxSnapshot | null
  /** Panorama P2: runtime FX config override (enabled / density) — rebuilds the pooled FX pool. */
  sceneryFxSet(patch: SceneryFxRuntimePatch): SceneryFxSnapshot | null
  /** Panorama P2 (task-106): 泰山大背景 + 沿途植被 snapshot (graded DEM terrain / s-zoned vegetation / haze / clip). */
  landscape(): LandscapeDebugInfo | null
  /** Panorama P2 (task-106): runtime visibility override (terrain / vegetation / both) for pixel-compare e2e. */
  landscapeSet(patch: LandscapeRuntimePatch): LandscapeDebugInfo | null
 /** C extend: all shop views + wallet balances + active shop id. */
 gameplayShops(): GameplayShopsView | null
  /** C extend: open/close a shop overlay without a gesture (debug/e2e). */
  gameplayOpenShop(shopId: string): boolean
  gameplayCloseShop(): boolean
  /** C extend: same buy/sell command path the shop buttons use (structured TradeResult). */
  gameplayTrade(action: ShopSide, shopId: string, offerId: string, qty?: number): TradeResult | null
  /** C photo (task-66): current photo view state (active, yaw/pitch/fov/zoom, position, shot meta). */
  photo(): PhotoView
  /** C photo: playing → photo (same path as the P key / HUD 拍照 button). */
  photoEnter(): boolean
  /** C photo: photo → playing (same path as Esc / P in photo mode). */
  photoExit(): boolean
  photoSetView(yaw: number, pitch: number): PhotoView | null
  photoZoom(deltaY: number): PhotoView | null
  photoDolly(forward: number, strafe?: number): PhotoView | null
  photoResetView(): PhotoView | null
  /** C photo: scene.render() + canvas.toDataURL('image/png') → PhotoShot (dataUrl included). */
  photoCapture(): PhotoShot | null
  /** C photo: trigger an <a download> for the given/last shot (real browser download). */
  photoDownload(shotId?: number): PhotoDownloadResult
  /** C settings (task-66): settings snapshot + effective runtime values (fov/sensitivity/volume/mode). */
  settings(): SettingsDebugInfo
  /** C settings: apply a partial patch (persist + runtime effects; same path as the settings panel). */
  settingsUpdate(patch: SettingsPatch): GameSettings
  settingsReset(): GameSettings
  /** C map (task-73): map panel state + active-route s progress, 26 station states, player position. */
  map(): MapDebugInfo
  /** C map: open (true) / close (false) / toggle (omitted) — same path as M, Esc and the HUD 地图 button. */
  mapToggle(force?: boolean): boolean
  /** W1 (task-112): land at a station from the route map (safe landing + tour or walk). */
  gotoStationFromMap(stationId: string): Promise<MapTravelResult>
  /** W1 debug: in-flight flag + last map travel result. */
  mapTravel(): { inFlight: boolean; last: MapTravelResult | null }
  /** W2 (task-112): off-edge guard counters + last-safe point. */
  travelGuard(): TravelGuardStatus
  /** W4 (task-113): 泰安 city street runtime snapshot (null outside full / before init). */
  cityStreet(): CityStreetSnapshot | null
  cityStreetSet(on: boolean): boolean
  cityStreetError(): string | null
  /** W18 (task-127): 关帝庙→红门 original street re-lofted onto the full mainline. */
  streetCMainline(): StreetCMainlineSnapshot | null
  streetCMainlineSet(on: boolean): boolean
  streetCMainlineError(): string | null
  /** F save manager (task-87): open state + live slots/backups/active slot. */
  saveManager(): SaveManagerDebugInfo
  /** F save manager: open (true) / close (false) / toggle (omitted) — same path as 设置→存档 / 暂停→存档管理. */
  saveManagerToggle(force?: boolean): boolean
  /** Panorama P1 (task-94): optional ?panorama=1 tour runtime — 26-station registry + daimiao landmark. */
  tour: TourApi
  enterStation(stationId: string, opts?: TourEnterOptions): Promise<PanoramaTourSnapshot>
  tourSnapshot(): PanoramaTourSnapshot | null
  tourExit(): PanoramaTourSnapshot | null
  tourSetView(viewId: string, opts?: TourSetViewOptions): PanoramaTourSnapshot | null
  tourOrbit(yawDeg: number, pitchDeg: number): PanoramaTourSnapshot | null
  tourPhoto(): boolean
  /** Panorama P1 avatar (task-96): 泰山行者 · 云阶 snapshot + scene visibility proof (null before load / after dispose). */
  avatar(): AvatarDebugInfo | null
  /** 观相 (H) + 寺庙跪拜 prompt (B) debug view. */
  avatarWorship(): { site: AvatarWorshipSite | null; view: 'full' | 'bust' | 'face' | null; gestureActive: boolean; promptVisible: boolean; promptText: string; camera: { x: number; y: number; z: number; fov: number } | null }
  avatarViewCycle(): ReturnType<OpenWorldApi['avatarWorship']>
  avatarViewSet(view: 'full' | 'bust' | 'face' | null): ReturnType<OpenWorldApi['avatarWorship']>
  avatarGesture(name: 'kneel' | 'bow'): AvatarDebugInfo | null
  /** 脚步音 (2026-12-20): animationState footstep events → procedural WebAudio SFX. */
  avatarFootsteps(): AvatarFootstepsSnapshot | null
  /** W38 (task-155): foot-ground IK diagnostics (null before avatar load / no adapter). */
  footIK(): FootIKSnapshot | null
  /** W38: toggle foot IK at runtime (e2e A/B + rollback; ?footik=0 also starts disabled). */
  footIKSetEnabled(enabled: boolean): FootIKSnapshot | null
  /** Panorama entry vista (task-110): 岱庙正阳门外 48 m start + establishing shot + full-route overview. */
  entryVista(): EntryVistaDebugInfo
  /** Entry vista: reopen the full-route overview (camera-only, same as the HUD 全景路线 button). */
  entryVistaShow(): boolean
  /** Entry vista: dismiss the establishing shot and hand the camera to the player at the gate. */
  entryVistaHandoff(): EntryVistaDebugInfo
  /** Entry vista: close the overview / establishing shot without changing the player position. */
  entryVistaClose(): EntryVistaDebugInfo
  /** W15 (task-124): 泰山序章 loading prologue snapshot (26-step 天阶 track + chapter caption). */
  prologue(): TaishanPrologueSnapshot
  /** W17 (task-126): cinematic station arrival state (map click → veil → flight → land). */
  stationArrival(): StationArrivalDebugInfo
  /** W17: skip the active arrival cinematic (same as click / Space). */
  stationArrivalSkip(): boolean
  /** W17: map-style cinematic station arrival through the real travel path (QA / enterStation). */
  enterStationCine(stationId: string): Promise<MapTravelResult>
  /** W34 (task-151): 泰山全景飞览 snapshot — gate + auto state + 26-beat plan + playback + pose. */
  overviewCine(): OverviewCineDebugInfo
  /** W34: start the south→north 26-station flyover (manual = immersive; auto = title-bar mode). */
  overviewCineStart(options?: { auto?: boolean; atMs?: number; rate?: number }): Promise<boolean>
  overviewCinePause(): boolean
  overviewCineResume(): boolean
  overviewCineTogglePause(): boolean
  overviewCineSkip(): boolean
  overviewCineExit(): boolean
  overviewCineSeek(ms: number): boolean
  overviewCineSeekStation(indexOrId: number | string): boolean
  overviewCineNextStation(): boolean
  overviewCinePrevStation(): boolean
  overviewCineSetRate(rate: number): number
  /** W34 e2e helper: clear the per-session auto-play marker (sessionStorage) and re-arm. */
  overviewCineResetAutoSession(): boolean
  /** W24 (task-142): s-window site streaming debug view (loaded/loading/desired + counts). */
  siteStream(): SiteStreamDebugInfo | null
  /** W24: outside-gate landing dataset record for a station id (null for daimiao / unknown). */
  siteArrivalLanding(stationId: string): SiteArrivalLanding | null
  /** W25/W9: terrain corridor collision (physical roam) load state. */
  terrainCollision(): TerrainCollisionDebugInfo
  /** Task-111: Taishan audio experience status (movement / soundscape / guide / bus snapshot). */
  audioExperience(): AudioExperienceStatus | null
  /** Task-111: 听山 audio guide panel debug state (open / station / playing / AI mode). */
  audioGuide(): AudioGuidePanelDebug | null
  /** Task-111: open/close/toggle the 听山 panel (same path as the fab, U and Esc). */
  audioGuideToggle(force?: boolean): boolean
  /** W35 hike-merge (#/hike): immersive legacy-Hike shell snapshot (null before init). */
  hike(): HikeDebugInfo | null
  /** W35: deep-link station jump while in #/hike (same as selecting a station in the pause menu). */
  hikeSetStop(stopId: string): boolean
  /** W37 (task-154): interior-cell portal-lease runtime snapshot (null before zone load). */
  interiors(): InteriorsSnapshot | null
  /** W37 e2e helper: teleport to an interior entry anchor (inside the room). */
  interiorTeleport(id: string): WorldState | null
  /** W42: runtime-consumer snapshot built from the loaded cell-gameplay / cell-audio / cell-hlod docs. */
  layerContent(): Record<string, unknown> | null
  /** W40 (task-157): 山事 living-world read model + incense FX + HUD + event transitions. */
  livingWorld(): LivingWorldSnapshot | null
  /** W40: toggle the living layer (incense FX + HUD) without touching timeWeather/sceneryFx. */
  livingWorldSetEnabled(enabled: boolean): boolean
}

/** W40 (task-157): 山事 living-world debug snapshot (window.__openworld.livingWorld()). */
export interface LivingWorldSnapshot {
  enabled: boolean
  view: LivingWorldView | null
  anchors: {
    loaded: boolean
    siteCount: number
    heroShotCount: number
    sha256: string | null
    worldContentHash: string | null
    error: string | null
  }
  fx: LivingTaishanFxSnapshot | null
  hud: LivingHudStateSnapshot | null
  lastEvent: { id: string; title: string; place: string; line: string; clockText: string; at: number } | null
  transitions: Array<{ kind: 'begin' | 'end'; id: string; title: string; place: string; clockText: string; at: number }>
  eventCounts: Record<string, number>
  audioCueCounts: Record<string, number> | null
  tickCount: number
  avgTickMs: number
  maxTickMs: number
  errors: string[]
}

/** Panorama entry vista (task-110): app-level debug view returned by window.__openworld.entryVista(). */
export interface EntryVistaDebugInfo {
  enabled: boolean
  phase: EntryVistaPhase
  introDone: boolean
  spawn: { x: number; y: number; z: number; yawRad: number; yawDeg: number; pitchRad: number; bearingDeg: number; wgs84: { lat: number; lon: number } }
  gate: { id: string; name: string; world: [number, number]; wgs84: { lat: number; lon: number } }
  distances: { spawnToGateCentreM: number; spawnToGateSouthFaceM: number; spawnToDaimiaoFangM: number; spawnToStationS0M: number }
  overlayVisible: boolean
  routeLine: EntryVistaRouteLineSnapshot | null
  camera: { position: [number, number, number]; target: [number, number, number]; fovDeg: number } | null
  screen: string
  player: { x: number; y: number; z: number; s: number } | null
  /** W15 (task-124): 岱庙 landmark gate — establishing shot only opens after lod0+lod1 are fully `ready`. */
  landmarkGate: EntryVistaLandmarkGateInfo
}

/** W15 (task-124): proof that the establishing shot waited for the full 岱庙 landmark. */
export interface EntryVistaLandmarkGateInfo {
  required: boolean
  ready: boolean
  status: string
  lod0: string
  lod1: string
  /** W-01: the 岱庙 collision is the only floor for the courtyard spawn — part of this gate. */
  collision: 'ready' | 'missing'
  collisionError: string | null
  loadedAt: number | null
  loadedTriangles: number
  readyAt: number | null
  openedAt: number | null
  waitedMs: number
  error: string | null
}

export interface TaishanPrologueSnapshot {
  mounted: boolean
  steps: number
  onSteps: number
  chapter: string
  narrative: string
  progress: number
}

/** W17 (task-126): cinematic arrival debug view returned by window.__openworld.stationArrival(). */
export interface StationArrivalDebugInfo extends StationArrivalCineSnapshot {
  stationId: string | null
  startedAt: number | null
  finishedAt: number | null
  elapsedMs: number | null
  flightActive: boolean
  flightFrom: { x: number; y: number; z: number } | null
  camera: { x: number; y: number; z: number; fov: number } | null
}

/** W34 (task-151): loading gate evidence for 泰山全景飞览 (ready → scene ready → HLOD assets → auto start). */
export interface OverviewCineGateInfo {
  appReadyAt: number | null
  sceneReadyAt: number | null
  assetsReadyAt: number | null
  autoArmedAt: number | null
  autoStartedAt: number | null
  /** ms from boot to the auto-play start (null until it starts). */
  autoWaitedMs: number | null
  assetsLoading: boolean
  hlod: { total: number; readyCount: number; errorCount: number; missingCount: number; triangles: number; bytes: number; loadMs: number | null }
  blockedReason: string | null
}

/** W34: per-session auto-play gate state. */
export interface OverviewCineAutoInfo {
  enabled: boolean
  played: boolean
  sessionKey: string
  reducedMotion: boolean
  queryDisabled: boolean
  reason: string
}

/** W34 (task-151): 泰山全景飞览 debug view returned by window.__openworld.overviewCine(). */
export interface OverviewCineDebugInfo {
  enabled: boolean
  screen: string
  playerS: number
  overlayVisible: boolean
  overlayMode: 'title' | 'immersive' | null
  fabVisible: boolean
  camera: { position: [number, number, number]; target: [number, number, number]; fovDeg: number } | null
  gate: OverviewCineGateInfo
  autoGate: OverviewCineAutoInfo
  plan: {
    totalMs: number
    stationCount: number
    coverageCount: number
    routeSMax: number
    stationIds: string[]
    /** W34b: close-up focus poses + straight-chord travel between them (no route-following turns). */
    transit: { mode: 'straight-chord'; chordTotalM: number; routeTotalM: number; cutM: number; liftApplied: number }
    beats: Array<{
      index: number; order: number; id: string; name: string; chapter: string; type: string
      altitudeM: number; s: number; x: number; z: number; tagline: string
      lookAt: [number, number, number]; sLook: number
      windowStartMs: number; windowEndMs: number; focusStartMs: number; focusEndMs: number; midMs: number
      focusStartS: number; focusEndS: number; travelEndS: number; travelLiftM: number
    }>
  }
  /** Station indices that were the current station at least once while the cine was active this page. */
  visited: number[]
  /** Playback snapshot fields are merged at the top level (active / paused / tMs / phase / stationIndex / pose / ...). */
  active: boolean
  paused: boolean
  tMs: number
  totalMs: number
  progress: number
  phase: 'intro' | 'focus' | 'travel' | 'outro'
  stationIndex: number
  stationId: string
  stationOrder: number
  stationName: string
  s: number
  rate: number
  auto: boolean
  source: OverviewCineSource | null
  skipped: boolean
  startedAt: number | null
  endedAt: number | null
  endReason: OverviewCineEndReason | null
  pose: OverviewCinePose | null
}

declare global {
  interface Window {
    __openworld?: OpenWorldApi
  }
}

type $ = <T extends HTMLElement>(id: string) => T
const $id = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id)
  if (!el) throw new Error('Missing UI element #' + id)
  return el as T
}

const CARDINALS = ['北', '东北', '东', '东南', '南', '西南', '西', '西北']
/** Test adapter is compiled in for dev and the explicit e2e build; a release build has no window API. */
export const HAS_E2E_ADAPTER = import.meta.env.DEV || import.meta.env.VITE_E2E === '1'

/** W17: reveal flight duration from the station arrival view to the third-person approach pose. */
const STATION_ARRIVAL_FLIGHT_MS = 1500

/** W34 (task-151): sessionStorage key — 首页「泰山全景飞览」 auto-plays once per browser session. */
export const OVERVIEW_CINE_AUTO_SESSION_KEY = 'shuyou-ts.overview-cine.auto.v1'
/** W34: let the title screen settle (and quick 启程 clicks win) before the home-screen auto-play. */
const OVERVIEW_CINE_AUTO_SETTLE_MS = 700

export class OpenWorldApp {
  private canvas = $id<HTMLCanvasElement>('view')
  private engine!: AbstractEngine
  private scene!: Scene
  private camera!: FreeCamera
  private quality!: QualityReport
  private input!: DesktopInput
  private player!: PlayerController
  private zone!: ZoneRuntime
  private clock = new FixedStepClock(5)
  private gameRoot = new GameRoot()
  private inputContexts = new InputContextStack()
  private settingsService = new SettingsService()
  private settings = this.settingsService.load()
  private saveService = new SaveService()
  private ready = false
  private bootAt = performance.now()
  private readyAt = 0
  private firstInteractiveAt: number | null = null
  private lastFrameAt = 0
  private lastHudAt = 0
  private snapshot!: PlayerSnapshot
  private lastS = 0
  private lastLateral = 0
  private fallRespawns = 0
  private errors: string[] = []
  private lastHintText = ''
  private frameTimes: number[] = []
  private renderFrames = 0
  private simTicks = 0
  private perfStart = 0
  private lastAutoYaw = 0
  private hasStarted = false
  private hudHidden = false
  private listeners: Array<() => void> = []
  private lastPointerLocked = false
  private requestedZone: 'street' | 'stairs' | 'full' = 'street'
  private worldDb!: WorldDatabase
  private routeCells: Array<{ id: string; s0: number; s1: number }> = []
  private navWorld: NavWorld | null = null
  // --- B4 NPC runtime (task-60): NpcWalker driven by the app's fixed 60 Hz tick --
  private npcRuntime: NpcRuntime | null = null
  private npcAutoStep = true
  private npcMarker: Mesh | null = null
  private readonly npcMarkerYOffsetM = 0.9
  private npcQueryParam: string | null = null
  private npcQuerySpeedMps: number | null = null
  // --- E NPC population (task-83): roster → street-visible lightweight markers ------
  private npcPopulation: NpcPopulationRuntime | null = null
  private npcPopulationQuery: string | null = null
  private npcPopulationError: string | null = null
  // --- B5 wiring (task-58): camera rig + speed-tier mode ---------------------
  private cameraRig!: CameraRig
  private cameraPose: CameraPose | null = null
  private cameraMode: CameraMode = 'first'
  /** Interactive movement default: five-tier model with base tier 'brisk' (2.2 m/s). T toggles. */
  private tierMode = true
  private landingCount = 0
  private lastLanding: LandingRecord | null = null
  /** B5 onLand event for the most recent landing (carries the true airTime before the controller resets it). */
  private lastLandingEvent: LandingEvent | null = null
  /** True while simulate() drives its own fixed ticks: the render loop must not step physics too. */
  private simulating = false
  // --- C gameplay slice (task-62): GameplayRuntime -> controller -> DOM UI + AudioDirector ---
  /** Street-only C vertical slice controller (null for stairs / full QA probes). */
  private gameplay: GameplayController | null = null
  private gameplayUi: GameplayUi | null = null
  private gameplayAudio: AudioDirector | null = null
  private gameplayInitError: string | null = null
  // --- D mainline full-route mode (task-78): opt-in via ?zone=full&mainline=1 ---
  private mainlineRequested = false
  private gameplayMode: 'cslice' | 'dmain' | null = null
  /** W37 content-interiors: current interior inside id + the interaction ids visible while inside. */
  private interiorInsideId: string | null = null
  private interiorInsideInteractionIds = new Set<string>()
  // --- C weather visual (task-67): timeWeather view -> lights/fog/sky/wetness ---
  private weatherVisual: WeatherVisual | null = null
  // --- Night/moonlight feedback (2026-12-20): 时间/天气 toggles applied at runtime ---
  /** True when weatherEnabled=false pinned the weather to clear through the scripted override. */
  private weatherSettingForcedClear = false
  /** True after timeCycleEnabled=false pinned the clock to TIME_CYCLE_PIN_HOUR and paused ticking. */
  private timeCyclePinned = false
  // --- Panorama P2 (task-104): dynamic scenery FX (timeWeather view + altitude driven) ---
  private sceneryFx: SceneryFx | null = null
  private sceneryFxConfig: SceneryFxConfig = { enabled: false, quality: 'standard', density: 1, rendererTier: 'standard', source: 'default' }
  private readonly sceneryFxAxis = new Vector3(0, 0, 1)
  private readonly sceneryFxForward = new Vector3(0, 0, 1)
  // --- W40 (task-157): 山事 living-taishan (pure calendar + incense FX + HUD + event cues) ---
  private livingView: LivingWorldView | null = null
  private livingFx: LivingTaishanFx | null = null
  private livingHud: LivingHud | null = null
  private livingAnchors: LivingTaishanAnchors | null = null
  private livingInitError: string | null = null
  private livingInitStarted = false
  private livingEnabled = true
  private livingSeen = false
  private livingTransitions: LivingWorldSnapshot['transitions'] = []
  private livingLastEvent: LivingWorldSnapshot['lastEvent'] = null
  private livingEventCounts: Record<string, number> = {}
  private livingTickCount = 0
  private livingTickMsTotal = 0
  private livingTickMsMax = 0
  private livingHudAt = 0
  private livingErrors: string[] = []
  // --- Panorama P2 (task-106): 泰山大背景 (graded DEM + satellite) + s-zoned roadside vegetation ----
  private landscape: LandscapeBackdrop | null = null
  private roadside: RoadsideVegetation | null = null
  private landscapeConfig: LandscapeConfig = { enabled: false, tier: 'standard', density: 1, terrain: true, vegetation: true, farClipM: LANDSCAPE_FAR_CLIP_M, source: 'default' }
  private landscapeTerrainVisible = true
  private landscapeVegetationVisible = true
  private landscapeError: string | null = null
  private landscapeBuildMs = 0
  private landscapeInitStarted = false
  // --- C photo / settings / pause (task-66) ---------------------------------
  private photoController = new PhotoController()
  private photoUi: PhotoModeUi | null = null
  private settingsPanel: SettingsPanel | null = null
  private pauseMenu: PauseMenu | null = null
  private mapPanel: MapPanel | null = null
  // --- W1/W2 (task-112): map → station travel + off-edge guard -----------------
  private mapTravelInFlight = false
  private lastMapTravel: MapTravelResult | null = null
  private travelGuard: TravelGuard | null = null
  private guardEnabled = false
  // --- W4 (task-113): 泰安街区 (full route s 292–650) ----------------------------
  private cityStreet: CityStreetRuntime | null = null
  private cityStreetError: string | null = null
  // --- W18 (task-127): 关帝庙→红门 original shop street on full s≈1677.7–1891.6 ------
  private streetC: StreetCMainlineRuntime | null = null
  private streetCError: string | null = null
  /** One AudioBus for every zone: settings panel volume works even where AudioDirector is off. */
  private audioBus: AudioBus | null = null
  /** Task-111: six-movement score + ambience + guide narration runtime (shares audioBus). */
  private audioExperience: AudioExperience | null = null
  private audioGuidePanel: AudioGuidePanel | null = null
  // --- W42: runtime consumer for the loaded W39 cell layer documents ------------------------
  private layerContent: LayerContentConsumer = new LayerContentConsumer()
  private unsubLayerEvents: (() => void) | null = null
  /** True when route.streaming.requiredLayers includes gameplay (six-layer gate triad). */
  private layerPromptGating = false
  /** Cells whose loaded HLOD massing is currently shown as the visual fallback (W42). */
  private layerHlodShown = new Set<string>()
  // --- F save manager UI (task-87) ------------------------------------------
  private saveManager: SaveManager | null = null
  private saveManagerReturnTo: 'settings' | 'pause' | null = null
  private saveReloadTimer: number | null = null
  /** True while a slot switch/delete/restore/import reload is pending: pagehide must not save stale live state into the newly active slot. */
  private suppressPagehideSave = false
  /** Slot used by persistProgress()/loadActiveSave(); defaults to 'auto' (legacy key shuyou-ts.save.v1). */
  private activeSlotId: string = AUTO_SLOT_ID
  // --- CUI core/UI fixes (task-139) ------------------------------------------
  /** CUI-04: cumulative playtime = last saved base + this page session's elapsed seconds. */
  private playtimeBaseSec = 0
  private playtimeSessionStartedAt = 0
  private playtimeSessionReady = false
  /** CUI-06: one-time title note when a save's worldVersion no longer matches the loaded world. */
  private worldVersionNotice: string | null = null
  /** CUI-05: last persistProgress() failure detail (null after a successful write). */
  private lastSaveError: string | null = null
  // --- Panorama P1 (task-94): optional ?panorama=1 runtime ---------------------
  private panoramaRequested = false
  /** W46 preview: ?merged=1 → loads world.v2.merged.json / world.v3.merged.json (default world untouched). */
  private mergedWorldRequested = false
  private attractionRegistry: AttractionRegistry | null = null
  private tour: TourDirector | null = null
  private tourOverlay: TourOverlay | null = null
  private landmarkRuntime: LandmarkRuntime | null = null
  private panoramaError: string | null = null
  private panoramaPreloaded = false
  // 岱庙 courtyard collision proxy (task-94 follow-up) + mainline site enablement.
  private siteRuntimeRequested = false
  /** P1 batch1: one static collision instance per attraction whose collision.state === 'ready' (keyed by stationId). */
  private landmarkCollisions = new Map<string, CollisionCellInstance>()
  private landmarkCollisionErrors = new Map<string, string>()
  // --- W24 (task-142): s-window site streaming (visual LOD0/LOD1/HLOD + collision) -------------
  /** Extra ids pinned beyond the active tour station (in-flight enterStation). */
  private siteStreamPins = new Set<string>()
  /** Station ids the stream keeps resident (requested; loaded or loading). */
  private siteStreamResident = new Set<string>()
  /** W46: stations whose landmark LOD0 is baked into a merged static cell chunk (siteStream skips their visual load). */
  private mergedStations = new Set<string>()
  private siteStreamLoading = new Map<string, Promise<void>>()
  private siteStreamCollisionLoading = new Map<string, Promise<CollisionCellInstance | null>>()
  private siteStreamFailed = new Map<string, string>()
  private siteStreamDecision: SiteStreamDecision | null = null
  private siteStreamTicks = 0
  private siteStreamLoads = 0
  private siteStreamUnloads = 0
  private siteStreamLastActionAt: number | null = null
  private siteStreamLastTickAt = 0
  // --- W25/W9 terrain corridor collision (physical roam) ----------------------------------------
  private terrainCollisions: CollisionCellInstance[] = []
  private terrainCollisionInfo: TerrainCollisionDebugInfo = { ready: false, docs: 0, proxies: 0, triangles: 0, bytes: 0, error: null }
  // --- W11/W24 legacy pine mask (high-poly ancient pines replace legacy card meshes) ------------
  private legacyPineMaskSig = ''
  /** Escape from a guided/orbit tour also drops pointer lock; don't let that loss open the pause menu. */
  private suppressPointerPauseUntil = 0
  // --- Panorama P1 avatar (task-96): 泰山行者 · 云阶 on the player capsule -------------
  private avatarVisual: AvatarVisual | null = null
  /** W38 (task-155) HOTFIX: foot IK is OPT-IN (?footik=1) until the stance regression is fixed. */
  private footIKEnabled = false
  private avatarLoadState: AvatarLoadState = 'idle'
  private avatarError: string | null = null
  /** Last visibility pushed to the rig (dedupes per-frame setEnabled calls on the 80-bone subtree). */
  private avatarVisibleApplied: boolean | null = null
  /** Incremented by dispose() so a late load resolves to a disposed avatar instead of attaching. */
  private avatarLoadSeq = 0
  /** 观相镜头 (H): null=off / full 全身 / bust 半身 / face 脸部特写 — framed from the avatar pose. */
  private avatarView: 'full' | 'bust' | 'face' | null = null
  /** 当前可跪拜的寺庙站点 (nearestWorshipSite(lastS, 8)); null = 不显示 B 提示. */
  private avatarWorshipSite: AvatarWorshipSite | null = null
  private avatarWorshipEl: HTMLElement | null = null
  /** 脚步音 (2026-12-20): walk/jog/run/sprint intensity × stone/stairs/earth material, from animationState footstep events. */
  private avatarFootsteps: AvatarFootsteps | null = null
  // --- Panorama entry vista (task-110): full route starts outside 正阳门 -------------------
  private entryVistaEnabled = false
  private entryVistaPhase: EntryVistaPhase = 'off'
  private entryVistaStartedAt = 0
  private entryVistaOverlay: EntryVistaOverlay | null = null
  private entryVistaRouteLine: EntryVistaRouteLine | null = null
  private entryVistaIntroDone = false
  /** Pose the handoff fly-down starts from (captured when the establishing shot is dismissed). */
  private entryVistaHandoffFrom: { position: [number, number, number]; lookAt: [number, number, number]; fovRad: number } | null = null
  // --- W15 (task-124): establishing-shot landmark gate — 岱庙 LOD0+LOD1 must be fully loaded ---
  private entryVistaLandmarkGateReady = false
  private entryVistaLandmarkReadyAt: number | null = null
  private entryVistaLandmarkGateWaitMs = 0
  private entryVistaOpenedAt: number | null = null
  private panoramaPreloadPromise: Promise<void> | null = null
  // --- W17 (task-126): cinematic station arrival (map → station) ---
  private stationArrivalCine: StationArrivalCine | null = null
  private stationArrivalSeq = 0
  private stationArrivalSkipped = false
  private stationArrivalPhase: 'idle' | 'veil' | 'reveal' | 'out' = 'idle'
  private stationArrivalStationId: string | null = null
  private stationArrivalStartedAt: number | null = null
  private stationArrivalFinishedAt: number | null = null
  private stationArrivalSkippedAt: number | null = null
  private stationArrivalFlight: { from: TourCameraPose; to: TourCameraPose; startedAt: number; ms: number } | null = null

  // --- W34 (task-151): 泰山全景飞览 — 26-station south→north, low→high flyover -----------
  private overviewCinePlan: OverviewCinePlan = MOUNTAIN_OVERVIEW_CINE
  private overviewCinePlayback: MountainOverviewCinePlayback | null = null
  private overviewCineOverlay: MountainOverviewOverlay | null = null
  private overviewCineHlods: MountainOverviewHlods | null = null
  private overviewCineActive = false
  private overviewCineHlodsLoading: Promise<void> | null = null
  private overviewCineHlodsReady = false
  private overviewCineAutoPending = false
  private overviewCineAutoSeq = 0
  private overviewCineAutoArmedAt: number | null = null
  private overviewCineSceneReadyAt: number | null = null
  private overviewCineAssetsReadyAt: number | null = null
  private overviewCineAutoStartedAt: number | null = null
  private overviewCineAutoReason = 'idle'
  private overviewCineVisited = new Set<number>()
  private overviewCineHlodsSig = ''
  /** W34: low-passed look yaw/pitch so route switchbacks don't snap the camera direction. */
  private overviewCineLookYaw: number | null = null
  private overviewCineLookPitch: number | null = null
  /** W35 anchor: true while the #/hike route is active (hike-merge owns the value); suppresses auto-play. */
  private hikeActive = false
  // --- W35 (task-152) hike-merge (#/hike hash shell) ---------------------------
  private hikeMode: HikeModeController | null = null
  private hikeRouter: HikeHashRouter | null = null
  private hikeLastRoute: HikeHashRoute | null = null
  private hikeStopSeq = 0

  private get started(): boolean { return this.gameRoot.state === 'playing' }

  async init(): Promise<void> {
    this.gameRoot.transition('loading')
    // W15 (task-124): build the 泰山序章 loading prologue (layered Taishan ridges, 天阶 track).
    mountTaishanPrologue()
    // F save UI (task-87): restore the active slot once the store is ready (default 'auto').
    this.activeSlotId = readActiveSlotId(getDefaultSyncStorage(), this.saveService.listSlots().map((slot) => slot.slotId))
    this.initPlaytimeSession()
    window.addEventListener('error', (ev) => {
      this.errors.push('window.error: ' + (ev.message || 'unknown'))
    })
    window.addEventListener('unhandledrejection', (ev) => {
      this.errors.push('unhandledrejection: ' + String(ev.reason))
    })
    const query = new URLSearchParams(location.search)
    // W35 hike-merge: #/hike is a hash route on this same app instance (no second world/save/settings).
    this.hikeActive = isHikeHash(location.hash)
    const panoramaParam = (query.get('panorama') ?? '').trim().toLowerCase()
    this.panoramaRequested = panoramaParam === '1' || panoramaParam === 'true' || panoramaParam === 'on' || panoramaParam === 'yes'
    // W46 preview entry: ?merged=1 selects the merged-world manifests (default world stays world.v2.json).
    const mergedParam = (query.get('merged') ?? '').trim().toLowerCase()
    this.mergedWorldRequested = mergedParam === '1' || mergedParam === 'true' || mergedParam === 'on' || mergedParam === 'yes'
    const zoneParam = query.get('zone')
    // W6 (task-112): the default entry is the single full/mainline 一日登顶 route (岱庙→日观峰).
    // Internal/QA deep links (?zone=street|stairs|full, ?panorama=1) keep their old behaviour and
    // are deliberately not linked from the user-facing UI.
    const hasZoneParam = zoneParam === 'street' || zoneParam === 'stairs' || zoneParam === 'full'
    this.requestedZone = hasZoneParam ? (zoneParam as 'street' | 'stairs' | 'full') : 'full'
    // D mainline (task-78): full-route mainline gameplay. Default (no zone param) = mainline;
    // explicit ?zone=full without mainline stays the internal QA probe; ?panorama=1 keeps P1.
    const mainlineParam = (query.get('mainline') ?? '').toLowerCase()
    const gameplayParam = (query.get('gameplay') ?? '').toLowerCase()
    const mainlineParamOn = mainlineParam === '1' || mainlineParam === 'true' || mainlineParam === 'dmain' || gameplayParam === 'dmain'
    this.mainlineRequested = this.requestedZone === 'full' && (mainlineParamOn || (!hasZoneParam && !this.panoramaRequested))
    // W38 (task-155) HOTFIX: foot-ground IK is OPT-IN (?footik=1) until the stance regression passes.
    // Default OFF = pre-W38 animation-only path (user standing pose unchanged).
    const footIKParam = (query.get('footik') ?? '').trim().toLowerCase()
    this.footIKEnabled = footIKParam === '1' || footIKParam === 'true' || footIKParam === 'on'
    // 岱庙 site runtime (task-94 follow-up): the user-facing 一日登顶 mainline gets the same
    // daimiao landmark + courtyard collision + tour overlay as ?panorama=1 (no extra flag needed).
    // W-02: EVERY full-route entry also needs it — the full-route spawn sits in the courtyard
    // cut where full-000 has no route collision, so the daimiao landmark collision is the only
    // floor (bare ?zone=full / ?zone=full&vista=0 used to spawn with nothing under the capsule).
    this.siteRuntimeRequested = this.panoramaRequested || this.mainlineRequested || this.requestedZone === 'full'
    // B4 NPC runtime opt-in: ?npc=street|stairs|full|1 (active zone) starts a real
    // NavWorld-path walk after boot; ?npcSpeed=<m/s> overrides the 2.0 m/s default.
    const npcParam = query.get('npc')
    if (npcParam) this.npcQueryParam = npcParam
    const npcSpeed = Number(query.get('npcSpeed') ?? NaN)
    if (Number.isFinite(npcSpeed) && npcSpeed > 0) this.npcQuerySpeedMps = npcSpeed
    // E NPC population (task-83): ?npcs=0|off disables; ?npcs=<n> caps visible; default on (street).
    const npcPopulationParam = query.get('npcs')
    if (npcPopulationParam !== null) this.npcPopulationQuery = npcPopulationParam.trim().toLowerCase()
    this.setLoad('开卷 · 铺陈山色…', 0)
    try {
      const qualityRequest = new URLSearchParams(location.search).has('quality') ? readQualityRequest() : this.settings.quality
      const made = await createRenderer(this.canvas, qualityRequest, this.settings.renderScale)
      this.engine = made.engine
      this.scene = made.scene
      this.quality = made.quality
      this.populateQualityUI()

      this.setLoad('立石 · 安放山基…', 0.05)
      const hp = await HavokPhysics()
      const plugin = new HavokPlugin(true, hp)
      this.scene.enablePhysics(new Vector3(0, -9.81, 0), plugin)
      plugin.setTimeStep(FIXED_DT)

      this.setLoad('展卷 · 铺开御道…', 0.1)
      // B3 M4: canonical world.v2.json carries route.streaming; every route (street / stairs /
      // full) goes through the WorldStreamer route runtime. The legacy streetWorld/stairsWorld
      // loaders are no longer imported by the app.
      this.worldDb = await loadWorldDatabase('./data/world.v2.json')
      const route = this.worldDb.route(this.requestedZone)
      this.routeCells = (route.cells ?? []).map((c) => ({ id: c.id, s0: c.s[0], s1: c.s[1] }))
      // W42: the loaded cell-gameplay / cell-audio / cell-hlod documents are consumed through
      // WorldStreamer layer.ready/dispose events (normal streaming flow, not a debug hook):
      //   gameplay → prompt authority (layerPromptVisible), audio → AudioExperience layerPlan,
      //   hlod → visual fallback for cells whose visual layer is not loaded (tickLayerContent).
      this.layerContent = new LayerContentConsumer()
      this.layerContent.setRoute(route.id)
      this.layerPromptGating = Array.isArray(route.streaming?.requiredLayers) && route.streaming.requiredLayers.includes('gameplay')
      this.layerHlodShown.clear()
      this.unsubLayerEvents?.()
      this.unsubLayerEvents = onW39LayerEvent((ev) => {
        try {
          if (ev.type === 'layer.ready') {
            if (ev.layer === 'gameplay' && ev.doc) this.layerContent.ingestGameplay(ev.cellId, ev.doc)
            else if (ev.layer === 'audio' && ev.doc) this.layerContent.ingestAudio(ev.cellId, ev.doc)
            else if (ev.layer === 'hlod' && ev.info) this.layerContent.ingestHlod(ev.cellId, ev.info as { triangles: number })
          } else {
            this.layerContent.drop(ev.cellId, ev.layer)
          }
        } catch (error) { this.errors.push('layer-consumer: ' + (error instanceof Error ? error.message : String(error))) }
      })
      const onProgress = (p: { phase: string; loaded?: number; total?: number }) => {
        const phase = this.loadPhaseText(p.phase)
        if (p.total && p.total > 0) {
          const loaded = p.loaded ?? 0
          this.setLoad(phase, 0.1 + 0.78 * Math.min(1, loaded / p.total), `${formatMB(loaded)} / ${formatMB(p.total)}`)
        } else {
          this.setLoad(phase, 0.1)
        }
      }
      const { loadStreamerZone } = await import('./routeRuntime')
      this.zone = await loadStreamerZone(this.scene, onProgress, route, this.worldDb, {
        onInteriorChange: (event: InteriorChangeEvent) => this.onInteriorChange(event),
      })
      this.setLoad('整装 · 拾级待发…', 0.95)
      this.applyZoneCopy()
      if (this.mergedWorldRequested) {
        const mergedChip = document.getElementById('start-zone-chip')
        if (mergedChip) mergedChip.textContent = (mergedChip.textContent || '') + ' · 融合世界预览'
        document.title = '数游泰山 · 融合世界预览'
      }

      this.camera = new FreeCamera('first-person-camera', new Vector3(0, 0, 0), this.scene)
      this.camera.fov = this.settings.fov
      this.camera.minZ = 0.06
      this.camera.maxZ = this.settings.viewDistanceM
      this.camera.inertia = 0

      // B5: URL options mirror the in-game toggles (?tier=legacy | walk|brisk|jog|run|sprint;
      // ?camera=third). Defaults: five-tier interactive movement at brisk + first-person rig.
      const tierParam = query.get('tier')
      const wantedTier = tierParam ? SPEED_TIER_ORDER.find((t) => t === tierParam) ?? null : null
      if (tierParam === 'legacy') this.tierMode = false
      // C settings (task-66): persisted default view mode applies when there is no ?camera override.
      if (query.get('camera') === 'third' || (!query.has('camera') && this.settings.viewMode === 'third')) this.cameraMode = 'third'
      this.cameraRig = createHavokCameraRig(this.scene, { mode: this.cameraMode })
      // Panorama entry vista (task-110): the full route's initial spawn is 岱庙正阳门外 48 m
      // (岱庙坊前 on the temple axis, facing north at the gate), not the old in-courtyard s=0.5.
      // The station arc-length axis is unchanged: guide.nearest(spawn) is still s=0.
      this.entryVistaEnabled = !this.hikeActive && entryVistaEnabledFor(this.zone.id, location.search)

      this.input = new DesktopInput(this.canvas)
      this.input.sensitivity = 0.0022 * this.settings.sensitivity
      this.input.invertY = this.settings.invertY
      this.input.yaw = this.entryVistaEnabled ? ENTRY_VISTA.spawn.yawRad : this.zone.spawnYaw
      this.input.pitch = this.entryVistaEnabled ? ENTRY_VISTA.spawn.pitchRad : -0.02
      this.input.onKey = (code) => this.onKey(code)
      // C keybinds (task-73): physical key → canonical action code via settings.keybinds (rebindable).
      this.input.resolveKeyCode = (code) => resolveKeybindCode(this.settings.keybinds, code)
      // C photo (task-66): canvas clicks may only lock the pointer while Playing.
      this.input.canRequestPointerLock = () => this.gameRoot.state === 'playing'
      if (wantedTier) { this.tierMode = true; this.input.setBaseTier(wantedTier) }
      // C settings (task-66): one AudioBus for the app so volume settings work in every zone
      // (AudioDirector reuses it for the street gameplay slice).
      this.audioBus = new AudioBus()
      this.applyAudioVolume()
      // Task-111: score + soundscape + guide runtime on the same AudioBus (idle until start()).
      try { this.audioExperience = new AudioExperience({ bus: this.audioBus }) } catch (error) { this.errors.push('audio-experience: ' + (error instanceof Error ? error.message : String(error))) }
      const initialSpawn = this.entryVistaEnabled
        ? new Vector3(ENTRY_VISTA.spawn.x, ENTRY_VISTA.spawn.y, ENTRY_VISTA.spawn.z)
        : this.zone.spawn
      this.player = new PlayerController(this.scene, initialSpawn, {
        onLand: (event) => { this.lastLandingEvent = event },
      })
      // B2: consumer membership (CONTACT.player) + collide mask (RAY_MASK) on the player shape.
      // The character controller's internal shape queries ignore filter masks (F-06); water/trigger
      // proxies are made isTrigger=true by the collision loader so they never block this capsule.
      applyConsumerFilter(this.player.controller.shape, 'player')
      for (let i = 0; i < 8; i++) this.player.step({ ...IDLE_INTENT, yaw: this.input.yaw })
      this.snapshot = this.player.snapshot(this.input.yaw, this.input.pitch)
      this.lastS = this.zone.guide.nearest(this.snapshot.x, this.snapshot.z).s
      this.lastLateral = 0
      // W2 (task-112): last-safe / edge-guard state machine. Enabled for the full route only
      // (the street/stairs regression zones keep their legacy behaviour); ?guard=0 opts out.
      // W25/W9: physical-roam mode — no proactive route-edge block; real terrain + landmark collision
      // do the blocking (TravelGuard.observe last-safe fallback stays as the extreme fallback).
      this.travelGuard = new TravelGuard({ physicalRoam: true })
      this.guardEnabled = this.requestedZone === 'full' && query.get('guard') !== '0'
      this.travelGuard.recordSafe({ ...this.snapshot, s: this.lastS, lateral: this.lastLateral })
      this.setCameraFromState()

      // C slice (task-62): load the gameplay state + mount prompt/dialogue/quest UI + audio
      // director. Street only: the design-level content is bound to street's s axis.
      this.initGameplay()
      // E NPC population (task-83): street-default roster → schedule-driven visible markers.
      this.initNpcPopulation()
      // C photo / settings / pause UI (task-66): mounted before the first HUD render.
      this.initPhotoSettingsUi()
      // Task-111: 听山 audio guide panel (fab + KeyU; narration / subtitles / AI guide).
      this.initAudioGuide()
      // F save manager (task-87): settings / pause → 存档管理 overlay.
      this.initSaveUi()
      // C route map (task-73): full-route 26-station panel + HUD/title entries.
      this.initMapUi()
      // Panorama P1 (task-94): world.v3 attraction registry + TourDirector + tour overlay.
      // Enabled by ?panorama=1 and by the 一日登顶 mainline (daimiao site + courtyard collision).
      if (this.siteRuntimeRequested) await this.initPanorama()

      // Panorama P1 avatar (task-96): 泰山行者 · 云阶 loads before `ready`, so a third-person
      // boot/title screen already shows the character. A failure is isolated from walking.
      await this.initAvatar()

      // Panorama P2 (task-106): 泰山大背景 (graded DEM + satellite) + s-zoned roadside vegetation.
      // Default ON for the full route only; isolated so a failure never blocks walking.
      await this.initLandscape()
      // W4 (task-113): 泰安街区 along the full route (s 292–650); isolated failure never blocks boot.
      await this.initCityStreet()
      // W18 (task-127): original 关帝庙→红门 street rebuilt onto full-profile (s≈1677.7–1891.6).
      await this.initStreetCMainline()
      // W40 (task-157): 山事 living world — anchors + incense FX + HUD (pure view is always available).
      await this.initLivingTaishan()
      // Panorama entry vista (task-110): establishing-shot overlay + 3D route line (full route only).
      this.initEntryVista()
      // W34 (task-151): 泰山全景飞览 — playback model + overlay + permanent 泰山全景飞览 button + 26-station HLOD layer.
      this.initOverviewCine()
      // W15 (task-124): establishing-shot gate — wait for the full 岱庙 landmark (LOD0+LOD1 ready)
      // while the 泰山序章 prologue is still on screen; only then become ready / show the title.
      if (this.siteRuntimeRequested && this.entryVistaEnabled) await this.awaitEntryVistaLandmarkGate()
      // W-01: the daimiao collision is the only floor for the courtyard spawn (s < 284): a failed
      // landmark-collision load is a FATAL boot error (never "ready" above a bottomless spawn).
      this.assertCourtyardGround()

      this.readyAt = performance.now()
      if (this.siteRuntimeRequested) void this.preloadPanoramaLandmark()
      this.ready = true
      this.gameRoot.transition('title')
      this.perfStart = performance.now()
      this.lastFrameAt = performance.now()
      // Warm the next stream cell only after the player can enter; never gate
      // first interactive time on the next cell's download.
      this.zone.tickStreaming?.(this.lastS, this.player?.feet)
      this.installEvents()
      if (HAS_E2E_ADAPTER) this.installApi()
      // Query-enabled NPC starts after the app is ready/API-visible, so e2e can watch the
      // real fixed-tick loop advance it (NavWorld loads lazily, never blocking boot).
      if (this.npcQueryParam) void this.startNpcFromQuery(this.npcQueryParam)

      this.setLoad('山门已启', 1)
      this.showStart()
      this.updateQualityLinks()
      this.renderHud()
      // W35 hike-merge: mount the #/hike shell + hash router once the app is ready (hashchange-safe).
      this.initHikeMode()
      this.engine.runRenderLoop(() => this.frame())
      // W34: 首页 泰山全景飞览 auto-play is gated on `ready` + scene-ready (then HLOD assets) — never before.
      this.scene.executeWhenReady(() => {
        this.hideLoading()
        this.onOverviewCineSceneReady()
      })
      // Some engines finish their first compile asynchronously after the first frame.
      requestAnimationFrame(() => {
        this.scene.executeWhenReady(() => {
          if (this.ready) this.hideLoading()
          this.onOverviewCineSceneReady()
        })
      })
    } catch (error) {
      this.errors.push(error instanceof Error ? (error.stack || error.message) : String(error))
      this.showFatal(error instanceof Error ? error.message : String(error))
      throw error
    }
  }

  private populateQualityUI(): void {
    const q = this.quality
    // W14: 画境 language only — no DPR/GPU/backend jargon on the title screen (details live in 山行设置).
    const tierLabel = q.backend === 'webgpu' ? '极致画境' : q.tier === 'high' ? '丰润画境' : '标准画境'
    $id('quality-line').textContent = tierLabel
    $id('backend-badge').textContent = q.backend === 'webgpu' ? '极致画境' : '标准画境'
    $id('backend-badge').dataset.backend = q.backend
    $id('quality-note').textContent = q.reason ? '已为你调低画境 · 可在「山行设置」中细调' : '画境随此机性能自动调配 · 可在「山行设置」中细调'
  }

  private updateQualityLinks(): void {
    const quality = new URLSearchParams(location.search).get('quality')
    const qs = quality ? `&quality=${encodeURIComponent(quality)}` : ''
    const panoAmp = this.panoramaRequested ? '&panorama=1' : ''
    const mergedAmp = this.mergedWorldRequested ? '&merged=1' : ''
    // W46 preview link on the start screen: default ↔ merged world (default world untouched).
    const previewLink = document.getElementById('merged-preview-link') as HTMLAnchorElement | null
    if (previewLink) {
      const q2 = quality ? `quality=${encodeURIComponent(quality)}&` : ''
      if (this.mergedWorldRequested) {
        previewLink.href = `?${q2}`
        previewLink.textContent = '返回默认世界'
        previewLink.title = '回到默认静态世界（world.v2.json / world.v3.json）'
      } else {
        previewLink.href = `?merged=1${qs}`
        previewLink.textContent = '融合世界预览'
        previewLink.title = 'W46 大静态融合世界预览（全 66 cell merged chunk）'
      }
    }
    for (const id of ['street', 'stairs'] as const) {
      const link = document.getElementById('zone-link-' + id) as HTMLAnchorElement | null
      if (link) {
        link.href = `?zone=${id}${qs}${panoAmp}${mergedAmp}`
        link.classList.toggle('is-active', id === this.zone.id)
      }
    }
    // D mainline (task-78): optional full-route mainline entry; injected from code so main.ts stays untouched.
    const zoneSwitch = document.querySelector('.zone-switch')
    if (zoneSwitch) {
      let mainlineLink = document.getElementById('zone-link-mainline') as HTMLAnchorElement | null
      if (!mainlineLink) {
        mainlineLink = document.createElement('a')
        mainlineLink.id = 'zone-link-mainline'
        mainlineLink.textContent = '一日登顶'
        zoneSwitch.appendChild(mainlineLink)
      }
      mainlineLink.href = `?zone=full&mainline=1${qs}${panoAmp}${mergedAmp}`
      mainlineLink.classList.toggle('is-active', this.zone.id === 'full' && this.mainlineRequested)
      // Panorama P1 (task-94): opt-in entry next to the other route links.
      let panoLink = document.getElementById('zone-link-panorama') as HTMLAnchorElement | null
      if (!panoLink) {
        panoLink = document.createElement('a')
        panoLink.id = 'zone-link-panorama'
        panoLink.textContent = '岱庙全景'
        zoneSwitch.appendChild(panoLink)
      }
      panoLink.href = `?panorama=1${qs}${mergedAmp}`
      panoLink.classList.toggle('is-active', this.panoramaRequested)
    }
    const link = document.getElementById('quality-switch') as HTMLAnchorElement | null
    if (!link) return
    const zoneQ = `zone=${this.zone.id}&`
    const mainlineQ = this.mainlineRequested ? 'mainline=1&' : ''
    const panoQ = this.panoramaRequested ? 'panorama=1&' : ''
    const mergedQ = this.mergedWorldRequested ? 'merged=1&' : ''
    if (this.quality.backend === 'webgpu') {
      link.href = `?${zoneQ}${mainlineQ}${panoQ}${mergedQ}quality=standard`
      link.textContent = '改用标准画境（更省资源）'
    } else if (this.quality.tier === 'standard') {
      link.href = `?${zoneQ}${mainlineQ}${panoQ}${mergedQ}quality=high`
      link.textContent = '启用极致画境'
    } else {
      link.href = `?${zoneQ}${mainlineQ}${panoQ}${mergedQ}quality=high`
      link.textContent = '再次尝试极致画境'
    }
  }

  private installEvents(): void {
    this.installB5DebugUi()
    this.gameRoot.onScreenChange(({ to }) => this.syncInputContext(to))
    this.gameRoot.onScreenChange(({ to }) => this.onGameplayScreenChange(to))
    this.gameRoot.onScreenChange(({ to }) => this.onOverlayScreenChange(to))
    this.syncInputContext(this.gameRoot.state)
    window.addEventListener('pagehide', () => { if (!this.suppressPagehideSave) this.persistProgress('pagehide') })
    const resize = () => this.engine.resize()
    window.addEventListener('resize', resize)
    this.listeners.push(() => window.removeEventListener('resize', resize))

    const start = $id<HTMLButtonElement>('start-btn')
    start.addEventListener('click', () => void this.begin())
    const fs = $id<HTMLButtonElement>('fullscreen-btn')
    fs.addEventListener('click', () => void this.toggleFullscreen())
    const reset = $id<HTMLButtonElement>('reset-btn')
    reset.addEventListener('click', () => this.resetPlayer())
    const resume = $id('resume-tip')
    resume.addEventListener('click', () => void this.canvas.requestPointerLock?.())
    this.listeners.push(() => {
      // button listeners are attached to persistent DOM children; they die with the page.
    })

    const lock = () => {
      const locked = document.pointerLockElement === this.canvas
      if (locked) {
        if (this.firstInteractiveAt == null) this.firstInteractiveAt = performance.now()
        this.lastPointerLocked = true
        if (this.gameRoot.state === 'paused') this.gameRoot.transition('playing')
      } else {
        this.lastPointerLocked = false
        this.input?.releaseKeys?.()
        // Panorama P1: opening the overview releases pointer lock on purpose; a guided/orbit
        // tour also keeps screen=playing without pointer lock. Do not auto-pause for those.
        const tourActive = !!this.tour && (this.tour.mode === 'overview' || this.tour.cameraOwned)
        const vistaActive = this.entryVistaOwns()
        const cineActive = this.overviewCineActive
        const justLeftTour = performance.now() < this.suppressPointerPauseUntil
        if (this.gameRoot.state === 'playing' && this.hasStarted && !tourActive && !vistaActive && !cineActive && !justLeftTour && !this.gameplayUi?.isJournalOpen() && !this.gameplayUi?.isShopOpen() && !this.settingsPanel?.isOpen() && !this.mapPanel?.isOpen() && !this.audioGuidePanel?.isOpen()) {
          this.gameRoot.transition('paused')
          this.setPauseSaveNote(this.persistProgress('pointer-unlock'))
        }
      }
      document.body.classList.toggle('is-locked', locked)
      this.updateResumeTip()
      this.renderHud()
    }
    document.addEventListener('pointerlockchange', lock)
    document.addEventListener('fullscreenchange', () => this.updateFullscreenButton())
    this.listeners.push(() => document.removeEventListener('pointerlockchange', lock))

    const context = (e: Event) => e.preventDefault()
    this.canvas.addEventListener('contextmenu', context)

    // C photo (task-66): drag-look + wheel zoom on the canvas while the photo screen is active.
    let dragging = false
    let lastX = 0
    let lastY = 0
    const photoDown = (e: PointerEvent) => {
      if (this.gameRoot.state !== 'photo' || e.button !== 0 || e.target !== this.canvas) return
      dragging = true
      lastX = e.clientX
      lastY = e.clientY
      try { this.canvas.setPointerCapture?.(e.pointerId) } catch { /* optional */ }
    }
    const photoMove = (e: PointerEvent) => {
      if (!dragging || this.gameRoot.state !== 'photo') return
      const dx = e.clientX - lastX
      const dy = e.clientY - lastY
      lastX = e.clientX
      lastY = e.clientY
      if (dx === 0 && dy === 0) return
      this.photoController.look(dx, dy)
      this.afterPhotoViewChange()
    }
    const photoUp = (e: PointerEvent) => {
      if (!dragging) return
      dragging = false
      try { this.canvas.releasePointerCapture?.(e.pointerId) } catch { /* optional */ }
    }
    const photoWheel = (e: WheelEvent) => {
      if (this.gameRoot.state !== 'photo') return
      e.preventDefault()
      this.photoController.zoomBy(e.deltaY)
      this.afterPhotoViewChange()
    }
    window.addEventListener('pointerdown', photoDown)
    window.addEventListener('pointermove', photoMove)
    window.addEventListener('pointerup', photoUp)
    window.addEventListener('pointercancel', photoUp)
    this.canvas.addEventListener('wheel', photoWheel, { passive: false })
    this.listeners.push(() => {
      window.removeEventListener('pointerdown', photoDown)
      window.removeEventListener('pointermove', photoMove)
      window.removeEventListener('pointerup', photoUp)
      window.removeEventListener('pointercancel', photoUp)
      this.canvas.removeEventListener('wheel', photoWheel)
    })
  }

  // ------------------------------------------------------------------ C gameplay slice (task-62) + D mainline (task-78)

  /**
   * Gameplay bootstrap. Street = the C vertical slice (default, unchanged).
   * Full route + ?mainline=1 = the D four-chapter mainline (task-78): the same
   * GameplayController, bound to the full route's arc-length s axis instead.
   * Outside these two cases (stairs / plain ?zone=full) no controller is mounted.
   */
  private initGameplay(): void {
    const mainline = this.zone.id === 'full' && this.mainlineRequested
    if (this.zone.id !== 'street' && !mainline) return
    try {
      const mode: 'cslice' | 'dmain' = mainline ? 'dmain' : 'cslice'
      // Task-111: beds:false — the old 2-drone beds are replaced by AudioExperience's 6 movements + 8 ambience layers.
      this.gameplayAudio = new AudioDirector(this.audioBus ? { bus: this.audioBus, beds: false } : { beds: false })
      this.gameplayUi = new GameplayUi(
        {
          onInteract: () => this.performGameplayInteract(),
          onChoose: (choiceId) => this.performGameplayChoose(choiceId),
          onAdvance: () => this.performGameplayAdvance(),
          onCancel: () => this.performGameplayCancel(),
          onTrade: (action, offerId, qty) => this.performGameplayTrade(action, offerId, qty),
          onShopClose: () => this.performGameplayShopClose(),
        },
        { contentId: mode },
      )
      this.gameplayUi.mount()

      const saved = this.loadActiveSave()
      const sameRoute = saved !== null && saved.state.routeId === this.zone.id
      // CUI-06: a save written for another world contentHash may hold an s anchor that no longer
      // means the same place (route geometry / station anchors moved). Keep flags, stamps and
      // quests, but do not teleport the player onto an old-world s.
      const worldMatches = saved !== null && sameRoute && saved.state.worldVersion === this.worldDb.manifest.contentHash
      // W15-fix (user feedback 2026-12-20): the entry-vista opening ALWAYS starts in front of 正阳门.
      // A saved s must not teleport the player into 岱庙 (or up the mountain) after 「启程 · 走进正阳门」:
      // skip the position restore for mainline entry-vista loads and keep the gate spawn.
      // Stamps / quests / codex / flags are still restored from savedState below.
      const entryVistaGateSpawn = this.entryVistaEnabled && this.mainlineRequested
      if (worldMatches && saved !== null && !entryVistaGateSpawn && typeof saved.state.s === 'number' && Number.isFinite(saved.state.s)) {
        this.restorePlayerAtS(saved.state.s)
      } else if (sameRoute && !worldMatches && !entryVistaGateSpawn) {
        this.worldVersionNotice = '旧版本存档：已回到起点，进度已保留'
      }
      const savedState = sameRoute ? normalizeGameplayState(saved.state.gameplay ?? saved.state) : undefined
      // C extend (task-65): timeWeather + shop/wallet content, saved state restored tolerantly.
      const savedTimeWeather = sameRoute ? saved.state.timeWeather : undefined
      // C NPC schedule (task-70): saved schedule state shares the same tolerant restore.
      const savedNpcSchedule = sameRoute ? saved.state.npcSchedule : undefined
      this.gameplayMode = mode
      this.gameplay = mainline
        ? new GameplayController({
            // D mainline (task-78): anchors mirror route-stations.json stations[].s on the full arc axis.
            // No shop/wallet content; an empty NPC schedule book keeps the C street vendor out of this mode.
            content: D_MAINLINE_W37_W36_CONTENT,
            promptFilter: (prompt) => this.mainlinePromptVisible(prompt.id) && this.layerPromptVisible(prompt.id),
            state: savedState,
            initialS: this.lastS,
            timeWeather: savedTimeWeather,
            timeWeatherOptions: { seed: C_SLICE_TIME_SEED },
            npcSchedule: savedNpcSchedule,
            npcScheduleBook: [],
          })
        : new GameplayController({
            content: C_SLICE_W37_CONTENT,
            promptFilter: (prompt) => this.interiorPromptVisible(prompt.id) && this.layerPromptVisible(prompt.id),
            state: savedState,
            initialS: this.lastS,
            shopContent: C_SLICE_SHOPS,
            walletInitial: C_SLICE_WALLET_INITIAL,
            timeWeather: savedTimeWeather,
            timeWeatherOptions: { seed: C_SLICE_TIME_SEED },
            npcSchedule: savedNpcSchedule,
          })
      this.bindGameplayEvents()
      this.initWeatherVisual()
      this.applyTimeWeatherSettings()
      this.applyInteriorInsideFlags(this.zone?.interiors?.insideIdNow?.() ?? null)
      this.syncGameplayUi()
    } catch (error) {
      this.gameplayInitError = error instanceof Error ? (error.stack || error.message) : String(error)
      this.errors.push('gameplay-init: ' + this.gameplayInitError)
      this.gameplay = null
      this.gameplayMode = null
    }
  }

  private bindGameplayEvents(): void {
    const rt = this.gameplay?.runtime
    if (!rt) return
    rt.events.on('dialogue.started', () => this.onGameplayDialogueStarted())
    rt.events.on('dialogue.node', () => {
      this.gameplayAudio?.cue('dialogue')
      this.syncGameplayUi()
    })
    rt.events.on('dialogue.choice', () => this.gameplayAudio?.cue('select'))
    rt.events.on('dialogue.ended', () => this.onGameplayDialogueEnded())
    rt.events.on('interaction.used', () => {
      this.gameplayAudio?.cue('ui')
      this.syncGameplayUi()
    })
    rt.events.on('stamp.collected', ({ id }) => {
      this.toast('盖印：' + plainUiCopy(this.gameplay?.stampName(id) ?? id))
      this.gameplayAudio?.cue('stamp')
      this.persistProgress('gameplay-stamp')
      this.syncGameplayUi()
    })
    rt.events.on('codex.unlocked', ({ id }) => {
      this.toast('图鉴解锁：' + plainUiCopy(this.gameplay?.codexName(id) ?? id))
      this.syncGameplayUi()
    })
    rt.events.on('quest.started', ({ questId }) => {
      this.gameplayAudio?.cue('questStep')
      this.toast('新任务：' + plainUiCopy(this.gameplay?.questTitle(questId) ?? questId))
      this.syncGameplayUi()
    })
    rt.events.on('quest.stage', ({ questId, to }) => {
      this.gameplayAudio?.cue('questStep')
      this.toast('任务推进：' + plainUiCopy(this.gameplay?.questStageTitle(questId, to) ?? ''))
      this.persistProgress('gameplay-quest-stage')
      this.syncGameplayUi()
    })
    rt.events.on('quest.completed', ({ questId }) => {
      this.gameplayAudio?.cue('quest')
      this.toast('任务完成：' + plainUiCopy(this.gameplay?.questTitle(questId) ?? questId))
      this.persistProgress('gameplay-quest-complete')
      this.syncGameplayUi()
    })
    rt.events.on('quest.objective', () => this.syncGameplayUi())
    rt.events.on('item.changed', ({ delta }) => {
      if (delta > 0) this.gameplayAudio?.cue('pickup')
      this.syncGameplayUi()
    })
    rt.events.on('talked', () => this.syncGameplayUi())
    rt.events.on('flag.changed', () => this.syncGameplayUi())
    rt.events.on('counter.changed', () => this.syncGameplayUi())
    rt.events.on('shop.opened', () => {
      this.gameplayAudio?.cue('ui')
      this.syncGameplayUi()
    })
  }

  /** dialogue.started (post-commit): playing -> dialogue, release pointer lock, duck the mix. */
  private onGameplayDialogueStarted(): void {
    if (this.gameRoot.state === 'playing') {
      this.gameRoot.transition('dialogue')
      if (document.pointerLockElement === this.canvas) document.exitPointerLock?.()
    }
    this.input?.releaseKeys?.()
    this.gameplayAudio?.dialogueOpen()
    this.syncGameplayUi()
  }

  /** dialogue.ended (completed or cancelled): back to playing, unduck, stable-point save. */
  private onGameplayDialogueEnded(): void {
    this.gameplayAudio?.dialogueClose()
    if (this.gameRoot.state === 'dialogue') this.gameRoot.transition('playing')
    this.input?.releaseKeys?.()
    this.updateResumeTip()
    this.persistProgress('gameplay-dialogue-end')
    this.syncGameplayUi()
  }

  /** Render the controller's JSON view into the DOM overlay (idempotent; called by renderHud). */
  private syncGameplayUi(): void {
    if (!this.gameplay || !this.gameplayUi) return
    try {
      this.gameplayUi.render(this.gameplay.snapshot(), this.gameRoot.state)
    } catch (error) {
      if (!this.gameplayInitError) {
        this.gameplayInitError = error instanceof Error ? (error.stack || error.message) : String(error)
        this.errors.push('gameplay-ui: ' + this.gameplayInitError)
      }
    }
  }

  /** Fixed-tick gameplay clock: cooldowns advance only in Playing / Dialogue (not paused/title). */
  private tickGameplayClock(): void {
    if (!this.gameplay) return
    const screen = this.gameRoot.state
    if (screen === 'playing' || screen === 'dialogue') {
      this.gameplay.tick(FIXED_DT)
      // C extend (task-65): the world clock / weather only advances while in play.
      // Night/moonlight feedback (2026-12-20): 昼夜流转 off pins the clock at 10:00 and stops the tick.
      if (this.settings.timeCycleEnabled !== false) this.gameplay.tickTimeWeather(FIXED_DT)
      // C weather visual (task-67): follow the timeWeather tick (lights / fog / sky / wetness).
      this.syncWeatherVisual()
      // C NPC schedule (task-70): mirror the tickNpcSchedules result onto the NPC runtime + marker.
      this.syncNpcActivity()
    }
  }

  /** simulate()'s fixed 60 Hz loop: tick cooldowns + reach/proximity like the interactive loop. */
  private advanceSimulatedGameplay(): void {
    if (!this.gameplay) return
    const screen = this.gameRoot.state
    if (screen !== 'playing' && screen !== 'dialogue') return
    // GA-04: simulate() must respect the same 昼夜定格 guard as the interactive tick.
    this.gameplay.advance(FIXED_DT, this.lastS, { tickTimeWeather: this.settings.timeCycleEnabled !== false })
  }

  /** GameRoot screen hooks for the audio mix + journal. */
  private onGameplayScreenChange(screen: GameScreen): void {
    if (this.gameplayAudio) {
      if (screen === 'paused') this.gameplayAudio.pause()
      else if (screen === 'playing') this.gameplayAudio.resume()
    }
    // Task-111: when there is no AudioDirector (stairs, plain full route) the audio experience owns
    // pause/resume; where both exist they share the AudioBus, so one suspend/resume call is enough.
    if (this.audioExperience && !this.gameplayAudio) {
      if (screen === 'paused') void this.audioExperience.pause()
      else if (screen === 'playing') void this.audioExperience.resume()
    }
    // Audio-v2: dialogue takes over the voice layer — stop narration and snap its duck
    // immediately so only the dialogue duck remains active (c-slice ducks === 1).
    if (screen === 'dialogue' && this.audioExperience) {
      try { this.audioExperience.stopGuide(true) } catch { /* */ }
    }
    if (screen !== 'playing' && this.gameplayUi?.isJournalOpen()) this.gameplayUi.closeJournal()
    if (screen !== 'playing' && this.gameplayUi?.isShopOpen()) {
      this.gameplay?.closeShop()
      this.syncGameplayUi()
    }
    this.syncGameplayUi()
  }

  /**
   * Keyboard routing for the gameplay slice. Returns true when the key was consumed
   * (dialogue open, journal open, or G/Enter/J in Playing). All existing B5 keys
   * (V/T/Q/E/1-5/F/R/Tab) are untouched while Playing.
   */
  private handleGameplayKey(code: string): boolean {
    if (!this.gameplay || !this.gameplayUi) return false
    const screen = this.gameRoot.state
    // C extend: while a shop overlay is open it owns all keys (Esc closes).
    if (this.gameplayUi.isShopOpen()) {
      if (code === 'Escape') this.performGameplayShopClose()
      return true
    }
    if (screen === 'dialogue') {
      if (code === 'Escape') {
        this.performGameplayCancel()
        return true
      }
      const view = this.gameplay.runtime.dialogueView()
      if (code === 'Enter') {
        if (view?.canAdvance) this.performGameplayAdvance()
        return true
      }
      const digit = /^Digit([1-9])$/.exec(code)
      if (digit && view) {
        const choice = view.choices[Number(digit[1]) - 1]
        if (choice) {
          if (choice.available) this.performGameplayChoose(choice.id)
          else this.toast(choice.hint ?? '这个选项现在不可选')
        }
        return true
      }
      return true
    }
    if (this.gameplayUi.isJournalOpen()) {
      if (code === 'KeyJ' || code === 'Escape') this.gameplayUi.closeJournal()
      return true
    }
    if (screen !== 'playing') return false
    if (code === 'KeyJ') {
      this.gameplayUi.toggleJournal(true)
      // The journal is a clickable overlay: release pointer lock so buttons work.
      // The lock handler above skips pausing while the journal is open.
      if (document.pointerLockElement === this.canvas) document.exitPointerLock?.()
      this.syncGameplayUi()
      return true
    }
    if (code === 'KeyG' || code === 'Enter') {
      this.performGameplayInteract()
      return true
    }
    return false
  }

  private performGameplayInteract(): GameplayInteractOutcome | null {
    if (!this.gameplay || this.gameRoot.state !== 'playing') return null
    const outcome = this.gameplay.interact()
    if (!outcome.ok && outcome.reason !== 'no-prompt' && outcome.reason !== 'dialogue') {
      this.gameplayAudio?.cue('deny')
      const message = outcome.hint ?? outcome.error
      if (message) this.toast(message)
    }
    this.syncGameplayUi()
    // C extend: a kind:'shop' interaction opens a clickable overlay -> release pointer lock.
    // The lock handler above skips pausing while the shop overlay is open.
    if (this.gameplayUi?.isShopOpen() && document.pointerLockElement === this.canvas) document.exitPointerLock?.()
    return outcome
  }

  private performGameplayChoose(choiceId: string): DialogueOpResult | null {
    if (!this.gameplay) return null
    const result = this.gameplay.choose(choiceId)
    if (!result.ok && result.error) this.toast(result.error)
    this.syncGameplayUi()
    return result
  }

  private performGameplayAdvance(): DialogueOpResult | null {
    if (!this.gameplay) return null
    const result = this.gameplay.advanceDialogue()
    if (!result.ok && result.error) this.toast(result.error === 'choices_required' ? '请先选择一项' : result.error)
    this.syncGameplayUi()
    return result
  }

  private performGameplayCancel(): DialogueOpResult | null {
    if (!this.gameplay) return null
    const result = this.gameplay.cancelDialogue()
    this.syncGameplayUi()
    return result
  }

  /** Restore the player onto the guide at a saved s (used by the C load path only). */
  // ---- C extend (task-65): shop / wallet + timeWeather commands --------------

  /** Shop overlay click path: buy/sell one unit from the active shop. */
  private performGameplayTrade(action: ShopSide, offerId: string, qty = 1): TradeResult | null {
    const shop = this.gameplay?.snapshot().shop
    if (!shop) return null
    return this.performGameplayTradeFor(action, shop.id, offerId, qty)
  }

  /** Shared trade command path (UI buttons + window.__openworld.gameplayTrade). */
  private performGameplayTradeFor(action: ShopSide, shopId: string, offerId: string, qty = 1): TradeResult | null {
    if (!this.gameplay) return null
    const shop = this.gameplay.shop?.shopView(shopId)
    const offer = shop?.offers.find((o) => o.id === offerId)
    const result = this.gameplay.trade(action, shopId, offerId, qty)
    if (!result) return null
    if (result.ok) {
      this.gameplayAudio?.cue(action === 'buy' ? 'pickup' : 'ui')
      this.toast((action === 'buy' ? '买入 ' : '卖出 ') + (offer?.name ?? result.itemId ?? offerId) + ' ×' + result.qty + '（' + (action === 'buy' ? '-' : '+') + (result.total ?? 0) + '）')
      this.persistProgress('gameplay-shop')
    } else {
      this.gameplayAudio?.cue('deny')
      this.toast(result.hint ?? result.reason ?? '交易未完成')
    }
    this.syncGameplayUi()
    return result
  }

  private performGameplayShopClose(): void {
    if (!this.gameplay) return
    this.gameplay.closeShop()
    this.gameplayAudio?.cue('ui')
    this.syncGameplayUi()
    this.updateResumeTip()
  }

  private performGameplayOpenShop(shopId: string): boolean {
    if (!this.gameplay) return false
    const ok = this.gameplay.openShop(shopId)
    if (!ok) return false
    this.syncGameplayUi()
    if (this.gameplayUi?.isShopOpen() && document.pointerLockElement === this.canvas) document.exitPointerLock?.()
    return true
  }

  private performGameplaySetTime(input: number | GameplayTimeWeatherClockInput): GameplayTimeWeatherView | null {
    if (!this.gameplay) return null
    const view = this.gameplay.setTimeWeatherTime(input)
    this.syncWeatherVisual()
    this.syncNpcActivity()
    this.syncGameplayUi()
    return view
  }

  private performGameplaySetWeather(weather: string, durationMinutes?: number): GameplayTimeWeatherView | null {
    if (!this.gameplay) return null
    const view = this.gameplay.setWeather(weather, durationMinutes)
    this.syncWeatherVisual()
    this.syncNpcActivity()
    this.syncGameplayUi()
    return view
  }

  private performGameplayClearWeather(): GameplayTimeWeatherView | null {
    if (!this.gameplay) return null
    const view = this.gameplay.clearForcedWeather()
    this.syncWeatherVisual()
    this.syncNpcActivity()
    this.syncGameplayUi()
    return view
  }

  // ---- C weather visual (task-67): timeWeather view -> Babylon lights/fog/sky ----

  /**
   * Night/moonlight feedback (2026-12-20): apply the 时间 / 天气 / 月光 toggles.
   *   - timeCycleEnabled=false : pin the clock to 10:00 bright morning and stop ticking;
   *   - weatherEnabled=false  : pin weather to clear via the scripted override (reversible);
   *   - moonlightEnabled      : hand the weatherVisual night-light layer its on/off flag.
   * Idempotent: safe on every settings patch and right after controller boot.
   */
  private applyTimeWeatherSettings(): void {
    const s = this.settings
    let changed = false

    if (this.weatherVisual) {
      const wantMoon = s.moonlightEnabled !== false
      if (this.weatherVisual.isMoonlightEnabled() !== wantMoon) {
        this.weatherVisual.setMoonlightEnabled(wantMoon)
        changed = true
      }
    }
    if (!this.gameplay) return

    if (s.weatherEnabled === false) {
      if (!this.weatherSettingForcedClear) {
        const view = this.gameplay.timeWeatherView()
        if (view.weather !== 'clear' || !view.forced) this.gameplay.setWeather('clear')
        this.weatherSettingForcedClear = true
        changed = true
      }
    } else if (this.weatherSettingForcedClear) {
      this.gameplay.clearForcedWeather()
      this.weatherSettingForcedClear = false
      changed = true
    }

    if (s.timeCycleEnabled === false) {
      if (!this.timeCyclePinned) {
        this.gameplay.setTimeWeatherTime({ hour: TIME_CYCLE_PIN_HOUR, minute: 0 })
        this.timeCyclePinned = true
        changed = true
      }
    } else if (this.timeCyclePinned) {
      this.timeCyclePinned = false
      changed = true
    }

    if (changed) {
      this.syncWeatherVisual()
      this.syncNpcActivity()
      this.syncGameplayUi()
    }
  }

  /** Build the scene binding once gameplay (and its timeWeather state) exists. */
  private initWeatherVisual(): void {
    if (!this.gameplay) return
    try {
      this.weatherVisual = createWeatherVisual(this.scene)
      this.initSceneryFx()
      this.syncWeatherVisual()
    } catch (error) {
      this.weatherVisual = null
      this.errors.push('weather-visual: ' + (error instanceof Error ? (error.stack || error.message) : String(error)))
    }
  }

  /** Push the current timeWeather view into the scene lights / fog / sky / wetness. */
  private syncWeatherVisual(): void {
    if (!this.weatherVisual || !this.gameplay) return
    let view: TimeWeatherView
    try {
      view = this.gameplay.timeWeatherRenderView()
      this.weatherVisual.apply(view)
    } catch (error) {
      // Visual-only failure never breaks the fixed tick: record once and detach.
      this.errors.push('weather-visual-apply: ' + (error instanceof Error ? (error.stack || error.message) : String(error)))
      this.weatherVisual = null
      this.stopSceneryFx()
      return
    }
    // Panorama P2 (task-104): the same timeWeather view also drives the dynamic scenery FX.
    this.applySceneryFx(view)
  }

  /** e2e/debug snapshot of the applied weather visual (null when not wired). */
  private weatherVisualSnapshot(): WeatherVisualSnapshot | null {
    return this.weatherVisual ? this.weatherVisual.snapshot() : null
  }

  // ---- Panorama P2 (task-104): dynamic scenery FX (cloud sea / mist / sun / wind / altitude) ----

  /**
   * Resolve ?fx / ?fxBudget / ?fxDensity against the renderer's quality tier and build
   * the pooled FX. Default policy: high tier only (the standard tier stays unchanged).
   */
  private initSceneryFx(): void {
    if (!this.gameplay || !this.weatherVisual) return
    let config: SceneryFxConfig
    try {
      config = resolveSceneryFxConfig(location.search, this.quality.tier)
    } catch {
      config = { enabled: false, quality: this.quality.tier, density: 1, rendererTier: this.quality.tier, source: 'default' }
    }
    this.sceneryFxConfig = config
    if (config.enabled) this.startSceneryFx(config)
  }

  /** Create + first-apply the FX pool for a resolved config. Isolated from weatherVisual. */
  private startSceneryFx(config: SceneryFxConfig): void {
    if (!this.gameplay) return
    try {
      this.sceneryFx = createSceneryFx(this.scene, config)
      this.sceneryFx.apply(this.gameplay.timeWeatherRenderView(), this.sceneryAltitudeM())
    } catch (error) {
      this.stopSceneryFx()
      this.errors.push('scenery-fx: ' + (error instanceof Error ? (error.stack || error.message) : String(error)))
    }
  }

  /** Push the same timeWeather view (and the live altitude) into the FX pool. */
  private applySceneryFx(view: TimeWeatherView): void {
    if (!this.sceneryFx) return
    try {
      this.sceneryFx.apply(view, this.sceneryAltitudeM())
    } catch (error) {
      this.errors.push('scenery-fx-apply: ' + (error instanceof Error ? (error.stack || error.message) : String(error)))
      this.stopSceneryFx()
    }
  }

  private stopSceneryFx(): void {
    const fx = this.sceneryFx
    this.sceneryFx = null
    if (fx) {
      try { fx.dispose() } catch { /* best effort */ }
    }
  }

  /** World y IS altitude in metres along this route (154 m daimiao → 1534 m riguanfeng). */
  private sceneryAltitudeM(): number {
    // W34: while 泰山全景飞览 is flying, altitude follows the flyover camera (not the frozen player snapshot).
    if (this.overviewCineActive && this.camera) return this.camera.position.y
    const y = this.snapshot?.y
    if (typeof y === 'number' && Number.isFinite(y)) return y
    try { return this.zone?.guide?.atS(this.lastS)?.y ?? 0 } catch { return 0 }
  }

  /** Per-rendered-frame FX animation: called after the camera pose for this frame is known. */
  private tickSceneryFx(dt: number): void {
    const fx = this.sceneryFx
    if (!fx || !this.camera) return
    try {
      this.camera.getDirectionToRef(this.sceneryFxAxis, this.sceneryFxForward)
      fx.tick(dt, {
        x: this.camera.position.x,
        y: this.camera.position.y,
        z: this.camera.position.z,
        fx: this.sceneryFxForward.x,
        fy: this.sceneryFxForward.y,
        fz: this.sceneryFxForward.z,
      }, this.sceneryAltitudeM())
    } catch (error) {
      this.errors.push('scenery-fx-tick: ' + (error instanceof Error ? (error.stack || error.message) : String(error)))
      this.stopSceneryFx()
    }
  }

  /** e2e/debug snapshot: active FX pool snapshot, or the disabled-config snapshot (null without timeWeather). */
  private sceneryFxSnapshot(): SceneryFxSnapshot | null {
    if (!this.gameplay || !this.weatherVisual) return null
    if (this.sceneryFx) return this.sceneryFx.snapshot()
    return disabledSceneryFxSnapshot(this.sceneryFxConfig, this.sceneryAltitudeM())
  }

  /** Runtime FX config override (tests / tuning): rebuilds the pooled FX; returns the new snapshot. */
  sceneryFxSet(patch: SceneryFxRuntimePatch = {}): SceneryFxSnapshot | null {
    if (!this.gameplay || !this.weatherVisual) return null
    const current = this.sceneryFxConfig
    const enabled = typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled
    const rawDensity = typeof patch.density === 'number' && Number.isFinite(patch.density) ? patch.density : current.density
    const next: SceneryFxConfig = { ...current, enabled, density: Math.max(0.25, Math.min(2, rawDensity)), source: 'api' }
    this.stopSceneryFx()
    this.sceneryFxConfig = next
    if (next.enabled) this.startSceneryFx(next)
    return this.sceneryFxSnapshot()
  }
  // ---- W40 (task-157): 山事 living-taishan (晨钟暮鼓 / 开收市 / 香火 / 日出) -----------------

  /**
   * Load the additive living anchors, build the incense FX pool and mount the 山事 HUD.
   * The pure calendar view still works if anchors fail to load (FX/HUD error is isolated).
   */
  private async initLivingTaishan(): Promise<void> {
    if (this.livingInitStarted) return
    this.livingInitStarted = true
    try {
      this.livingHud = new LivingHud()
      this.livingHud.mount()
    } catch (error) {
      this.pushLivingError('hud: ' + (error instanceof Error ? error.message : String(error)))
    }
    try {
      const anchors = await loadLivingAnchors()
      this.livingAnchors = anchors
      this.livingFx = createLivingTaishanFx(this.scene, this.zone.guide, anchors)
      this.livingInitError = null
    } catch (error) {
      this.livingInitError = error instanceof Error ? (error.stack || error.message) : String(error)
      this.pushLivingError('init: ' + this.livingInitError)
    }
    this.evaluateLivingWorld(true)
  }

  private pushLivingError(message: string): void {
    if (this.livingErrors.length < 20) this.livingErrors.push(message)
    if (this.errors.length < 200) this.errors.push('living-taishan: ' + message)
  }

  /**
   * Recompute the pure 山事 read model from the live timeWeather + player s.
   * Detects event boundaries (晨钟 / 日出 / 开市 / 暮鼓 / 收市) and fires toast + audio cue
   * when the player is inside that event's hearing radius. Cheap: one pure evaluation.
   */
  private evaluateLivingWorld(silent = false): LivingWorldView | null {
    if (!this.gameplay) return null
    let view: TimeWeatherView
    try { view = this.gameplay.timeWeatherRenderView() } catch { return this.livingView }
    let next: LivingWorldView
    try { next = evaluateLivingTaishan(view, { s: this.lastS, altitudeM: this.sceneryAltitudeM() }) } catch (error) { this.pushLivingError('evaluate: ' + (error instanceof Error ? error.message : String(error))); return this.livingView }
    const prev = this.livingView
    this.livingView = next
    if (!silent && this.livingEnabled && this.livingSeen && prev && prev.day === next.day) {
      const tr = livingTransition(prev, next)
      for (const ev of tr.began) this.onLivingEventBegin(ev, next.clockText)
      for (const ev of tr.ended) this.livingTransitions.push({ kind: 'end', id: ev.id, title: ev.title, place: ev.place, clockText: next.clockText, at: Date.now() })
      if (this.livingTransitions.length > 60) this.livingTransitions = this.livingTransitions.slice(-60)
    }
    this.livingSeen = true
    return next
  }

  private onLivingEventBegin(ev: LivingEventView, clockText: string): void {
    this.livingEventCounts[ev.id] = (this.livingEventCounts[ev.id] ?? 0) + 1
    this.livingLastEvent = { id: ev.id, title: ev.title, place: ev.place, line: ev.line, clockText, at: Date.now() }
    this.livingTransitions.push({ kind: 'begin', id: ev.id, title: ev.title, place: ev.place, clockText, at: Date.now() })
    if (this.livingTransitions.length > 60) this.livingTransitions = this.livingTransitions.slice(-60)
    if (!ev.near) return
    try { this.gameplayAudio?.cue(ev.cue) } catch { /* audio is best-effort */ }
    this.toast(ev.title + ' · ' + ev.place + ' · ' + ev.line)
  }

  /** Per-rendered-frame: 山事 evaluation + events + incense FX + throttled 山事 HUD. */
  private tickLivingTaishan(dt: number): void {
    const t0 = performance.now()
    const next = this.evaluateLivingWorld()
    if (!next) return
    if (this.livingFx && this.camera) {
      try {
        this.livingFx.tick(dt, this.gameplay!.timeWeatherRenderView(), next, { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z })
      } catch (error) { this.pushLivingError('fx-tick: ' + (error instanceof Error ? error.message : String(error))) }
    }
    const now = performance.now()
    if (this.livingHud && now - this.livingHudAt >= 180) {
      this.livingHudAt = now
      const visible = this.livingEnabled && this.gameRoot.state === 'playing' && this.settings.showTimeWeatherHud !== false && !this.photoController.active
      try { this.livingHud.update(next, { visible }) } catch { /* HUD is best-effort */ }
    }
    this.livingTickCount++
    const ms = performance.now() - t0
    this.livingTickMsTotal += ms
    if (ms > this.livingTickMsMax) this.livingTickMsMax = ms
  }

  /** W40 debug snapshot: window.__openworld.livingWorld(). */
  private livingWorldSnapshot(): LivingWorldSnapshot | null {
    if (!this.gameplay) return null
    const anchors = this.livingAnchors
    return {
      enabled: this.livingEnabled,
      view: this.livingView ?? this.evaluateLivingWorld(true),
      anchors: { loaded: !!anchors, siteCount: anchors?.incenseSites?.length ?? 0, heroShotCount: anchors && Array.isArray(anchors.heroShots) ? anchors.heroShots.length : 0, sha256: anchors && typeof anchors.anchorsSha256 === 'string' ? anchors.anchorsSha256 : null, worldContentHash: anchors && typeof anchors.worldContentHash === 'string' ? anchors.worldContentHash : null, error: this.livingInitError },
      fx: this.livingFx ? this.livingFx.snapshot() : null,
      hud: this.livingHud ? this.livingHud.debug() : null,
      lastEvent: this.livingLastEvent ? { ...this.livingLastEvent } : null,
      transitions: this.livingTransitions.slice(-40).map((t) => ({ ...t })),
      eventCounts: { ...this.livingEventCounts },
      audioCueCounts: this.gameplayAudio ? { ...this.gameplayAudio.status().cueCounts } : null,
      tickCount: this.livingTickCount,
      avgTickMs: this.livingTickCount > 0 ? Math.round((this.livingTickMsTotal / this.livingTickCount) * 1000) / 1000 : 0,
      maxTickMs: Math.round(this.livingTickMsMax * 1000) / 1000,
      errors: this.livingErrors.slice(),
    }
  }

  /** W40: toggle the living layer for A/B evidence; timeWeather + sceneryFx are untouched. */
  livingWorldSetEnabled(enabled: boolean): boolean {
    this.livingEnabled = !!enabled
    try { this.livingFx?.setEnabled(this.livingEnabled) } catch { /* best effort */ }
    if (this.livingHud) this.livingHud.setVisible(this.livingEnabled && this.gameRoot.state === 'playing' && this.settings.showTimeWeatherHud !== false)
    return this.livingEnabled
  }


  // ---- Panorama P2 (task-106): 泰山大背景 + 沿途植被 ---------------------------------

  /**
   * Resolve the landscape config, load the baked Taishan DEM/satellite backdrop + the s-zoned
   * roadside vegetation, then extend the camera clip so the far massif is visible. Enabled by
   * default on the full route only (?landscape=1 forces it elsewhere). Any failure is recorded
   * and the partial runtime disposed — it never blocks walking, weather or the tour.
   */
  private async initLandscape(): Promise<void> {
    if (this.landscapeInitStarted) return
    this.landscapeInitStarted = true
    const tier: LandscapeTier = this.quality.tier === 'high' ? 'high' : 'standard'
    let config: LandscapeConfig
    try {
      config = resolveLandscapeConfig(location.search, this.zone.id, tier)
    } catch {
      config = { enabled: this.zone.id === 'full', tier, density: 1, terrain: true, vegetation: true, farClipM: LANDSCAPE_FAR_CLIP_M, source: 'default' }
    }
    this.landscapeConfig = config
    if (!config.enabled) return
    const started = performance.now()
    try {
      if (config.terrain) this.landscape = await createLandscapeBackdrop(this.scene, config)
      if (config.vegetation) {
        this.roadside = await createRoadsideVegetation(this.scene, { tier: config.tier, density: config.density })
        await this.roadside.activateForS(this.lastS)
      }
      this.landscapeError = null
    } catch (error) {
      this.landscapeError = error instanceof Error ? (error.stack || error.message) : String(error)
      this.errors.push('landscape: ' + this.landscapeError)
      try { this.roadside?.dispose() } catch { /* best effort */ }
      this.roadside = null
      try { this.landscape?.dispose() } catch { /* best effort */ }
      this.landscape = null
    }
    this.landscapeBuildMs = Math.round(performance.now() - started)
    this.applyLandscapeCameraClip()
    // W25/W9: physical-roam terrain corridor collision (15 docs, ~57k tris; isolated failure).
    if (this.zone.id === 'full') await this.initTerrainCollision()
  }

  /**
   * W25/W9: load the terrain-corridor collision (collider-proxy-v1 docs) used by physical-roam
   * mode, where the proactive route-edge guard is off and real terrain blocks the edges.
   * Failure is recorded in terrainCollisionInfo and never blocks boot.
   */
  private async initTerrainCollision(): Promise<void> {
    if (this.terrainCollisions.length > 0) return
    try {
      const res = await fetch('./data/landscape/terrain-collision.json')
      if (!res.ok) throw new Error('HTTP ' + res.status + ' for terrain-collision.json')
      const manifest = await res.json() as { docs?: Array<{ file: string; bytes?: number; sha256_16?: string }> }
      if (!Array.isArray(manifest.docs) || manifest.docs.length === 0) throw new Error('terrain-collision manifest has no docs')
      let tris = 0, proxies = 0, bytesTotal = 0
      for (const d of manifest.docs) {
        const r2 = await fetch('./data/landscape/' + d.file)
        if (!r2.ok) throw new Error('HTTP ' + r2.status + ' for ' + d.file)
        const text = await r2.text()
        const b = new TextEncoder().encode(text).length
        if (typeof d.bytes === 'number' && d.bytes !== b) throw new Error('bytes mismatch ' + d.file + ' ' + d.bytes + ' != ' + b)
        if (d.sha256_16) {
          const actual16 = await sha16Text(text)
          if (actual16 !== d.sha256_16) throw new Error('sha256 mismatch ' + d.file)
        }
        const doc = JSON.parse(text) as ColliderProxyDocument
        if (doc.schemaVersion !== 'collider-proxy-v1') throw new Error('unsupported terrain collision schemaVersion ' + String(doc.schemaVersion))
        const inst = instantiateCollisionDocument(this.scene, doc, b)
        this.terrainCollisions.push(inst)
        tris += inst.trimeshTriangles
        proxies += inst.proxies
        bytesTotal += b
      }
      this.terrainCollisionInfo = { ready: true, docs: this.terrainCollisions.length, proxies, triangles: tris, bytes: bytesTotal, error: null }
    } catch (error) {
      const msg = error instanceof Error ? (error.stack || error.message) : String(error)
      this.terrainCollisionInfo = { ready: false, docs: this.terrainCollisions.length, proxies: 0, triangles: 0, bytes: 0, error: msg }
      this.errors.push('terrain-collision: ' + msg)
      for (const inst of this.terrainCollisions) { try { inst.dispose() } catch { /* best effort */ } }
      this.terrainCollisions = []
    }
  }

  private terrainCollisionDebug(): TerrainCollisionDebugInfo { return { ...this.terrainCollisionInfo } }

  /**
   * W11/W24: when W11 high-poly ancient pines are active at a station, hide that station's legacy
   * pine card meshes (Foliage_Cards* / *_Pines / *_Needles / Vegetation_Trunks / *_HeroPine ...) so
   * the high-poly model truly replaces the old fake pines. Driven by the ancient-pine snapshot's
   * active placements (spotId === stationId).
   */
  private tickLegacyPineMask(): void {
    const ap = this.roadside?.snapshot().ancientPines
    if (!ap || !this.landmarkRuntime) return
    const activeStations = new Set<string>()
    for (const p of ap.placements) if (p.active) activeStations.add(p.spotId)
    const sig = [...activeStations].sort().join(',')
    if (sig === this.legacyPineMaskSig) return
    this.legacyPineMaskSig = sig
    const LEGACY_PINE_NAME = /pine|needle|foliage_cards|vegetation_trunks/i
    this.landmarkRuntime.setMeshSuppressor((stationId, meshName) => activeStations.has(stationId) && LEGACY_PINE_NAME.test(meshName))
  }

  /** Camera far clip: keep settings.viewDistanceM for detail, but let the far backdrop show. */
  private applyLandscapeCameraClip(): void {
    if (!this.camera) return
    const s = this.settings
    // Base view distance (same assignment as before); the landscape backdrop only extends the far clip.
    this.camera.maxZ = s.viewDistanceM
    if (this.landscapeConfig.enabled) this.camera.maxZ = landscapeCameraMaxZ(this.landscapeConfig, s.viewDistanceM)
  }

  /** Per-frame: roadside vegetation s-zone streaming (starts loading when the zone changes). */
  private tickLandscape(dt: number): void {
    if (this.landscape) this.landscape.tick(dt)
    if (this.roadside) {
      try { this.roadside.tick(this.streamAnchorS()) } catch (error) {
        this.errors.push('landscape-veg-tick: ' + (error instanceof Error ? error.message : String(error)))
      }
      // W18: hero ancient pines get additive wind sway (thin instance matrices, root fixed).
      try { this.roadside.tickWind(dt, this.gameplay?.timeWeatherRenderView()?.ambient?.wind ?? 0.2) } catch (error) {
        this.errors.push('ancient-pines-wind: ' + (error instanceof Error ? error.message : String(error)))
      }
    }
  }

  /** W4 (task-113): load the Taian city street kit + wide ground ramp on the full route only. */
  private async initCityStreet(): Promise<void> {
    if (this.zone.id !== 'full') return
    if (/[?&]cityStreet=0(?:&|$)/.test(location.search)) return
    try {
      this.cityStreet = await createCityStreet(this.scene, { tier: this.quality.tier === 'high' ? 'high' : 'standard' })
      this.cityStreet.tick(this.lastS)
      this.cityStreetError = null
    } catch (error) {
      this.cityStreetError = error instanceof Error ? (error.stack || error.message) : String(error)
      this.errors.push('city-street: ' + this.cityStreetError)
      this.cityStreet = null
    }
  }

  /** W18 (task-127): original Guandimiao→Hongmen shop street re-lofted onto the full mainline. */
  private async initStreetCMainline(): Promise<void> {
    if (this.zone.id !== 'full') return
    if (/[?&](?:cityStreet|streetC)=0(?:&|$)/.test(location.search)) return
    try {
      this.streetC = await createStreetCMainline(this.scene)
      this.streetC.tick(this.lastS)
      this.streetCError = null
    } catch (error) {
      this.streetCError = error instanceof Error ? (error.stack || error.message) : String(error)
      this.errors.push('street-c: ' + this.streetCError)
      this.streetC = null
    }
  }

  /** Debug/e2e snapshot: always returns a LandscapeDebugInfo (enabled:false outside the full route). */
  private landscapeDebugInfo(): LandscapeDebugInfo {
    const config = this.landscapeConfig
    const terrainSnap = this.landscape ? this.landscape.snapshot() : null
    const terrainInfo = terrainSnap ? terrainSnap.terrain : null
    const vegSnap = this.roadside ? this.roadside.snapshot() : null
    const errors: string[] = []
    if (this.landscapeError) errors.push(this.landscapeError)
    if (vegSnap) errors.push(...vegSnap.errors)
    return {
      version: 1,
      enabled: config.enabled,
      active: !!(this.landscape || this.roadside),
      config: { ...config },
      tier: config.tier,
      cameraClipMaxZ: this.camera ? this.camera.maxZ : this.settings.viewDistanceM,
      terrain: terrainInfo,
      haze: terrainSnap ? terrainSnap.haze : null,
      vegetation: vegSnap,
      visible: { terrain: terrainInfo ? terrainInfo.visible : false, vegetation: vegSnap ? vegSnap.enabled : false },
      buildMs: this.landscapeBuildMs,
      error: this.landscapeError,
      errors,
    }
  }

  /** Runtime visibility override (pixel-compare e2e): terrain / vegetation / both. */
  landscapeSet(patch: LandscapeRuntimePatch = {}): LandscapeDebugInfo | null {
    if (!this.landscapeConfig.enabled) return this.landscapeDebugInfo()
    const both = typeof patch.enabled === 'boolean' ? patch.enabled : null
    if (both !== null) { this.landscapeTerrainVisible = both; this.landscapeVegetationVisible = both }
    if (typeof patch.terrain === 'boolean') this.landscapeTerrainVisible = patch.terrain
    if (typeof patch.vegetation === 'boolean') this.landscapeVegetationVisible = patch.vegetation
    this.landscape?.setEnabled(this.landscapeTerrainVisible)
    this.roadside?.setEnabled(this.landscapeVegetationVisible)
    return this.landscapeDebugInfo()
  }

  /** Restore the player onto the guide at a saved s (used by the C load path only). */

  private restorePlayerAtS(s: number): void {
    if (!this.player || !this.zone) return
    const clamped = Math.max(0, Math.min(this.zone.guide.sMax, s))
    const p = this.zone.guide.atS(clamped)
    this.player.teleport(new Vector3(p.x, p.y + 0.08, p.z))
    this.input.yaw = Math.atan2(p.tx, p.tz)
    this.input.pitch = -0.02
    const at = this.zone.guide.nearest(p.x, p.z)
    this.lastS = at.s
    this.lastLateral = at.lateral
    this.snapshot = this.player.snapshot(this.input.yaw, this.input.pitch)
    // CUI-14: the guard's last-safe point was recorded at the gate spawn before this restore;
    // drop it so a first-tick fall check cannot teleport a freshly loaded player back to spawn.
    this.travelGuard?.resetSafe()
    this.updateAvatarFromSnapshot(0)
    this.cameraRig?.reset()
    this.updateCameraFromState()
    this.gameplay?.setS(this.lastS)
  }

  private gameplayDebugInfo(): GameplayDebugInfo | null {
    if (!this.gameplay) return null
    let saved = false
    try {
      saved = !!this.loadActiveSave()?.state.gameplay
    } catch {
      saved = false
    }
    return {
      screen: this.gameRoot.state,
      s: this.lastS,
      mode: this.gameplayMode ?? 'cslice',
      view: this.gameplay.snapshot(),
      state: this.gameplay.saveState(),
      audio: this.gameplayAudio ? this.gameplayAudio.status() : null,
      saved,
    }
  }

  /** e2e/dev helper: teleport to an interaction's authored s through the real guide. */
  private gameplayTeleportTo(interactionId: string): WorldState | null {
    if (!this.gameplay) return null
    const def = this.gameplay.runtime.interactions.get(interactionId)
    if (!def || typeof def.s !== 'number') return null
    return this.teleportAtS(def.s)
  }


  private syncInputContext(screen: GameScreen): void {
    const ctx: InputContextName = screen === 'playing' ? 'gameplay' : screen === 'title' ? 'title' : screen === 'paused' ? 'pause' : screen === 'dialogue' ? 'dialogue' : screen === 'photo' ? 'photo' : 'system'
    this.inputContexts.reset(ctx)
    if (screen !== 'playing') this.input?.releaseKeys?.()
  }

  /** A-stage save skeleton: persist progress at stable points; full restore/migration lands in C. */
  private persistProgress(reason: string): boolean {
    if (!this.ready || !this.zone || !this.worldDb) return false
    const previous = this.loadActiveSave()
    const state = previous?.state ?? newSaveState(this.worldDb.manifest.contentHash)
    state.worldVersion = this.worldDb.manifest.contentHash
    state.routeId = this.zone.id
    state.s = this.lastS
    // CUI-04: playtimeSec is cumulative — the loaded save's total plus this page session.
    if (!this.playtimeSessionReady) this.initPlaytimeSession()
    const sessionElapsed = Math.max(0, (performance.now() - this.playtimeSessionStartedAt) / 1000)
    const nextPlaytime = Math.round(this.playtimeBaseSec + sessionElapsed)
    const carriedPlaytime = Number(previous?.state?.playtimeSec)
    state.playtimeSec = Number.isFinite(carriedPlaytime) && carriedPlaytime > nextPlaytime ? carriedPlaytime : nextPlaytime
    if (this.gameplay) {
      // C slice: full GameplayState snapshot + the SaveStateV1 compatibility subset.
      state.gameplay = this.gameplay.saveState()
      // C extend: timeWeather state rides in its own optional SaveStateV1 field.
      state.timeWeather = this.gameplay.timeWeatherSave()
      // C NPC schedule (task-70): schedule state rides in its own optional SaveStateV1 field.
      state.npcSchedule = this.gameplay.npcScheduleSave()
      Object.assign(state, this.gameplay.runtime.toSaveFields())
    }
    const saved = this.saveService.saveSlot(this.activeSlotId, state, reason)
    if (!saved) {
      // CUI-05: a failed write must never look like a success. Surface it (pagehide is silent).
      this.lastSaveError = this.saveService.lastError ?? '存储空间不足'
      if (reason !== 'pagehide') this.toast('保存失败：' + this.lastSaveError)
      return false
    }
    this.lastSaveError = null
    return true
  }

  /** CUI-04: seed the cumulative playtime clock from the active save before any write. */
  private initPlaytimeSession(): void {
    let base = 0
    try {
      const saved = this.loadActiveSave()
      const sec = Number(saved?.state?.playtimeSec)
      if (Number.isFinite(sec) && sec > 0) base = sec
    } catch { /* broken storage: start from 0 */ }
    this.playtimeBaseSec = base
    this.playtimeSessionStartedAt = performance.now()
    this.playtimeSessionReady = true
  }

  // ------------------------------------------------------------------ Task-111 audio experience (听山)

  /** Mount the 听山 audio guide panel (fab + overlay; input / pointer-lock handled by the app). */
  private initAudioGuide(): void {
    if (!this.audioExperience) return
    try {
      this.audioGuidePanel = new AudioGuidePanel(this.audioExperience, {
        canOpen: () => this.audioGuideCanOpen(),
        onOpen: () => {
          this.input?.releaseKeys?.()
          if (document.pointerLockElement === this.canvas) document.exitPointerLock?.()
          this.updateResumeTip()
          this.renderHud()
        },
        onClose: () => { this.updateResumeTip(); this.renderHud() },
      })
      this.audioGuidePanel.mount()
      this.audioGuidePanel.setSubtitlesEnabled(this.settings.guideSubtitles)
      this.audioExperience.setAutoGuide(this.settings.autoGuide)
    } catch (error) {
      this.errors.push('audio-guide: ' + (error instanceof Error ? (error.stack || error.message) : String(error)))
      this.audioGuidePanel = null
    }
  }

  /** 听山 panel open/close — same path as the fab, U key, Esc and window.__openworld.audioGuideToggle. */
  audioGuideToggle(force?: boolean): boolean {
    if (!this.audioGuidePanel) return false
    const want = force === undefined ? !this.audioGuidePanel.isOpen() : !!force
    if (want) {
      // CUI-08: 听山 is a playing/title overlay — never over photo mode or a station arrival.
      if (!this.audioGuideCanOpen()) return this.audioGuidePanel.isOpen()
      this.audioGuidePanel.open(); this.input?.releaseKeys?.()
    } else this.audioGuidePanel.close()
    this.updateResumeTip()
    this.renderHud()
    return this.audioGuidePanel.isOpen()
  }

  /** CUI-08: 听山 may only open from playing / title, never during photo or station arrival. */
  private audioGuideCanOpen(): boolean {
    const screen = this.gameRoot.state
    return (screen === 'playing' || screen === 'title') && this.stationArrivalPhase === 'idle' && !this.photoController.active
  }

  /** Task-111 / audio-v2: feed route + s + timeWeather + player x/z + playing flag into the audio experience every frame (cheap). */
  private tickAudioExperience(): void {
    if (!this.audioExperience) return
    try {
      let view: TimeWeatherView | null = null
      try { view = this.gameplay ? this.gameplay.timeWeatherRenderView() : null } catch { view = null }
      this.audioExperience.update({
        routeId: this.zone?.id ?? null,
        s: this.lastS,
        timeWeather: view,
        x: this.snapshot?.x ?? null,
        z: this.snapshot?.z ?? null,
        interiorId: this.interiorInsideId,
        playing: this.gameRoot.state === 'playing',
        // W42: the loaded cell-audio-v1 layer document is the primary music-movement source
        // (AudioExperience.getSection consumes it; musicSectionFor(routeId,s) is the fallback).
        layerPlan: (() => { const p = this.layerContent.audioPlanForS(this.lastS); return p ? { cellId: p.cellId, sectionId: p.sectionId } : null })(),
      })
    } catch (error) {
      this.errors.push('audio-experience: ' + (error instanceof Error ? error.message : String(error)))
    }
  }

  // ------------------------------------------------------------------ C photo / settings / pause (task-66)

  /** Mount the photo overlay, settings panel, pause menu and their entry buttons/keys. */
  private initPhotoSettingsUi(): void {
    try {
      this.photoUi = new PhotoModeUi({
        onCapture: () => { this.photoCapture() },
        onExit: () => { this.photoExit() },
        onDownload: () => { this.photoDownload() },
        onResetView: () => { this.photoResetView() },
      })
      this.photoUi.mount()
      this.settingsPanel = new SettingsPanel({
        onChange: (patch) => { this.settingsUpdate(patch) },
        onReset: () => { this.settingsReset() },
        onClose: () => { this.closeSettings() },
        onSaveManager: () => { this.openSaveManager('settings') },
      })
      this.settingsPanel.mount()
      this.settingsPanel.render(this.settings, this.settingsPanelContext())
      this.pauseMenu = new PauseMenu({
        onResume: () => { this.resumeFromPause() },
        onSettings: () => { this.openSettings() },
        onSave: () => { this.saveFromPause() },
        onSaveManager: () => { this.openSaveManager('pause') },
      })
      this.pauseMenu.mount()
      document.getElementById('settings-open-btn')?.addEventListener('click', () => this.openSettings())
      document.getElementById('settings-title-btn')?.addEventListener('click', () => this.openSettings())
      document.getElementById('photo-open-btn')?.addEventListener('click', () => { this.photoEnter() })
      this.applyAccessibilityClasses()
      this.applyHudVisibilitySettings()
      this.applyAudioVolume()
    } catch (error) {
      this.errors.push('photo-settings-init: ' + (error instanceof Error ? (error.stack || error.message) : String(error)))
    }
  }

  // ------------------------------------------------------------------ F save manager UI (task-87)

  /** Mount the save manager overlay (opened from settings 存档 button or pause 存档管理). */
  private initSaveUi(): void {
    try {
      this.saveManager = new SaveManager({
        getView: () => this.saveManagerView(),
        onExport: (slotId) => this.saveManagerExport(slotId),
        onImport: (slotId, text, filename) => this.saveManagerImport(slotId, text, filename),
        onSwitch: (slotId) => this.saveManagerSwitch(slotId),
        onDelete: (slotId) => this.saveManagerDelete(slotId),
        onRestoreBackup: (slotId, index) => this.saveManagerRestoreBackup(slotId, index),
        onClose: () => { this.closeSaveManager() },
      })
      this.saveManager.mount()
    } catch (error) {
      this.errors.push('save-ui-init: ' + (error instanceof Error ? (error.stack || error.message) : String(error)))
    }
  }

  /** Fresh slot + backup + active-slot view for SaveManager (built from the live SaveService). */
  private saveManagerView(): SaveManagerView {
    const slots = this.saveService.listSlots()
    const backups: Record<string, SaveBackupSummary[]> = {}
    for (const slot of slots) backups[slot.slotId] = this.saveService.listBackups(slot.slotId)
    return { activeSlotId: this.activeSlotId, slots, backups, storageAvailable: !!this.saveService.store }
  }

  private saveManagerDebugInfo(): SaveManagerDebugInfo {
    const view = this.saveManagerView()
    return { open: !!this.saveManager?.isOpen(), ...view }
  }

  private setActiveSlotId(slotId: string): void {
    this.activeSlotId = slotId
    writeActiveSlotId(slotId)
  }

  /** Active-slot load (auto by default → identical to SaveService.load()). */
  private loadActiveSave(): SaveEnvelopeV2 | null {
    return this.saveService.loadSlot(this.activeSlotId)
  }

  private saveSummaryLine(): string {
    try { return buildSaveManagerModel(this.saveManagerView()).summary } catch { return '—' }
  }

  private scheduleSaveReload(delayMs = 550): void {
    if (this.saveReloadTimer != null) return
    // The slot decision is already persisted: a pagehide write here would copy the OLD live state into the NEW active slot.
    this.suppressPagehideSave = true
    try {
      this.saveReloadTimer = window.setTimeout(() => { this.saveReloadTimer = null; location.reload() }, delayMs)
    } catch { /* reload is best effort; the active slot is already persisted */ }
  }

  /** Open the save manager from settings / pause (pauses first when playing). */
  openSaveManager(returnTo?: 'settings' | 'pause'): boolean {
    if (this.gameRoot.state === 'playing') this.enterPause()
    if (this.gameRoot.state !== 'paused' && this.gameRoot.state !== 'title') return false
    if (!this.saveManager) return false
    if (this.saveManager.isOpen()) return true
    const ret = returnTo ?? (this.settingsPanel?.isOpen() ? 'settings' : 'pause')
    this.saveManagerReturnTo = ret
    if (ret === 'settings') this.settingsPanel?.close()
    else this.pauseMenu?.hide()
    this.saveManager.show(this.saveManagerView())
    return true
  }

  /** Close the save manager and return to whichever overlay opened it. */
  closeSaveManager(): boolean {
    if (!this.saveManager?.isOpen()) return false
    this.saveManager.hide()
    const ret = this.saveManagerReturnTo
    this.saveManagerReturnTo = null
    if (ret === 'settings' && this.settingsPanel && (this.gameRoot.state === 'paused' || this.gameRoot.state === 'title')) {
      this.settingsPanel.open(this.settings, this.settingsPanelContext())
    } else if (this.gameRoot.state === 'paused') {
      this.pauseMenu?.show(this.pauseMenuContext())
    }
    return true
  }

  /** Hide without restoring settings/pause (screen changed underneath the overlay). */
  private forceCloseSaveManager(): void {
    this.saveManager?.hide()
    this.saveManagerReturnTo = null
  }

  saveManagerToggle(force?: boolean): boolean {
    const want = force === undefined ? !this.saveManager?.isOpen() : !!force
    return want ? this.openSaveManager() : this.closeSaveManager()
  }

  private saveManagerExport(slotId: string): SaveExportOutcome {
    try {
      if (!isValidSlotId(slotId)) return { ok: false, error: '导出失败：非法槽 id ' + slotId }
      const json = this.saveService.exportSlot(slotId)
      if (json === null) return { ok: false, error: '导出失败：该槽为空或无法读取（' + (this.saveService.lastError ?? 'empty slot') + '）。' }
      return { ok: true, json, filename: saveExportFilename(slotId) }
    } catch (error) {
      return { ok: false, error: '导出失败：' + (error instanceof Error ? error.message : String(error)) }
    }
  }

  private saveManagerImport(slotId: string, text: string, _filename?: string): SaveActionOutcome {
    if (!isValidSlotId(slotId)) return { ok: false, message: '导入失败：非法槽 id ' + slotId, details: [] }
    const result = this.saveService.importSlot(slotId, text)
    const feedback = describeImportResult(result, slotId)
    if (!result.ok) return { ok: false, message: feedback.message, details: feedback.details }
    const reload = slotId === this.activeSlotId
    if (reload) this.scheduleSaveReload(650)
    return {
      ok: true,
      message: feedback.message + (reload ? ' · 当前槽，即将重新载入…' : ' · 切换到此槽后生效'),
      details: feedback.details,
    }
  }

  private saveManagerSwitch(slotId: string): SaveActionOutcome {
    if (!isValidSlotId(slotId)) return { ok: false, message: '切换失败：非法槽 id ' + slotId }
    const slots = this.saveService.listSlots()
    if (!slots.some((slot) => slot.slotId === slotId)) return { ok: false, message: '切换失败：槽不存在 ' + slotId }
    if (slotId === this.activeSlotId) return { ok: true, message: '已经是当前槽：' + saveSlotLabel(slotId) }
    if (this.gameRoot.state === 'paused') this.persistProgress('slot-switch')
    this.setActiveSlotId(slotId)
    this.scheduleSaveReload(550)
    return { ok: true, message: '已切换当前槽 → 「' + saveSlotLabel(slotId) + '」；正在重新载入页面…' }
  }

  private saveManagerDelete(slotId: string): SaveActionOutcome {
    if (!isValidSlotId(slotId)) return { ok: false, message: '删除失败：非法槽 id ' + slotId }
    const label = saveSlotLabel(slotId)
    const wasActive = slotId === this.activeSlotId
    const removed = this.saveService.deleteSlot(slotId)
    if (!removed) return { ok: false, message: '删除失败：「' + label + '」是空槽（没有可删除的存档）。' }
    if (wasActive) {
      this.setActiveSlotId(nextActiveSlotAfterDelete(this.activeSlotId, slotId))
      this.scheduleSaveReload(600)
      return { ok: true, message: '已删除「' + label + '」及其备份；当前槽改为「' + saveSlotLabel(this.activeSlotId) + '」，正在重新载入…' }
    }
    return { ok: true, message: '已删除「' + label + '」及其备份。' }
  }

  private saveManagerRestoreBackup(slotId: string, index: number): SaveActionOutcome {
    if (!isValidSlotId(slotId)) return { ok: false, message: '恢复失败：非法槽 id ' + slotId }
    const envelope = this.saveService.restoreBackup(slotId, index)
    if (!envelope) return { ok: false, message: '恢复备份失败：' + (this.saveService.lastError ?? '未知错误'), details: [] }
    const isActive = slotId === this.activeSlotId
    if (isActive) this.scheduleSaveReload(650)
    return {
      ok: true,
      message: '已恢复「' + saveSlotLabel(slotId) + '」备份 #' + (index + 1) + '（revision ' + envelope.state.revision + ' · s ' + envelope.state.s.toFixed(1) + ' m）'
        + (isActive ? '；当前槽，正在重新载入…' : '；切换到此槽后生效'),
      details: [],
    }
  }

  // ------------------------------------------------------------------ C route map / keybinds (task-73)

  /** Mount the route map overlay + HUD/title entries (pure DOM/CSS, no external assets). */
  private initMapUi(): void {
    try {
      this.mapPanel = new MapPanel({
        onOpen: () => { this.openMap() },
        onClose: () => { this.closeMap() },
        onSelectStation: (stationId) => {
          void this.gotoStationFromMap(stationId).catch((error) => {
            this.errors.push('map-goto: ' + (error instanceof Error ? error.message : String(error)))
          })
        },
      })
      this.mapPanel.mount()
      this.mapPanel.setKeyLabel(keybindCodeLabel(this.settings.keybinds.map))
    } catch (error) {
      this.errors.push('map-init: ' + (error instanceof Error ? (error.stack || error.message) : String(error)))
    }
  }

  /** Pure map model from the live zone guide, player snapshot and settings keymap. */
  private mapModel(): MapModel {
    return buildMapModel({
      routeId: this.zone?.id ?? 'unknown',
      routeTitle: this.zoneDisplayTitle(),
      sMin: this.zone?.guide?.sMin ?? 0,
      sMax: this.zone?.guide?.sMax ?? 0,
      s: this.lastS,
      lateral: this.lastLateral,
      x: this.snapshot?.x ?? 0,
      y: this.snapshot?.y ?? 0,
      z: this.snapshot?.z ?? 0,
      yaw: this.input?.yaw ?? 0,
      mapKeyCode: this.settings.keybinds.map,
    })
  }

  mapDebugInfo(): MapDebugInfo {
    return { ...this.mapModel(), open: !!this.mapPanel?.isOpen() }
  }

  /** playing/title → map overlay. Releases pointer lock; the lock-loss handler skips pausing while the map is open. */
  openMap(): boolean {
    const screen = this.gameRoot.state
    if (screen !== 'playing' && screen !== 'title') return false
    if (this.stationArrivalPhase !== 'idle') return false
    if (!this.mapPanel) return false
    if (this.gameplayUi?.isJournalOpen() || this.gameplayUi?.isShopOpen()) return false
    if (this.photoController.active || this.settingsPanel?.isOpen() || this.saveManager?.isOpen()) return false
    if (this.mapPanel.isOpen()) return true
    this.input.releaseKeys()
    this.mapPanel.show(this.mapModel())
    if (document.pointerLockElement === this.canvas) document.exitPointerLock?.()
    this.updateResumeTip()
    return true
  }

  closeMap(): boolean {
    if (!this.mapPanel?.isOpen()) return false
    this.mapPanel.hide()
    this.updateResumeTip()
    this.renderHud()
    return true
  }

  mapToggle(force?: boolean): boolean {
    const want = force === undefined ? !this.mapPanel?.isOpen() : !!force
    return want ? this.openMap() : this.closeMap()
  }

  // ------------------------------------------------------------------ W1/W2 (task-112): map travel + edge guard

  /**
   * W1: map → station travel entry (both SVG node and 26-row list funnel here).
   * Closes the map, enters playing from the title if needed, then takes the existing guided-arrival
   * path (tourEnterStation: LOD0 + tour overlay + stationAnchor landing). Without a tour runtime
   * (internal QA deep links) it falls back to teleportAtS(station.s) in walk mode. If the anchor
   * landing is not grounded, landingOffsets() tries nearby s/lateral candidates.
   */
  async gotoStationFromMap(stationId: string): Promise<MapTravelResult> {
    const station = MAP_STATIONS.find((s) => s.id === stationId)
    if (!station) {
      const bad: MapTravelResult = { ok: false, stationId, mode: 'error', s: 0, x: 0, y: 0, z: 0, grounded: false, fallRespawns: this.fallRespawns, error: 'unknown-station' }
      this.lastMapTravel = bad
      return bad
    }
    if (this.mapTravelInFlight) {
      return this.lastMapTravel ?? { ok: false, stationId, mode: 'error', s: 0, x: 0, y: 0, z: 0, grounded: false, fallRespawns: this.fallRespawns, error: 'in-flight' }
    }
    this.mapTravelInFlight = true
    try {
      this.closeMap()
      if (this.gameRoot.state === 'title' || this.gameRoot.state === 'paused') this.startForTest()
      if (this.entryVistaOwns()) this.entryVistaClose()
      if (this.gameRoot.state === 'photo') this.photoExit()
      let mode: MapTravelResult['mode'] = 'walk'
      let landed = false
      const visitable = !!(this.tour && this.attractionRegistry && this.landmarkRuntime && this.attractionRegistry.visitable(stationId))
      // W1 (task-118, user feedback): land in FRONT of the attraction, 15 m before the station
      // anchor (daimiao = 正阳门外 entry-vista spawn), facing the landmark — the landmark is
      // visible ahead and the capsule is no longer inside a gateway/model.
      if (visitable) {
        // W17 (task-126): map click → cinematic station arrival. This wraps tourEnterStation +
        // landInFrontOfStation (same W1 landing contract) in an ink veil → 御道飞览 camera move →
        // station name → third-person walking handover. Skippable (click / Space / Esc).
        landed = await this.playStationArrival(stationId)
        mode = landed ? 'tour' : 'walk'
      }
      if (!landed) {
        // Walk-mode fallback: same front-of-station landing without the tour runtime.
        if (mode === 'tour') this.tourLeave(false)
        landed = await this.landInFrontOfStation(stationId, station.s)
        if (!landed) {
          const base = Math.max(this.zone.guide.sMin, Math.min(this.zone.guide.sMax, station.s - MAP_STATION_APPROACH_M))
          for (const off of landingOffsets().slice(1)) {
            const s = Math.max(this.zone.guide.sMin, Math.min(this.zone.guide.sMax, base + off.ds))
            await this.zone.ensureCoverage?.(s, this.player?.feet)
            for (let attempt = 0; attempt < 3 && !landed; attempt++) {
              this.teleportAtS(s, off.lateral)
              landed = this.state().grounded
            }
            if (landed) break
          }
        }
        mode = 'walk'
        this.toast('已到 ' + station.name + ' 前方 · 可继续步行')
      }
      this.closeMap()
      const st = this.state()
      const result: MapTravelResult = {
        ok: landed,
        stationId,
        mode,
        s: +st.s.toFixed(2),
        x: +st.x.toFixed(2),
        y: +st.y.toFixed(2),
        z: +st.z.toFixed(2),
        grounded: st.grounded,
        fallRespawns: st.fallRespawns,
        error: landed ? undefined : 'landing-not-grounded',
      }
      this.lastMapTravel = result
      this.renderHud()
      return result
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      this.errors.push('map-travel: ' + msg)
      this.toast('前往景点失败：' + msg)
      const st = this.state()
      const result: MapTravelResult = { ok: false, stationId, mode: 'error', s: +st.s.toFixed(2), x: +st.x.toFixed(2), y: +st.y.toFixed(2), z: +st.z.toFixed(2), grounded: st.grounded, fallRespawns: st.fallRespawns, error: msg }
      this.lastMapTravel = result
      return result
    } finally {
      this.mapTravelInFlight = false
    }
  }

  mapTravelDebug(): { inFlight: boolean; last: MapTravelResult | null } {
    return { inFlight: this.mapTravelInFlight, last: this.lastMapTravel }
  }

  // ------------------------------------------------------------------ W17 (task-126): cinematic station arrival

  private ensureStationArrivalCine(): StationArrivalCine {
    if (!this.stationArrivalCine) {
      this.stationArrivalCine = new StationArrivalCine({ onSkip: () => { this.requestStationArrivalSkip() } })
      this.stationArrivalCine.mount()
    }
    return this.stationArrivalCine
  }

  /** W17: skip (click/Space/Esc/API). Returns true if the current arrival was (already) skipped. */
  private requestStationArrivalSkip(): boolean {
    if (this.stationArrivalPhase === 'idle' || !this.stationArrivalCine?.isActive()) return false
    if (this.stationArrivalSkipped) return true
    this.stationArrivalSkipped = true
    this.stationArrivalSkippedAt = performance.now()
    this.stationArrivalCine.skip()
    return true
  }

  /** Poll a cinematic wait; ends early when the current arrival is skipped. */
  private stationArrivalSleep(ms: number, seq: number): Promise<void> {
    return new Promise<void>((resolve) => {
      const t0 = performance.now()
      const tick = (): void => {
        if (seq !== this.stationArrivalSeq || this.stationArrivalSkipped || performance.now() - t0 >= ms) { resolve(); return }
        window.setTimeout(tick, 24)
      }
      tick()
    })
  }

  /**
   * W17: map → station cinematic arrival (called by gotoStationFromMap / enterStationCine).
   *   1. ink veil covers the screen (landmark load + teleport happen behind it)
   *   2. reveal: station name / chapter / 海拔 + 御道 elevation rail draw; the camera glides
   *      from the station's authored arrival view to the third-person approach pose
   *   3. out: scrim fades and walking is handed back (cameraMode = 'third', tour = walk)
   * Skippable at any moment (click / Space / Enter / Esc → fast-forward, same landing).
   */
  private async playStationArrival(stationId: string): Promise<boolean> {
    const a = MAP_STATIONS.find((s) => s.id === stationId)
    if (!a || !this.tour || !this.attractionRegistry || !this.landmarkRuntime) return false
    const seq = ++this.stationArrivalSeq
    this.stationArrivalSkipped = false
    this.stationArrivalSkippedAt = null
    this.stationArrivalPhase = 'veil'
    this.stationArrivalStationId = stationId
    this.stationArrivalStartedAt = performance.now()
    this.stationArrivalFinishedAt = null
    this.stationArrivalFlight = null
    const cine = this.ensureStationArrivalCine()
    const info = buildStationArrivalInfo(stationId, this.lastS)
    if (info) cine.show(info)
    document.body.classList.add('station-arrival-active')
    this.input.releaseKeys()
    if (document.pointerLockElement === this.canvas) document.exitPointerLock?.()
    let landed = false
    try {
      await this.stationArrivalSleep(240, seq)
      await this.tourEnterStation(stationId)
      if (seq !== this.stationArrivalSeq) return false
      const fromPose = this.tour.pose() ?? this.captureWalkCameraPose()
      landed = await this.landInFrontOfStation(stationId, a.s)
      if (!landed) {
        this.tourLeave(false)
        this.stationArrivalPhase = 'out'
        await cine.finish(true)
        this.stationArrivalPhase = 'idle'
        this.stationArrivalFinishedAt = performance.now()
        return false
      }
      // 交还行走：leave the guided tour; show the third-person avatar at the station approach.
      this.tourLeave(false)
      this.setCameraMode('third')
      this.updateCameraFromState(0)
      const toPose = this.captureWalkCameraPose()
      this.stationArrivalPhase = 'reveal'
      cine.reveal()
      if (fromPose && toPose && !this.stationArrivalSkipped) {
        this.stationArrivalFlight = { from: fromPose, to: toPose, startedAt: performance.now(), ms: STATION_ARRIVAL_FLIGHT_MS }
      }
      await this.stationArrivalSleep(STATION_ARRIVAL_FLIGHT_MS + 60, seq)
      this.stationArrivalFlight = null
      this.updateCameraFromState(0)
      this.stationArrivalPhase = 'out'
      await cine.finish(this.stationArrivalSkipped)
      this.stationArrivalPhase = 'idle'
      this.stationArrivalFinishedAt = performance.now()
      this.updateResumeTip()
      this.renderHud()
      this.toast('已到 ' + a.name + ' 前方 · 可继续步行')
      return true
    } finally {
      if (seq === this.stationArrivalSeq) {
        this.stationArrivalFlight = null
        this.stationArrivalPhase = 'idle'
        document.body.classList.remove('station-arrival-active')
      }
    }
  }

  stationArrivalDebug(): StationArrivalDebugInfo {
    const snap = this.stationArrivalCine?.snapshot() ?? { active: false, phase: 'idle' as const, stationId: null, skipped: false, skipCount: 0, shownAt: null, revealedAt: null, finishedAt: null }
    const cam = this.camera
    const f = this.stationArrivalFlight
    return {
      ...snap,
      phase: this.stationArrivalPhase,
      stationId: this.stationArrivalStationId,
      skipped: this.stationArrivalSkipped,
      startedAt: this.stationArrivalStartedAt,
      finishedAt: this.stationArrivalFinishedAt,
      elapsedMs: this.stationArrivalStartedAt != null ? Math.round((this.stationArrivalFinishedAt ?? performance.now()) - this.stationArrivalStartedAt) : null,
      flightActive: !!f,
      flightFrom: f ? { x: +f.from.position.x.toFixed(2), y: +f.from.position.y.toFixed(2), z: +f.from.position.z.toFixed(2) } : null,
      camera: cam ? { x: +cam.position.x.toFixed(2), y: +cam.position.y.toFixed(2), z: +cam.position.z.toFixed(2), fov: +cam.fov.toFixed(1) } : null,
    }
  }

  /**
   * W1 (task-118, user feedback): land in front of the station and face it.
   *  - normal stations: 15 m BEFORE the anchor on the guide centreline (grounded, fenced by the
   *    same collision pre-check as before) and yaw points AT the anchor so the attraction is in
   *    view; walking forward still follows the route toward the station.
   *  - daimiao: the 正阳门外 entry-vista spawn (48 m before the gate), facing the gate.
   * Retries teleportAtS until the warm-up support reports grounded (first try can be false).
   */
  private async landInFrontOfStation(stationId: string, stationS: number): Promise<boolean> {
    if (stationId === 'daimiao') {
      const sp = ENTRY_VISTA.spawn
      const spawnS = this.zone.guide.nearest(sp.x, sp.z).s
      await this.zone.ensureCoverage?.(spawnS, this.player?.feet)
      for (let attempt = 0; attempt < 4; attempt++) {
        this.teleportAtPoint(sp.x, sp.z, sp.y)
        this.setView(sp.yawRad, sp.pitchRad)
        if (this.state().grounded) {
          this.tour?.setExternalCamera(this.captureWalkCameraPose())
          return true
        }
      }
      return false
    }
    // W24 (task-142): map arrival lands at the surveyed outside-gate viewpoint — a route point
    // BEFORE the station with capsule clearance and an unobstructed view of the site
    // (world-src/panorama/site-arrival-landings.json), not the old s−15 point that sat INSIDE
    // the gate/hall on stations whose route cuts through the shell.
    const landing = siteArrivalLandingFor(stationId)
    if (landing) {
      const target = Math.max(this.zone.guide.sMin, Math.min(this.zone.guide.sMax, landing.s))
      await this.zone.ensureCoverage?.(target, this.player?.feet)
      for (let attempt = 0; attempt < 4; attempt++) {
        this.teleportAtS(target)
        if (!this.state().grounded) continue
        this.setView(landing.yawRad, landing.pitchRad)
        this.tour?.setExternalCamera(this.captureWalkCameraPose())
        return true
      }
    }
    // Fallback (no dataset record / landing didn't settle): the pre-W24 s−15 approach.
    const target = Math.max(this.zone.guide.sMin, Math.min(this.zone.guide.sMax, stationS - MAP_STATION_APPROACH_M))
    await this.zone.ensureCoverage?.(target, this.player?.feet)
    const a = MAP_STATIONS.find((m) => m.id === stationId)
    for (let attempt = 0; attempt < 4; attempt++) {
      this.teleportAtS(target)
      if (!this.state().grounded) continue
      if (a) {
        const st = this.state()
        this.setView(Math.atan2(a.x - st.x, a.z - st.z), -0.02)
      }
      this.tour?.setExternalCamera(this.captureWalkCameraPose())
      return true
    }
    return false
  }

  /** W2: downward ground probe for the edge guard (Havok probe channel vs blocking layers). */
  private guardGroundHit(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): { hit: boolean; y: number | null; name: string } {
    try {
      const pe = this.scene.getPhysicsEngine() as unknown as {
        raycast?: (a: Vector3, b: Vector3, q: object) => { hasHit?: boolean; hitPointWorld?: { y: number }; body?: { transformNode?: { name?: string } } } | null
      } | null
      if (!pe || typeof pe.raycast !== 'function') return { hit: false, y: null, name: '' }
      const res = pe.raycast(new Vector3(from.x, from.y, from.z), new Vector3(to.x, to.y, to.z), { membership: 0x0800, collideWith: 0x000f, shouldHitTriggers: false })
      const hit = !!res && res.hasHit === true
      const name = hit && res && res.body && res.body.transformNode && typeof res.body.transformNode.name === 'string' ? res.body.transformNode.name : ''
      return { hit, y: hit && res && res.hitPointWorld ? res.hitPointWorld.y : null, name }
    } catch {
      return { hit: false, y: null, name: '' }
    }
  }

  /**
   * W2: restore the last-safe point after a real fall. Deliberately does NOT touch fallRespawns
   * and never calls resetPlayer()/spawn. The capsule is re-seated with zero velocity.
   */
  private restoreToGuardSafe(safe: TravelGuardSafe, yaw: number, pitch: number): void {
    this.player.teleport(new Vector3(safe.x, safe.y, safe.z))
    const info = this.zone.guide.nearest(safe.x, safe.z, safe.s)
    this.lastS = info.s
    this.lastLateral = info.lateral
    this.gameplay?.setS(this.lastS)
    this.zone.tickStreaming?.(this.lastS, this.player?.feet)
    this.snapshot = this.player.snapshot(yaw, pitch)
    this.lastAutoYaw = yaw
    this.updateAvatarFromSnapshot(0)
    this.cameraRig?.reset()
    this.updateCameraFromState()
    this.syncNpcPopulation(true)
    this.renderHud()
  }

  travelGuardDebug(): TravelGuardStatus {
    if (!this.travelGuard) {
      return { enabled: false, edgeStops: 0, edgeBlockedTicks: 0, recoveries: 0, lastReason: null, safe: null, probeAheadM: 0, maxStepDownM: 0, fallbackDropM: 0, fallbackAirS: 0 }
    }
    return this.travelGuard.status(this.guardEnabled)
  }

  private qualityNote(): string {
    const q = this.quality
    if (!q) return '画境档位在下次载入时生效。'
    const urlQ = new URLSearchParams(location.search).get('quality')
    let note = '画境档位将在下次载入时生效'
    if (urlQ) note += '（此刻的档位来自网址参数）'
    return note + '。'
  }

  private settingsPanelContext(): SettingsPanelContext {
    const q = this.quality
    const fov = this.camera?.fov ?? this.settings.fov
    const sens = this.input ? this.input.sensitivity / 0.0022 : this.settings.sensitivity
    const presetId = deriveQualityPreset(this.settings)
    const presetLabel = presetId === 'custom' ? '自定义' : qualityPresetDef(presetId)?.label ?? presetId
    return {
      qualityNote: this.qualityNote(),
      effectiveLine: '此刻山行：' + (q ? (q.backend === 'webgpu' ? '极致画境' : q.tier === 'high' ? '丰润画境' : '标准画境') : '—') + ' · 观景 ' + (this.cameraMode === 'third' ? '第三人称 · 回望身影' : '第一人称 · 身临其境') + ' · 视野 ' + Math.round(fov * 180 / Math.PI) + '° · 灵敏度 ' + sens.toFixed(2) + '× · 画境预设 ' + presetLabel,
      saveSummary: this.saveSummaryLine(),
      panoLiveLine: this.panoLiveLine(),
    }
  }

  /** task-99: one-line live effective readout shown inside the 全景体验 section. */
  private panoLiveLine(): string {
    const s = this.settings
    const q = this.quality
    const rw = this.engine ? Math.round(this.engine.getRenderWidth()) : null
    const rh = this.engine ? Math.round(this.engine.getRenderHeight()) : null
    const lod = this.landmarkRuntime ? this.landmarkRuntime.lod0DistanceM : s.landmarkLodDistanceM
    const npc = this.npcPopulation ? this.npcPopulation.viewDistanceM : null
    const parts = [
      '此刻生效',
      rw != null && rh != null ? '画面 ' + rw + '×' + rh : null,
      q ? '精细 ' + q.effectivePixelRatio.toFixed(2) + '×' : null,
      '远山 ' + Math.round(s.viewDistanceM) + ' m',
      '近景 ' + Math.round(lod) + ' m',
      npc == null ? '山客 —（此段无街市山客）' : '山客 ' + Math.round(npc) + ' m',
      s.showTimeWeatherHud ? '节气天气 开' : '节气天气 关',
      s.timeCycleEnabled !== false ? '昼夜 流转' : '昼夜 定格',
      s.weatherEnabled !== false ? '天气 流转' : '天气 常晴',
      s.moonlightEnabled !== false ? '月光 开' : '月光 关',
    ]
    return parts.filter((part): part is string => part != null).join(' · ')
  }

  private pauseMenuContext(): PauseMenuContext {
    return { routeTitle: this.zoneDisplayTitle(), s: this.lastS, routeMaxS: this.zone?.guide?.sMax }
  }

  /** Toggle the four accessibility body classes owned by GameSettings. */
  private applyAccessibilityClasses(): void {
    const active = accessibilityClassNames(this.settings)
    for (const cls of ACCESSIBILITY_CLASS_NAMES) document.body.classList.toggle(cls, active.includes(cls))
  }

  /** task-99: showTimeWeatherHud → body class; CSS hides only the strip, the world clock keeps running. */
  private applyHudVisibilitySettings(): void {
    const active = hudClassNames(this.settings)
    for (const cls of HUD_CLASS_NAMES) document.body.classList.toggle(cls, active.includes(cls))
  }

  private timeWeatherHudVisible(): boolean {
    const el = document.getElementById('gp-twhud')
    if (!el) return false
    return !el.classList.contains('is-hidden') && getComputedStyle(el).display !== 'none'
  }

  /** task-99: live render scale = hardware scaling + resize; keeps QualityReport in sync. */
  private applyRenderScaleSetting(): void {
    if (!this.engine || !this.quality) return
    if (Math.abs(this.quality.renderScale - this.settings.renderScale) < 1e-9) return
    try {
      const applied = applyRenderScale(this.engine, this.quality.tier, this.quality.devicePixelRatio, this.settings.renderScale)
      this.quality = {
        ...this.quality,
        renderScale: applied.renderScale,
        basePixelRatio: applied.basePixelRatio,
        effectivePixelRatio: applied.effectivePixelRatio,
        hardwareScaling: applied.hardwareScaling,
      }
      this.populateQualityUI()
    } catch (error) {
      this.errors.push('render-scale: ' + (error instanceof Error ? error.message : String(error)))
    }
  }

  /** task-99: landmark LOD0 threshold retunes and re-classifies against the live camera at once. */
  private applyLandmarkLodSetting(): void {
    if (!this.landmarkRuntime) return
    if (this.landmarkRuntime.lod0DistanceM === this.settings.landmarkLodDistanceM) return
    try { this.landmarkRuntime.setLod0DistanceM(this.settings.landmarkLodDistanceM) } catch (error) {
      this.errors.push('landmark-lod: ' + (error instanceof Error ? error.message : String(error)))
    }
  }

  /** task-99: street NPC LOD view distance → runtime override + fresh classification. */
  private applyNpcViewDistanceSetting(): void {
    if (!this.npcPopulation) return
    if (this.npcPopulation.viewDistanceM === this.settings.npcViewDistanceM) return
    if (!this.npcPopulation.setViewDistance(this.settings.npcViewDistanceM)) return
    this.npcPopulation.resetLod()
    this.syncNpcPopulation(true)
  }

  /** Settings.volume is the canonical mix: push it to the app AudioBus (which persists its own copy too). */
  private applyAudioVolume(): void {
    if (!this.audioBus) return
    try { this.audioBus.setVolumes({ ...this.settings.volume }) } catch (error) { this.errors.push('audio-volume: ' + (error instanceof Error ? error.message : String(error))) }
  }

  private applySettingsToRuntime(): void {
    const s = this.settings
    this.applyAccessibilityClasses()
    this.applyHudVisibilitySettings()
    this.applyAudioVolume()
    this.avatarFootsteps?.setVolume(this.avatarFootstepVolume())
    // Audio-v2: proximity auto narration + walking subtitle toggles (instant, persisted).
    if (this.audioExperience) {
      try { this.audioExperience.setAutoGuide(s.autoGuide) } catch (error) { this.errors.push('audio-autoguide: ' + (error instanceof Error ? error.message : String(error))) }
    }
    if (this.audioGuidePanel) {
      try { this.audioGuidePanel.setSubtitlesEnabled(s.guideSubtitles) } catch (error) { this.errors.push('audio-subtitles: ' + (error instanceof Error ? error.message : String(error))) }
    }
    if (this.input) {
      this.input.sensitivity = 0.0022 * s.sensitivity
      this.input.invertY = s.invertY
    }
    if (this.cameraRig && this.cameraMode !== s.viewMode) this.setCameraMode(s.viewMode)
    if (this.camera && this.gameRoot.state !== 'photo') this.camera.fov = s.fov
    if (this.camera) this.applyLandscapeCameraClip()
    this.applyRenderScaleSetting()
    this.applyLandmarkLodSetting()
    this.applyNpcViewDistanceSetting()
    // Night/moonlight feedback (2026-12-20): live 时间 / 天气 / 月光 toggles.
    this.applyTimeWeatherSettings()
    // C keybinds (task-73): keep HUD entry labels in sync with the live keymap.
    if (this.mapPanel) this.mapPanel.setKeyLabel(keybindCodeLabel(s.keybinds.map))
    const photoBtn = document.getElementById('photo-open-btn')
    if (photoBtn) photoBtn.textContent = '留影 ' + keybindCodeLabel(s.keybinds.photo)
  }

  /** Apply a partial settings patch: persist, push runtime effects, re-render the panel. */
  settingsUpdate(patch: SettingsPatch): GameSettings {
    this.settings = applySettingsPatch(this.settings, patch)
    this.settingsService.save(this.settings)
    this.applySettingsToRuntime()
    this.settingsPanel?.render(this.settings, this.settingsPanelContext())
    return this.settings
  }

  settingsReset(): GameSettings {
    return this.settingsUpdate(DEFAULT_SETTINGS)
  }

  settingsDebug(): SettingsDebugInfo {
    const s = this.settings
    return {
      settings: { ...s, volume: { ...s.volume } },
      defaults: { ...DEFAULT_SETTINGS, volume: { ...DEFAULT_SETTINGS.volume } },
      stored: this.settingsService.hasSaved(),
      panelOpen: !!this.settingsPanel?.isOpen(),
      pauseOpen: !!this.pauseMenu?.isOpen(),
      mapOpen: !!this.mapPanel?.isOpen(),
      saveManagerOpen: !!this.saveManager?.isOpen(),
      activeSlotId: this.activeSlotId,
      effective: {
        cameraMode: this.cameraMode,
        cameraFov: this.camera ? Math.round(this.camera.fov * 1000) / 1000 : s.fov,
        inputSensitivity: this.input ? this.input.sensitivity : 0.0022 * s.sensitivity,
        invertY: this.input ? this.input.invertY : s.invertY,
        qualityRequested: this.quality?.requested ?? 'unknown',
        qualityTier: this.quality?.tier ?? 'unknown',
        qualityBackend: this.quality?.backend ?? 'unknown',
        qualityNote: this.qualityNote(),
        volume: this.audioBus ? this.audioBus.getVolumes() : null,
        accessibilityClasses: accessibilityClassNames(s),
        qualityPreset: deriveQualityPreset(s),
        renderScale: this.quality?.renderScale ?? s.renderScale,
        basePixelRatio: this.quality?.basePixelRatio ?? 0,
        effectivePixelRatio: this.quality?.effectivePixelRatio ?? 0,
        hardwareScaling: this.quality?.hardwareScaling ?? 0,
        renderWidth: this.engine ? Math.round(this.engine.getRenderWidth()) : 0,
        renderHeight: this.engine ? Math.round(this.engine.getRenderHeight()) : 0,
        cameraMaxZ: this.camera ? this.camera.maxZ : s.viewDistanceM,
        landmarkLodDistanceM: this.landmarkRuntime ? this.landmarkRuntime.lod0DistanceM : null,
        npcViewDistanceM: this.npcPopulation ? this.npcPopulation.viewDistanceM : null,
        showTimeWeatherHud: s.showTimeWeatherHud,
        timeWeatherHudVisible: this.timeWeatherHudVisible(),
        timeCycleEnabled: s.timeCycleEnabled !== false,
        weatherEnabled: s.weatherEnabled !== false,
        moonlightEnabled: s.moonlightEnabled !== false,
        timeCyclePinned: this.timeCyclePinned,
        weatherSettingForcedClear: this.weatherSettingForcedClear,
      },
    }
  }

  /** Screen-level body classes + pause/settings visibility. */
  private onOverlayScreenChange(screen: GameScreen): void {
    document.body.classList.toggle('is-paused', screen === 'paused')
    document.body.classList.toggle('photo-mode', screen === 'photo')
    if (screen === 'paused') {
      if (this.settingsPanel?.isOpen()) this.pauseMenu?.hide()
      else this.pauseMenu?.show(this.pauseMenuContext())
    } else {
      this.pauseMenu?.hide()
    }
    if (screen !== 'paused' && screen !== 'title' && this.settingsPanel?.isOpen()) this.settingsPanel.close()
    if (screen !== 'playing' && screen !== 'title' && this.mapPanel?.isOpen()) this.closeMap()
    if (screen !== 'playing' && screen !== 'title' && this.audioGuidePanel?.isOpen()) this.audioGuidePanel.close()
    if (screen !== 'paused' && screen !== 'title' && this.saveManager?.isOpen()) this.forceCloseSaveManager()
  }

  /** Open the settings modal: from title, or from paused (opening while playing pauses first). */
  private openSettings(): void {
    if (this.gameRoot.state === 'playing') this.enterPause()
    const screen = this.gameRoot.state
    if (screen !== 'paused' && screen !== 'title') return
    this.pauseMenu?.hide()
    this.settingsPanel?.open(this.settings, this.settingsPanelContext())
  }

  private closeSettings(): void {
    if (!this.settingsPanel?.isOpen()) return
    this.settingsPanel.close()
    if (this.gameRoot.state === 'paused') this.pauseMenu?.show(this.pauseMenuContext())
  }

  /** Esc in Playing (or the settings HUD button, or pointer lock loss) → paused + pause menu. */
  private enterPause(): void {
    if (this.gameRoot.state !== 'playing') return
    this.input.releaseKeys()
    // GA-03: kill residual horizontal velocity now — fixedTick is frozen while paused, so the
    // pre-pause momentum would otherwise resume as a slide. (Player is optional in early states.)
    this.player?.haltHorizontal?.()
    this.gameRoot.transition('paused')
    if (document.pointerLockElement === this.canvas) document.exitPointerLock?.()
    this.setPauseSaveNote(this.persistProgress('pause'))
  }

  private resumeFromPause(): void {
    if (this.gameRoot.state !== 'paused') return
    if (this.settingsPanel?.isOpen()) this.closeSettings()
    this.gameRoot.transition('playing')
    this.input.releaseKeys()
    this.updateResumeTip()
    try { void Promise.resolve(this.canvas.requestPointerLock?.()).catch(() => {}) } catch { /* pointer lock is optional */ }
  }

  private saveFromPause(): void {
    this.setPauseSaveNote(this.persistProgress('pause-menu'))
  }

  /** CUI-05: pause-menu save note mirrors the real outcome of the write (no false success). */
  private setPauseSaveNote(ok: boolean): void {
    if (!this.pauseMenu) return
    if (ok) this.pauseMenu.setSaveNote('已保存此程山行 · ' + new Date().toLocaleTimeString())
    else this.pauseMenu.setSaveNote('保存失败：' + (this.lastSaveError ?? '存储空间不足') + ' · 进度未写入，可稍后重试「记下此程」')
  }

  /** Keys owned by the photo screen. Consumes every key so gameplay/B5 toggles never leak in. */
  private handlePhotoKey(code: string): boolean {
    if (this.gameRoot.state !== 'photo') return false
    switch (code) {
      case 'Escape': case 'KeyP': this.photoExit(); break
      case 'ArrowLeft': this.photoController.nudgeYaw(PHOTO_ARROW_YAW); this.afterPhotoViewChange(); break
      case 'ArrowRight': this.photoController.nudgeYaw(-PHOTO_ARROW_YAW); this.afterPhotoViewChange(); break
      case 'ArrowUp': this.photoController.nudgePitch(PHOTO_ARROW_PITCH); this.afterPhotoViewChange(); break
      case 'ArrowDown': this.photoController.nudgePitch(-PHOTO_ARROW_PITCH); this.afterPhotoViewChange(); break
      case 'KeyW': this.photoController.dolly(PHOTO_DOLLY_STEP, 0); this.afterPhotoViewChange(); break
      case 'KeyS': this.photoController.dolly(-PHOTO_DOLLY_STEP, 0); this.afterPhotoViewChange(); break
      case 'KeyA': this.photoController.dolly(0, -PHOTO_STRAFE_STEP); this.afterPhotoViewChange(); break
      case 'KeyD': this.photoController.dolly(0, PHOTO_STRAFE_STEP); this.afterPhotoViewChange(); break
      case 'KeyR': this.photoResetView(); break
      case 'Enter': case 'NumpadEnter': this.photoCapture(); break
      case 'Equal': case 'NumpadAdd': this.photoController.zoomBy(-120); this.afterPhotoViewChange(); break
      case 'Minus': case 'NumpadSubtract': this.photoController.zoomBy(120); this.afterPhotoViewChange(); break
      default: break
    }
    return true
  }

  /** playing → photo: hide HUD (body.photo-mode), release pointer lock, seed photo view from the camera. */
  photoEnter(): boolean {
    if (this.overviewCineActive) return false
    if (this.gameRoot.state !== 'playing' || this.photoController.active) return false
    // CUI-07: the station arrival cinematic owns the screen until its reveal/out completes.
    if (this.stationArrivalPhase !== 'idle') return false
    if (this.gameplayUi?.isJournalOpen() || this.gameplayUi?.isShopOpen()) return false
    if (this.saveManager?.isOpen()) return false
    // Panorama P1: when a station tour owns the camera, seed photo mode from the tour view
    // (not from the player capsule's walk yaw, which guided/orbit intentionally leave untouched).
    const tourPose = this.tourCameraOwned() && this.tour ? this.tour.pose() : null
    if (tourPose) {
      this.photoController.enter({ yaw: tourPose.yaw, pitch: tourPose.pitch, fov: tourPose.fov, position: { x: tourPose.position.x, y: tourPose.position.y, z: tourPose.position.z } })
    } else {
      const pose = this.cameraPose
      const pos = pose ? pose.position : this.camera.position
      this.photoController.enter({ yaw: this.input.yaw, pitch: this.input.pitch, fov: this.camera.fov, position: { x: pos.x, y: pos.y, z: pos.z } })
    }
    this.input.releaseKeys()
    this.gameRoot.transition('photo')
    this.tour?.setPhotoActive(true)
    if (document.pointerLockElement === this.canvas) document.exitPointerLock?.()
    this.photoUi?.show(this.photoController.view())
    this.applyPhotoCamera()
    this.resetHudTimer()
    this.syncAvatarVisibility()
    return true
  }

  photoExit(): boolean {
    if (this.gameRoot.state !== 'photo' || !this.photoController.active) return false
    this.photoController.exit()
    this.photoUi?.hide()
    this.tour?.setPhotoActive(false)
    this.gameRoot.transition('playing')
    this.input.releaseKeys()
    if (this.tourCameraOwned()) {
      // Back from photo into the station view that was active before the capture.
      this.applyTourCamera()
      this.tourOverlay?.render(this.tour?.snapshot() ?? null)
    } else {
      this.camera.fov = this.settings.fov
      this.updateCameraFromState()
    }
    this.updateResumeTip()
    this.syncAvatarVisibility()
    this.renderHud()
    return true
  }

  /** Write the photo view onto the FreeCamera (position + look target + fov). */
  private applyPhotoCamera(): void {
    if (!this.camera) return
    const view = this.photoController.view()
    if (!view.active) return
    const f = cameraForward(view.yaw, view.pitch)
    this.camera.position.set(view.position.x, view.position.y, view.position.z)
    this.camera.setTarget(new Vector3(view.position.x + f.x, view.position.y + f.y, view.position.z + f.z))
    this.camera.fov = view.fov
  }

  private afterPhotoViewChange(): void {
    if (!this.photoController.active) return
    this.applyPhotoCamera()
    this.photoUi?.render(this.photoController.view())
  }

  photoView(): PhotoView { return this.photoController.view() }

  photoSetView(yaw: number, pitch: number): PhotoView | null {
    if (!this.photoController.active) return null
    this.photoController.setView(yaw, pitch)
    this.afterPhotoViewChange()
    return this.photoController.view()
  }

  photoZoom(deltaY: number): PhotoView | null {
    if (!this.photoController.active) return null
    this.photoController.zoomBy(deltaY)
    this.afterPhotoViewChange()
    return this.photoController.view()
  }

  photoDolly(forward: number, strafe = 0): PhotoView | null {
    if (!this.photoController.active) return null
    this.photoController.dolly(forward, strafe)
    this.afterPhotoViewChange()
    return this.photoController.view()
  }

  photoResetView(): PhotoView | null {
    if (!this.photoController.active) return null
    this.photoController.resetView()
    this.afterPhotoViewChange()
    return this.photoController.view()
  }

  /** Real capture: render the current photo camera and read the canvas as PNG dataURL. */
  photoCapture(): PhotoShot | null {
    if (this.gameRoot.state !== 'photo' || !this.photoController.active) return null
    try {
      this.applyPhotoCamera()
      this.scene.render()
      const dataUrl = this.canvas.toDataURL('image/png')
      const shot = this.photoController.addShot(dataUrl, this.canvas.width, this.canvas.height)
      if (!shot) { this.photoUi?.setStatus('截图失败：画布未返回 PNG 数据'); return null }
      this.photoUi?.render(this.photoController.view(), shot.dataUrl)
      this.photoUi?.setStatus('已拍摄第 ' + shot.id + ' 张 · ' + shot.width + '×' + shot.height + ' · ' + Math.round(shot.bytes / 1024) + ' KB')
      return shot
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      this.errors.push('photo-capture: ' + msg)
      this.photoUi?.setStatus('截图失败：' + msg)
      return null
    }
  }

  /** Trigger a real <a download> for the last / given shot; returns file metadata. */
  photoDownload(shotId?: number): PhotoDownloadResult {
    if (this.gameRoot.state !== 'photo') return { ok: false, reason: 'not-in-photo-mode' }
    const shot = shotId == null ? this.photoController.lastShot : this.photoController.findShot(shotId)
    if (!shot) return { ok: false, reason: 'no-shot' }
    try {
      const a = document.createElement('a')
      a.href = shot.dataUrl
      a.download = shot.fileName
      a.style.display = 'none'
      document.body.appendChild(a)
      a.click()
      a.remove()
      this.photoUi?.setStatus('已触发下载：' + shot.fileName)
      return { ok: true, filename: shot.fileName, bytes: shot.bytes }
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) }
    }
  }

  private onKey(code: string): void {
    // CUI-07: the station arrival cinematic owns the keyboard (its capture handler handles
    // Space / Enter / Escape skip). Ignore every other hotkey until the reveal finishes.
    if (this.stationArrivalPhase !== 'idle') return
    // W34 (task-151): 泰山全景飞览 owns every key while active — pause / skip / exit / seek never
    // leak into gameplay (no accidental jump, pause-menu, map, etc.), and always hand control back.
    if (this.overviewCineActive) {
      if (code === 'Space') this.overviewCineTogglePause()
      else if (code === 'Escape') this.overviewCineExit()
      else if (code === 'Enter' || code === 'NumpadEnter') this.overviewCineSkip()
      else if (code === 'ArrowRight') this.overviewCineNextStation()
      else if (code === 'ArrowLeft') this.overviewCinePrevStation()
      return
    }
    if (this.saveManager?.isOpen()) {
      if (code === 'Escape') this.closeSaveManager()
      return
    }
    if (this.settingsPanel?.isOpen()) {
      if (code === 'Escape') this.closeSettings()
      return
    }
    if (this.mapPanel?.isOpen()) {
      if (code === 'Escape' || code === 'KeyM') this.closeMap()
      return
    }
    if (this.audioGuidePanel?.isOpen()) {
      if (code === 'Escape' || code === 'KeyU') this.audioGuideToggle(false)
      return
    }
    // Panorama entry vista (task-110): establishing shot / route overview owns the keyboard.
    if (this.entryVistaOwns()) {
      if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space' || code === 'Escape') {
        if (this.entryVistaPhase === 'establishing') this.entryVistaHandoff()
        else if (this.entryVistaPhase === 'overview') this.entryVistaClose()
      }
      return
    }
    if (this.handlePhotoKey(code)) return
    // Panorama P1: overview closes on Esc/M; guided/orbit Esc exits the tour before pausing.
    if (this.tour?.mode === 'overview' && (code === 'Escape' || code === 'KeyM')) { this.tourCloseOverview(); return }
    if (this.tourCameraOwned() && code === 'Escape') { this.suppressPointerPauseUntil = performance.now() + 600; this.tourLeave(); return }
    // Panorama entry vista (task-110): L = 全景路线 (camera-only full-route overview; also the HUD button).
    if (code === 'KeyL' && this.entryVistaEnabled && this.entryVistaPhase === 'off' && this.gameRoot.state === 'playing' && this.tour?.mode !== 'overview') { this.entryVistaOpenOverview(); return }
    // W34: N = 泰山全景飞览 (same path as the permanent button; only from the title or while walking).
    if (code === 'KeyN' && (this.gameRoot.state === 'title' || this.gameRoot.state === 'playing')) { void this.startOverviewCine({ source: 'key' }); return }
    if (code === 'KeyO' && this.tour && this.gameRoot.state === 'playing') { this.tourOpenOverview(); return }
    if (this.gameRoot.state === 'paused') {
      if (code === 'Escape') this.resumeFromPause()
      return
    }
    if (this.handleGameplayKey(code)) return
    // Task-111: U opens the 听山 audio guide (playing / title).
    if (code === 'KeyU' && (this.gameRoot.state === 'playing' || this.gameRoot.state === 'title')) { this.audioGuideToggle(true); return }
    if (code === 'F3') { document.body.classList.toggle('show-perf'); return }
    if (this.gameRoot.state === 'playing') {
      if (code === 'Escape') { this.enterPause(); return }
      if (code === 'KeyP') { this.photoEnter(); return }
    }
    if (code === 'KeyM' && (this.gameRoot.state === 'playing' || this.gameRoot.state === 'title')) { this.openMap(); return }
    if (code === 'KeyF') {
      void this.toggleFullscreen()
    } else if (code === 'KeyR') {
      this.resetPlayer()
    } else if (code === 'Tab') {
      this.hudHidden = !this.hudHidden
      document.body.classList.toggle('hud-hidden', this.hudHidden)
    } else if (code === 'KeyV') {
      // B5: first ↔ third person (spring arm). Same path as setCameraMode().
      const mode = this.toggleCameraMode()
      this.toast(mode === 'third' ? '第三人称 · 回望身影' : '第一人称 · 身临其境')
    } else if (code === 'KeyH') {
      this.cycleAvatarView()
    } else if (code === 'KeyB') {
      this.tryAvatarWorship()
    } else if (code === 'KeyT') {
      // B5: toggle the five-tier model vs the legacy two-speed (2.3 / 5.0) path.
      this.setTierMode(!this.tierMode)
      this.toast(this.tierMode ? '速度档已开 · 1-5 选档，Shift 疾行，C 缓步' : '速度档已关 · 回到慢走 / 快走两档')
      this.renderHud()
    } else if (code === 'KeyE' || code === 'KeyQ') {
      const tier = this.input.cycleBaseTier(SPEED_TIER_ORDER, code === 'KeyE' ? 1 : -1)
      this.tierMode = true
      this.toast(`步速 · ${SPEED_TIERS[tier].toFixed(2)} m/s`)
      this.renderHud()
    } else if (TIER_DIGIT_KEYS[code]) {
      const tier = TIER_DIGIT_KEYS[code]
      this.tierMode = true
      this.input.setBaseTier(tier)
      this.toast(`速度档：${tier} · ${SPEED_TIERS[tier].toFixed(2)} m/s`)
      this.renderHud()
    }
  }

  private async begin(): Promise<void> {
    if (!this.ready) return
    // W34: 启程 always wins over 首页 auto-play (or a manual flyover) — stop it before entering the gate.
    this.cancelOverviewCineAuto()
    if (this.overviewCineActive) this.finishOverviewCine('exited', { silent: true })
    if (this.gameRoot.state === 'title' || this.gameRoot.state === 'paused') this.gameRoot.transition('playing')
    this.hasStarted = true
    if (this.firstInteractiveAt == null) this.firstInteractiveAt = performance.now()
    $id('start-layer').classList.add('is-hidden')
    document.body.classList.add('is-playing')
    this.updateResumeTip()
    // C slice: unlock the AudioBus from the Start click (a real user gesture).
    void this.gameplayAudio?.start()
    // Task-111: start the score / soundscape / guide runtime from the same gesture (idempotent on the shared bus).
    void this.audioExperience?.start()
    // Panorama entry vista (task-110): the first frame after 开始 is the panoramic establishing
    // shot (岱庙 aerial + 泰山 skyline + 3D 御道全览线 + full-route overview). Its primary button
    // (or Enter) hands the camera to the player at the 正阳门外 gate spawn.
    // Establishing intro is the 一日登顶 mainline default (the P1 ?panorama=1 demo keeps its own tour flow);
    // both still get the 岱庙正阳门外 spawn and the L / HUD 全景路线 overview.
    if (this.entryVistaEnabled && this.mainlineRequested && !this.hikeActive && !this.entryVistaIntroDone && this.entryVistaPhase === 'off') {
      // W15 (task-124): NEVER show the establishing shot before 岱庙 LOD0+LOD1 are fully loaded.
      // Normal flow: the gate was already awaited during the loading prologue before `ready`.
      // Safety net: if the gate is still pending, hold the 泰山序章 screen and await it here.
      if (!this.entryVistaLandmarkGateReady) {
        const loadLayer = document.getElementById('load-layer')
        loadLayer?.classList.remove('is-hidden')
        this.setLoad('岱庙入景 · 重檐入画…', 0.985)
        await this.awaitEntryVistaLandmarkGate()
        loadLayer?.classList.add('is-hidden')
      }
      if (this.entryVistaPhase === 'off' && !this.entryVistaIntroDone) {
        // W15-fix: the opening always hands the player to 正阳门外 — if a saved s slipped in, reset.
        if (Math.abs(this.lastS) > 0.001) this.resetPlayer(false)
        this.entryVistaOpen('establishing')
      }
      return
    }
    // W35 touch parity: coarse-pointer devices never get pointer lock (legacy Hike requestLook also skipped
    // `(pointer: coarse)`); touch drag-look + joystick remain the controls.
    if (this.hikeActive && this.isCoarsePointer()) return
    await this.canvas.requestPointerLock?.()
  }

  startForTest(): void {
    if (!this.ready) return
    // W34: automated start never leaves the overview cine owning the camera/input.
    this.cancelOverviewCineAuto()
    if (this.overviewCineActive) this.finishOverviewCine('exited', { silent: true })
    if (this.gameRoot.state === 'title' || this.gameRoot.state === 'paused') this.gameRoot.transition('playing')
    this.hasStarted = true
    if (this.firstInteractiveAt == null) this.firstInteractiveAt = performance.now()
    $id('start-layer').classList.add('is-hidden')
    document.body.classList.add('is-playing')
    // Task-111: audio-experience start is idempotent; tests that call startForTest without a click still get audio if the browser allows.
    void this.audioExperience?.start()
    // Entry vista: automated tests skip the establishing shot and start on foot at the gate spawn.
    if (this.entryVistaPhase !== 'off') this.entryVistaClose()
    this.entryVistaIntroDone = true
    // No pointer lock in automated tests; simulate() drives the same fixed tick.
  }

  private async toggleFullscreen(): Promise<void> {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      this.toast('此浏览器拒绝了全屏请求')
    }
  }

  private updateFullscreenButton(): void {
    const b = $id<HTMLButtonElement>('fullscreen-btn')
    b.textContent = document.fullscreenElement ? '退出全屏' : '全屏'
  }

  private updateResumeTip(): void {
    const tip = $id('resume-tip')
    const locked = document.pointerLockElement === this.canvas
    const tourActive = !!this.tour && (this.tour.cameraOwned || this.tour.mode === 'overview')
    const vistaActive = this.entryVistaOwns()
    if (this.hasStarted && !locked && !tourActive && !vistaActive && !this.overviewCineActive) tip.classList.remove('is-hidden')
    else tip.classList.add('is-hidden')
    document.body.classList.toggle('is-playing-locked', locked)
  }

  /** W14: translate the streamer's engineer phase strings into 数游泰山 narration. */
  private loadPhaseText(phase: string): string {
    if (phase.includes('视觉')) return '点染山色 · 风物入画…'
    if (phase.includes('路线') || phase.includes('cell')) return '铺展御道 · 一程一景…'
    return phase
  }

  private setLoad(phase: string, fraction: number, detail = ''): void {
    $id('load-phase').textContent = phase
    $id('load-bar-inner').style.width = `${Math.max(0, Math.min(1, fraction)) * 100}%`
    $id('load-detail').textContent = detail
    $id('load-percent').textContent = `${Math.round(fraction * 100)}%`
    // W15: drive the 泰山序章 天阶 track (26 dots, chapter caption, narrative line).
    try { updateTaishanPrologue(fraction) } catch { /* prologue decoration never breaks loading */ }
  }

  private hideLoading(): void {
    $id('load-layer').classList.add('is-hidden')
  }

  private showStart(): void {
    $id('load-layer').classList.add('is-hidden')
    $id('start-layer').classList.remove('is-hidden')
    $id('hud-root').classList.remove('is-hidden')
    const readyMs = Math.round(this.readyAt - this.bootAt)
    $id('start-load-note').textContent = this.worldVersionNotice ?? '山门已启 · 静候君来'
  }

  private applyZoneCopy(): void {
    const isStairs = this.zone.id === 'stairs'
    const isFull = this.zone.id === 'full'
    const chips = document.getElementById('start-chips')
    const setChips = (html: string): void => { if (chips) chips.innerHTML = html }
    if (isFull) {
      const fullMax = (Math.round(this.zone.guide.sMax * 10) / 10).toFixed(1)
      if (this.panoramaRequested) {
        // W14: 全景 deep link keeps its old behaviour, with narrative copy.
        $id('hud-eyebrow').textContent = '数游泰山 · 岱庙全景'
        $id('start-zone-chip').textContent = '岱庙全景 · 岱庙正阳门外 · 26 站'
        $id('start-lead').innerHTML = '岱庙正阳门外，望岳而入。红墙黄瓦，千年香火；沿御道一路向上，直抵日观峰。'
        setChips('<span>岱庙全景</span><span>26 站</span><span>一日登顶</span>')
        return
      }
      if (this.mainlineRequested) {
        // W14: 一日登顶 mainline title copy (D mainline, task-78; single-route default W6/task-112).
        $id('hud-eyebrow').textContent = '数游泰山 · 泰山御道 · 一日登顶'
        $id('start-zone-chip').textContent = '岱庙正阳门外 · 一日登顶 · 26 站'
        $id('start-lead').innerHTML = '自岱庙坊前启程，向北 48 m，便是正阳门。过岱庙，经红门、中天门、十八盘、南天门，直抵玉皇顶与日观峰。26 站，一程山水，一程故事。'
        setChips('<span>岱庙 → 日观峰</span><span>26 站</span><span>全程 9.9 km</span><span>海拔 154 → 1534 m</span>')
        return
      }
      $id('hud-eyebrow').textContent = '数游泰山 · 泰山御道'
      // B1 G2: full-route s is arc length (cumulative horizontal distance); do not hard-code source sMax.
      $id('start-zone-chip').textContent = `泰山御道 · 全御道 0 → ${fullMax} m`
      $id('start-lead').innerHTML = '泰山御道 · 岱庙至日观峰 · 26 站 · 一程山水，一程故事。'
      setChips('<span>岱庙 → 日观峰</span><span>26 站</span>')
      return
    }
    $id('hud-eyebrow').textContent = isStairs ? '数游泰山 · 十八盘' : '数游泰山 · 红门街'
    $id('start-zone-chip').textContent = isStairs ? '十八盘 · 云梯天险' : '红门街 · 山麓古街'
    $id('start-lead').innerHTML = isStairs
      ? '十八盘 · 云梯天险。石阶千级，松风在侧，直上南天门。'
      : '红门街 · 山麓古街。香火与烟火，从这里一起上山。'
    setChips(isStairs ? '<span>十八盘</span><span>云梯天险</span>' : '<span>红门街</span><span>山麓古街</span>')
  }

  private showFatal(message: string): void {
    const el = $id('fatal-layer')
    el.classList.remove('is-hidden')
    $id('fatal-message').textContent = message
  }

  private toast(message: string): void {
    const el = $id('toast')
    el.textContent = message
    el.classList.add('is-visible')
    window.setTimeout(() => el.classList.remove('is-visible'), 1800)
  }

  private frame(): void {
    if (!this.ready) return
    const now = performance.now()
    const rawDt = (now - this.lastFrameAt) / 1000
    this.lastFrameAt = now
    const dt = Math.max(0, Math.min(rawDt, 0.25))
    this.frameTimes.push(dt * 1000)
    if (this.frameTimes.length > 900) this.frameTimes.shift()
    this.renderFrames++
    // W34: advance 泰山全景飞览's playback clock (dt is already clamped to 0.25 s).
    if (this.overviewCineActive) this.tickOverviewCine(dt)

    const ticks = this.clock.take(dt)
    // B3: advance the WorldStreamer clock/dispatch once per rendered frame.
    // W-03: while simulate() runs, its awaitTicket() pump advances the streamer by real wall
    // time; ticking here as well would double the logical clock (timeout = 2x wall).
    if (!this.simulating) this.zone.tickFrame?.(dt * 1000, this.player?.feet)
    // While simulate() runs, it owns the fixed tick. The render loop still renders and
    // pumps the streamer, but must not step the player: an idle fixedTick during a
    // coverage await would otherwise brake the autopilot and make walk ticks flaky.
    if (!this.simulating && this.stationArrivalPhase === 'idle') {
      for (let i = 0; i < ticks; i++) {
        const intent: MoveIntent = this.started && this.inputContexts.isGameplay() ? this.input.intent() : { ...IDLE_INTENT }
        this.fixedTick(intent, this.input.yaw, this.input.pitch)
      }
    }
    // W17 (task-126): reveal flight — glide from the station's authored arrival view to the
    // third-person approach pose while the arrival overlay is showing the station name.
    if (this.stationArrivalFlight) {
      const f = this.stationArrivalFlight
      const u = Math.max(0, Math.min(1, (now - f.startedAt) / f.ms))
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2
      const px = f.from.position.x + (f.to.position.x - f.from.position.x) * e
      const py = f.from.position.y + (f.to.position.y - f.from.position.y) * e
      const pz = f.from.position.z + (f.to.position.z - f.from.position.z) * e
      const tx = f.from.target.x + (f.to.target.x - f.from.target.x) * e
      const ty = f.from.target.y + (f.to.target.y - f.from.target.y) * e
      const tz = f.from.target.z + (f.to.target.z - f.from.target.z) * e
      this.camera.position.set(px, py, pz)
      this.camera.setTarget(new Vector3(tx, ty, tz))
      this.camera.fov = f.from.fov + (f.to.fov - f.from.fov) * e
    }
    // C photo (task-66): the photo controller owns the FreeCamera pose/fov while in photo.
    else if (this.gameRoot.state === 'photo') this.applyPhotoCamera()
    // W34 (task-151): 泰山全景飞览 camera (camera-only; the capsule/capsule state is frozen by fixedTick).
    else if (this.overviewCineActive) this.applyOverviewCineCamera(this.overviewCinePlayback?.pose() ?? null, dt)
    else if (this.tourCameraOwned()) this.applyTourCamera()
    else if (this.entryVistaOwns()) this.applyEntryVistaCamera(now)
    else {
      this.updateCameraFromState(dt)
      // W35 #/hike: legacy eye-height head-bob after the normal first-person camera pose is written.
      if (this.hikeMode?.isActive) this.hikeMode.applyHeadBob(this.camera, this.gameRoot.state === 'playing', this.cameraMode, this.lastS, this.snapshot?.speed ?? 0, !!this.snapshot?.grounded)
      // Panorama P1: remember the walk camera so guided transitions start where the player looks.
      if (this.tour) this.tour.setExternalCamera(this.captureWalkCameraPose())
    }
    // Panorama P1: keep the landmark LOD selection in step with the live camera (cheap distance check).
    this.landmarkRuntime?.updateCamera({ x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z })
    // W34: while flying, the route stream (and the s-driven layers below) follow the flyover camera's arc-length.
    if (this.overviewCineActive) this.tickOverviewCineStreaming()
    // Panorama P2 (task-104): dynamic scenery FX follow the live camera pose + altitude every frame.
    this.tickSceneryFx(dt)
    // W40 (task-157): 山事 calendar → event transitions (toast + cue), incense FX and the 山事 strip.
    this.tickLivingTaishan(dt)
    // Panorama P2 (task-106): roadside vegetation s-zone streaming follows the player's route s.
    this.tickLandscape(dt)
    // W11/W24: hide legacy pine card meshes where high-poly ancient pines are active.
    this.tickLegacyPineMask()
    // W24 (task-142): s-window site streaming — visual LOD0/LOD1/HLOD + collision follow the route s.
    this.tickSiteStream()
    // W4 (task-113): 泰安街区 chunk streaming follows the player's route s (W34: or the flyover camera's s).
    try { this.cityStreet?.tick(this.streamAnchorS()) } catch (error) {
      this.cityStreetError = error instanceof Error ? error.message : String(error)
    }
    // W18: 关帝庙→红门 street chunks stream by the same full-route s.
    try { this.streetC?.tick(this.streamAnchorS()) } catch (error) {
      this.streetCError = error instanceof Error ? error.message : String(error)
    }
    // W18: natural-life layer (lanterns/banners/steam/shop state/wet glints) driven by timeWeather + s.
    try { this.cityStreet?.tickLife(dt, this.streamAnchorS(), this.gameplay?.timeWeatherRenderView() ?? null) } catch (error) {
      this.cityStreetError = error instanceof Error ? error.message : String(error)
    }
    // Task-111: route s + timeWeather → movement / ambience mix / narration subtitle state.
    this.tickAudioExperience()
    // W42: layer consumer tick — loaded HLOD massing becomes the visual fallback for cells
    // whose visual layer is not (yet) loaded; falls back off as soon as the visual is ready.
    this.tickLayerContent()
    // Panorama P1 avatar (task-96): keep visibility in step with cameraMode / photo / tour state.
    // Pose + clip state advance once per fixed tick from this.snapshot (updateAvatarFromSnapshot).
    this.syncAvatarVisibility()
    this.refreshAvatarWorshipPrompt()
    this.scene.render()

    if (now - this.lastHudAt > 120) {
      this.lastHudAt = now
      this.renderHud()
    }
  }

  private fixedTick(intent: MoveIntent, yaw: number, pitch: number): void {
    // GA-03: pause freezes the whole world tick — player residual physics, avatar animation
    // state machine and NPC walkers. tickGameplayClock already guarded the clock/cooldowns;
    // this is the same screen gate for the rest of fixedTick. Presentation-only work (camera,
    // scenery FX, HUD) keeps running from frame().
    if (this.gameRoot.state === 'paused') return
    // B4: the NPC walker advances exactly one fixed tick per app fixed tick, independent
    // of the player's cell coverage gate below (same 60 Hz clock as player physics).
    this.stepNpcFromLoop()
    this.tickGameplayClock()
    // Panorama entry vista (task-110): establishing shot / overview / handoff own the camera;
    // the capsule stays at the gate spawn (no walking, no fall, no world-state change).
    if (this.entryVistaOwns()) return
    // W34 (task-151): 泰山全景飞览 — camera-only; the capsule stays exactly where the player stood.
    if (this.overviewCineActive) return
    // Panorama P1 (task-94): guided/orbit own the camera and freeze the physics capsule so the
    // world state never changes during a station tour. Any real movement intent interrupts the
    // tour back to walk ("按走打断"); photo mode entered from a tour is also frozen.
    if (this.tourCameraOwned()) {
      const wantsMove = Math.abs(intent.forward) > 0.01 || Math.abs(intent.strafe) > 0.01 || intent.jump
      if (wantsMove && this.gameRoot.state === 'playing' && !this.photoController.active) this.tourLeave(false)
      else return
    }
    if (!this.started) {
      // Idle physics settle is fine; but don't let auto tests/start-gate fall due to zero input.
    }
    // Never step the physics capsule when the cell under its current s is not
    // loaded yet (e.g. right after R teleports back to the spawn cell). Keep
    // pumping the streamer so the cell loads and movement resumes next tick.
    if (this.zone.isCovered && !this.zone.isCovered(this.lastS)) {
      this.zone.tickStreaming?.(this.lastS, this.player?.feet)
      return
    }
    // B5: interactive steps carry a speedTier in tier mode; toggling T off restores
    // the legacy two-speed mapping (2.3 / 5.0 m/s) used by the B1/B2 walk evidence.
    // W2 (task-112): before the capsule commits to the stride, probe the ground it is heading
    // for. Missing ground (or a cliff > maxStepDownM) = stop the stride; never step off the edge.
    let stepIntent = intent
    if (this.guardEnabled && this.travelGuard && this.snapshot?.grounded) {
      const probe = edgeProbeAhead(this.player.feet, yaw, intent, this.travelGuard.config)
      if (probe) {
        const hit = this.guardGroundHit(probe.from, probe.to)
        let permitted = edgeProbeAllowsGround(hit.hit, hit.y, this.player.feet.y, this.travelGuard.config)
        if (!permitted && hit.hit && hit.y != null && hit.name.includes(':landmark:')) {
          // W20 (task-131): after W8 the site courtyard entries legitimately step DOWN 0.91–1.27 m
          // from the route/shell floor onto the ground terrace (daizongfang 0.91, wanxianlou 1.27,
          // …). The 0.9 m route-edge threshold was tuned on the route and blocks those entries.
          // A landmark hit (never the route edges the guard was built for) gets a 1.5 m step-down
          // allowance; route/ramp hits keep 0.9 m and all missing-ground blocks are unchanged.
          permitted = edgeProbeAllowsGround(hit.hit, hit.y, this.player.feet.y, { maxStepDownM: 1.5 })
        }
        if (!permitted) {
          stepIntent = { ...intent, forward: 0, strafe: 0, jump: false }
          this.travelGuard.noteEdgeBlocked(this.simTicks)
          // W2 (task-118): kill the current horizontal momentum too. At sprint speed the old
          // zero-intent deceleration slid the capsule off the edge -> fall -> last-safe
          // recovery -> repeat (the reported s=739.6 up/down bobbing).
          this.player.haltHorizontal()
        }
      }
    }
    const tier = this.tierMode ? this.input.speedTier() : undefined
    const snap = this.player.step(tier ? { ...stepIntent, yaw, speedTier: tier } : { ...stepIntent, yaw })
    this.simTicks++
    const info = this.zone.guide.nearest(snap.x, snap.z, this.lastS)
    this.lastS = info.s
    this.lastLateral = info.lateral
    this.gameplay?.setS(this.lastS)
    this.zone.tickStreaming?.(this.lastS, this.player?.feet)
    this.tickLayerContent()
    this.syncNpcPopulation()
    // W2: last-safe fallback. If the capsule is genuinely falling (not one of the normal route
    // bumps), restore the last safe point: no fallRespawn increment, no teleport back to spawn.
    if (this.guardEnabled && this.travelGuard) {
      const guard = this.travelGuard.observe(
        { x: snap.x, y: snap.y, z: snap.z, s: this.lastS, lateral: this.lastLateral, grounded: snap.grounded, airTime: snap.airTime, vy: snap.vy, tick: this.simTicks },
        this.zone.lowestAllowedY,
      )
      if (guard.recover && guard.safe) {
        this.travelGuard.noteRecovery(guard.reason!)
        this.restoreToGuardSafe(guard.safe, yaw, pitch)
        return
      }
    }
    if (snap.y < this.zone.lowestAllowedY) {
      this.fallRespawns++
      this.resetPlayer(false)
      return
    }
    this.snapshot = { ...snap, yaw, pitch }
    this.updateAvatarFromSnapshot(FIXED_DT)
    this.lastAutoYaw = yaw
    if (snap.landed) {
      this.landingCount++
      // snapshot.airTime is zeroed by the landing tick; the onLand event carries the real air time.
      const ev = this.lastLandingEvent
      this.lastLanding = ev
        ? { tick: ev.tick, speed: ev.speed, x: ev.x, y: ev.y, z: ev.z, airTime: ev.airTime, bufferedJump: ev.bufferedJump }
        : { tick: snap.tick, speed: snap.landingSpeed, x: snap.x, y: snap.y, z: snap.z, airTime: snap.airTime, bufferedJump: false }
    }
  }

  private resetPlayer(announce = true): void {
    if (!this.player) return
    if (this.overviewCineActive) this.finishOverviewCine('exited', { silent: true })
    if (this.entryVistaOwns()) this.entryVistaClose()
    if (this.entryVistaEnabled) {
      // R = back to the 岱庙正阳门外 gate spawn (the full-route initial point).
      const sp = ENTRY_VISTA.spawn
      this.player.teleport(new Vector3(sp.x, sp.y, sp.z))
      this.input.yaw = sp.yawRad
      this.input.pitch = sp.pitchRad
      this.lastS = this.zone.guide.nearest(sp.x, sp.z).s
    } else {
      this.player.teleport(this.zone.spawn)
      this.input.yaw = this.zone.spawnYaw
      this.input.pitch = -0.02
      this.lastS = this.zone.guide.nearest(this.zone.spawn.x, this.zone.spawn.z).s
    }
    this.lastLateral = 0
    this.gameplay?.setS(this.lastS)
    this.syncNpcPopulation(true)
    this.snapshot = this.player.snapshot(this.input.yaw, this.input.pitch)
    // W21 (task-132): do NOT seed last-safe from a teleport snapshot. The warm-up can report
    // grounded while the target y is guide-centreline height (e.g. the lateral ±14 terrace is
    // 1.2 m lower) -> recording that made the normal landing fall a drop-limit recovery loop
    // (wanxianlou −14 / tianjie −14). Just reset; the next grounded tick records the real landing.
    this.travelGuard?.resetSafe()
    this.updateAvatarFromSnapshot(0)
    this.zone.tickStreaming?.(this.lastS, this.player?.feet)
    this.cameraRig?.reset()
    this.updateCameraFromState()
    if (announce) this.toast('已回到起点')
  }

  /**
   * B5 §7: every camera write goes through the CameraRig. The first-person pose is the
   * same eye height (1.62) + yaw/pitch look direction the legacy code used; third
   * person adds the Havok spring arm (blocking layers only; water/trigger never block).
   */
  private updateCameraFromState(dt = FIXED_DT): void {
    if (!this.camera || !this.cameraRig) return
    // 行者观相 (H): full/bust/face — framed relative to the avatar, not the spring arm.
    if (this.avatarView && this.cameraMode === 'third' && this.avatarVisual && this.gameRoot.state === 'playing') {
      const v = this.avatarViewCamera()
      if (v) {
        this.camera.position.set(v.position[0], v.position[1], v.position[2])
        this.camera.setTarget(new Vector3(v.target[0], v.target[1], v.target[2]))
        this.camera.fov = v.fov
        return
      }
    }
    const pose = this.cameraRig.update(
      { feet: this.player.feet, yaw: this.input.yaw, pitch: this.input.pitch },
      dt,
    )
    this.cameraPose = pose
    applyCameraPose(this.camera, pose)
  }

  private setCameraFromState(): void {
    this.updateCameraFromState()
  }

  /** 相对行者脚底 origin 的写真机位（与 evidence/p1-avatar/preview.ts 的 frontwide/bust/face 一致）。 */
  private avatarViewCamera(): { position: [number, number, number]; target: [number, number, number]; fov: number } | null {
    if (!this.avatarView || !this.avatarVisual) return null
    const presets: Record<'full' | 'bust' | 'face', { pos: [number, number, number]; tgt: [number, number, number]; fov: number }> = {
      full: { pos: [2.15, 1.45, 4.2], tgt: [0, 0.9, 0], fov: 0.6 },
      bust: { pos: [0.55, 1.5, 1.9], tgt: [0, 1.35, 0], fov: 0.5 },
      face: { pos: [0.18, 1.57, 0.93], tgt: [0, 1.56, 0], fov: 0.42 },
    }
    const preset = presets[this.avatarView]
    if (!preset) return null
    const pose = this.avatarVisual.getTransform()
    const cy = Math.cos(pose.yaw), sy = Math.sin(pose.yaw), sc = pose.scale
    const map = (l: [number, number, number]): [number, number, number] => [
      pose.x + (l[0] * cy + l[2] * sy) * sc,
      pose.y + l[1] * sc,
      pose.z + (-l[0] * sy + l[2] * cy) * sc,
    ]
    return { position: map(preset.pos), target: map(preset.tgt), fov: preset.fov }
  }

  /** 观相镜头时把 gameplay HUD（任务面板/天时条/交互 prompt）一并让位，出干净写真. */
  private setGameplayHudHiddenForView(hidden: boolean): void {
    const gp = document.getElementById('gameplay-root')
    if (gp) gp.style.visibility = hidden ? 'hidden' : ''
  }

  /** H 键：观相 关 → 全身 → 半身 → 脸部特写 → 关. */
  private cycleAvatarView(): void {
    if (!this.avatarVisual || this.cameraMode !== 'third' || this.gameRoot.state !== 'playing') {
      this.toast('第三人称行走时按 H 观相：全身 / 半身 / 脸部特写')
      return
    }
    const order: Array<'full' | 'bust' | 'face' | null> = [null, 'full', 'bust', 'face']
    const next = order[(order.indexOf(this.avatarView) + 1) % order.length]
    this.avatarView = next
    // 观相时自动隐藏 HUD（Tab 也可随时切换）；退出观相恢复. 
    document.body.classList.toggle('hud-hidden', this.hudHidden || next !== null)
    this.setGameplayHudHiddenForView(next !== null)
    if (!next) {
      if (this.camera) this.camera.fov = this.settings.fov
      this.toast('观相 · 关')
    } else {
      this.toast('观相 · ' + (next === 'full' ? '全身' : next === 'bust' ? '半身' : '脸部特写') + '（H 切换 / 再按退出）')
    }
    this.updateCameraFromState()
  }

  /** 寺庙前 B 键跪拜：站内近 8 m 且静止时显示提示；跪拜中/移动/离开自动隐藏。 */
  private refreshAvatarWorshipPrompt(): void {
    const playing = this.gameRoot.state === 'playing'
    const site = playing && this.avatarVisual && this.avatarShouldBeVisible() ? nearestWorshipSite(this.lastS, 8) : null
    const gestureActive = !!this.avatarVisual && this.avatarVisual.isGestureActive()
    const speed = this.snapshot ? this.snapshot.speed : 1
    const show = !!site && !gestureActive && speed < 0.25 && this.avatarView === null
    this.avatarWorshipSite = show ? site : null
    if (!this.avatarWorshipEl) {
      if (!show) return
      const el = document.createElement('div')
      el.id = 'avatar-worship-prompt'
      el.style.cssText = 'position:fixed;left:50%;bottom:182px;transform:translateX(-50%);z-index:40;display:none;align-items:center;gap:8px;padding:8px 16px;background:rgba(12,18,14,.9);border:1px solid rgba(236,200,124,.72);border-radius:8px;color:#f3e7c8;font:600 15px/1.25 ui-sans-serif,system-ui,"Microsoft YaHei",sans-serif;white-space:nowrap;pointer-events:none;box-shadow:0 8px 26px rgba(0,0,0,.45)'
      document.body.appendChild(el)
      this.avatarWorshipEl = el
    }
    const el = this.avatarWorshipEl
    if (!el) return
    el.style.display = show ? 'flex' : 'none'
    if (show && site) {
      if (el.dataset.site !== site.id) {
        el.dataset.site = site.id
        el.innerHTML = '<kbd style="padding:1px 7px;border:1px solid rgba(236,200,124,.7);border-radius:4px;color:#f5d98c">B</kbd><span>跪拜祈福</span><b style="color:#f5d98c">' + site.name + '</b><span style="color:#b9c6bb">' + site.shrine + '</span>'
      }
    } else if (el.dataset.site) {
      el.dataset.site = ''
    }
  }

  private tryAvatarWorship(): boolean {
    if (this.gameRoot.state !== 'playing') return false
    const site = this.avatarWorshipSite
    if (!site || !this.avatarVisual) {
      this.toast('到寺庙前（岱庙 / 关帝庙 / 红门宫 / 斗母宫 / 碧霞祠 / 玉皇顶）按 B 可跪拜祈福')
      return false
    }
    this.avatarVisual.playGesture('kneel')
    this.toast('跪拜祈福 · ' + site.name + ' · ' + site.shrine)
    return true
  }

  /** Debug/e2e view for the avatar worship prompt + 观相 camera (window.__openworld.avatarWorship()). */
  private avatarWiringDebugInfo(): { site: AvatarWorshipSite | null; view: 'full' | 'bust' | 'face' | null; gestureActive: boolean; promptVisible: boolean; promptText: string; camera: { x: number; y: number; z: number; fov: number } | null } {
    const el = this.avatarWorshipEl
    const cam = this.camera
    return {
      site: this.avatarWorshipSite ? { ...this.avatarWorshipSite } : null,
      view: this.avatarView,
      gestureActive: !!this.avatarVisual && this.avatarVisual.isGestureActive(),
      promptVisible: !!el && el.style.display !== 'none' && !!this.avatarWorshipSite,
      promptText: el ? (el.textContent || '').trim() : '',
      camera: cam ? { x: cam.position.x, y: cam.position.y, z: cam.position.z, fov: cam.fov } : null,
    }
  }

  private installB5DebugUi(): void {
    const panel = document.querySelector('.perf-panel')
    if (!panel || document.getElementById('hud-b5-tier')) return
    for (const [label, id] of [['速度档', 'hud-b5-tier'], ['观景', 'hud-b5-camera']] as const) {
      const row = document.createElement('div')
      const span = document.createElement('span')
      span.textContent = label
      const value = document.createElement('b')
      value.id = id
      value.textContent = '—'
      row.append(span, value)
      panel.appendChild(row)
    }
  }

  /** B5 debug snapshot for the HUD / e2e: tier state, last camera pose, landing telemetry. */
  private b5Debug(): B5DebugInfo {
    const snap = this.snapshot ?? this.player?.snapshot(this.input?.yaw ?? Math.PI, 0)
    const pose = this.cameraPose
    return {
      tierMode: this.tierMode,
      baseTier: this.input?.baseTier ?? 'brisk',
      speedTier: snap?.speedTier ?? null,
      cameraMode: this.cameraMode,
      camera: pose
        ? {
            mode: pose.mode,
            position: { ...pose.position },
            target: { ...pose.target },
            pivot: { ...pose.pivot },
            armLength: pose.armLength,
            desiredArmLength: pose.desiredArmLength,
            blocked: pose.blocked,
            hitDistance: pose.hitDistance,
          }
        : null,
      landingCount: this.landingCount,
      lastLanding: this.lastLanding ? { ...this.lastLanding } : null,
      jumpCount: snap?.jumpCount ?? 0,
    }
  }

  /** B5: switch camera mode via the same CameraRig the V key uses. */
  setCameraMode(mode: CameraMode): CameraMode {
    if (mode !== 'first' && mode !== 'third') throw new Error('unknown camera mode: ' + String(mode))
    this.cameraMode = mode
    if (mode !== 'third' && this.avatarView) {
      this.avatarView = null
      if (this.camera) this.camera.fov = this.settings.fov
      document.body.classList.toggle('hud-hidden', this.hudHidden)
      this.setGameplayHudHiddenForView(false)
    }
    if (this.cameraRig) {
      this.cameraRig.setMode(mode)
      this.updateCameraFromState()
    }
    this.syncViewModeSetting()
    this.syncAvatarVisibility()
    this.renderHud()
    return this.cameraMode
  }

  /** C settings (task-66): keep settings.viewMode in step with V / API camera switches. */
  private syncViewModeSetting(): void {
    if (this.settings.viewMode === this.cameraMode) return
    this.settings = { ...this.settings, viewMode: this.cameraMode }
    this.settingsService.save(this.settings)
    this.settingsPanel?.render(this.settings, this.settingsPanelContext())
  }

  toggleCameraMode(): CameraMode {
    if (!this.cameraRig) return this.cameraMode
    return this.setCameraMode(this.cameraRig.toggleMode())
  }

  /** B5: T-key toggle. false → legacy two-speed mapping (run ? 5.0 : 2.3). */
  setTierMode(enabled: boolean): boolean {
    this.tierMode = !!enabled
    this.renderHud()
    return this.tierMode
  }

  /** B5: digits 1..5 / API pick; null = legacy two-speed path. */
  setSpeedTier(tier: SpeedTier | null): WorldState {
    if (tier === null) this.tierMode = false
    else {
      this.tierMode = true
      this.input.setBaseTier(tier)
    }
    this.renderHud()
    return this.state()
  }

  private resetHudTimer(): void {
    this.lastHudAt = 0
  }

  // ------------------------------------------------------------------ Panorama P1 avatar (task-96)

  /**
   * Load 泰山行者 · 云阶 once, before the app becomes ready. Load failure is isolated:
   * the walk/game loop continues without the avatar (logged to errors/console).
   */
  private async initAvatar(): Promise<void> {
    if (this.avatarLoadState !== 'idle') return
    this.avatarLoadState = 'loading'
    this.setLoad('山行者 · 入画…', 0.97)
    const seq = ++this.avatarLoadSeq
    try {
      const avatar = await loadAvatarVisual(this.scene, { visible: false, footIK: this.footIKEnabled })
      if (seq !== this.avatarLoadSeq) {
        // dispose() ran while the GLB was in flight: never attach a late avatar.
        avatar.dispose()
        return
      }
      this.avatarVisual = avatar
      this.avatarLoadState = 'ready'
      this.avatarError = null
      this.avatarVisibleApplied = null
      // W38: the full route's W23 stair tread index (null for street/stairs legacy zones).
      avatar.setFootIKStairSurface(this.zone?.stairSurface ?? null)
      if (this.snapshot) avatar.updateFromPlayer({ ...this.snapshot, s: this.lastS }, 0)
      this.syncAvatarVisibility()
    } catch (error) {
      if (seq !== this.avatarLoadSeq) return
      const message = error instanceof Error ? (error.message || String(error)) : String(error)
      this.avatarLoadState = 'error'
      this.avatarError = message
      this.errors.push('avatar-load: ' + message)
      console.warn('[openworld] avatar load failed; continuing without the avatar: ' + message)
    }
  }

  /** Visibility rule: third person only; photo (free camera) and guided/orbit tour hide the avatar. */
  private avatarShouldBeVisible(): boolean {
    if (!this.avatarVisual) return false
    return shouldShowAvatar({
      cameraMode: this.cameraMode,
      photoActive: this.gameRoot.state === 'photo',
      tourCameraOwned: this.tourCameraOwned(),
    })
  }

  /** Push the visibility rule to the rig only when it changes (setEnabled walks the 80-bone subtree). */
  private syncAvatarVisibility(): void {
    const avatar = this.avatarVisual
    if (!avatar) return
    const want = this.avatarShouldBeVisible()
    if (this.avatarVisibleApplied === want) return
    avatar.setVisible(want)
    this.avatarVisibleApplied = want
  }

  /**
   * Drive the avatar from the SAME PlayerSnapshot the physics/camera use. Called once per fixed
   * tick (60 Hz) from fixedTick() and simulateTicks(); dt is FIXED_DT there. Teleports / setView
   * call it with dt=0 to snap the pose without advancing the animation state machine.
   */
  private updateAvatarFromSnapshot(dt: number): void {
    if (!this.avatarVisual || !this.snapshot) return
    this.avatarVisual.updateFromPlayer({ ...this.snapshot, s: this.lastS }, dt)
    if (dt > 0) this.drainAvatarFootsteps()
  }

  /** 脚步音: consume the footstep events raised by the animation state machine this tick. */
  private drainAvatarFootsteps(): void {
    const avatar = this.avatarVisual
    if (!avatar) return
    const events = avatar.drainAnimationEvents()
    if (events.length === 0) return
    let footsteps = 0
    for (const ev of events) if (ev.type === 'footstep') footsteps += 1
    if (footsteps === 0) return
    this.ensureAvatarFootsteps().handleEvents(events)
  }

  private avatarFootstepVolume(): number {
    // GA-05: footsteps now play through the shared AudioBus sfx input, which already applies
    // master × sfx × mute; keep the per-step trim at 1 so volume is not applied twice.
    // (The no-bus fallback keeps the legacy manual volume.)
    if (this.audioBus) return 1
    const v = this.settings.volume
    return v.muted ? 0 : Math.max(0, Math.min(1, v.sfx * v.master))
  }

  private ensureAvatarFootsteps(): AvatarFootsteps {
    if (!this.avatarFootsteps) {
      this.avatarFootsteps = new AvatarFootsteps({
        volume: this.avatarFootstepVolume(),
        // GA-05: share the app AudioBus context + sfx leaf input (pause / mute / duck / volume).
        bus: this.audioBus,
        // flat → zone paving (street 青石板 / stairs 石阶); 上/下坡 → 土路 (from event.terrain).
        surfaceFor: (ev) => footstepSurfaceForContext(ev.terrain, this.zone ? this.zone.id : null),
      })
    }
    return this.avatarFootsteps
  }

  /** Scene + screen-projection facts backing the avatar() debug view. */
  private avatarSceneInfo(): AvatarSceneInfo | null {
    const avatar = this.avatarVisual
    const root = avatar?.root ?? null
    if (!avatar || !root || !this.camera) return null
    const meshes = root.getChildMeshes(false).filter((m) => m.getTotalVertices() > 0)
    const active = new Set(this.scene.getActiveMeshes().data)
    let enabledMeshes = 0
    let activeMeshes = 0
    let bones = 0
    let x0 = Infinity
    let y0 = Infinity
    let x1 = -Infinity
    let y1 = -Infinity
    let inFront = false
    const width = this.engine.getRenderWidth()
    const height = this.engine.getRenderHeight()
    const viewport = this.camera.viewport.toGlobal(width, height)
    const transform = this.scene.getTransformMatrix()
    const identity = Matrix.Identity()
    for (const mesh of meshes) {
      if (mesh.isEnabled()) enabledMeshes += 1
      if (active.has(mesh)) activeMeshes += 1
      bones = Math.max(bones, mesh.skeleton?.bones?.length ?? 0)
      try {
        mesh.computeWorldMatrix(true)
        mesh.refreshBoundingInfo(true, true)
        const box = mesh.getBoundingInfo().boundingBox
        for (const corner of box.vectorsWorld) {
          const p = Vector3.Project(corner, identity, transform, viewport)
          x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y)
          x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y)
          if (p.z >= 0 && p.z <= 1) inFront = true
        }
      } catch { /* projection is diagnostic only */ }
    }
    let screenBox: AvatarSceneInfo['screenBox'] = null
    if (Number.isFinite(x0) && Number.isFinite(x1)) {
      screenBox = {
        x0: Math.round(x0), y0: Math.round(y0), x1: Math.round(x1), y1: Math.round(y1),
        onScreen: inFront && x1 >= 0 && y1 >= 0 && x0 <= width && y0 <= height,
      }
    }
    return {
      root: root.name,
      rootEnabled: root.isEnabled(false),
      geometryMeshes: meshes.length,
      enabledMeshes,
      activeMeshes,
      bones,
      screenBox,
    }
  }

  /** Panorama P1 avatar debug view (window.__openworld.avatar()). */
  private avatarDebugInfo(): AvatarDebugInfo | null {
    const avatar = this.avatarVisual
    if (!avatar) return null
    return {
      ...avatar.snapshot(),
      loadState: this.avatarLoadState,
      error: this.avatarError,
      shouldBeVisible: this.avatarShouldBeVisible(),
      scene: this.avatarSceneInfo(),
    }
  }

  /**
   * Dispose app-owned runtime resources (task-96: the avatar visual). Idempotent; the render
   * loop keeps running and simply has no avatar afterwards (avatar() -> null).
   */
  dispose(): void {
    // W35 hike-merge: stop the hash router + remove the hike DOM/listeners before the scene goes away.
    try { this.hikeRouter?.stop() } catch { /* best effort */ }
    this.hikeRouter = null
    try { this.hikeMode?.dispose() } catch { /* best effort */ }
    this.hikeMode = null
    this.hikeActive = false
    document.body.classList.remove('hike-mode')
    this.avatarLoadSeq += 1
    this.avatarLoadState = 'disposed'
    const avatar = this.avatarVisual
    this.avatarVisual = null
    this.avatarVisibleApplied = null
    this.avatarView = null
    this.avatarWorshipSite = null
    this.hudHidden = false
    document.body.classList.remove('hud-hidden')
    this.setGameplayHudHiddenForView(false)
    if (this.avatarWorshipEl) this.avatarWorshipEl.style.display = 'none'
    if (avatar) {
      try { avatar.dispose() } catch { /* best effort */ }
    }
    try { this.avatarFootsteps?.dispose() } catch { /* best effort */ }
    this.avatarFootsteps = null
    // Panorama P2 (task-104): dispose the pooled scenery FX meshes/materials/textures with the app.
    this.stopSceneryFx()
    this.sceneryFxConfig = { ...this.sceneryFxConfig, enabled: false }
    // Panorama P2 (task-106): dispose the Taishan backdrop terrain + roadside vegetation (and restore haze).
    try { this.roadside?.dispose() } catch { /* best effort */ }
    this.roadside = null
    try { this.landscape?.dispose() } catch { /* best effort */ }
    this.landscape = null
    // Panorama entry vista (task-110): drawer + 3D route line are app-owned.
    try { this.entryVistaOverlay?.dispose() } catch { /* best effort */ }
    this.entryVistaOverlay = null
    try { this.entryVistaRouteLine?.dispose() } catch { /* best effort */ }
    this.entryVistaRouteLine = null
    // W4 (task-113): dispose the city street meshes/colliders; W2 guard state is app-owned.
    try { this.cityStreet?.dispose() } catch { /* best effort */ }
    this.cityStreet = null
    try { this.streetC?.dispose() } catch { /* best effort */ }
    this.streetC = null
    this.travelGuard = null
    document.body.classList.remove('entry-vista-active')
    // Task-111: stop music/ambience/narration and remove the 听山 guide panel.
    try { this.audioGuidePanel?.destroy() } catch { /* best effort */ }
    this.audioGuidePanel = null
    try { void this.audioExperience?.dispose() } catch { /* best effort */ }
    this.audioExperience = null
    try { this.unsubLayerEvents?.() } catch { /* best effort */ }
    this.unsubLayerEvents = null
    for (const cellId of [...this.layerHlodShown]) { try { w39SetHlodCellVisible(cellId, false) } catch { /* best effort */ } }
    this.layerHlodShown.clear()
    // W-06 / GA-08: release the app-owned runtimes that used to survive dispose(): the streamer
    // zone (stops the render-loop tick + frees cell visuals/colliders), landmark LOD meshes +
    // their static collision bodies, NPC population, weather binding, gameplay DOM listeners,
    // the tour overlay and the shared AudioBus.
    try { this.npcPopulation?.dispose() } catch { /* best effort */ }
    this.npcPopulation = null
    try { this.weatherVisual?.dispose() } catch { /* best effort */ }
    this.weatherVisual = null
    try { this.landmarkRuntime?.disposeAll() } catch { /* best effort */ }
    this.landmarkRuntime = null
    for (const inst of this.landmarkCollisions.values()) {
      try { inst.dispose() } catch { /* best effort */ }
    }
    this.landmarkCollisions.clear()
    this.landmarkCollisionErrors.clear()
    for (const inst of this.terrainCollisions) { try { inst.dispose() } catch { /* best effort */ } }
    this.terrainCollisions = []
    this.terrainCollisionInfo = { ready: false, docs: 0, proxies: 0, triangles: 0, bytes: 0, error: null }
    this.legacyPineMaskSig = ''
    this.siteStreamPins.clear()
    this.siteStreamResident.clear()
    this.siteStreamLoading.clear()
    this.siteStreamCollisionLoading.clear()
    this.siteStreamDecision = null
    // W34: 泰山全景飞览 overlay + 26-station HLOD layer are app-owned (dispose before the scene).
    try { this.overviewCineOverlay?.dispose() } catch { /* best effort */ }
    this.overviewCineOverlay = null
    try { this.overviewCineHlods?.dispose() } catch { /* best effort */ }
    this.overviewCineHlods = null
    this.overviewCineActive = false
    this.overviewCineAutoPending = false
    this.overviewCineAutoSeq++
    try { this.tourOverlay?.dispose() } catch { /* best effort */ }
    this.tourOverlay = null
    this.tour = null
    this.attractionRegistry = null
    // W40 (task-157): release the 山事 incense FX + HUD strip with the app.
    try { this.livingFx?.dispose() } catch { /* best effort */ }
    this.livingFx = null
    try { this.livingHud?.unmount() } catch { /* best effort */ }
    this.livingHud = null
    this.livingView = null
    try { this.zone?.dispose?.() } catch { /* best effort */ }
    try { this.gameplayUi?.unmount() } catch { /* best effort */ }
    this.gameplayUi = null
    try { void this.gameplayAudio?.dispose() } catch { /* best effort */ }
    this.gameplayAudio = null
    try { void this.audioBus?.dispose() } catch { /* best effort */ }
    this.audioBus = null
  }

  // ------------------------------------------------------------------ B4 NPC runtime (task-60)

  // ---- C NPC schedule (task-70): tickNpcSchedules result → NpcRuntime + marker ----

  /** Current vendor schedule row (null outside street or before the first schedule tick). */
  private npcScheduleRow(): NpcScheduleNpcView | null {
    const view = this.gameplay?.npcScheduleView()
    if (!view) return null
    return view.npcs.find((n) => n.npcId === NPC_SCHEDULE_VENDOR_ID) ?? view.npcs[0] ?? null
  }

  /** Mirror the tickNpcSchedules row onto NpcRuntime.activity + the existing marker tint. */
  private syncNpcActivity(): void {
    const row = this.npcScheduleRow()
    if (this.npcRuntime) this.npcRuntime.setActivity(row)
    this.applyNpcActivityToMarker(row)
    this.syncNpcPopulation()
  }

  /** Tint the existing route marker for the current schedule row (no-op without a marker). */
  private applyNpcActivityToMarker(row: NpcScheduleNpcView | null): void {
    const marker = this.npcMarker
    if (!marker) return
    const activity = row?.activity ?? null
    const activityLabel = row?.activityLabel ?? null
    const prev = (marker.metadata ?? null) as { activity?: string | null; activityLabel?: string | null } | null
    if (prev !== null && prev.activity === activity && prev.activityLabel === activityLabel) return
    const color = npcActivityMarkerColor(activity)
    const mat = marker.material as StandardMaterial | null
    if (mat) {
      mat.diffuseColor.set(color[0], color[1], color[2])
      mat.emissiveColor.set(color[0] * 0.9, color[1] * 0.9, color[2] * 0.9)
    }
    marker.metadata = { ...(marker.metadata ?? {}), activity, activityLabel }
  }

  /** Current NPC debug snapshot (null before the runtime is first created). */
  private npcDebugInfo(): NpcDebugInfo | null {
    if (!this.npcRuntime) return null
    const snap = this.npcRuntime.snapshot()
    const m = this.npcMarker
    const row = this.npcScheduleRow()
    const activity = row?.activity ?? null
    const color = npcActivityMarkerColor(activity)
    return {
      ...snap,
      enabled: true,
      autoStep: this.npcAutoStep,
      marker: m
        ? {
            name: m.name, enabled: m.isEnabled(), x: m.position.x, y: m.position.y, z: m.position.z, yOffsetM: this.npcMarkerYOffsetM,
            activity, activityLabel: row?.activityLabel ?? null, color: [color[0], color[1], color[2]],
          }
        : null,
    }
  }

  /** One app fixed tick: advance the walking NPC by exactly one NpcWalker step. */
  private stepNpcFromLoop(): void {
    if (!this.npcRuntime || !this.npcAutoStep || this.npcRuntime.state !== 'walking') return
    this.npcRuntime.stepFromLoop(1)
    this.syncNpcMarker()
  }

  private ensureNpcMarker(): Mesh {
    if (this.npcMarker) return this.npcMarker
    const marker = CreateSphere('npc-route-marker', { diameter: 0.55, segments: 8 }, this.scene)
    const mat = new StandardMaterial('npc-route-marker-mat', this.scene)
    mat.diffuseColor = new Color3(0.95, 0.55, 0.14)
    mat.emissiveColor = new Color3(0.85, 0.36, 0.08)
    mat.specularColor = new Color3(0, 0, 0)
    mat.disableLighting = true
    marker.material = mat
    marker.isPickable = false
    this.npcMarker = marker
    return marker
  }

  /** Minimal marker: a non-colliding sphere at [walker.x, walker.y + 0.9, walker.z]. */
  private syncNpcMarker(): void {
    const pos = this.npcRuntime?.position
    if (!pos) return
    const marker = this.ensureNpcMarker()
    marker.setEnabled(true)
    marker.position.set(pos[0], pos[1] + this.npcMarkerYOffsetM, pos[2])
    this.applyNpcActivityToMarker(this.npcScheduleRow())
  }

  /** Debug API: start an NPC walk on a real NavWorld path (route or cross-route seam). */
  async startNpc(options: NpcRuntimeStartOptions = {}): Promise<NpcDebugInfo | null> {
    if (!this.ready) throw new Error('npcStart: app is not ready')
    const world = await this.ensureNavWorld()
    if (!this.npcRuntime) this.npcRuntime = new NpcRuntime(world)
    this.syncNpcActivity()
    const snap = this.npcRuntime.start({ ...options, source: options.source ?? 'api' })
    if (!snap) return null
    this.syncNpcMarker()
    return this.npcDebugInfo()
  }

  /** ?npc= query opt-in: start a full-route walk for the named/active route at boot. */
  private async startNpcFromQuery(raw: string): Promise<void> {
    try {
      if (!this.ready) return
      const zoneId = this.zone.id
      const routeId = raw === '1' || raw === 'true' || raw === 'auto' || raw === 'zone' ? zoneId : raw
      if (!this.worldDb.manifest.routes.some((r) => r.id === routeId)) throw new Error('unknown npc route ' + routeId)
      const world = await this.ensureNavWorld()
      if (!this.npcRuntime) this.npcRuntime = new NpcRuntime(world)
      this.syncNpcActivity()
      const opts: NpcRuntimeStartOptions = {
        routeId,
        source: 'query',
        ...(this.npcQuerySpeedMps === null ? {} : { speedMps: this.npcQuerySpeedMps }),
      }
      const snap = this.npcRuntime.start(opts)
      if (!snap) throw new Error('no nav path for route ' + routeId)
      this.syncNpcMarker()
    } catch (error) {
      this.errors.push('npc-query: ' + (error instanceof Error ? error.message : String(error)))
    }
  }

  /** Debug API: deterministic stepping — n synchronous NpcWalker.step() calls. */
  npcStep(ticks = 1): NpcDebugInfo | null {
    if (!this.npcRuntime) return null
    const n = Number.isFinite(ticks) ? Math.max(0, Math.floor(ticks)) : 0
    this.npcRuntime.step(n)
    this.syncNpcMarker()
    return this.npcDebugInfo()
  }

  npcPause(): NpcDebugInfo | null {
    this.npcAutoStep = false
    return this.npcDebugInfo()
  }

  npcResume(): NpcDebugInfo | null {
    this.npcAutoStep = true
    return this.npcDebugInfo()
  }

  npcStop(): NpcDebugInfo | null {
    if (!this.npcRuntime) return null
    this.npcRuntime.stop()
    if (this.npcMarker) this.npcMarker.setEnabled(false)
    return this.npcDebugInfo()
  }

  // ------------------------------------------------------------------ E NPC population (task-83)

  /** Street-default E NPC population: roster → lightweight schedule-driven markers. */
  private initNpcPopulation(): void {
    // W40 (task-157): the 红门街市 roster also runs on the full mainline (same s axis). Its slots
    // sit in s≈1652–1897, so the population is culled automatically everywhere else on the route.
    if ((this.zone.id !== 'street' && this.zone.id !== 'full') || !this.gameplay) return
    const raw = this.npcPopulationQuery
    if (raw !== null && ['0', 'off', 'false', 'no', 'none', 'disabled'].includes(raw)) return
    let maxVisible: number | null = null
    if (raw !== null && raw !== '' && !['1', 'on', 'true', 'yes', 'street', 'default'].includes(raw)) {
      const n = Number(raw)
      if (Number.isFinite(n) && n >= 0) maxVisible = Math.floor(n)
    }
    try {
      this.npcPopulation = new NpcPopulationRuntime({
        scene: this.scene,
        guide: this.zone.guide,
        roster: E_NPC_ROSTER,
        source: raw === null ? 'default' : 'query',
        query: raw,
        maxVisible,
        viewDistanceM: this.settings.npcViewDistanceM,
      })
      this.syncNpcPopulation(true)
      this.installNpcPopulationHud()
    } catch (error) {
      this.npcPopulation = null
      this.npcPopulationError = error instanceof Error ? (error.stack || error.message) : String(error)
      this.errors.push('npc-population-init: ' + this.npcPopulationError)
    }
  }

  /** Recompute/apply the population frame from the timeWeather minute + the player's street s. */
  private syncNpcPopulation(force = false): void {
    const pop = this.npcPopulation
    if (!pop || this.npcPopulationError) return
    const tw = this.gameplay?.timeWeatherView()
    if (!tw) return
    try {
      pop.update({ minuteOfDay: tw.timeContext.minuteOfDay, centerS: this.lastS, centerLateralM: this.lastLateral, reason: force ? 'force' : 'tick' }, force)
    } catch (error) {
      this.npcPopulationError = error instanceof Error ? (error.stack || error.message) : String(error)
      this.errors.push('npc-population: ' + this.npcPopulationError)
      try { pop.setEnabled(false) } catch { /* ignore */ }
      return
    }
    const view = pop.debugView()
    const hud = document.getElementById('hud-npc-pop')
    if (hud) hud.textContent = view.enabled ? `${view.counts.visible} 可见 · ${view.active} 在岗` : '关闭'
  }

  /** Small HUD readout inside the perf panel (street only; lives with the page DOM). */
  private installNpcPopulationHud(): void {
    const panel = document.querySelector('.perf-panel')
    if (!panel || document.getElementById('hud-npc-pop')) return
    const row = document.createElement('div')
    const label = document.createElement('span')
    label.textContent = '街市 NPC'
    const value = document.createElement('b')
    value.id = 'hud-npc-pop'
    value.textContent = '—'
    row.append(label, value)
    panel.appendChild(row)
  }

  /** E NPC population debug view (window.__openworld.npcPopulation()). */
  private npcPopulationDebugView(): NpcPopulationDebugView | null {
    return this.npcPopulation ? this.npcPopulation.debugView() : null
  }

  private npcPopulationSetEnabled(enabled: boolean): boolean {
    if (!this.npcPopulation) return false
    const next = this.npcPopulation.setEnabled(enabled)
    this.syncNpcPopulation(true)
    return next
  }

  private npcPopulationSetMaxVisible(maxVisible: number | null): NpcPopulationDebugView | null {
    if (!this.npcPopulation) return null
    if (!this.npcPopulation.setMaxVisible(maxVisible)) return this.npcPopulation.debugView()
    this.npcPopulation.resetLod()
    this.syncNpcPopulation(true)
    return this.npcPopulation.debugView()
  }

  private npcPopulationResetLod(): NpcPopulationDebugView | null {
    if (!this.npcPopulation) return null
    this.npcPopulation.resetLod()
    this.syncNpcPopulation(true)
    return this.npcPopulation.debugView()
  }

  /** W14: display title for the current zone (never leaks the QA-probe route title). */
  private zoneDisplayTitle(): string {
    if (this.zone.id !== 'full') return this.zone.title
    return this.mainlineRequested ? '岱庙 · 一日登顶' : this.panoramaRequested ? '岱庙 · 全景' : '泰山御道 · 全线'
  }

  private renderHud(): void {
    if (!this.ready) return
    const snap = this.snapshot ?? this.player.snapshot(this.input.yaw, this.input.pitch)
    // User-facing copy: the full route is the 一日登顶 mainline / panorama site, not the QA probe.
    $id('hud-zone').textContent = this.zoneDisplayTitle()
    $id('hud-pos').textContent = `${snap.x.toFixed(1)}, ${(snap.y + EYE_HEIGHT).toFixed(1)}, ${snap.z.toFixed(1)}`
    $id('hud-s').textContent = `${this.lastS.toFixed(1)} m / ${this.zone.guide.sMax.toFixed(1)} m`
    $id('hud-lateral').textContent = `${this.lastLateral.toFixed(2)} m`
    $id('hud-speed').textContent = `${snap.speed.toFixed(2)} m/s`
    $id('hud-state').textContent = snap.grounded ? '着地' : '腾空'
    $id('hud-state').dataset.grounded = snap.grounded ? '1' : '0'
    $id('hud-tick').textContent = String(snap.tick)
    $id('hud-respawns').textContent = String(this.fallRespawns)
    const hudTier = document.getElementById('hud-b5-tier')
    if (hudTier) {
      const activeTier = snap.speedTier ?? (this.tierMode ? this.input.baseTier : null)
      hudTier.textContent = this.tierMode && activeTier
        ? `${activeTier} ${SPEED_TIERS[activeTier].toFixed(2)} · 基准 ${this.input.baseTier}`
        : '慢走 / 快走'
    }
    const hudCamera = document.getElementById('hud-b5-camera')
    if (hudCamera) {
      const pose = this.cameraPose
      hudCamera.textContent = this.cameraMode === 'third' && pose
        ? `third · ${pose.armLength.toFixed(2)} m${pose.blocked ? ' · 阻挡' : ''}`
        : 'first · eye 1.62'
    }
    const perf = this.perf()
    $id('hud-fps').textContent = `${perf.avgFps.toFixed(0)} fps · p95 ${perf.p95FrameMs.toFixed(1)} ms`
    $id('hud-quality').textContent = `${this.quality.backend.toUpperCase()} · ${this.quality.tier}`
    const stream = this.zone.streamingInfo?.()
    $id('hud-cell').textContent = stream
      ? `${stream.current ?? '—'} · ${stream.loaded.length}/${stream.cells} loaded · ${stream.pending.length} loading`
      : 'single slice'
    // Forward is (sin(yaw), 0, cos(yaw)), so yaw=0 points +Z (south) and
    // yaw=PI points -Z (north). Convert to a clockwise-from-north bearing.
    const yawDeg = (((this.input.yaw * 180) / Math.PI) % 360 + 360) % 360
    const bearing = (180 - yawDeg + 360) % 360
    const idx = Math.round(bearing / 45) % 8
    $id('hud-compass').textContent = `${CARDINALS[idx]} · ${Math.round(bearing)}°`
    const tourKeyHint = (this.siteRuntimeRequested ? ' · O 岱宗胜景' : '') + (this.entryVistaEnabled ? ' · L 御道鸟瞰' : '')
    $id('hud-hint').textContent = this.hasStarted
      ? (this.input.isLocked() ? 'WASD 行走 · Shift 疾行 · Space 跃起 · V 视角 · U 听山 · M 地图 · Esc 暂歇' + tourKeyHint : '轻点画面继续行走 · Esc 暂歇' + tourKeyHint)
      : '点击「启程」入山'
    this.syncGameplayUi()
    if (this.mapPanel?.isOpen()) this.mapPanel.render(this.mapModel())
    if (this.tourOverlay) this.tourOverlay.render(this.tour ? this.tour.snapshot() : null)
  }

  private sortedFrameTimes(): number[] {
    return this.frameTimes.slice().sort((a, b) => a - b)
  }

  private pct(sorted: number[], p: number): number {
    if (!sorted.length) return 0
    return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))]
  }

  perf(): PerfSummary {
    const sorted = this.sortedFrameTimes()
    const elapsedSec = Math.max(0.001, (performance.now() - this.perfStart) / 1000)
    return {
      renderFrames: this.renderFrames,
      simTicks: this.simTicks,
      elapsedSec: +elapsedSec.toFixed(2),
      avgFps: +(this.renderFrames / elapsedSec).toFixed(2),
      p50FrameMs: +this.pct(sorted, 0.5).toFixed(2),
      p95FrameMs: +this.pct(sorted, 0.95).toFixed(2),
      p99FrameMs: +this.pct(sorted, 0.99).toFixed(2),
      droppedTicks: this.clock.droppedTicks,
      maxFrameMs: +(sorted[sorted.length - 1] ?? 0).toFixed(2),
    }
  }

  state(): WorldState {
    const s = this.snapshot ?? this.player?.snapshot(this.input?.yaw ?? Math.PI, 0)
    return {
      zone: this.zone?.id ?? 'unknown',
      ready: this.ready,
      started: this.started,
      locked: document.pointerLockElement === this.canvas,
      x: s?.x ?? 0,
      y: s?.y ?? 0,
      z: s?.z ?? 0,
      s: this.lastS,
      lateral: this.lastLateral,
      speed: s?.speed ?? 0,
      grounded: s?.grounded ?? false,
      yaw: s?.yaw ?? 0,
      pitch: s?.pitch ?? 0,
      tick: s?.tick ?? 0,
      fallRespawns: this.fallRespawns,
      quality: this.quality,
      stats: this.zone?.stats,
      timeToReadyMs: this.readyAt ? +(this.readyAt - this.bootAt).toFixed(1) : 0,
      timeToFirstInteractiveMs: this.firstInteractiveAt != null ? +(this.firstInteractiveAt - this.bootAt).toFixed(1) : null,
      routeMaxS: this.zone?.guide.sMax ?? 0,
      streaming: this.zone?.streamingInfo?.() ?? null,
      screen: this.gameRoot.state,
      inputContext: this.inputContexts.current,
      speedTier: s?.speedTier ?? null,
      tierMode: this.tierMode,
      cameraMode: this.cameraMode,
      jumpCount: s?.jumpCount ?? 0,
      landed: s?.landed ?? false,
      landingCount: this.landingCount,
    }
  }

  /**
   * W46: find cells whose visual layer is a merged static chunk (layers.visual.merged === true or
   * every record merged === true) and map each cell's stations via cellAtS(attraction.s).
   * Those stations' LOD0 is already inside the merged chunk → siteStream skips their visual load
   * (collision still streams; daimiao gate needs landmarkCollisions.get('daimiao')).
   */
  private computeMergedStations(): void {
    const out = new Set<string>()
    try {
      const list = this.attractionRegistry?.list() ?? []
      for (const rc of this.routeCells) {
        const cell = this.worldDb.cell(rc.id) as unknown as { layers?: { visual?: { merged?: unknown; records?: Array<{ merged?: unknown }> } } } | null
        const v = cell?.layers?.visual
        if (!v) continue
        const recsMerged = Array.isArray(v.records) && v.records.length > 0 && v.records.every((r) => r.merged === true)
        if (v.merged !== true && !recsMerged) continue
        for (const a of list) if (this.cellAtS(a.s) === rc.id) out.add(a.stationId)
      }
    } catch (error) {
      this.errors.push('w46-merged-scan: ' + (error instanceof Error ? error.message : String(error)))
    }
    this.mergedStations = out
  }

  /** Route cell containing arc-length s (world.v2 route cells are contiguous in s). */
  private cellAtS(s: number): string | null {
    const cells = this.routeCells
    if (!cells.length) return null
    if (s <= cells[0].s0) return cells[0].id
    let lo = 0
    let hi = cells.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (cells[mid].s0 <= s) lo = mid
      else hi = mid - 1
    }
    return cells[lo].id
  }

  /** Deterministic autopilot on fixed 60 Hz ticks; does not render between ticks. */
  async simulate(seconds: number, opts: SimOptions = {}): Promise<SimResult> {
    // W34: deterministic simulation takes the camera/clock back from 泰山全景飞览 if it is active.
    this.cancelOverviewCineAuto()
    if (this.overviewCineActive) this.finishOverviewCine('exited', { silent: true })
    this.simulating = true
    try {
      return await this.simulateTicks(seconds, opts)
    } finally {
      this.simulating = false
      // simulate() advanced its own fixed ticks; drop real-time backlog so the render
      // loop resumes cleanly instead of catching up a burst of stale ticks.
      this.clock.reset()
    }
  }

  private async simulateTicks(seconds: number, opts: SimOptions = {}): Promise<SimResult> {
    const guide = this.zone.guide
    let direction: 1 | -1 = opts.direction ?? 1
    const roundTrip = opts.roundTrip === true
    const startS = guide.nearest(this.player.feet.x, this.player.feet.z, this.lastS).s
    const maxTicks = Math.max(1, Math.floor(seconds * 60))
    const lookAhead = opts.lookAhead ?? 4
    const stopAt = Math.min(guide.sMax - 0.1, opts.stopAt ?? guide.sMax - 1)
    const returnStopAt = Math.max(0, Math.min(guide.sMax - 0.1, opts.returnStopAt ?? 1.0))
    const traceEvery = Math.max(1, Math.floor(opts.traceEvery ?? 60))
    const frameFps = opts.fps != null && Number.isFinite(opts.fps) && opts.fps > 0 ? opts.fps : null
    const frameClock = frameFps != null ? new FixedStepClock(5) : null
    // B5: the autopilot follows the interactive movement mode by default (tierMode ON
    // with base tier brisk). Pass opts.speedTier to force one tier, or switch tierMode
    // off (T / ?tier=legacy) to get the legacy two-speed walk back.
    const simSpeedTier = opts.speedTier ?? (this.tierMode ? this.input.baseTier : undefined)
    let ticksInFrame = 0
    let frames = 0
    let turnS: number | null = null
    let turnTick: number | null = null
    let forwardTicks = 0
    let returnTicks = 0
    const trace: SimTraceRow[] = []
    let minY = Infinity
    let maxY = -Infinity
    let groundedTicks = 0
    let ungroundedTicks = 0
    let simulatedTicks = 0
    let last = startS
    let lastProgressS = startS
    let lastProgressTick = 0
    let stuckAtS: number | null = null
    const respawnsBefore = this.fallRespawns
    await this.zone.ensureCoverage?.(startS, this.player?.feet)
    for (let i = 0; i < maxTicks; i++) {
      if (frameClock) {
        // Display frame pacing (e.g. 33 fps): FixedStepClock accumulates real frame
        // time and yields the same fixed 60 Hz physics ticks with no dropped ticks.
        while (ticksInFrame <= 0) {
          ticksInFrame = frameClock.take(1 / (frameFps as number))
          frames++
        }
        ticksInFrame--
      }
      const feet = this.player.feet
      const near = guide.nearest(feet.x, feet.z, direction === 1 ? last : last - 2)
      last = near.s
      await this.zone.ensureCoverage?.(last, this.player?.feet)
      const ahead = guide.atS(Math.max(0, Math.min(guide.sMax, near.s + lookAhead * direction)))
      const targetYaw = Math.atan2(ahead.x - feet.x, ahead.z - feet.z)
      // Positive lateral means right of the trail: add a small left turn to
      // stay in the centre of the street instead of cutting the hairpin corners.
      // B2 S4 (task-50): D-01a removed the 5,836 runtime full-route guard walls;
      // with collider-proxy-v1 only, lookAhead 2.0 drifted to lateral ~0.4 at the
      // s~5586.6 corner and stalled. Scale the centring gain with lookAhead so the
      // baseline 1.5 m behaviour is unchanged (gain 0.24, clamp 0.32) while 2.0 m
      // gets a stronger centring gain (0.32, clamp 0.427) -> [1.0, 2.0] m envelope.
      const steerScale = lookAhead / 1.5
      const steerCorrection = Math.max(-0.32 * steerScale, Math.min(0.32 * steerScale, near.lateral * 0.24 * steerScale * direction))
      const autoYaw = targetYaw + steerCorrection
      const snap = this.player.step(simSpeedTier
        ? { forward: 1, strafe: 0, run: !!opts.run, jump: false, yaw: autoYaw, speedTier: simSpeedTier }
        : { forward: 1, strafe: 0, run: !!opts.run, jump: false, yaw: autoYaw })
      simulatedTicks++
      this.simTicks++
      // B4: simulate()'s fixed 60 Hz loop is also an app tick loop -> NPC advances with it.
      this.stepNpcFromLoop()
      if (direction === 1) forwardTicks++
      else returnTicks++
      const now = guide.nearest(snap.x, snap.z, direction === 1 ? last : last - 2)
      last = now.s
      this.lastS = now.s
      this.lastLateral = now.lateral
      // W24: keep the site window moving during simulated walks too (frame() is not the only tick loop).
      if ((i & 31) === 0) this.tickSiteStream(true)
      this.syncNpcPopulation()
      this.advanceSimulatedGameplay()
      this.lastAutoYaw = autoYaw
      this.snapshot = { ...snap, yaw: autoYaw, pitch: 0.0 }
      this.updateAvatarFromSnapshot(FIXED_DT)
      minY = Math.min(minY, snap.y)
      maxY = Math.max(maxY, snap.y)
      const progressed = direction === 1 ? now.s > lastProgressS + 0.2 : now.s < lastProgressS - 0.2
      if (progressed) { lastProgressS = now.s; lastProgressTick = simulatedTicks }
      else if (simulatedTicks - lastProgressTick > 300) { stuckAtS = +now.s.toFixed(2); break }
      if (snap.grounded) groundedTicks++
      else ungroundedTicks++
      if (i % traceEvery === traceEvery - 1) {
        trace.push({
          tick: simulatedTicks,
          t: +(simulatedTicks / 60).toFixed(3),
          s: +now.s.toFixed(2),
          x: +snap.x.toFixed(3),
          y: +snap.y.toFixed(2),
          z: +snap.z.toFixed(3),
          lateral: +now.lateral.toFixed(3),
          grounded: snap.grounded,
          speed: +snap.speed.toFixed(2),
          cell: this.cellAtS(now.s),
        })
      }
      if (snap.y < this.zone.lowestAllowedY) {
        this.fallRespawns++
        break
      }
      const atStop = direction === 1 ? now.s >= stopAt : now.s <= (roundTrip ? returnStopAt : stopAt)
      if (!atStop) continue
      if (roundTrip && direction === 1) {
        // One continuous out-and-back walk: flip the autopilot direction in
        // place. No teleport and no state reset between the two legs.
        direction = -1
        turnS = now.s
        turnTick = simulatedTicks
        lastProgressS = now.s
        lastProgressTick = simulatedTicks
        continue
      }
      break
    }
    this.input.yaw = this.lastAutoYaw
    this.input.pitch = 0
    this.syncNpcPopulation(true)
    this.updateCameraFromState()
    this.renderHud()
    // W2: simulate() bypasses the interactive guard; after it ends, re-anchor last-safe at its result.
    if (this.travelGuard && this.snapshot?.grounded) this.travelGuard.recordSafe({ ...this.snapshot, s: this.lastS, lateral: this.lastLateral })
    const endS = guide.nearest(this.player.feet.x, this.player.feet.z, this.lastS).s
    const reachedTurn = turnS !== null && turnS >= stopAt - 0.15
    const reachedStopAt = roundTrip
      ? endS <= returnStopAt + 0.15
      : direction === 1 ? endS >= stopAt - 0.15 : endS <= stopAt + 0.15
    const noFall = this.fallRespawns === respawnsBefore
    const moved = roundTrip ? turnS !== null && turnS - startS > 0.5 : Math.abs(endS - startS) > 0.5
    const ok = noFall && moved && (opts.stopAt == null || reachedStopAt) && (!roundTrip || reachedTurn)
    return {
      ok,
      reachedStopAt,
      startS: +startS.toFixed(2),
      endS: +endS.toFixed(2),
      requestedSeconds: seconds,
      simulatedTicks,
      minY: +minY.toFixed(2),
      maxY: +maxY.toFixed(2),
      groundedTicks,
      ungroundedTicks,
      fallRespawns: this.fallRespawns,
      trace,
      stuck: stuckAtS !== null,
      stuckAtS,
      tickHz: 60,
      frameFps,
      frames: frameFps != null ? frames : simulatedTicks,
      clockDroppedTicks: frameClock ? frameClock.droppedTicks : 0,
      roundTrip,
      reachedTurn,
      turnS,
      turnTick,
      forwardTicks,
      returnTicks,
      speedTier: simSpeedTier ?? null,
    }
  }

  teleportAtS(s: number, lateral = 0): WorldState {
    if (this.overviewCineActive) this.finishOverviewCine('exited', { silent: true })
    if (this.entryVistaOwns()) this.entryVistaClose()
    const p = this.zone.guide.atS(s)
    // Lateral offset is +right of the up-slope tangent (same sign as guide.nearest).
    const x = p.x - p.tz * lateral
    const z = p.z + p.tx * lateral
    this.player.teleport(new Vector3(x, p.y + 0.08, z))
    this.input.yaw = Math.atan2(p.tx, p.tz)
    this.input.pitch = -0.02
    const at = this.zone.guide.nearest(x, z)
    this.lastS = at.s
    this.lastLateral = at.lateral
    this.gameplay?.setS(this.lastS)
    this.syncNpcPopulation(true)
    this.snapshot = this.player.snapshot(this.input.yaw, this.input.pitch)
    // W21 (task-132): do NOT seed last-safe from a teleport snapshot. The warm-up can report
    // grounded while the target y is guide-centreline height (e.g. the lateral ±14 terrace is
    // 1.2 m lower) -> recording that made the normal landing fall a drop-limit recovery loop
    // (wanxianlou −14 / tianjie −14). Just reset; the next grounded tick records the real landing.
    this.travelGuard?.resetSafe()
    this.updateAvatarFromSnapshot(0)
    this.cameraRig?.reset()
    this.updateCameraFromState()
    this.renderHud()
    return this.state()
  }

  /** Dev/e2e helper (task-98 B): explicit world XZ teleport for gate/roam probes. Keeps current yaw. */
  teleportAtPoint(x: number, z: number, y = 154.2): WorldState {
    if (this.entryVistaOwns()) this.entryVistaClose()
    this.player.teleport(new Vector3(x, y, z))
    const at = this.zone.guide.nearest(x, z)
    this.lastS = at.s
    this.lastLateral = at.lateral
    this.gameplay?.setS(this.lastS)
    this.syncNpcPopulation(true)
    this.snapshot = this.player.snapshot(this.input.yaw, this.input.pitch)
    // W21 (task-132): do NOT seed last-safe from a teleport snapshot. The warm-up can report
    // grounded while the target y is guide-centreline height (e.g. the lateral ±14 terrace is
    // 1.2 m lower) -> recording that made the normal landing fall a drop-limit recovery loop
    // (wanxianlou −14 / tianjie −14). Just reset; the next grounded tick records the real landing.
    this.travelGuard?.resetSafe()
    this.updateAvatarFromSnapshot(0)
    this.cameraRig?.reset()
    this.updateCameraFromState()
    this.renderHud()
    return this.state()
  }

  // ------------------------------------------------------------------ W37 content-interiors (task-154)
  /** W37: inside-change callback from the portal-lease interior runtime. Mirrors the inside flag into
   * GameplayState (so W37 interactions become available only inside) and updates the prompt filter. */
  private onInteriorChange(event: InteriorChangeEvent): void {
    this.interiorInsideId = event.insideId
    this.interiorInsideInteractionIds = event.insideId ? this.interiorInteractionIdsFor(event.insideId) : new Set()
    this.applyInteriorInsideFlags(event.insideId)
    if (event.insideId) {
      const cell = event.cell as { title?: string; id?: string } | null
      this.toast('步入内景 · ' + (cell?.title ?? event.insideId))
      this.gameplayAudio?.cue('ui')
    } else if (event.previousInsideId) {
      const prev = this.worldDb.interiorCells().find((c) => c.id === event.previousInsideId) as unknown as { title?: string } | undefined
      this.toast('走出内景 · ' + (prev?.title ?? event.previousInsideId))
    }
    this.syncGameplayUi()
  }

  private applyInteriorInsideFlags(insideId: string | null): void {
    const runtime = this.gameplay?.runtime
    if (!runtime) return
    for (const cell of this.worldDb.interiorCells()) {
      const flag = 'w37.inside.' + cell.id
      const want = cell.id === insideId
      if ((runtime.state.flags[flag] === true) !== want) {
        try { runtime.applyEffects([{ type: 'setFlag', id: flag, value: want }]) } catch { /* best effort */ }
      }
    }
  }

  private interiorInteractionIdsFor(cellId: string): Set<string> {
    const out = new Set<string>()
    const cell = this.worldDb.interiorCells().find((c) => c.id === cellId) as unknown as { content?: { interact?: Array<{ key: string }>; quest?: unknown } } | undefined
    const key = cellId.split('-')[1]
    for (const it of cell?.content?.interact ?? []) out.add('int.w37.' + key + '.' + it.key)
    if (cell?.content?.quest) out.add('int.w37.' + key + '.visit')
    if (key === 'hongmen') out.add('int.w37.quest.take')
    if (key === 'yuhuang') out.add('int.w37.quest.turnin')
    return out
  }

  /** W37 prompt visibility: interior interactions only exist inside their own interior cell.
   *  W36 wiring (task-153): while INSIDE an interior, hide every non-interior prompt too (the W36
   *  route-life POIs would otherwise tie on distance with the interior prompt at e.g. tianjie-inn
   *  and win by id order). Outside an interior, W37 prompts stay hidden as before. */
  private interiorPromptVisible(id: string): boolean {
    if (this.interiorInsideId) return id.startsWith('int.w37.') && this.interiorInsideInteractionIds.has(id)
    if (id.startsWith('int.w37.')) return false
    return true
  }

  /** W36 prompt visibility for the mainline controller (and a no-op in street mode).
   *  After the mainline daimiao stage (ch1 stage>=1) the repeatable 岱庙 keeper talk
   *  (`int.d.daimiao.talk`, minStage:0, not once) would otherwise permanently shadow the
   *  W36 岱庙 bell side-quest anchor at s=0 — both would sit at the same distance and the
   *  mainline id sorts first. Until the bell quest is completed, hide that repeatable talk so
   *  the 守钟人 → 晨钟暮鼓 side quest is reachable from the real prompt. (At stage 0 the talk
   *  is still visible/required; after the bell quest completes it comes back.) */
  private mainlinePromptVisible(id: string): boolean {
    if (!this.interiorPromptVisible(id)) return false
    if (id === 'int.d.daimiao.talk') {
      const st = this.gameplay?.runtime.state
      const ch1Stage = st?.quests['dmain.ch1.shanlu']?.stage ?? 0
      const bell = st?.quests['w36.side.bell']?.status ?? 'notStarted'
      if (ch1Stage >= 1 && bell !== 'completed') return false
    }
    return true
  }

  // ------------------------------------------------------------------ W42 layer consumer (gameplay / audio / hlod)
  /** W42: a route content interaction prompt is only visible when the loaded cell-gameplay-v1
   *  node data for it has arrived (requiredLayers includes gameplay). W37 interior interactions
   *  use their own portal-lease docs, so they are exempt (interiorPromptVisible gates them). */
  private layerPromptVisible(id: string): boolean {
    if (!this.layerPromptGating) return true
    if (id.startsWith('int.w37.')) return true
    return this.layerContent.hasNode('int:' + id)
  }

  /** W42: consume loaded hlod layers as the visual fallback of cells whose visual is not ready. */
  private tickLayerContent(): void {
    try {
      const snap = this.zone?.streamerSnapshot?.() as { visualLoaded?: string[] } | null
      const visualLoaded = new Set(snap?.visualLoaded ?? [])
      const hlodCells = new Set(this.layerContent.loadedHlodCells())
      for (const cellId of [...this.layerHlodShown]) {
        if (!hlodCells.has(cellId)) { this.layerHlodShown.delete(cellId); w39SetHlodCellVisible(cellId, false) }
      }
      for (const cellId of hlodCells) {
        let delegatedVisual = false
        try { delegatedVisual = this.worldDb.cell(cellId)?.layers?.visual === null } catch { /* unknown cell */ }
        const want = !delegatedVisual && !visualLoaded.has(cellId)
        if (want && !this.layerHlodShown.has(cellId)) { this.layerHlodShown.add(cellId); w39SetHlodCellVisible(cellId, true) }
        else if (!want && this.layerHlodShown.has(cellId)) { this.layerHlodShown.delete(cellId); w39SetHlodCellVisible(cellId, false) }
      }
    } catch (error) { this.errors.push('layer-consumer: ' + (error instanceof Error ? error.message : String(error))) }
  }

  /** W42 debug/e2e view: state built by the runtime consumer from loaded layer documents. */
  private layerContentSnapshot(): Record<string, unknown> {
    const snap: LayerContentSnapshot = this.layerContent.snapshot(this.lastS)
    return { ...snap, promptGating: this.layerPromptGating, hlodAutoVisible: [...this.layerHlodShown] }
  }

  /** W37 debug/e2e: interior runtime snapshot (inside id, per-cell phase/layers/lease/distance). */
  private interiorsDebug(): InteriorsSnapshot | null {
    return this.zone?.interiors?.snapshot() ?? null
  }

  /** W37 e2e helper: teleport to an interior entry anchor (inside the room) and update the runtime. */
  private interiorTeleport(id: string): WorldState | null {
    const cell = this.worldDb.interiorCells().find((c) => c.id === id) as unknown as { anchors?: { entry?: { position?: number[] } } } | undefined
    const pos = cell?.anchors?.entry?.position
    if (!pos || pos.length !== 3) return null
    const st = this.teleportAtPoint(pos[0], pos[2], pos[1] + 0.08)
    this.zone?.interiors?.update(this.player.feet)
    return st
  }

  setView(yaw: number, pitch = 0): void {
    this.input.yaw = yaw
    this.input.pitch = Math.max(-1.35, Math.min(1.35, pitch))
    this.snapshot = { ...this.snapshot, yaw: this.input.yaw, pitch: this.input.pitch }
    this.updateAvatarFromSnapshot(0)
    this.updateCameraFromState()
  }

  // ------------------------------------------------------------------ Panorama P1 (task-94)
  // ?panorama=1 opt-in runtime: world.v3 attractions -> TourDirector (walk/guided/orbit/overview)
  // -> daimiao landmark LOD loader. Everything is additive: without the flag none of these
  // objects/DOM nodes are created and the existing zone/gameplay/B5 flows are unchanged.

  private async initPanorama(): Promise<void> {
    try {
      const registry = await loadAttractionRegistry(this.mergedWorldRequested ? './data/world.v3.merged.json' : './data/world.v3.json', { expectedCount: 26 })
      this.attractionRegistry = registry
      // W46: cells whose visual layer is a merged static chunk already contain the station LOD0.
      this.computeMergedStations()
      this.tour = new TourDirector(registry, { transitionMs: 700 })
      // W-06: cap resident stations (LRU) so touring 26 sites no longer keeps 263 MB of LOD0 in
      // the scene forever. W24: the s-window stream is the primary residency policy (maxResident 4);
      // this loose LRU cap (8) is only a safety net for pinned/active stations outside the window.
      this.landmarkRuntime = new LandmarkRuntime(this.scene, { baseUrl: './data/', lod0DistanceM: this.settings.landmarkLodDistanceM, hysteresisM: 4, maxLoadedStations: 8 })
      this.tourOverlay = new TourOverlay({
        onOpenOverview: () => { this.tourOpenOverview() },
        onCloseOverview: () => { this.tourCloseOverview() },
        onEnterStation: (id) => { void this.tourEnterStation(id).catch((error) => { this.reportTourError(error) }) },
        onSetView: (viewId) => { this.tourSetView(viewId) },
        onPrevView: () => { this.tourPrevView() },
        onNextView: () => { this.tourNextView() },
        onOrbit: () => { this.tourToggleOrbit() },
        onPhoto: () => { this.tourPhoto() },
        onExit: () => { this.tourLeave() },
      })
      this.tourOverlay.mount()
      this.tourOverlay.render(this.tour.snapshot())
      // W24 (task-142): no more load-all-26-collisions at boot. Only the starting window
      // (s≈0 → 岱庙) is loaded here; tickSiteStream() loads/unloads sites as the route s moves.
      // Keep the W15 loading caption visible while the 岱庙 landmark gate is loading (it used to be
      // set only in awaitEntryVistaLandmarkGate, but the load now starts here).
      this.setLoad('岱庙入景 · 重檐入画…', 0.985)
      if (!this.entryVistaEnabled) {
        // Entry-vista path: awaitEntryVistaLandmarkGate() loads 岱庙 after starting its wait clock,
        // so the W15 gate's waitedMs stays a real measurement. Non-entry-vista deep links
        // (?panorama=1 / ?vista=off) have no gate: load the start window here.
        this.siteStreamPins.add('daimiao')
        try { await this.ensureSiteLoaded('daimiao') } finally { this.siteStreamPins.delete('daimiao') }
        this.tickSiteStream(true)
      }
    } catch (error) {
      this.panoramaError = error instanceof Error ? error.message : String(error)
      this.errors.push('panorama-init: ' + this.panoramaError)
    }
  }

  private preloadPanoramaLandmark(): Promise<void> {
    if (this.panoramaPreloadPromise) return this.panoramaPreloadPromise
    if (!this.attractionRegistry || !this.landmarkRuntime) return Promise.resolve()
    // W46: merged daimiao LOD0 comes from the merged cell chunk — do not load a duplicate.
    if (this.mergedStations.has('daimiao')) { this.panoramaPreloaded = true; return Promise.resolve() }
    const attr = this.attractionRegistry.get('daimiao')
    if (!attr) return Promise.resolve()
    this.panoramaPreloaded = true
    this.panoramaPreloadPromise = this.landmarkRuntime.loadAttraction(attr).then(() => undefined).catch((error) => {
      const msg = error instanceof Error ? error.message : String(error)
      this.panoramaError = this.panoramaError ?? ('landmark-preload: ' + msg)
    })
    return this.panoramaPreloadPromise
  }

  /**
   * W15 (task-124): the establishing-shot gate. Holds the loading prologue until the 岱庙 landmark
   * LOD0 + LOD1 are both fully loaded (`status === 'ready'`). Called from init() before `ready`;
   * begin() awaits the same gate as a safety net. Never throws — failure is recorded in the gate view.
   */
  private async awaitEntryVistaLandmarkGate(): Promise<void> {
    const t0 = performance.now()
    if (this.landmarkRuntime && this.attractionRegistry) {
      this.setLoad('岱庙入景 · 重檐入画…', 0.985)
      // W24: stream-load 岱庙 (collision + LOD0/1/HLOD) inside the W15 gate so waitedMs measures it.
      this.siteStreamPins.add('daimiao')
      try { await this.ensureSiteLoaded('daimiao') } finally { this.siteStreamPins.delete('daimiao') }
      await this.preloadPanoramaLandmark()
      this.tickSiteStream(true)
    }
    const view = this.landmarkRuntime?.debugView().stations.find((s) => s.stationId === 'daimiao') ?? null
    const mergedDaimiao = this.mergedStations.has('daimiao')
    const lod0 = view?.lods.lod0.state ?? (mergedDaimiao ? 'merged' : 'absent')
    const lod1 = view?.lods.lod1.state ?? (mergedDaimiao ? 'merged' : 'absent')
    // W-01: the gate also requires the 岱庙 collision (the only ground under the courtyard spawn).
    // W46: merged daimiao — LOD0 is in the merged cell chunk, so only the collision gate is needed.
    this.entryVistaLandmarkGateReady = mergedDaimiao
      ? this.daimiaoCollisionState().ready
      : (!!view && view.status === 'ready' && lod0 === 'ready' && lod1 === 'ready' && this.daimiaoCollisionState().ready)
    this.entryVistaLandmarkReadyAt = performance.now()
    this.entryVistaLandmarkGateWaitMs = Math.round(performance.now() - t0)
  }

  private entryVistaLandmarkGateView(): EntryVistaLandmarkGateInfo {
    const view = this.landmarkRuntime?.debugView().stations.find((s) => s.stationId === 'daimiao') ?? null
    const mergedDaimiao = this.mergedStations.has('daimiao')
    const lod0 = view?.lods.lod0.state ?? (mergedDaimiao ? 'merged' : 'absent')
    const lod1 = view?.lods.lod1.state ?? (mergedDaimiao ? 'merged' : 'absent')
    const collision = this.daimiaoCollisionState()
    const ready = mergedDaimiao ? collision.ready : (!!view && view.status === 'ready' && lod0 === 'ready' && lod1 === 'ready' && collision.ready)
    return {
      required: !!(this.entryVistaEnabled && this.siteRuntimeRequested),
      ready,
      status: view?.status ?? (mergedDaimiao ? 'merged' : 'idle'),
      lod0,
      lod1,
      collision: collision.ready ? 'ready' : 'missing',
      collisionError: collision.error,
      loadedAt: view?.loadedAt ?? null,
      loadedTriangles: view?.loadedTriangles ?? 0,
      readyAt: this.entryVistaLandmarkReadyAt,
      openedAt: this.entryVistaOpenedAt,
      waitedMs: this.entryVistaLandmarkGateWaitMs,
      error: view?.error ?? collision.error ?? this.panoramaError ?? null,
    }
  }

  /** W-01: single source of truth for the 岱庙 collision gate (boot assertion + gate view). */
  private daimiaoCollisionState(): { ready: boolean; error: string | null } {
    const inst = this.landmarkCollisions.get('daimiao')
    const ready = !!inst && !inst.disposed
    const error = ready ? null : (this.landmarkCollisionErrors.get('daimiao') ?? this.panoramaError ?? 'daimiao collision missing')
    return { ready, error }
  }

  /**
   * W-01: the full-route spawn lies in the courtyard cut (s < 284) where full-000 has no route
   * collision — the 岱庙 landmark collision is the only load-bearing floor. If it failed to
   * load, fail boot loudly instead of becoming "ready" above a bottomless spawn.
   */
  private assertCourtyardGround(): void {
    if (this.requestedZone !== 'full') return
    const ground = this.daimiaoCollisionState()
    if (ground.ready) return
    throw new Error('岱庙地坪碰撞未加载（courtyard spawn 无地面）: ' + (ground.error ?? 'landmark collision unavailable'))
  }

  /**
   * W24 (task-142): load ONE landmark collision (collider-proxy-v1) as a static Havok instance.
   * Was: loadLandmarkCollisions() loaded all 26 docs at boot (~35 MB) and never unloaded them.
   * Now the s-window stream loads a station before it enters the window and disposes it after it
   * leaves. Byte + sha16 are verified against the staged manifest; failure is recorded per station.
   */
  private ensureLandmarkCollision(stationId: string): Promise<CollisionCellInstance | null> {
    const cur = this.landmarkCollisions.get(stationId)
    if (cur && !cur.disposed) return Promise.resolve(cur)
    const inflight = this.siteStreamCollisionLoading.get(stationId)
    if (inflight) return inflight
    const p = (async (): Promise<CollisionCellInstance | null> => {
      try {
        const attr = this.attractionRegistry?.get(stationId)
        const slot = attr?.collision
        if (!slot || slot.state !== 'ready' || !slot.url) return null
        const res = await fetch('./data/' + slot.url)
        if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + slot.url)
        const text = await res.text()
        const bytes = new TextEncoder().encode(text).length
        if (typeof slot.bytes === 'number' && slot.bytes !== bytes) throw new Error('bytes mismatch ' + slot.bytes + ' != ' + bytes)
        if (slot.sha256) {
          const actual = await sha16Text(text)
          if (actual !== slot.sha256) throw new Error('sha256 mismatch ' + slot.sha256 + ' != ' + actual)
        }
        const parsed = JSON.parse(text) as ColliderProxyDocument
        if (parsed.schemaVersion !== 'collider-proxy-v1') throw new Error('unsupported collision schemaVersion ' + String(parsed.schemaVersion))
        // The stream may have dropped this station while the fetch was in flight: never attach a
        // zombie collision body after the window has moved on.
        if (!this.siteStreamResident.has(stationId)) return null
        // W25/W9 physical-roam: skip landmark-boundary-wall proxies so terrain corridors are freely
        // walkable (terrain collision blocks the actual edges now). Declared proxy count stays the
        // manifest's number for the collision view / e2e contract.
        let doc = parsed
        if (this.travelGuard?.config.physicalRoam) {
          const kept = parsed.proxies.filter((p) => !PHYSICAL_ROAM_SKIP_KINDS.includes(p.kind ?? ''))
          if (kept.length !== parsed.proxies.length) doc = { ...parsed, proxies: kept }
        }
        const inst = instantiateCollisionDocument(this.scene, doc, bytes)
        inst.proxies = parsed.proxies.length
        this.landmarkCollisions.set(stationId, inst)
        this.landmarkCollisionErrors.delete(stationId)
        return inst
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error)
        this.landmarkCollisionErrors.set(stationId, msg)
        this.errors.push('landmark-collision:' + stationId + ': ' + msg)
        return null
      }
    })().finally(() => { this.siteStreamCollisionLoading.delete(stationId) })
    this.siteStreamCollisionLoading.set(stationId, p)
    return p
  }

  /** W24: ids the stream must keep resident (active tour station + in-flight enterStation). */
  private siteStreamPinnedIds(): string[] {
    const out = new Set<string>(this.siteStreamPins)
    if (this.tour?.activeStationId) out.add(this.tour.activeStationId)
    return [...out]
  }

  /** W24: s-window site streaming debug view (window.__openworld.siteStream() / tour snapshot). */
  siteStreamDebug(): SiteStreamDebugInfo | null {
    if (!this.siteRuntimeRequested || !this.attractionRegistry) return null
    const lm = this.landmarkRuntime?.debugView().stations ?? []
    const cs = this.landmarkCollisionView().stations
    return {
      enabled: true,
      currentS: Math.round(this.lastS * 100) / 100,
      window: { loadWindowS: SITE_STREAM_DEFAULTS.loadWindowS, unloadWindowS: SITE_STREAM_DEFAULTS.unloadWindowS, maxResident: SITE_STREAM_DEFAULTS.maxResident },
      resident: [...this.siteStreamResident].sort(),
      loading: [...this.siteStreamLoading.keys()].sort(),
      loadedVisual: lm.filter((x) => x.status === 'ready' || x.status === 'partial').map((x) => x.stationId).sort(),
      loadedCollision: cs.filter((x) => x.loaded).map((x) => x.stationId).sort(),
      desired: this.siteStreamDecision?.desired ?? [],
      mergedStations: [...this.mergedStations].sort(),
      lastDecision: this.siteStreamDecision ? siteStreamDecisionSummary(this.siteStreamDecision) : null,
      failed: Object.fromEntries(this.siteStreamFailed),
      ticks: this.siteStreamTicks,
      loads: this.siteStreamLoads,
      unloads: this.siteStreamUnloads,
      lastActionAt: this.siteStreamLastActionAt,
    }
  }

  /**
   * W24: decide + apply the s-window. Called from frame() (throttled) and simulate(); unloads
   * stations outside the hysteresis band, then starts loading the nearest missing stations
   * (at most 2 in flight at once so the main thread is not flooded).
   */
  private tickSiteStream(force = false): void {
    // W34: during 泰山全景飞览 the 26-station HLOD layer owns the far view; site streaming resumes on exit.
    if (this.overviewCineActive) return
    if (!this.siteRuntimeRequested || !this.tour || !this.attractionRegistry) return
    const now = performance.now()
    if (!force && now - this.siteStreamLastTickAt < 160) return
    this.siteStreamLastTickAt = now
    this.siteStreamTicks++
    const stations = this.attractionRegistry.list().map((a) => ({ stationId: a.stationId, s: a.s }))
    const decision = decideSiteStream(stations, this.siteStreamResident, this.lastS, this.siteStreamPinnedIds())
    this.siteStreamDecision = decision
    for (const id of decision.unload) this.unloadSiteRuntime(id)
    let budget = 2 - this.siteStreamLoading.size
    for (const id of decision.missing) {
      if (budget <= 0) break
      if (this.siteStreamLoading.has(id)) continue
      void this.loadSiteRuntime(id)
      budget--
    }
  }

  /** W24: make one station resident (visual LOD0/1/HLOD + collision); concurrent calls share a promise. */
  private loadSiteRuntime(stationId: string): Promise<void> {
    const inflight = this.siteStreamLoading.get(stationId)
    if (inflight) return inflight
    this.siteStreamResident.add(stationId)
    const p = (async () => {
      try {
        const attr = this.attractionRegistry?.get(stationId)
        if (!attr || !this.landmarkRuntime) return
        await Promise.all([
          this.ensureLandmarkCollision(stationId),
          // W46: merged cell chunks bake the landmark LOD0 — never load a duplicate visual LOD.
          // Collision still streams (daimiao gate + landmarkCollisionView keep working).
          this.mergedStations.has(stationId) ? Promise.resolve(null) : this.landmarkRuntime.loadAttraction(attr),
        ])
        this.siteStreamFailed.delete(stationId)
        this.siteStreamLoads++
        this.siteStreamLastActionAt = performance.now()
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error)
        this.siteStreamFailed.set(stationId, msg)
        this.errors.push('site-stream:' + stationId + ': ' + msg)
      } finally {
        this.siteStreamLoading.delete(stationId)
      }
    })()
    this.siteStreamLoading.set(stationId, p)
    return p
  }

  /** W24: force a station resident right now (tour enter / map landing) and await visual + collision. */
  private async ensureSiteLoaded(stationId: string): Promise<void> {
    this.siteStreamResident.add(stationId)
    await this.loadSiteRuntime(stationId)
  }

  /** W24: dispose a station's landmark meshes + collision body and drop it from the stream. */
  private unloadSiteRuntime(stationId: string): void {
    if (this.siteStreamPins.has(stationId) || this.tour?.activeStationId === stationId) return
    this.siteStreamResident.delete(stationId)
    try { this.landmarkRuntime?.disposeStation(stationId) } catch { /* best effort */ }
    const inst = this.landmarkCollisions.get(stationId)
    if (inst) {
      this.landmarkCollisions.delete(stationId)
      try { inst.dispose() } catch { /* best effort */ }
    }
    this.siteStreamUnloads++
    this.siteStreamLastActionAt = performance.now()
  }

  private landmarkCollisionView(): LandmarkCollisionView {
    const declared = this.attractionRegistry ? this.attractionRegistry.list().filter((a) => a.collision?.state === 'ready') : []
    const stations: LandmarkCollisionStationView[] = declared.map((a) => {
      const inst = this.landmarkCollisions.get(a.stationId)
      return { stationId: a.stationId, loaded: !!inst && !inst.disposed, proxies: inst?.proxies ?? 0, error: this.landmarkCollisionErrors.get(a.stationId) ?? null }
    })
    const loadedStations = stations.filter((x) => x.loaded).length
    const firstError = stations.find((x) => x.error)?.error ?? null
    return {
      // W24: loaded = the collision stream has at least one station resident (not "all 26 at boot").
      loaded: declared.length > 0 && loadedStations > 0,
      proxies: stations.reduce((n, x) => n + x.proxies, 0),
      error: firstError,
      stations,
      loadedStations,
      expectedStations: declared.length,
    }
  }
  private reportTourError(error: unknown): void {
    const msg = error instanceof Error ? error.message : String(error)
    this.errors.push('tour: ' + msg)
    this.toast('导览失败：' + msg)
  }

  private tourCameraOwned(): boolean {
    return !!this.tour && this.tour.cameraOwned
  }

  private captureWalkCameraPose(): TourCameraPose | null {
    if (!this.cameraPose) return null
    return buildTourCameraPose(
      { x: this.cameraPose.position.x, y: this.cameraPose.position.y, z: this.cameraPose.position.z },
      { x: this.cameraPose.target.x, y: this.cameraPose.target.y, z: this.cameraPose.target.z },
      this.camera.fov,
    )
  }

  /** Write the TourDirector's current pose onto the app FreeCamera (guided/orbit owner). */
  private applyTourCamera(): void {
    if (!this.tour || !this.camera) return
    const pose = this.tour.pose()
    if (!pose) return
    this.camera.position.set(pose.position.x, pose.position.y, pose.position.z)
    this.camera.setTarget(new Vector3(pose.target.x, pose.target.y, pose.target.z))
    this.camera.fov = pose.fov
    this.landmarkRuntime?.updateCamera(pose.position)
  }

  tourSnapshot(): PanoramaTourSnapshot | null {
    if (!this.tour || !this.attractionRegistry) return null
    return {
      ...this.tour.snapshot(),
      enabled: true,
      panoramaError: this.panoramaError,
      landmark: this.landmarkRuntime?.debugView() ?? null,
      collision: this.landmarkCollisionView(),
      screen: this.gameRoot.state,
      player: { s: this.lastS, x: this.snapshot?.x ?? 0, y: this.snapshot?.y ?? 0, z: this.snapshot?.z ?? 0 },
      photo: { active: this.photoController.active, shots: this.photoController.shots.length },
      registry: this.attractionRegistry.overview(),
      siteStream: this.siteStreamDebug(),
    }
  }

  async tourEnterStation(stationId: string, opts: TourEnterOptions = {}): Promise<PanoramaTourSnapshot> {
    if (!this.tour || !this.attractionRegistry || !this.landmarkRuntime) throw new Error('panorama-not-enabled: open this page with ?panorama=1')
    if (this.entryVistaOwns()) this.entryVistaClose()
    const registry = this.attractionRegistry
    const attr = registry.require(stationId)
    if (!registry.visitable(stationId)) throw new Error('attraction-not-visitable: ' + stationId + ' has no authored views (status ' + attr.status + ')')
    if (this.gameRoot.state === 'photo') this.photoExit()
    if (this.gameRoot.state === 'paused') this.gameRoot.transition('playing')
    // W24: pin the target while its visual + collision load — the stream would otherwise drop it
    // if the previous s window is far away. After tour.enterStation() activeStationId pins it.
    this.siteStreamPins.add(attr.stationId)
    try {
      this.landmarkRuntime.setActiveStation(attr.stationId)
      await this.ensureSiteLoaded(attr.stationId)
      // "enter" is the one explicit teleport of the P1 tour: it lands the capsule on the
      // station's full-profile entry (same stationAnchor as world.v3). Guided/orbit after
      // this only move the camera; the capsule stays put until the player leaves the tour.
      const guide = this.zone.guide
      if (attr.s >= guide.sMin - 1e-6 && attr.s <= guide.sMax + 1e-6) {
        this.teleportAtS(attr.s)
      }
      this.tour.setPhotoActive(false)
      this.tour.setExternalCamera(this.captureWalkCameraPose())
      const snap = this.tour.enterStation(stationId, opts)
      this.applyTourCamera()
      this.tourOverlay?.render(snap)
      this.updateResumeTip()
      this.renderHud()
      return this.tourSnapshot() as PanoramaTourSnapshot
    } finally {
      this.siteStreamPins.delete(attr.stationId)
    }
  }

  private afterTourChange(snap: TourSnapshot): PanoramaTourSnapshot | null {
    if (this.tourCameraOwned()) this.applyTourCamera()
    this.tourOverlay?.render(snap)
    this.updateResumeTip()
    this.renderHud()
    return this.tourSnapshot()
  }

  tourSetView(viewId: string, opts: TourSetViewOptions = {}): PanoramaTourSnapshot | null {
    if (!this.tour) return null
    if (this.gameRoot.state === 'photo') this.photoExit()
    return this.afterTourChange(this.tour.setView(viewId, opts))
  }

  tourNextView(): PanoramaTourSnapshot | null {
    if (!this.tour) return null
    return this.afterTourChange(this.tour.nextView())
  }

  tourPrevView(): PanoramaTourSnapshot | null {
    if (!this.tour) return null
    return this.afterTourChange(this.tour.prevView())
  }

  tourSetMode(mode: TourMode): PanoramaTourSnapshot | null {
    if (!this.tour) return null
    if (mode === 'overview') return this.tourOpenOverview()
    if (mode === 'walk') return this.tourLeave()
    if (this.gameRoot.state === 'photo') this.photoExit()
    return this.afterTourChange(this.tour.setMode(mode))
  }

  tourToggleOrbit(): PanoramaTourSnapshot | null {
    if (!this.tour) return null
    return this.tourSetMode(this.tour.mode === 'orbit' ? 'guided' : 'orbit')
  }

  tourOrbit(yawDeg: number, pitchDeg: number): PanoramaTourSnapshot | null {
    if (!this.tour) return null
    return this.afterTourChange(this.tour.setOrbit(yawDeg, pitchDeg))
  }

  tourOrbitBy(yawDeg: number, pitchDeg: number): PanoramaTourSnapshot | null {
    if (!this.tour) return null
    return this.afterTourChange(this.tour.orbitBy(yawDeg, pitchDeg))
  }

  tourOpenOverview(): PanoramaTourSnapshot | null {
    if (!this.tour) return null
    if (this.gameRoot.state === 'photo') this.photoExit()
    const snap = this.tour.setMode('overview')
    // Overview releases the tour camera: the app camera falls back to the player until
    // a hotspot is picked (or closeOverview restores the previous guided/orbit view).
    if (this.camera) { this.camera.fov = this.settings.fov; this.updateCameraFromState() }
    this.tour.setExternalCamera(this.captureWalkCameraPose())
    // Releasing pointer lock must not trigger the pointer-unlock pause (guarded in lock()).
    if (document.pointerLockElement === this.canvas) document.exitPointerLock?.()
    this.tourOverlay?.render(snap)
    this.updateResumeTip()
    this.renderHud()
    return this.tourSnapshot()
  }

  tourCloseOverview(): PanoramaTourSnapshot | null {
    if (!this.tour) return null
    const snap = this.tour.closeOverview()
    if (this.tourCameraOwned()) this.applyTourCamera()
    else if (this.camera) { this.camera.fov = this.settings.fov; this.updateCameraFromState() }
    this.tourOverlay?.render(snap)
    this.updateResumeTip()
    this.renderHud()
    return this.tourSnapshot()
  }

  async tourStart(stationId?: string): Promise<PanoramaTourSnapshot> {
    if (!this.tour || !this.attractionRegistry) throw new Error('panorama-not-enabled: open this page with ?panorama=1')
    const id = stationId ?? this.tour.activeStationId ?? 'daimiao'
    if (this.tour.mode === 'walk' || this.tour.activeStationId !== id) await this.tourEnterStation(id)
    this.afterTourChange(this.tour.startTour())
    return this.tourSnapshot() as PanoramaTourSnapshot
  }

  tourLeave(announce = true): PanoramaTourSnapshot | null {
    if (!this.tour) return null
    if (this.gameRoot.state === 'photo') this.photoExit()
    const snap = this.tour.leave()
    if (this.camera) { this.camera.fov = this.settings.fov; this.updateCameraFromState() }
    this.tour.setExternalCamera(this.captureWalkCameraPose())
    this.landmarkRuntime?.updateCamera({ x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z })
    this.tourOverlay?.render(snap)
    this.updateResumeTip()
    this.renderHud()
    if (announce) this.toast('已退出景点导览 · 继续步行')
    return this.tourSnapshot()
  }

  tourPhoto(): boolean {
    if (!this.tour || !this.tourCameraOwned()) return false
    return this.photoEnter()
  }

  tourExitPhoto(): boolean { return this.photoExit() }

  private buildTourApi(): TourApi {
    const api = (() => this.tourSnapshot()) as TourApi
    api.list = () => this.attractionRegistry?.summaries() ?? []
    api.snapshot = () => this.tourSnapshot()
    api.enterStation = (stationId, opts) => this.tourEnterStation(stationId, opts)
    api.goTo = (stationId, opts) => this.tourEnterStation(stationId, opts)
    api.leave = () => this.tourLeave()
    api.exit = () => this.tourLeave()
    api.setView = (viewId, opts) => this.tourSetView(viewId, opts)
    api.nextView = () => this.tourNextView()
    api.prevView = () => this.tourPrevView()
    api.startTour = (stationId) => this.tourStart(stationId)
    api.setMode = (mode) => this.tourSetMode(mode)
    api.overview = (open) => (open === false ? this.tourCloseOverview() : this.tourOpenOverview())
    api.orbitBy = (yawDeg, pitchDeg) => this.tourOrbitBy(yawDeg, pitchDeg)
    api.setOrbit = (yawDeg, pitchDeg) => this.tourOrbit(yawDeg, pitchDeg)
    api.photo = () => this.tourPhoto()
    api.exitPhoto = () => this.tourExitPhoto()
    api.capture = () => this.photoCapture()
    api.landmark = () => this.landmarkRuntime?.debugView() ?? null
    api.collision = () => this.landmarkCollisionView()
    return api
  }


  // ------------------------------------------------------------------ Panorama entry vista (task-110)
  // 岱庙正阳门外 48 m 起始点 · establishing shot · 泰山御道全览线 · 全线路 overview.
  // Camera-only between start and handoff: the player capsule stays at the gate spawn (fixed 60 Hz).

  private initEntryVista(): void {
    if (!this.entryVistaEnabled) return
    try {
      this.entryVistaOverlay = new EntryVistaOverlay({
        onStart: () => { this.entryVistaHandoff() },
        onClose: () => { this.entryVistaClose() },
        onOpen: () => { this.entryVistaOpenOverview() },
      })
      this.entryVistaOverlay.mount()
      this.entryVistaRouteLine = new EntryVistaRouteLine(this.scene)
    } catch (error) {
      this.entryVistaEnabled = false
      this.errors.push('entry-vista: ' + (error instanceof Error ? (error.stack || error.message) : String(error)))
    }
  }

  private entryVistaOwns(): boolean {
    return this.entryVistaEnabled && entryVistaOwnsCamera(this.entryVistaPhase)
  }

  /** Establishing camera with a gentle push-in (from a slightly higher/wider pose to the hero vista). */
  private entryVistaMotion(now: number): { position: [number, number, number]; lookAt: [number, number, number]; fovRad: number } {
    const end = entryVistaEstablishingPose()
    const t = Math.min(1, Math.max(0, (now - this.entryVistaStartedAt) / ENTRY_VISTA_DRIFT_MS))
    const u = t * t * (3 - 2 * t)
    // W15: keep the establishing drift inside the daimiao LOD0 radius (hero=377.1 m, threshold 400 m,
    // hysteresis 396 m). The previous +8/+24/+46 start was 427 m -> the first ~2.5 s flew on LOD1.
    const startX = end.position[0] + 4.0
    const startY = end.position[1] + 14.0
    const startZ = end.position[2] + 5.0
    const startFov = end.fovRad + 0.07
    return {
      position: [startX + (end.position[0] - startX) * u, startY + (end.position[1] - startY) * u, startZ + (end.position[2] - startZ) * u],
      lookAt: end.lookAt,
      fovRad: startFov + (end.fovRad - startFov) * u,
    }
  }

  /** First-person walk-eye pose at the gate spawn (feet + 1.62 m eye height, spawn yaw/pitch). */
  private entryVistaGroundPose(): { position: [number, number, number]; lookAt: [number, number, number]; fovRad: number } {
    const sp = ENTRY_VISTA.spawn
    const eyeY = sp.y + 1.62
    const cp = Math.cos(sp.pitchRad)
    return {
      position: [sp.x, eyeY, sp.z],
      lookAt: [sp.x + Math.sin(sp.yawRad) * cp * 30, eyeY + Math.sin(sp.pitchRad) * 30, sp.z + Math.cos(sp.yawRad) * cp * 30],
      fovRad: this.settings.fov,
    }
  }

  private entryVistaPose(now: number): { position: [number, number, number]; lookAt: [number, number, number]; fovRad: number } {
    if (this.entryVistaPhase === 'handoff' && this.entryVistaHandoffFrom) {
      const from = this.entryVistaHandoffFrom
      const to = this.entryVistaGroundPose()
      const t = Math.min(1, Math.max(0, (now - this.entryVistaStartedAt) / ENTRY_VISTA_HANDOFF_MS))
      const u = t * t * (3 - 2 * t)
      const mix = (a: number, b: number): number => a + (b - a) * u
      return {
        position: [mix(from.position[0], to.position[0]), mix(from.position[1], to.position[1]), mix(from.position[2], to.position[2])],
        lookAt: [mix(from.lookAt[0], to.lookAt[0]), mix(from.lookAt[1], to.lookAt[1]), mix(from.lookAt[2], to.lookAt[2])],
        fovRad: mix(from.fovRad, to.fovRad),
      }
    }
    if (this.entryVistaPhase === 'overview') {
      const e = entryVistaEstablishingPose()
      return { position: e.position, lookAt: e.lookAt, fovRad: e.fovRad }
    }
    return this.entryVistaMotion(now)
  }

  /** Apply the vista camera; completes the handoff once the fly-down has finished. */
  private applyEntryVistaCamera(now = performance.now()): void {
    if (!this.camera || !this.entryVistaOwns()) return
    if (this.entryVistaPhase === 'handoff' && now - this.entryVistaStartedAt >= ENTRY_VISTA_HANDOFF_MS) {
      this.entryVistaPhase = 'off'
      this.entryVistaHandoffFrom = null
      this.entryVistaRouteLine?.setVisible(false)
      this.entryVistaOverlay?.setHudVisible(true)
      this.entryVistaOverlay?.setHudActive(false)
      this.input.yaw = ENTRY_VISTA.spawn.yawRad
      this.input.pitch = ENTRY_VISTA.spawn.pitchRad
      this.snapshot = this.player.snapshot(this.input.yaw, this.input.pitch)
      this.camera.fov = this.settings.fov
      this.updateCameraFromState()
      this.updateResumeTip()
      this.renderHud()
      return
    }
    const pose = this.entryVistaPose(now)
    this.camera.position.set(pose.position[0], pose.position[1], pose.position[2])
    this.camera.setTarget(new Vector3(pose.lookAt[0], pose.lookAt[1], pose.lookAt[2]))
    this.camera.fov = pose.fovRad
    this.landmarkRuntime?.updateCamera({ x: pose.position[0], y: pose.position[1], z: pose.position[2] })
  }

  private entryVistaOpen(phase: 'establishing' | 'overview'): void {
    if (!this.entryVistaEnabled || !this.entryVistaOverlay) return
    this.entryVistaPhase = phase
    this.entryVistaStartedAt = performance.now()
    if (phase === 'establishing') this.entryVistaOpenedAt = this.entryVistaStartedAt
    this.entryVistaHandoffFrom = null
    this.entryVistaOverlay.show(phase)
    this.entryVistaOverlay.setHudVisible(false)
    this.entryVistaOverlay.setHudActive(phase === 'overview')
    try { this.entryVistaRouteLine?.setVisible(true) } catch (error) {
      this.errors.push('entry-vista-route-line: ' + (error instanceof Error ? error.message : String(error)))
    }
    document.body.classList.add('entry-vista-active')
    this.input.releaseKeys()
    if (document.pointerLockElement === this.canvas) document.exitPointerLock?.()
    this.applyEntryVistaCamera(performance.now())
    this.updateResumeTip()
    this.renderHud()
    this.resetHudTimer()
  }

  /** HUD 全景路线 button / window.__openworld.entryVistaShow(): camera-only full-route overview. */
  private entryVistaOpenOverview(): boolean {
    if (!this.entryVistaEnabled || !this.entryVistaOverlay) return false
    if (this.gameRoot.state !== 'playing' || this.entryVistaPhase !== 'off') return false
    if (this.tourCameraOwned()) this.tourLeave(false)
    this.entryVistaIntroDone = true
    this.entryVistaOpen('overview')
    return true
  }

  /** Establishing shot → handoff: fly the camera down to the gate spawn and give control back. */
  private entryVistaHandoff(): void {
    if (this.entryVistaPhase !== 'establishing') return
    const now = performance.now()
    this.entryVistaHandoffFrom = this.entryVistaMotion(now)
    this.entryVistaPhase = 'handoff'
    this.entryVistaStartedAt = now
    this.entryVistaIntroDone = true
    this.entryVistaOverlay?.hide()
    this.entryVistaOverlay?.setHudVisible(true)
    document.body.classList.remove('entry-vista-active')
    this.input.yaw = ENTRY_VISTA.spawn.yawRad
    this.input.pitch = ENTRY_VISTA.spawn.pitchRad
    // Real click / Enter: capture pointer lock while we still hold the user gesture.
    try { void Promise.resolve(this.canvas.requestPointerLock?.()).catch(() => {}) } catch { /* optional */ }
    this.updateResumeTip()
    this.renderHud()
  }

  /** Close the overview / establishing shot without touching the player capsule. */
  private entryVistaClose(): void {
    if (this.entryVistaPhase === 'off') return
    this.entryVistaPhase = 'off'
    this.entryVistaHandoffFrom = null
    this.entryVistaOverlay?.hide()
    this.entryVistaOverlay?.setHudVisible(true)
    this.entryVistaOverlay?.setHudActive(false)
    this.entryVistaRouteLine?.setVisible(false)
    document.body.classList.remove('entry-vista-active')
    if (this.camera) { this.camera.fov = this.settings.fov; this.updateCameraFromState() }
    this.tour?.setExternalCamera(this.captureWalkCameraPose())
    this.updateResumeTip()
    this.renderHud()
  }

  private entryVistaSnapshot(): EntryVistaDebugInfo {
    const sp = ENTRY_VISTA.spawn
    const target = this.camera ? this.camera.getTarget() : null
    return {
      enabled: this.entryVistaEnabled,
      phase: this.entryVistaPhase,
      introDone: this.entryVistaIntroDone,
      spawn: { x: sp.x, y: sp.y, z: sp.z, yawRad: sp.yawRad, yawDeg: sp.yawDeg, pitchRad: sp.pitchRad, bearingDeg: sp.bearingDeg, wgs84: sp.wgs84 },
      gate: { id: ENTRY_VISTA.gate.id, name: ENTRY_VISTA.gate.name, world: ENTRY_VISTA.gate.world, wgs84: ENTRY_VISTA.gate.wgs84 },
      distances: {
        spawnToGateCentreM: ENTRY_VISTA.distances.spawnToGateCentreM,
        spawnToGateSouthFaceM: ENTRY_VISTA.distances.spawnToGateSouthFaceM,
        spawnToDaimiaoFangM: ENTRY_VISTA.distances.spawnToDaimiaoFangM,
        spawnToStationS0M: ENTRY_VISTA.distances.spawnToStationS0M,
      },
      overlayVisible: this.entryVistaOverlay?.visible ?? false,
      routeLine: this.entryVistaRouteLine?.snapshot() ?? null,
      camera: this.camera
        ? {
            position: [this.camera.position.x, this.camera.position.y, this.camera.position.z],
            target: target ? [target.x, target.y, target.z] : [0, 0, 0],
            fovDeg: (this.camera.fov * 180) / Math.PI,
          }
        : null,
      screen: this.gameRoot.state,
      player: this.snapshot ? { x: this.snapshot.x, y: this.snapshot.y, z: this.snapshot.z, s: this.lastS } : null,
      landmarkGate: this.entryVistaLandmarkGateView(),
    }
  }


  // ------------------------------------------------------------------ W34 (task-151) 泰山全景飞览
  // 26-station south→north, low→high flyover. Camera-only: the player capsule stays frozen.
  // Gate: app ready → scene ready → 26-station HLOD assets → (auto) 首页 plays once per session.
  // Keys: Space 暂停/继续 · Enter 跳过 · Esc 退出 · ←/→ 上一站/下一站 · 26 dots seek. Exiting restores
  // the exact screen/camera and re-anchors the world stream + site window to the player's s.

  private initOverviewCine(): void {
    try {
      // Focus targets: the attraction's authored hero-view lookAt frames the real landmark (several
      // stations' route anchor is 30–90 m from the building); daimiao keeps the route-anchor target.
      let plan: OverviewCinePlan = MOUNTAIN_OVERVIEW_CINE
      try {
        if (this.attractionRegistry) {
          const focusTargets: Record<string, [number, number, number]> = {}
          for (const a of this.attractionRegistry.list()) {
            if (a.stationId === 'daimiao') continue
            const hero = a.views.find((v) => v.id === 'hero' || v.role === 'hero') ?? a.views[0]
            const la = hero?.lookAt
            if (la && la.length === 3 && la.every((v) => Number.isFinite(v))) focusTargets[a.stationId] = [la[0], la[1], la[2]]
          }
          if (Object.keys(focusTargets).length >= 25) plan = buildMountainOverviewCine({ focusTargets })
        }
      } catch (error) {
        this.errors.push('overview-cine-plan: ' + (error instanceof Error ? error.message : String(error)))
      }
      this.overviewCinePlan = plan
      this.overviewCinePlayback = new MountainOverviewCinePlayback(plan)
      const overlay = new MountainOverviewOverlay({
        onOpen: () => { void this.startOverviewCine({ source: 'button' }) },
        onPauseToggle: () => { this.overviewCineTogglePause() },
        onSkip: () => { this.overviewCineSkip() },
        onExit: () => { this.overviewCineExit() },
        onNextStation: () => { this.overviewCineNextStation() },
        onSeekStation: (index: number) => { this.overviewCineSeekStation(index) },
      })
      overlay.mount(plan)
      this.overviewCineOverlay = overlay
      if (this.zone.id === 'full') {
        this.overviewCineHlods = new MountainOverviewHlods(this.scene, { baseUrl: './data/' })
      } else {
        overlay.setFabVisible(false)
      }
    } catch (error) {
      this.errors.push('overview-cine: ' + (error instanceof Error ? (error.stack || error.message) : String(error)))
      this.overviewCinePlayback = null
    }
  }

  private onOverviewCineSceneReady(): void {
    if (!this.ready) return
    if (this.overviewCineSceneReadyAt == null) this.overviewCineSceneReadyAt = performance.now()
    this.armOverviewCineAutoStart()
  }

  private overviewCineAutoSeen(): boolean {
    try { return sessionStorage.getItem(OVERVIEW_CINE_AUTO_SESSION_KEY) === '1' } catch { return false }
  }

  private markOverviewCineAutoSeen(): void {
    try { sessionStorage.setItem(OVERVIEW_CINE_AUTO_SESSION_KEY, '1') } catch { /* storage may be unavailable */ }
  }

  private prefersReducedMotion(): boolean {
    try { return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true } catch { return false }
  }

  private overviewCineAutoQueryDisabled(): boolean {
    try {
      const v = (new URLSearchParams(location.search).get('overview') ?? '').trim().toLowerCase()
      return v === '0' || v === 'off' || v === 'false' || v === 'no'
    } catch { return false }
  }

  /** '' when the home-screen auto-play is allowed right now, otherwise a short reason code. */
  private overviewCineAutoBlockReason(): string {
    if (!this.ready || !this.overviewCinePlayback || !this.overviewCineOverlay) return 'not-ready'
    if (this.zone?.id !== 'full') return 'not-full-route'
    if (this.hikeActive) return 'hike-mode'
    if (this.overviewCineAutoQueryDisabled()) return 'query-off'
    if (this.prefersReducedMotion()) return 'reduced-motion'
    if (this.overviewCineAutoSeen()) return 'session-seen'
    if (this.overviewCineActive) return 'already-active'
    if (this.gameRoot.state !== 'title') return 'not-title'
    return ''
  }

  private armOverviewCineAutoStart(): void {
    if (this.overviewCineAutoArmedAt != null || this.overviewCineAutoPending) return
    if (!this.ready || !this.overviewCinePlayback) return
    this.overviewCineAutoArmedAt = performance.now()
    const blocked = this.overviewCineAutoBlockReason()
    if (blocked) { this.overviewCineAutoReason = blocked; return }
    this.overviewCineAutoPending = true
    this.overviewCineAutoReason = 'scheduled'
    const seq = ++this.overviewCineAutoSeq
    window.setTimeout(() => { void this.runOverviewCineAutoStart(seq) }, OVERVIEW_CINE_AUTO_SETTLE_MS)
  }

  private async runOverviewCineAutoStart(seq: number): Promise<void> {
    this.overviewCineAutoPending = false
    if (seq !== this.overviewCineAutoSeq) return
    const blocked = this.overviewCineAutoBlockReason()
    if (blocked) { this.overviewCineAutoReason = blocked; return }
    this.overviewCineAutoReason = 'loading-assets'
    await this.ensureOverviewCineAssets()
    if (seq !== this.overviewCineAutoSeq) return
    const blocked2 = this.overviewCineAutoBlockReason()
    if (blocked2) { this.overviewCineAutoReason = blocked2; return }
    const ok = await this.startOverviewCine({ source: 'auto', auto: true })
    if (!ok) this.overviewCineAutoReason = 'start-failed'
  }

  /** Stop a pending auto-play (启程 / 手动开启 / 测试启动 take priority). */
  private cancelOverviewCineAuto(): void {
    if (this.overviewCineAutoPending || this.overviewCineAutoReason === 'scheduled' || this.overviewCineAutoReason === 'loading-assets') {
      this.overviewCineAutoReason = 'cancelled'
    }
    this.overviewCineAutoPending = false
    this.overviewCineAutoSeq++
  }

  /** Loading gate: 26 × hlod.glb (≈5.6 MB total) make every station visible from the air. */
  private ensureOverviewCineAssets(): Promise<void> {
    if (this.overviewCineHlodsReady) return Promise.resolve()
    if (this.overviewCineHlodsLoading) return this.overviewCineHlodsLoading
    const hlods = this.overviewCineHlods
    const registry = this.attractionRegistry
    if (!hlods || !registry) {
      this.overviewCineHlodsReady = true
      this.overviewCineAssetsReadyAt = performance.now()
      return Promise.resolve()
    }
    this.overviewCineHlodsLoading = hlods.load(registry.list()).then(() => {
      this.overviewCineHlodsReady = true
      this.overviewCineAssetsReadyAt = performance.now()
    }).catch((error) => {
      this.errors.push('overview-cine-hlods: ' + (error instanceof Error ? error.message : String(error)))
      this.overviewCineHlodsReady = true
      this.overviewCineAssetsReadyAt = performance.now()
    })
    return this.overviewCineHlodsLoading
  }

  /** Stream anchor while flying: camera s + a short lead, clamped to the route. */
  private overviewCineStreamAnchorS(): number {
    const pose = this.overviewCinePlayback?.pose()
    const s = pose ? pose.s : 0
    return Math.max(0, Math.min(MAP_FULL_ROUTE_S_MAX, s + 70))
  }

  /** W34: s fed to the s-driven layers (route stream / roadside / street / site windows). */
  private streamAnchorS(): number {
    return this.overviewCineActive ? this.overviewCineStreamAnchorS() : this.lastS
  }

  private tickOverviewCineStreaming(): void {
    try { this.zone.tickStreaming?.(this.overviewCineStreamAnchorS(), this.player?.feet) } catch (error) {
      this.errors.push('overview-cine-stream: ' + (error instanceof Error ? error.message : String(error)))
    }
    this.syncOverviewCineHlods()
  }

  /** Show the HLOD layer for stations LandmarkRuntime is not already rendering (no double massing). */
  private syncOverviewCineHlods(): void {
    const hl = this.overviewCineHlods
    if (!hl) return
    if (!this.overviewCineActive) {
      if (hl.active) hl.setActive(false, [])
      this.overviewCineHlodsSig = ''
      return
    }
    if (!hl.ready) return
    const suppressed: string[] = []
    if (this.landmarkRuntime && this.attractionRegistry) {
      for (const a of this.attractionRegistry.list()) {
        const v = this.landmarkRuntime.getStation(a.stationId)
        if (v && (v.status === 'ready' || v.status === 'partial') && v.meshes > 0) suppressed.push(a.stationId)
      }
    }
    const sig = suppressed.join(',')
    if (hl.active && sig === this.overviewCineHlodsSig) return
    this.overviewCineHlodsSig = sig
    hl.setActive(true, suppressed)
  }

  /** W34: advance the playback clock; auto-completion ends the cine and restores everything. */
  private tickOverviewCine(dtSec: number): void {
    const playback = this.overviewCinePlayback
    if (!playback || !playback.active) return
    playback.tick(dtSec * 1000, performance.now())
    if (!playback.active) {
      this.finishOverviewCine(playback.snapshot().endReason ?? 'completed')
      return
    }
    this.recordOverviewCineVisit()
    this.overviewCineOverlay?.update(playback.snapshot(), this.overviewCinePlan)
  }

  private recordOverviewCineVisit(): void {
    const snap = this.overviewCinePlayback?.snapshot()
    if (snap) this.overviewCineVisited.add(snap.stationIndex)
  }

  private applyOverviewCineCamera(pose: OverviewCinePose | null, dtSec = 0): void {
    if (!pose || !this.camera) return
    this.camera.position.set(pose.position[0], pose.position[1], pose.position[2])
    const dx = pose.lookAt[0] - pose.position[0]
    const dy = pose.lookAt[1] - pose.position[1]
    const dz = pose.lookAt[2] - pose.position[2]
    const dist = Math.hypot(dx, dy, dz) || 1
    let yaw = Math.atan2(dx, dz)
    let pitch = Math.atan2(dy, Math.hypot(dx, dz))
    if (this.overviewCineLookYaw == null || this.overviewCineLookPitch == null || dtSec <= 0) {
      this.overviewCineLookYaw = yaw
      this.overviewCineLookPitch = pitch
    } else {
      // angular low-pass (τ 0.22 s): removes the hairpin look snaps; focus targets still converge in ~0.7 s
      const k = 1 - Math.exp(-dtSec / 0.22)
      let dyaw = yaw - this.overviewCineLookYaw
      while (dyaw > Math.PI) dyaw -= Math.PI * 2
      while (dyaw < -Math.PI) dyaw += Math.PI * 2
      this.overviewCineLookYaw += dyaw * k
      this.overviewCineLookPitch += (pitch - this.overviewCineLookPitch) * k
      yaw = this.overviewCineLookYaw
      pitch = this.overviewCineLookPitch
    }
    const cp = Math.cos(pitch)
    this.camera.setTarget(new Vector3(
      pose.position[0] + Math.sin(yaw) * cp * dist,
      pose.position[1] + Math.sin(pitch) * dist,
      pose.position[2] + Math.cos(yaw) * cp * dist,
    ))
    this.camera.fov = (pose.fovDeg * Math.PI) / 180
  }

  /** W34: start 泰山全景飞览. auto=true keeps the 首页 visible (compact film bar); manual = immersive. */
  async startOverviewCine(opts: { source?: OverviewCineSource; auto?: boolean; atMs?: number; rate?: number } = {}): Promise<boolean> {
    const playback = this.overviewCinePlayback
    const overlay = this.overviewCineOverlay
    if (!this.ready || !playback || !overlay) return false
    if (this.overviewCineActive || playback.active) return false
    if (this.zone?.id !== 'full') { this.toast('泰山全景飞览 · 请从「一日登顶」全线进入'); return false }
    const screen = this.gameRoot.state
    if (screen !== 'title' && screen !== 'playing') return false
    if (this.stationArrivalPhase !== 'idle') return false
    if (screen === 'playing') {
      if (this.mapPanel?.isOpen() || this.settingsPanel?.isOpen() || this.audioGuidePanel?.isOpen() || this.saveManager?.isOpen()) return false
      if (this.gameplayUi?.isJournalOpen() || this.gameplayUi?.isShopOpen()) return false
    }
    if (!opts.auto) this.cancelOverviewCineAuto()
    // Loading gate: never fly before the 26-station HLOD assets are ready (the auto path awaits this too).
    // W34b: manual starts (FAB / N) load the 26-station HLOD layer too — before, only the auto path did,
    // so a FAB start after reload flew over bare terrain (no station massing).
    await this.ensureOverviewCineAssets()
    if (this.overviewCineActive) return false
    if (this.gameRoot.state !== screen) return false
    if (screen === 'playing') {
      if (this.entryVistaOwns()) this.entryVistaClose()
      if (this.tourCameraOwned()) this.tourLeave(false)
    }
    if (this.entryVistaOwns()) this.entryVistaClose()
    const mode: MountainOverviewOverlayMode = opts.auto === true && screen === 'title' ? 'title' : 'immersive'
    this.input.releaseKeys()
    if (document.pointerLockElement === this.canvas) document.exitPointerLock?.()
    const started = playback.start({
      auto: opts.auto === true,
      source: opts.source ?? (opts.auto ? 'auto' : 'api'),
      atMs: opts.atMs,
      rate: opts.rate,
      now: performance.now(),
    })
    if (!started) return false
    this.overviewCineActive = true
    this.overviewCineVisited.clear()
    this.overviewCineHlodsSig = ''
    this.overviewCineLookYaw = null
    this.overviewCineLookPitch = null
    overlay.show(mode)
    this.syncOverviewCineHlods()
    const pose = playback.pose()
    if (pose) this.applyOverviewCineCamera(pose)
    this.recordOverviewCineVisit()
    overlay.update(playback.snapshot(), this.overviewCinePlan)
    if (opts.auto === true) {
      this.markOverviewCineAutoSeen()
      this.overviewCineAutoStartedAt = performance.now()
      this.overviewCineAutoReason = 'started'
    }
    this.updateResumeTip()
    this.renderHud()
    return true
  }

  /** End the flyover (completed / skipped / exited) and hand camera + input + stream back. */
  private finishOverviewCine(reason: OverviewCineEndReason, opts: { silent?: boolean } = {}): void {
    if (!this.overviewCineActive && !this.overviewCinePlayback?.active) return
    this.overviewCineActive = false
    this.overviewCineOverlay?.hide()
    try { this.overviewCineHlods?.setActive(false, []) } catch { /* best effort */ }
    this.overviewCineHlodsSig = ''
    document.body.classList.remove('overview-cine-active', 'overview-cine-title', 'overview-cine-immersive')
    this.input.releaseKeys()
    // A pointer-lock release caused by entering/leaving the flyover must never open the pause menu.
    this.suppressPointerPauseUntil = performance.now() + 800
    if (this.camera) this.camera.fov = this.settings.fov
    this.cameraRig?.reset()
    this.updateCameraFromState()
    this.tour?.setExternalCamera(this.captureWalkCameraPose())
    // Re-anchor the world stream + site window around the player's real s (the flyover moved it).
    try { this.zone?.tickStreaming?.(this.lastS) } catch { /* best effort */ }
    this.tickSiteStream(true)
    this.landmarkRuntime?.updateCamera({ x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z })
    this.updateResumeTip()
    this.renderHud()
    if (!opts.silent) {
      if (reason === 'completed') this.toast('泰山全景飞览 · 已览二十六站')
      else if (reason === 'skipped') this.toast('已跳过泰山全景飞览')
    }
  }

  // --- playback controls (button / key / window.__openworld.* all share these) ---
  overviewCineTogglePause(): boolean {
    const playback = this.overviewCinePlayback
    if (!playback || !this.overviewCineActive) return false
    const paused = playback.togglePause()
    this.overviewCineOverlay?.update(playback.snapshot(), this.overviewCinePlan)
    return paused
  }

  overviewCinePause(): boolean {
    const playback = this.overviewCinePlayback
    if (!playback || !this.overviewCineActive) return false
    const ok = playback.pause()
    if (ok) this.overviewCineOverlay?.update(playback.snapshot(), this.overviewCinePlan)
    return ok
  }

  overviewCineResume(): boolean {
    const playback = this.overviewCinePlayback
    if (!playback || !this.overviewCineActive) return false
    const ok = playback.resume()
    if (ok) this.overviewCineOverlay?.update(playback.snapshot(), this.overviewCinePlan)
    return ok
  }

  overviewCineSkip(): boolean {
    const playback = this.overviewCinePlayback
    if (!playback || !this.overviewCineActive) return false
    playback.skip(performance.now())
    this.finishOverviewCine('skipped')
    return true
  }

  overviewCineExit(): boolean {
    const playback = this.overviewCinePlayback
    if (!playback || !this.overviewCineActive) return false
    playback.exit(performance.now())
    this.finishOverviewCine('exited')
    return true
  }

  overviewCineSeek(ms: number): boolean {
    const playback = this.overviewCinePlayback
    if (!playback || !this.overviewCineActive) return false
    if (!playback.seek(ms)) return false
    this.recordOverviewCineVisit()
    const pose = playback.pose()
    if (pose) this.applyOverviewCineCamera(pose)
    this.overviewCineOverlay?.update(playback.snapshot(), this.overviewCinePlan)
    return true
  }

  overviewCineSeekStation(indexOrId: number | string): boolean {
    const playback = this.overviewCinePlayback
    if (!playback || !this.overviewCineActive) return false
    if (!playback.seekStation(indexOrId)) return false
    this.recordOverviewCineVisit()
    const pose = playback.pose()
    if (pose) this.applyOverviewCineCamera(pose)
    this.overviewCineOverlay?.update(playback.snapshot(), this.overviewCinePlan)
    return true
  }

  overviewCineNextStation(): boolean {
    const playback = this.overviewCinePlayback
    if (!playback || !this.overviewCineActive) return false
    if (!playback.nextStation()) return false
    this.recordOverviewCineVisit()
    const pose = playback.pose()
    if (pose) this.applyOverviewCineCamera(pose)
    this.overviewCineOverlay?.update(playback.snapshot(), this.overviewCinePlan)
    return true
  }

  overviewCinePrevStation(): boolean {
    const playback = this.overviewCinePlayback
    if (!playback || !this.overviewCineActive) return false
    if (!playback.prevStation()) return false
    this.recordOverviewCineVisit()
    const pose = playback.pose()
    if (pose) this.applyOverviewCineCamera(pose)
    this.overviewCineOverlay?.update(playback.snapshot(), this.overviewCinePlan)
    return true
  }

  overviewCineSetRate(rate: number): number {
    const playback = this.overviewCinePlayback
    if (!playback) return 1
    return playback.setRate(rate)
  }

  overviewCineResetAutoSession(): boolean {
    try { sessionStorage.removeItem(OVERVIEW_CINE_AUTO_SESSION_KEY); return true } catch { return false }
  }

  /** W34 debug view (window.__openworld.overviewCine()). */
  overviewCineSnapshot(): OverviewCineDebugInfo {
    const playback = this.overviewCinePlayback
    const snap = playback ? playback.snapshot() : new MountainOverviewCinePlayback(this.overviewCinePlan).snapshot()
    const hl = this.overviewCineHlods?.snapshot() ?? null
    const gate: OverviewCineGateInfo = {
      appReadyAt: this.ready ? this.readyAt : null,
      sceneReadyAt: this.overviewCineSceneReadyAt,
      assetsReadyAt: this.overviewCineAssetsReadyAt,
      autoArmedAt: this.overviewCineAutoArmedAt,
      autoStartedAt: this.overviewCineAutoStartedAt,
      autoWaitedMs: this.overviewCineAutoStartedAt != null ? Math.round(this.overviewCineAutoStartedAt - this.bootAt) : null,
      assetsLoading: this.overviewCineHlods?.loading ?? false,
      hlod: hl ? { total: hl.total, readyCount: hl.readyCount, errorCount: hl.errorCount, missingCount: hl.missingCount, triangles: hl.triangles, bytes: hl.bytes, loadMs: hl.loadMs } : { total: 0, readyCount: 0, errorCount: 0, missingCount: 0, triangles: 0, bytes: 0, loadMs: null },
      blockedReason: this.overviewCineActive || this.overviewCineAutoReason === 'started' ? null : (this.overviewCineAutoReason || null),
    }
    const autoInfo: OverviewCineAutoInfo = {
      enabled: this.zone?.id === 'full' && !this.hikeActive && !this.overviewCineAutoQueryDisabled(),
      played: this.overviewCineAutoSeen(),
      sessionKey: OVERVIEW_CINE_AUTO_SESSION_KEY,
      reducedMotion: this.prefersReducedMotion(),
      queryDisabled: this.overviewCineAutoQueryDisabled(),
      reason: this.overviewCineAutoReason,
    }
    const target = this.camera ? this.camera.getTarget() : null
    const cam = this.camera ? {
      position: [this.camera.position.x, this.camera.position.y, this.camera.position.z] as [number, number, number],
      target: target ? ([target.x, target.y, target.z] as [number, number, number]) : ([0, 0, 0] as [number, number, number]),
      fovDeg: (this.camera.fov * 180) / Math.PI,
    } : null
    const fabEl = document.getElementById('overview-cine-fab')
    let fabVisible = false
    if (fabEl) {
      try {
        const cs = getComputedStyle(fabEl)
        fabVisible = cs.display !== 'none' && cs.visibility !== 'hidden'
      } catch { fabVisible = false }
    }
    return {
      enabled: !!playback && !!this.overviewCineOverlay,
      screen: this.gameRoot.state,
      playerS: Math.round(this.lastS * 100) / 100,
      overlayVisible: this.overviewCineOverlay?.visible ?? false,
      overlayMode: this.overviewCineOverlay?.visible ? this.overviewCineOverlay.modeNow : null,
      fabVisible,
      camera: cam,
      gate,
      autoGate: autoInfo,
      plan: {
        totalMs: this.overviewCinePlan.totalMs,
        stationCount: this.overviewCinePlan.stationCount,
        coverageCount: this.overviewCinePlan.coverageCount,
        routeSMax: this.overviewCinePlan.routeSMax,
        stationIds: this.overviewCinePlan.stationIds.slice(),
        transit: {
          mode: this.overviewCinePlan.transit.mode,
          chordTotalM: this.overviewCinePlan.transit.chordTotalM,
          routeTotalM: this.overviewCinePlan.transit.routeTotalM,
          cutM: this.overviewCinePlan.transit.cutM,
          liftApplied: this.overviewCinePlan.transit.liftApplied,
        },
        beats: this.overviewCinePlan.beats.map((b) => ({
          index: b.index, order: b.order, id: b.id, name: b.name, chapter: b.chapter, type: b.type,
          altitudeM: b.altitudeM, s: b.s, x: b.x, z: b.z, tagline: b.tagline,
          lookAt: [b.lookAt[0], b.lookAt[1], b.lookAt[2]], sLook: b.sLook,
          windowStartMs: b.windowStartMs, windowEndMs: b.windowEndMs, focusStartMs: b.focusStartMs, focusEndMs: b.focusEndMs, midMs: b.midMs,
          focusStartS: b.focusStartS, focusEndS: b.focusEndS, travelEndS: b.travelEndS, travelLiftM: b.travelLiftM,
        })),
      },
      visited: [...this.overviewCineVisited].sort((a, b) => a - b),
      ...snap,
    }
  }

  reset(): void {
    this.resetPlayer()
  }

  qualityReport(): QualityReport {
    return this.quality
  }

  loadStats(): LoadStats {
    return this.zone.stats
  }

  /**
   * B4 NavWorld (lazy): load + verify every route's nav manifest/blocks via
   * loadNavWorld() and build the multi-route query facade. Active route = current zone.
   */
  private async ensureNavWorld(): Promise<NavWorld> {
    if (this.navWorld) return this.navWorld
    const { loadNavWorld } = await import('../nav/navWorld')
    this.navWorld = await loadNavWorld(this.worldDb.manifest.routes, { baseUrl: this.worldDb.baseUrl, activeRouteId: this.zone?.id })
    return this.navWorld
  }

  // ------------------------------------------------------------------ W35 hike-merge (#/hike)

  /** W35: phones/tablets (pointer: coarse) never request pointer lock — touch drag-look is the mouse equivalent. */
  private isCoarsePointer(): boolean {
    try { return window.matchMedia?.('(pointer: coarse)').matches === true } catch { return false }
  }

  /** Mount the legacy-Hike shell + hash router. Called once at the end of init(), after ready. */
  private initHikeMode(): void {
    try {
      this.hikeMode = new HikeModeController({ host: this.hikeHost() })
      this.hikeMode.mount()
      this.hikeRouter = new HikeHashRouter(windowHashEnvironment(), (route) => this.onHikeRoute(route))
      this.hikeRouter.start()
    } catch (error) {
      this.hikeMode = null
      this.errors.push('hike-init: ' + (error instanceof Error ? (error.stack || error.message) : String(error)))
    }
  }

  /** The snapshot the hike shell polls (state + effective camera/settings + W34 overview flag). */
  private hikeRuntimeSnapshot(): HikeRuntimeSnapshot {
    const st = this.state()
    return {
      screen: st.screen,
      ready: st.ready,
      s: st.s,
      x: st.x, y: st.y, z: st.z,
      speed: st.speed,
      grounded: st.grounded,
      yaw: st.yaw,
      cameraMode: this.cameraMode,
      fovRad: this.camera?.fov ?? this.settings.fov,
      sensitivity: this.settings.sensitivity,
      locked: document.pointerLockElement === this.canvas,
      fullscreen: !!document.fullscreenElement,
      overviewActive: this.overviewCineActive,
    }
  }

  /** Everything the hike controller may ask the app to do — all through the app's own paths. */
  private hikeHost(): HikeHost {
    return {
      snapshot: () => this.hikeRuntimeSnapshot(),
      start: () => { void this.begin().catch((error) => { this.errors.push('hike-start: ' + (error instanceof Error ? error.message : String(error))) }) },
      pause: () => this.enterPause(),
      resume: () => this.resumeFromPause(),
      requestPointerLock: () => {
        if (this.isCoarsePointer()) return
        try {
          const p = this.canvas.requestPointerLock?.()
          if (p && typeof (p as Promise<void>).catch === 'function') void (p as Promise<void>).catch(() => {})
        } catch { /* pointer lock is optional */ }
      },
      toggleFullscreen: () => { void this.toggleFullscreen() },
      setHudHidden: (hidden) => {
        this.hudHidden = hidden
        document.body.classList.toggle('hud-hidden', hidden)
      },
      setFovDeg: (deg) => { this.settingsUpdate({ fov: hikeFovDegToRad(deg) }) },
      setSensitivity: (value) => { this.settingsUpdate({ sensitivity: clampHikeSensitivity(value) }) },
      toggleView: () => this.toggleCameraMode(),
      lookBy: (deltaYaw, deltaPitch) => { this.setView(this.input.yaw + deltaYaw, this.input.pitch + deltaPitch) },
      resetToStart: () => this.hikeResetToStart(),
      setStopHash: (stopId) => this.hikeSetStopHash(stopId),
    }
  }

  /** Hash router callback: #/hike enters the shell; any other hash leaves it (same world/player). */
  private onHikeRoute(route: HikeHashRoute): void {
    if (route.hike) this.enterHikeRoute(route)
    else this.leaveHikeRoute()
  }

  private enterHikeRoute(route: HikeHashRoute): void {
    if (!this.hikeMode) return
    // W34: a hash jump into #/hike takes precedence over an active or queued 泰山全景飞览.
    this.cancelOverviewCineAuto()
    if (this.overviewCineActive) this.finishOverviewCine('exited', { silent: true })
    const wasActive = this.hikeMode.isActive
    this.hikeActive = true
    this.hikeLastRoute = route
    this.hikeMode.enter(route)
    if (!wasActive) {
      // Unlocked WASD / joystick intent is only enabled inside hike mode (touch + keyboard parity).
      this.input.allowUnlockedIntent = true
      this.input.releaseKeys()
    }
    void this.applyHikeRouteStop(route)
  }

  private leaveHikeRoute(): void {
    if (!this.hikeMode?.isActive) return
    this.hikeActive = false
    this.hikeStopSeq += 1
    this.hikeLastRoute = null
    this.hikeMode.leave()
    this.input.allowUnlockedIntent = false
    this.input.releaseKeys()
    this.renderHud()
  }

  /** Deep link stop / ?s= / reset: ensure the streamer cell is loaded, then teleport (same path as W28 anchors). */
  private async applyHikeRouteStop(route: HikeHashRoute): Promise<void> {
    if (route.invalidStop) return
    let targetS: number | null = null
    if (route.source === 's' && route.sMeters != null) {
      targetS = Math.max(this.zone.guide.sMin, Math.min(this.zone.guide.sMax, route.sMeters))
    } else if (route.stopId) {
      const st = MAP_STATIONS.find((item) => item.id === route.stopId)
      if (st) targetS = st.s
    }
    if (targetS == null || !Number.isFinite(targetS)) return
    await this.hikeTeleportToS(targetS)
  }

  private async hikeTeleportToS(targetS: number): Promise<void> {
    const seq = ++this.hikeStopSeq
    try {
      await this.zone.ensureCoverage?.(targetS, this.player?.feet)
    } catch (error) {
      this.errors.push('hike-stop: ' + (error instanceof Error ? error.message : String(error)))
      return
    }
    if (seq !== this.hikeStopSeq || !this.hikeActive) return
    this.teleportAtS(targetS)
    this.renderHud()
  }

  /** R / 回到起点: the deep-link stop if there is one, else 岱庙 (s=0). */
  private hikeResetToStart(): void {
    const route = this.hikeLastRoute
    if (route && (route.stopId || route.source === 's')) { void this.applyHikeRouteStop(route); return }
    void this.hikeTeleportToS(0)
  }

  /** Pause-menu station picker / API: keep the hash as the deep link (hashchange re-applies the stop). */
  private hikeSetStopHash(stopId: string): void {
    const st = MAP_STATIONS.find((item) => item.id === stopId)
    if (!st) return
    const hash = hikeHashForStop(stopId)
    if (location.hash === hash) {
      this.hikeLastRoute = parseHikeHash(hash)
      void this.applyHikeRouteStop(this.hikeLastRoute)
    } else {
      location.hash = hash
    }
  }

  private hikeSetStopApi(stopId: string): boolean {
    if (!this.hikeActive) return false
    if (!MAP_STATIONS.some((item) => item.id === stopId)) return false
    this.hikeSetStopHash(stopId)
    return true
  }

  installApi(): void {
    window.__openworld = {
      state: () => this.state(),
      simulate: (seconds, opts) => this.simulate(seconds, opts),
      teleportAtS: (s, lateral) => this.teleportAtS(s, lateral),
      teleportAtPoint: (x, z, y) => this.teleportAtPoint(x, z, y),
      setView: (yaw, pitch) => this.setView(yaw, pitch),
      reset: () => this.reset(),
      perf: () => this.perf(),
      quality: () => this.qualityReport(),
      loadStats: () => this.loadStats(),
      errors: () => this.errors.slice(),
      startForTest: () => this.startForTest(),
      streamer: () => this.zone.streamerSnapshot?.() ?? null,
      retryStreaming: (cellId?: string) => this.zone.retryStreaming?.(cellId) ?? false,
      navSummary: async () => (await this.ensureNavWorld()).summary(),
      navQuery: async (q) => {
        const w = await this.ensureNavWorld()
        const p = w.findPathBetweenS(q.fromS, q.toS, { routeId: q.routeId, fromLane: q.fromLane, toLane: q.toLane })
        if (!p) return null
        return { routeId: p.routeId, cost: +p.cost.toFixed(3), nodeCount: p.nodeIds.length, startNodeId: p.nodeIds[0], goalNodeId: p.nodeIds[p.nodeIds.length - 1], cellIds: p.cellIds, cellTransitions: p.cellTransitions, expanded: p.expanded }
      },
      navAcross: async (q) => {
        const w = await this.ensureNavWorld()
        const p = w.findPathAcrossRoutes(q.from, q.to, { seams: q.seams, seamPenaltyM: q.seamPenaltyM })
        if (!p) return null
        return { routeId: p.routeId, cost: +p.cost.toFixed(3), nodeCount: p.nodeIds.length, cellIds: p.cellIds, cellTransitions: p.cellTransitions, routeIds: p.routeIds, routeTransitions: p.routeTransitions, seamEdges: p.seamEdges, expanded: p.expanded }
      },
      b5: () => this.b5Debug(),
      setCameraMode: (mode) => this.setCameraMode(mode),
      toggleCameraMode: () => this.toggleCameraMode(),
      setTierMode: (enabled) => this.setTierMode(enabled),
      setSpeedTier: (tier) => this.setSpeedTier(tier),
      npc: () => this.npcDebugInfo(),
      npcStart: (options) => this.startNpc(options),
      npcStep: (ticks) => this.npcStep(ticks),
      npcPause: () => this.npcPause(),
      npcResume: () => this.npcResume(),
      npcStop: () => this.npcStop(),
      npcPopulation: () => this.npcPopulationDebugView(),
      npcPopulationSetEnabled: (enabled) => this.npcPopulationSetEnabled(enabled),
      npcPopulationSetMaxVisible: (maxVisible) => this.npcPopulationSetMaxVisible(maxVisible),
      npcPopulationResetLod: () => this.npcPopulationResetLod(),
      gameplay: () => this.gameplayDebugInfo(),
      gameplayInteract: () => this.performGameplayInteract(),
      gameplayChoose: (choiceId) => this.performGameplayChoose(choiceId),
      gameplayAdvance: () => this.performGameplayAdvance(),
      gameplayCancel: () => this.performGameplayCancel(),
      gameplayTeleport: (interactionId) => this.gameplayTeleportTo(interactionId),
      gameplaySave: (reason) => {
        const ok = this.persistProgress(reason ?? 'api')
        return ok && !!this.loadActiveSave()?.state.gameplay
      },
      gameplayTimeWeather: () => (this.gameplay ? this.gameplay.timeWeatherView() : null),
      gameplaySetTime: (input) => this.performGameplaySetTime(input),
      gameplaySetWeather: (weather, durationMinutes) => this.performGameplaySetWeather(weather, durationMinutes),
      gameplayClearWeather: () => this.performGameplayClearWeather(),
      gameplayNpcSchedule: () => (this.gameplay ? this.gameplay.npcScheduleView() : null),
      weatherVisual: () => this.weatherVisualSnapshot(),
      sceneryFx: () => this.sceneryFxSnapshot(),
      sceneryFxSet: (patch) => this.sceneryFxSet(patch),
      livingWorld: () => this.livingWorldSnapshot(),
      livingWorldSetEnabled: (enabled) => this.livingWorldSetEnabled(enabled),
      landscape: () => this.landscapeDebugInfo(),
      landscapeSet: (patch) => this.landscapeSet(patch),
      cityStreet: () => this.cityStreet?.snapshot() ?? null,
      cityStreetSet: (on) => this.cityStreet?.setEnabled(!!on) ?? false,
      cityStreetError: () => this.cityStreetError,
      streetCMainline: () => this.streetC?.snapshot() ?? null,
      streetCMainlineSet: (on) => this.streetC?.setEnabled(!!on) ?? false,
      streetCMainlineError: () => this.streetCError,
      gameplayShops: () => (this.gameplay ? this.gameplay.shopsView() : null),
      gameplayOpenShop: (shopId) => this.performGameplayOpenShop(shopId),
      gameplayCloseShop: () => {
        const wasOpen = this.gameplay?.snapshot().shop != null
        this.performGameplayShopClose()
        return wasOpen
      },
      gameplayTrade: (action, shopId, offerId, qty) => this.performGameplayTradeFor(action, shopId, offerId, qty),
      photo: () => this.photoView(),
      photoEnter: () => this.photoEnter(),
      photoExit: () => this.photoExit(),
      photoSetView: (yaw, pitch) => this.photoSetView(yaw, pitch),
      photoZoom: (deltaY) => this.photoZoom(deltaY),
      photoDolly: (forward, strafe) => this.photoDolly(forward, strafe),
      photoResetView: () => this.photoResetView(),
      photoCapture: () => this.photoCapture(),
      photoDownload: (shotId) => this.photoDownload(shotId),
      settings: () => this.settingsDebug(),
      settingsUpdate: (patch) => this.settingsUpdate(patch),
      settingsReset: () => this.settingsReset(),
      map: () => this.mapDebugInfo(),
      mapToggle: (force) => this.mapToggle(force),
      gotoStationFromMap: (stationId) => this.gotoStationFromMap(stationId),
      mapTravel: () => this.mapTravelDebug(),
      travelGuard: () => this.travelGuardDebug(),
      saveManager: () => this.saveManagerDebugInfo(),
      saveManagerToggle: (force) => this.saveManagerToggle(force),
      tour: this.buildTourApi(),
      enterStation: (stationId, opts) => this.tourEnterStation(stationId, opts),
      tourSnapshot: () => this.tourSnapshot(),
      tourExit: () => this.tourLeave(),
      tourSetView: (viewId, opts) => this.tourSetView(viewId, opts),
      tourOrbit: (yawDeg, pitchDeg) => this.tourOrbit(yawDeg, pitchDeg),
      tourPhoto: () => this.tourPhoto(),
      avatar: () => this.avatarDebugInfo(),
      avatarWorship: () => this.avatarWiringDebugInfo(),
      avatarViewCycle: () => { this.cycleAvatarView(); return this.avatarWiringDebugInfo() },
      avatarViewSet: (view) => { this.avatarView = view === 'full' || view === 'bust' || view === 'face' ? view : null; this.updateCameraFromState(); return this.avatarWiringDebugInfo() },
      avatarGesture: (name) => { if (name === 'kneel' || name === 'bow') this.avatarVisual?.playGesture(name); return this.avatarDebugInfo() },
      avatarFootsteps: () => (this.avatarFootsteps ? this.avatarFootsteps.snapshot() : null),
      footIK: () => this.avatarVisual?.footIKSnapshot() ?? null,
      footIKSetEnabled: (on) => { this.footIKEnabled = on === true; this.avatarVisual?.setFootIKEnabled(this.footIKEnabled); return this.avatarVisual?.footIKSnapshot() ?? null },
      entryVista: () => this.entryVistaSnapshot(),
      entryVistaShow: () => this.entryVistaOpenOverview(),
      entryVistaHandoff: () => { this.entryVistaHandoff(); return this.entryVistaSnapshot() },
      entryVistaClose: () => { this.entryVistaClose(); return this.entryVistaSnapshot() },
      prologue: () => taishanPrologueSnapshot(),
      stationArrival: () => this.stationArrivalDebug(),
      stationArrivalSkip: () => this.requestStationArrivalSkip(),
      enterStationCine: (stationId) => this.gotoStationFromMap(stationId),
      // W34 (task-151): 泰山全景飞览 — snapshot, start/pause/skip/exit, seek, rate, session reset.
      overviewCine: () => this.overviewCineSnapshot(),
      overviewCineStart: (options) => this.startOverviewCine({ source: 'api', auto: options?.auto, atMs: options?.atMs, rate: options?.rate }),
      overviewCinePause: () => this.overviewCinePause(),
      overviewCineResume: () => this.overviewCineResume(),
      overviewCineTogglePause: () => this.overviewCineTogglePause(),
      overviewCineSkip: () => this.overviewCineSkip(),
      overviewCineExit: () => this.overviewCineExit(),
      overviewCineSeek: (ms) => this.overviewCineSeek(ms),
      overviewCineSeekStation: (indexOrId) => this.overviewCineSeekStation(indexOrId),
      overviewCineNextStation: () => this.overviewCineNextStation(),
      overviewCinePrevStation: () => this.overviewCinePrevStation(),
      overviewCineSetRate: (rate) => this.overviewCineSetRate(rate),
      overviewCineResetAutoSession: () => this.overviewCineResetAutoSession(),
      siteStream: () => this.siteStreamDebug(),
      siteArrivalLanding: (stationId) => siteArrivalLandingFor(stationId),
      terrainCollision: () => this.terrainCollisionDebug(),
      audioExperience: () => (this.audioExperience ? this.audioExperience.status() : null),
      audioGuide: () => (this.audioGuidePanel ? this.audioGuidePanel.debugState() : null),
      audioGuideToggle: (force) => this.audioGuideToggle(force),
      hike: () => (this.hikeMode ? this.hikeMode.debug() : null),
      hikeSetStop: (stopId) => this.hikeSetStopApi(stopId),
      interiors: () => this.interiorsDebug(),
      interiorTeleport: (id) => this.interiorTeleport(id),
      layerContent: () => this.layerContentSnapshot(),
    }
  }
}

function formatMB(bytes: number): string {
  return `${(bytes / 1048576).toFixed(1)} MB`
}
