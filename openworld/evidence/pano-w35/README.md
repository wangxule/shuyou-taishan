# evidence/pano-w35 — W35 hike-merge evidence (FINAL — latest retraction routing)

Task: task-152 · openworld `#/hike` hash entry + legacy Hike shell parity.
**FINAL VERDICT: PASS 81/81** — `pano-hike-merge-e2e.json`, generated 2026-12-22 19:05 CST,
**openworld dev base http://127.0.0.1:4180**, legacy site base http://127.0.0.1:4174.

World binding (in report `world` / `samples.desktop.loadedWorld`):
- **contentHash 4997064cd74b8e0d** (W49 P1c FINAL: site-first 4 P0 stations + P1 channel + shengxianfang shell carve; supersedes 797d387c / 4c379caa / f6e2015b / d38126de / 7f3e4970 / 4b4daf39) ·
  world.v2 sha256 e3bb50e0d4cd0036… (818,912 B) · world.v3 sha bba552e5321ef8f7 (1,552,986 B) · world.v4 sha 01b2e7c389b3f044 (1,292,988 B)
  · attractions.json c98e5c6a0d08f964, attractionsHash ad9e1925a84a9366, route-stations aa92bee9366293cc, inventory 1d293ac0088cc790
- walkableUnion active = **true**, union contentHash 0a86a610cf984450 (manifest ee401c17de3bd44d), 80 union chunks, 66 full-route cells; shoulder manifest 98875979d807b60b (58 chunks, 143,334 tris); spatial-graph 25ab59c4d474125e
- W49 site-first: doumugong +27.4 m, bixiaci −10.5 m, tianjie +17.9 m, yuhuangding −20.4 m (4 P0 blocking 0); P1 channel
  sites refit; shengxianfang shell carve 535 tris → b6 camera cleared; W47 carve rolled back for the 4 P0 stations.
- W35 e2e note (12-22): after the 77° pointer-lock mouse-look at daimiao, W49 courtyard blocks lateral walking; e2e presses
  R to restore the start heading before the W-walk check (s 0→2.0057). Other checks unchanged.
- full-route sMax 9887.018595794769 · 26 stations · schema world.v2

## Final routing (latest user retraction of standalone HikePage, ~13:49)

- **4174 = legacy site with its own HikePage.**
  - `键盘徒步` in SiteHeader (desktop + mobile nav) and SiteFooter again navigates internally to
    `http://127.0.0.1:4174/#/hike` → legacy HikePage (`data-hike-mode="physics"`, `.hike-page`, `.hike-intro`,
    `body.hike-immersive`). The 13:22 `HIKE_ENTRY_URL` → 4180 redirect was reverted; `src/lib/entry.ts` deleted.
  - Legacy header additionally has ONE new link: `进入数游泰山游览 ↗` → `http://127.0.0.1:4180/`
    (new window, `data-entry="openworld"`).
  - Legacy HikePage/HikePhysicsShell/HikePhysicsPage untouched (mtime 2026-12-19; sha in `samples.legacy`).
- **4180 = openworld dev.** Homepage main entry (`.start-links`) has:
  - `#hike-link` 「键盘徒步 ↗」 → **`http://127.0.0.1:4174/#/hike`**, `target="_blank"`, `rel="noopener noreferrer"`
  - `#official-site-link` 「回官网 ↗」 → **`http://127.0.0.1:4174/`**, `target="_blank"`, `rel="noopener noreferrer"`
  - Clicking opens a **new window** (legacy hike / legacy home); the 4180 tab stays on the homepage — no auto-jump.
- **4180's own `#/hike` is kept for direct URL only** (legacy parity / deep links). It is NOT linked from the openworld UI
  (`home.noUiLinkToOpenworldHike` = []) and not redirected. The e2e still boots it by URL and covers all parity below.
- `dev:4174` removed from openworld package; `dev` = `vite --host 127.0.0.1 --port 4180 --strictPort`.
  Servers: legacy vite PID 319420 on 4174 (restarted 18:46 CST 12-22); openworld dev PID 202540 on 4180.
- Full history: 12:51–13:22 4174 takeover (superseded, `dev4174-takeover.json`); 13:22–13:48 legacy 4174 键盘徒步 → 4180/#/hike
  (superseded); latest retraction = this state. `final-routing.json` records the final state.

## Final e2e (81 checks, 0 failed) — pano-hike-merge-e2e.json

| Area | Checks |
|---|---|
| legacy state | `legacy.untouched` (3 Hike files, mtime 2026-12-19), `legacy.ownHikeEntryRestoredSource` (no HIKE_ENTRY_URL, header href '/hike'), `legacy.openworldEntryLinkOnLegacyHeader` (data-entry=openworld → 4180/, _blank). |
| routing/server | `server.openworldDev4180Script`, `server.noDev4174TakeoverScript`, `server.openworld4180IsOpenworld`, `server.legacy4174Restored`. |
| 4180 homepage links | `home.ready`, `home.4180HomeNoHikeAutoJump`, `home.hikeLinkOpensLegacyHikeNewWindow` (href 4174/#/hike, target _blank, rel noopener), `home.officialSiteLinkNewWindow` (href 4174/, target _blank), `home.noUiLinkToOpenworldHike`, `home.hikeLinkOpensLegacyOwnHikeInNewWindow` (popup → old HikePage, hasOpenworld=false), `home.hikeLinkDoesNotNavigate4180`, `home.officialSiteLinkOpensLegacyHomeNewWindow`. |
| 4174 legacy flow | `legacy.homeRestored4174`, `legacy.allSixNavEntries`, `legacy.headerHikeButtonCount`, `legacy.headerHikeOpensLegacyOwnHike` (4174/#/hike, mode physics, .hike-page, intro, no __openworld), `legacy.footerHikeButtonPresent`, `legacy.footerHikeOpensLegacyOwnHike`. |
| world binding | `boot.worldContentHashMatches` (4997064c…), `boot.walkableUnionIsDefault`, `boot.worldIsSameFullRoute`. |
| #/hike direct URL | `boot.hikeRouteActive`, `boot.titleIntroShown`, `boot.introCopy`, `boot.dataAttrs`, `boot.entryVistaSuppressed`, `boot.autoOverviewSuppressed`, `boot.stationCount26`, `desktop.bootReady`, `start.enterStartsHike`, `start.pointerLocked`, `pointerlock.mouseLookChangesYaw`, `hud.tabHides/tabShowsAgain`, `keys.wWalksForward`, `keys.shiftRunsFaster`, `keys.spaceJumps`, `keys.arrowLeftTurns`, `keys.arrowUpWalks`, `keys.cTogglesThirdPerson`, `keys.cTogglesBackFirstPerson`, `keys.vAlsoTogglesView`, `keys.rResetsToStart`. |
| pause/settings | `pause.escOpensHikeMenu`, `pause.controlsMatchSettings`, `pause.escapeResumesAndRelocks`, `settings.fovSliderLive` (80° → shared settings), `settings.sensitivitySliderLive` (1.5 → input 0.0033), `settings.headbobTogglePersists` (shuyou-ts.hike.v1), `headbob.offMeansNoCameraOffset`, `headbob.onMovesEyeWithLegacyAmplitude` (0.02859). |
| fullscreen/deep link/same | `fullscreen.fEnters`, `fullscreen.fExits` (native), `deepLink.pickerJumpsToShibapan`, `deepLink.arrivedGroundedNoFall`, `deepLink.hashchangeJumpsToNantianmen`, `deepLink.invalidStopShowsNoticeNoTeleport`, `deepLink.legacyAreaAlias`, `deepLink.legacySLink`, `hash.leaveRestoresNormalHud`, `hash.reenterWhilePlayingResumesHikeHud`, `save.hikePauseWritesSameAutoSlot`, `same.reloadNormalSeesHikeSettings`, `same.saveSlotShared`, `overview.fabAvailableInHike`. |
| mobile/touch | `mobile.bootReady`, `mobile.introShownBeforeStart`, `mobile.tapStartEntersPlaying`, `mobile.joystickWalks`, `mobile.touchDragLookChangesYaw`, `mobile.jumpButtonJumps`, `mobile.viewButtonTogglesThirdPerson`, `mobile.runButtonTogglesRun`, `mobile.pauseButtonOpensMenu`, `mobile.resumeButtonResumes`, `global.noConsoleErrors`, `global.noPageErrors`, `global.noApiErrors`. |

Screenshots (16, `evidence/pano-w35/shots/`): **00-openworld-home-links** (4180 首页 + 键盘徒步/回官网),
01-hike-intro … 12-mobile-pause, **13-legacy-home-restored** (4174 homepage), **14-legacy-own-hike-restored**
(4174 键盘徒步 → old HikePage), **15-legacy-own-hike-new-window** (4180 键盘徒步 new window → old HikePage).

## Other evidence

- `final-routing.json` — retraction-state final routing facts, link hrefs/targets, PIDs, history.
- `dev4174-takeover.json` — historical 4174 takeover, `superseded=true`.
- `overview-regression-final.json` — W34 `pano-overview-e2e` on 4180 after W35 merge and straight-line change: 51/51 on
  world 4997064c (with overview-cine's fixed coverage sampler: visited authoritative 0..25, seen ordered ≥20); first
  run's 50/51 seen-list miss (13,18) was a 25ms-setInterval sampler flake and is fixed.
- `overview-regression-after-w35.json`, `pano-hike-merge-e2e-union-precheck.json` — earlier windows, historical only.
- Unit: `node --experimental-strip-types --test tests/unit/hikeMerge.test.mjs tests/unit/hikeMergeWiring.test.mjs`
  → **23/23 pass** (12 model/hash/prefs + 11 wiring incl. new-window home-link guard). `npx tsc --noEmit` → 0.
  `npm run build` → exit 0 (`pwa world 4997064cd74b8e0d · precache 314 urls`, `.tmp/w35-build-4997.log`).
- Full `npm run test:unit` on the b377130b window: 1084 tests, 1062 pass, 20 fail — pre-existing W31/W33 hash-pin +
  W34 streamAnchorS; no hikeMerge failure. Not rerun after W39/W38; W35's 23 tests are green on final.
- Flake note: Chrome `ERR_CACHE_WRITE_FAILURE` console noise → e2e launch arg `--disable-http-cache`; one-off
  no-travel W walk after the bad-cache run did not reproduce (walk probe 1.0→4.0 m).
- Logs: `.tmp/w35-e2e-4997.log` (81/81 final, 19:05 on W49 P1c FINAL; legacy HikePage awaited to data-hike-ready=1 before leaving), `.tmp/w35-build-4997.log`, `.tmp/w35-unit-final.log` (b377),
  `.tmp/w35-overview-regression-final.log` (51/51, 19:07).

## Final snapshot hashes (sha256 prefix)

- app.ts b1f8af930114bc6b (342,888 B, 07:57:30; W49-era changes on top — W35 wiring intact, tsc/unit/e2e re-verified)
- main.ts 9ba519390a3035da (8,693 B, 07:57:31; 4180 homepage hike-link + official-site-link kept)
- input.ts 3bf97ae426982313 · hikeHash.ts 567fbde810aca138 · hikeModel.ts 1da5c27fa29c2ad3
- hikeMode.ts b3b1557cf0d8cc28 · hikeUiCss.ts 42bfe34e38b472a6
- hikeMerge.test.mjs e02df96982cda85a · hikeMergeWiring.test.mjs c14d0bfccb88365c · pano-hike-merge-e2e.mjs 2beda563902af837
- package.json 600395272ad417f0
- world2 e3bb50e0d4cd0036 · world3 bba552e5321ef8f7 · world4 01b2e7c389b3f044 (contentHash 4997064c; union 0a86a610cf984450; attrHash ad9e1925a84a9366)
- legacy: SiteHeader a9f85bb45c10c822… (4,884 B, 13:50:43), SiteFooter f2005d6bd4172a1d… (2,707 B, 13:50:35), src/lib/entry.ts absent
