# W35 hike-merge — openworld `#/hike` hash entry + legacy Hike parity

> Task: task-152 · Plan: ONE-TAISHAN-V2 §4 Wave 1 W35
> Scope: openworld + minimal user-directed legacy entry wiring (old site restored; its own HikePage kept; one new openworld entry link in the legacy header). Legacy `src/pages/HikePage.tsx`, `HikePhysicsShell.tsx`, `HikePhysicsPage.tsx` untouched; mtime 2026-12-19. No git.

## 1. Goal

**Final routing (latest user retraction of a standalone HikePage; supersedes both the initial 4174 takeover and the 13:22 short-lived 4174→4180 hike link):**

- **4174 = legacy site with its own HikePage.** Its 「键盘徒步」 entry (SiteHeader desktop + mobile nav, SiteFooter) navigates to
  `http://127.0.0.1:4174/#/hike` (old `HikePage`/`HikePhysicsShell`, `data-hike-mode="physics"`). The earlier `HIKE_ENTRY_URL`
  → 4180 redirect was reverted (entry.ts deleted). The legacy header gains exactly ONE new link:
  `进入数游泰山游览 ↗` → `http://127.0.0.1:4180/` (new window, `data-entry="openworld"`).
- **4180 = openworld dev.** Its homepage main entry carries `#hike-link` 「键盘徒步 ↗」 → **new window**
  `http://127.0.0.1:4174/#/hike` and `#official-site-link` 「回官网 ↗」 → **new window** `http://127.0.0.1:4174/`
  (`target="_blank" rel="noopener noreferrer"`). It never auto-jumps to 4180/#/hike and never links its own #/hike from the UI.
- **openworld's own `#/hike` stays available by direct URL only** (no UI link; no redirect) and keeps the full legacy
  Hike parity: controls, HUD settings, deep-link stops, same world/save/settings. This is what the e2e below exercises by URL.

Acceptance (W35 final):
- 4180 homepage: 键盘徒步/回官网 are new-window links to 4174; no UI link to 4180/#/hike; no auto-jump;
- 4174: old homepage + 6 nav restored; header+footer 「键盘徒步」 → 4174/#/hike (old HikePage); header has one openworld entry → 4180/;
- openworld `#/hike` direct URL: hash entry (+ hashchange in/out), no reload required; legacy Hike keyboard / touch /
  pointer-lock / Shift / Space / fullscreen / HUD toggle / FOV / sensitivity / head-bob parity; same world / save / settings;
  deep link stop (`#/hike?stop=<stationId>`) + legacy `?area=`, `?s=`, `?route=1` links do not break;
- e2e + evidence; `dev` stays 4180, no `dev:4174` takeover script.

History: 12:51–13:22 openworld took over 4174 (`dev4174-takeover.json`, superseded); 13:22–13:48 legacy 4174 键盘徒步 pointed to 4180/#/hike;
latest user feedback retracts a standalone HikePage → 4174 old site owns hike again. See `evidence/pano-w35/final-routing.json`.

## 2. Legacy Hike behaviour we read (read-only)

| Legacy source | Behaviour carried over |
|---|---|
| `HikePage.tsx` | `#/hike` default = HikePhysicsShell; `?stop=<id>`/initialStopId; intro overlay; pointer lock on start / click; Esc opens pause + pointer-lock loss opens pause; Tab HUD; F fullscreen; Enter start/resume; C third person; R reset; V aerial (path-walk only); FOV 55–85, sensitivity 0.40–2.20, head-bob toggle; station picker + distance readout; touchstick + drag look. |
| `HikePhysicsShell.tsx` | `data-hike-*` attributes; physics shell HUD (brand/compass/altimeter/now/hints); touch joystick → synthetic KeyW/A/S/D, jump → synthetic Space, C → third person; pause area; pointer lock target = gameplay canvas; Esc/pointer-lock-loss → paused. |
| `HikePhysicsPage.tsx` | WASD/arrows (ArrowLeft/Right turn), Shift run, Space jump, C third person, R respawn; pointer-lock mouse look (0.0022 sensitivity); touch drag look via setView; 1.62 m eye; HUD heading/speed. |
| `HikeWorld.tsx` | head-bob formula: `sin(s * (run ? 2.9 : 2.1)) * (run ? 0.055 : 0.032)` added to eye height only when moving. |

Legacy did not have a stand-alone aerial mode in the physics shell; the merged world keeps one walk.
`?route=1` is accepted as a normal hike route (documented no-op), `V` / `C` both toggle first↔third person
(the openworld has a real third-person spring arm + avatar).

## 3. Design (new modules; app.ts wiring only after W34 freeze)

### 3.1 Files

| File | Role |
|---|---|
| `src/ui/hikeHash.ts` | pure `parseHikeHash()`, `isHikeHash()`, `hikeHashForStop()`, legacy area/s mapping, injectable `HikeHashRouter`. |
| `src/ui/hikeModel.ts` | pure heading/compass, stop context, altitude %, FOV/sensitivity bridges, legacy head-bob formula, `HIKE_ELEV_MIN/MAX`. |
| `src/ui/hikeUiCss.ts` | scoped `#hike-root` / `body.hike-mode` stylesheet (injected with id `hike-ui-style`). |
| `src/ui/hikeMode.ts` | `HikeModeController`: DOM markup, HUD paint (100 ms poll of host snapshot), key capture, pointer lock / drag-look, touch joystick + buttons, pause menu (FOV / sensitivity / head-bob / station picker), head-bob entry point, debug state. |
| `src/main.ts` | 4180 homepage main-entry links: `#hike-link` 键盘徒步 ↗ → `http://127.0.0.1:4174/#/hike`; `#official-site-link` 回官网 ↗ → `http://127.0.0.1:4174/`; both `target="_blank" rel="noopener noreferrer"`. No same-origin link to 4180/#/hike. |
| `src/game/input.ts` | `DesktopInput.allowUnlockedIntent` — hike keyboard/touch intent works without pointer lock (mouse-look still needs lock/drag). |
| `src/game/app.ts` | minimal wiring: hash detect → `hikeActive`, `entryVistaEnabled` guard, router + controller init, host callbacks, head-bob in `frame()`, API `hike()` / `hikeSetStop()`, dispose. **W34 wiring merged first; W35 after freeze.** |
| `package.json` | `pano:hike:unit`, `pano:hike:e2e`, unit list entry (dev stays 4180; `dev:4174` removed after routing rollback). |

### 3.2 Hash route grammar

```
#/hike                      enter hike shell (title intro if not started; direct HUD if already playing)
#/hike?stop=<stationId>     deep link: jump to one of the 26 stations (MAP_STATIONS / route-stations ids)
#/hike?area=<legacyArea>    legacy HikePhysicsShell aliases → nearest same-area station:
                            daimiao→daimiao, hongmen→hongmengong, shibapan→shibapan,
                            street→guandimiao, corridor→daimiao, shibapan-corridor→shibapan
#/hike?s=<metres>           legacy corridor distance → exact arc-length s (nearest station label)
#/hike?route=1              legacy path-walk link → accepted as the one merged hike walk (flag preserved in debug)
other hash (#/, #/tour …)   leave hike (SPA hashchange, same world/player); normal openworld HUD returns
```

- Deep link is applied **after** the app is ready: `await zone.ensureCoverage(s)` → `teleportAtS(station.s)`
  (same path as map travel / W28 ground-align evidence), so the destination cell is loaded and grounded.
- Invalid stop never teleports; `hike().route.invalidStop` + toast `未找到站点：<id>`; stays where it was.
- Deep link takes precedence over the saved position; without a stop the app's own save restore applies
  (same save). `R` / 回到起点 jumps to the current stop, else 岱庙 (s=0).
- Changing the hash while active re-applies stop / updates HUD without reload; leaving `#/hike` restores
  `body.hike-mode` off → the normal openworld HUD / start layer are visible again, same player state.

### 3.3 Same world · same save · same settings

- **World**: never instantiates a second scene/route. `#/hike` boots the same default full route
  (`state().zone === 'full'`, `routeMaxS === world.v2 routes[full].sMax`) but suppresses the entry-vista
  establishing shot and W34 auto overview (`this.hikeActive`, ready-before-auto). Same `world.v2.json`,
  same 26 stations, same collision/streamer.
- **Save**: no new save keys. Pause → app `persistProgress()` → same `shuyou-ts.save.v1` auto slot
  (SaveEnvelopeV2). Reloading the normal app sees the same slot. With no stop param, boot restore uses
  the fresh-route saved `s` (entry-vista gate is disabled in hike mode).
- **Settings**: FOV & sensitivity sliders call `settingsUpdate()`, i.e. the exact same
  `shuyou-ts.settings.v1` record + runtime application as 山行设置. FOV is stored in radians
  (settings `0.70..1.50`) and shown in legacy degrees (55–85, default 1.18 rad → 68°); sensitivity is
  the same 0.2–3.0 multiplier (hike slider 0.40–2.20). Head-bob is not part of the old GameSettings
  schema → its own tiny record `shuyou-ts.hike.v1` (`{headBob:boolean}`, default on) — never touches
  the shared settings schema.
- **Gameplay UI**: hike is an exclusive immersive shell (legacy `hike-immersive`): `#hud-root`,
  `#gameplay-root`, `#start-layer`, app pause/settings layers, audio-guide fab are hidden by
  `body.hike-mode` CSS and the non-hike hotkeys that open hidden panels are consumed while playing
  (G/J/U/P/M/L/O/H/B/T/Q/E/F3/1–5). The gameplay state, save, time/weather etc. are still the same runtime.
  W34 full overview stays available: `body.hike-mode #overview-cine-fab { z-index:48 }` (above the hike
  layer) and our key handler yields while `overviewActive` / `body.overview-cine-active`.

### 3.4 Controls parity

| Input | Behaviour |
|---|---|
| W/S / ArrowUp/Down | walk forward/back (openworld fixed tick, grounded Havok character controller) |
| A/D, ArrowLeft/Right | strafe; arrows turn yaw 1.8 rad/s (same as legacy physics page/openworld input) |
| Shift | run tier (B5 speedTier = 'run', 5.0 m/s; base brisk 2.2) |
| Space | jump (edge-triggered DesktopInput jumpQueued) |
| mouse click on stage | `canvas.requestPointerLock()` (real pointer lock); mouse-look through DesktopInput (0.0022×sensitivity); click after unlock re-locks |
| pointer lock lost (Esc/browser) | app `pointerlockchange` → paused + hike pause menu; Enter / 继续 → resume + re-lock |
| drag on stage (touch, or mouse fallback unlocked) | relative look via `setView()`: touch 0.0026/0.0022, mouse drag 0.0034/0.0026 × sensitivity, pitch ±1.35 |
| C / V | toggle first ↔ third person (same app camera rig + avatar) |
| R | reset: to deep-link stop if any, else 岱庙 s=0 (ensureCoverage → teleportAtS) + notice |
| Tab | HUD toggle (`data-hike-hud`; old HUD fades, `hike-hudpeek` appears; click/tap peek restores) |
| F | fullscreen toggle (app path; fullscreenchange updates `data-hike-fullscreen` + labels) |
| Esc | pause/resume: hike pause menu (FOV, sensitivity, head-bob, 26-station picker, fullscreen/reset/view) |
| Enter | intro → start; paused → resume; playing → consumed (no gameplay interaction leak) |
| hard keys blocked while playing | non-hike openworld panels: G,J,U,P,M,L,O,H,B,T,Q,E,F3,1-5 (legacy exclusive shell) |
| touch joystick | pointer capture, knob clamp 0.32×width, thresholds 0.22×max; synthesizes KeyW/S/A/D keydown/keyup on window (old shell mechanism) |
| touch 跑 | toggles ShiftLeft synthetic hold (run lock; old path page had runLock) |
| touch 跳 | synthetic Space keydown/keyup |
| touch 视角 / 暂停 | first↔third toggle / open hike pause menu (same as legacy shell) |
| touch drag look | pointer drag on look layer → host.lookBy() → app.setView() |

Unlocked-intent rule: `DesktopInput.allowUnlockedIntent = true` only while hike is active; normal
openworld behaviour (IDLE unless pointer locked) is untouched. This is what makes touch + keyboard
usable without pointer lock and keeps headless e2e honest without faking lock.

### 3.5 Head-bob

`headBobOffset(s, speed, grounded, enabled)` = legacy `sin(s·(run?2.9:2.1))·(run?0.055:0.032)` with
`run = speed ≥ 3.6`, disabled when not grounded / speed < 0.2 / menu not playing / cameraMode third.
App `frame()` (after `updateCameraFromState`) calls `hikeMode.applyHeadBob(...)`; it adds the offset to
`camera.position.y` only, records `hike().bobOffset`. Toggle persists in `shuyou-ts.hike.v1`.

### 3.6 App wiring points (after W34 freeze)

- field `hikeActive` is **declared by W34** (single declaration; we set it).
- init: `this.hikeActive = isHikeHash(location.hash)` before entry-vista calc;
  `this.entryVistaEnabled = !this.hikeActive && entryVistaEnabledFor(...)`; after `renderHud()`
  → `this.initHikeMode()` (mount controller + router; router emits initial route).
- `begin()`: entry-vista establishing branch adds `&& !this.hikeActive`.
- `frame()`: after `updateCameraFromState(dt)` in the normal camera branch → head-bob hook.
- `dispose()`: router stop + controller dispose.
- `installApi()`: `hike()`, `hikeSetStop(stopId)`.
- host callbacks: snapshot (state + cameraMode/fov/sensitivity/locked/fullscreen/overviewCineActive),
  start→`begin()`, pause→`enterPause()`, resume→`resumeFromPause()`, requestPointerLock, toggleFullscreen,
  setHudHidden, settingsUpdate(FOV/sensitivity), toggleView, lookBy→`setView()`, resetToStart,
  setStopHash (hashchange → router → apply stop).
- `hike()` debug: active, hash/route, screen, started, hudVisible, locked, fullscreen, view, fovDeg,
  sensitivity, headBob, bobOffset, heading/cardinal, speedKmh, grounded, s/sMax, stopId, nextStop,
  nearestStation, touch{stickActive,runLock}, overviewActive, notice, stationCount.

## 4. Tests & evidence

- Unit: `tests/unit/hikeMerge.test.mjs` (hash grammar/router, 26 stop ids, invalid stops, area/s aliases, compass,
  stop context, FOV/sens bridge, head-bob formula, prefs) + `tests/unit/hikeMergeWiring.test.mjs` (static wiring guards
  incl. 4180 home links: new-window href → 4174/#/hike + 4174/, no UI link to 4180/#/hike).
- E2E: `tests/pano-hike-merge-e2e.mjs` on `http://127.0.0.1:4180` (real Chrome, real pointer lock) + legacy 4174 homepage flow.
  Evidence: `evidence/pano-w35/pano-hike-merge-e2e.json` + `shots/*.png`.

## 5. Status & results (FINAL, 2026-12-21 — latest retraction)

- [x] W35 core: #/hike hash router + legacy Hike shell parity (keyboard/touch/pointer-lock/shift/space/fullscreen/HUD/FOV/
  sensitivity/head-bob/deep-link) + same world/save/settings; app.ts wiring merged after W34 FROZEN and re-verified after
  W34 straight-line change, W38 footIK, interiorRuntime, and later W40–W46 changes (app.ts sha16 b1f8af930114bc6b, 342,888 B at 07:57:30). W35 modules unchanged; tsc/unit/e2e re-verified on final world.
- [x] Latest user feedback (retract standalone HikePage): 4174 legacy site owns its HikePage again (SiteHeader/SiteFooter
  「键盘徒步」 → navigate('/hike'); entry.ts deleted); legacy header adds ONE link 进入数游泰山游览 → 4180/ (new window).
  4180 homepage adds new-window links: `#hike-link` 键盘徒步 → 4174/#/hike and `#official-site-link` 回官网 → 4174/.
  4180's own #/hike stays direct-URL only (no UI link, no auto-jump). `dev:4174` removed; openworld dev 4180.
- [x] tests/pano-hike-merge-e2e.mjs → **81/81 PASS** (FINAL) on 4180 + legacy 4174 flow; 16 screenshots.
- [x] typecheck 0; hike unit+wiring 23/23 (new routing-revision link guard); `npm run build` exit 0
  (pwa world 4997064c · precache 314 urls).
- [x] W34 overview regression: 51/51 on 4180 with fixed sampler (evidence/pano-w35/overview-regression-final.json).
- [x] **W49 P1c FINAL world: contentHash 4997064cd74b8e0d** (v2 e3bb50e0, v3 bba552e5, v4 01b2e7c3, union 0a86a610cf984450 active 80 chunks, shoulder 98875979 58 chunks, sMax 9887.018595794769, 26 stations; W44/W47 guards + W49 site-first 4 P0 stations + P1 channel + shengxianfang shell carve). W35 e2e re-run **81/81 PASS** at 19:05 CST (attractions.json c98e5c6a, attrHash ad9e1925, route-stations aa92bee9; contentHash 4997064c); overview regression 51/51 at 19:07 CST. No W35 regression.
- [x] Servers: legacy vite PID 319420 on 4174 (restarted 18:46 CST); openworld dev PID 202540 on 4180.

### 5.1 Results snapshot

| Item | result |
|---|---|
| world (W49 P1c FINAL) | **contentHash 4997064cd74b8e0d** · world.v2 sha e3bb50e0d4cd0036 · v3 bba552e5321ef8f7 · v4 01b2e7c389b3f044 · union 0a86a610cf984450 active (80 chunks; shoulder 58 chunks) · sMax 9887.018595794769 |
| W35 e2e | **81 / 81 PASS**, 0 console/page/API errors, 16 screenshots · base 4180 / legacyBase 4174 · evidence/pano-w35/pano-hike-merge-e2e.json |
| unit (hike) | 23 / 23 (12 model/hash/prefs + 11 wiring incl. new-window home links) |
| typecheck / build | tsc 0 · vite build exit 0 · pwa world 4997064c · precache 314 urls |
| W34 overview regression | 51 / 51 PASS on final world (fixed sampler; overview-regression-final.json) |
| routing | 4174 legacy own-HikePage (header+footer 键盘徒步 → 4174/#/hike; 1 new header link → 4180/); 4180 home 键盘徒步/回官网 new-window → 4174; 4180/#/hike direct URL only; dev 4180; no dev:4174 |
| legacy files | HikePage/HikePhysicsShell/HikePhysicsPage untouched (mtime 2026-12-19); SiteHeader a9f85bb4… (4884 B), SiteFooter f2005d6b… (2707 B); entry.ts absent |
| full unit (last b377 window) | 1084 tests / 1062 pass / 20 fail pre-existing W31/W33 pin + W34 streamAnchorS drift; not rerun after W39/W38 — W35's 23 tests green on final |

### 5.2 Coverage groups (81 e2e checks)

- legacy state (3): untouched, ownHikeEntryRestoredSource, openworldEntryLinkOnLegacyHeader.
- routing/server (4): openworldDev4180Script, noDev4174TakeoverScript, openworld4180IsOpenworld, legacy4174Restored.
- 4180 homepage links (10): ready, home no auto-jump, hikeLink new-window href/target, officialSiteLink new-window href/target,
  no same-origin #/hike UI link, hike link opens legacy own hike in new window, 4180 tab didn't navigate, official link opens legacy home.
- 4174 legacy flow (6): homeRestored4174, allSixNavEntries, headerHikeButtonCount, headerHikeOpensLegacyOwnHike,
  footerHikeButtonPresent, footerHikeOpensLegacyOwnHike.
- world binding (3): worldContentHashMatches, walkableUnionIsDefault, worldIsSameFullRoute.
- #/hike direct URL: boot/intro/data attrs (9), start/pointer lock/mouse look (3), HUD Tab toggle (2),
  keyboard W/Shift/Space/arrows/C/V/R (9), pause + Esc resume/re-lock (4), FOV/sensitivity/headbob sliders (5),
  headbob actual offsets (2), native fullscreen F (2), deep link (6), hash leave/re-enter (2), same save/settings (3),
  W34 fab in hike (1), mobile/touch (10), clean console/page/API (3).

### 5.3 Dispositions / notes

- Final routing (latest): 4174 legacy site owns hike (`4174/#/hike`); 4180 homepage additionally has new-window links
  键盘徒步 → 4174/#/hike and 回官网 → 4174/. 4180's own #/hike is kept for direct URL/W35 parity but not linked from UI
  and does not auto-jump. The old site additionally puts one new “进入数游泰山游览 ↗” entry in its header → 4180/.
  `dev:4174` was removed; `--bypass-lock` is no longer needed.
- ?route=1 (legacy path-walk) is accepted on 4180 #/hike but walks the one merged route; V aerial is not revived — V/C both
  toggle first↔third person (the openworld rig has a real third-person avatar).
- Hike is an exclusive immersive shell: app HUD / gameplay-root / start / pause / settings layers are CSS-hidden and
  the non-hike hotkeys (G,J,U,P,M,L,O,H,B,T,Q,E,F3,1–5) are consumed while playing; the same world/gameplay/save
  runtime keeps running. W34 overview #overview-cine-fab remains visible/clickable (z-index 48 in hike), N opens it;
  while overviewCineActive / body.overview-cine-active the hike key handler yields and the root hides (W34 CSS +
  ours); entering #/hike cancels an active/queued overview.
- Head-bob preference lives in shuyou-ts.hike.v1 (not in GameSettings); FOV/sensitivity share
  shuyou-ts.settings.v1; save shares shuyou-ts.save.v1 auto slot. No parallel store/world.
- touch: coarse pointers never request pointer lock (same as legacy requestLook's (pointer: coarse) guard), so real
  taps on touch buttons are not intercepted by a locked pointer; joystick → synthetic KeyW/S/A/D.
- Flake notes: Chrome ERR_CACHE_WRITE_FAILURE console noise → --disable-http-cache; one-off no-travel W walk did not
  reproduce; W34 overview coverage sampler fixed by overview-cine (visited authoritative 0..25, seen ordered ≥20) → 51/51.
