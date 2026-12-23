# W34 — 泰山全景飞览（mountain overview cine）

状态：**DONE**（W34 / task-151；2026-12-21）。app.ts 的 W34 接线在 12:38:41 FROZEN 后，W35（hike-merge）已合入（W34 区段保持完整）。
**2026-12-21 13:22 用户反馈**：全景飞览不要沿登山路线拐弯 → 先改过一条直线（v2）；**13:42 用户再反馈「只是不要拐弯了，不改变原来的视角和效果，现在离得景点太远了」→ v3 定稿：近景 focus 机位完全沿用原版，站间 travel 改为水平直弦 + 越脊抬升**（见 §4）。
最新 e2e：**51/51 PASS**（**W49 P1c FINAL world `4997064cd74b8e0d`**，union；此前 f6e2015b、W43/W44 d38126de、W39 4b4daf39、W31 b37713 亦 51/51）；unit **12/12**。未改 world / 未 git。

## 1. 用户可见结果

- 资源 **ready 之后**，首页（标题屏）自动播一次「泰山全景飞览」：**每浏览器 session 一次**
  （`sessionStorage['shuyou-ts.overview-cine.auto.v1']='1'`）；可暂停 / 跳过 / 退出；
  **prefers-reduced-motion 不自动**；`?overview=0` 可关自动（手动按钮仍在）。
- **永久按钮「泰山全景飞览」**：`#overview-cine-fab`（fixed，right 20 / top 56，z-index 36，
  **不在 #hud-root 里** → 标题屏 / 行走中 / W35 #/hike 模式都可见），另有标题屏 `.start-links` 入口
  `#overview-cine-title-link`；快捷键 `N`。
- 镜头：**原来的 26 站近景 + 站间直弦转场（不沿路线拐弯） · 自南而北 · 由低到高**（13:42 用户反馈定稿）。
  - focus：沿用原路线近景机位 —— 在 `sLook − 70 m`（路线高 + 34–66 m 包络），看向该站 world.v3 hero lookAt，
    focus 时沿路线缓推 24 m；目标距离 49–92 m（e2e 5 站 63.2 / 63.3 / 64.0 / 69.0 / 83.7 m）——和改直线前完全一样近；
  - travel：**两点间水平直弦**（不再走 routeLine 的回头弯），5 条过脊直弦加竖向抬升（最多 86 m）；
    直弦合计 7674 m vs 沿路 9287 m → **少 1613 m（约 17%）回头弯**；
  - 时间轴 78.71 s（intro 2.8 s + 26 focus（hero 1.4 s / 其它 0.85 s）+ 25 travel（210 m/s 巡航）+ outro 3.2 s）；
  - 26 站按 canonical `MAP_STATIONS` 顺序逐站成为「当前站」（non-empty 窗口）；
  - intro：岱庙正阳门外 170 m 空镜；outro：日观峰后沿路线到 sMax 抬 26 m / 东移 18 m，视线转向东侧天际（fov 52→46）。
- 两种呈现：
  - **title 模式**（首页自动播）：顶部居中的胶片条（品牌 / 当前站 / 暂停 / 跳过 / 退出），
    **标题屏原样保留且可点**（启程按钮不被遮挡：topbar bottom 50 < startBtn y 545）。
  - **immersive 模式**（按永久按钮 / N / API）：隐藏标题与 HUD；左下大字站名 + 第 N 站 / 章节 / 海拔 / 类型 / 里程 / 一句题记；
    底部 26 点进度轨（可点任意站跳转）+ 里程碑（岱庙 154 / 中天门 843 / 南天门 1416 / 日观峰 1534）；右上 暂停 · 下一站 · 跳过 · 退出。

## 2. 控制与状态

| 操作 | 行为 |
|---|---|
| `Space` / 暂停按钮 | 暂停 ⇄ 继续（冻结 tMs；暂停徽标 `#overview-cine-paused`，按钮文案 暂停↔继续）|
| `Enter` / 跳过按钮 | 结束并以 `skipped` 收尾 → 回到进入前（title / playing），toast「已跳过泰山全景飞览」|
| `Esc` / 退出按钮 | 结束并以 `exited` 收尾 → 同上（不弹 toast）|
| `→` / `←` / 下一站按钮 / 26 点 | seek 到下一站 / 上一站 / 任意站 focus mid（`overviewCineSeekStation`）|
| 自然播完 | `endReason='completed'`，toast「泰山全景飞览 · 已览二十六站」|
| 标题屏 `启程`、`startForTest()`、`simulate()`、`resetPlayer()`、`teleportAtS()` | 立即静默结束 cine 并交还相机/输入/流式锚点（互不抢镜）|

激活期间：`fixedTick()` 直接 return（capsule 冻结、不落不走）；`onKey` 只处理上表按键（其余键消费掉，不会误触暂停/拍照/地图等）；
`lock()` 不会因进入 cine 时主动 `exitPointerLock()` 而自动 pause（并设 `suppressPointerPauseUntil +800ms`）；
屏幕/相机/位置全部在退出时恢复（`updateCameraFromState()` + `cameraRig.reset()` + `camera.fov=settings.fov`），
并把 world stream / site stream / 植被 / 街道 / scenery FX 的 s 锚点重新拨回 `lastS`（见 §5）。

## 3. 加载门控（gate）

`overviewCine.gate` 记录：`appReadyAt → sceneReadyAt → assetsReadyAt → autoStartedAt`
（e2e 实测、随机器负载波动：appReady ≈3.2–4.3 s → sceneReady ≈3.8–5.0 s → assetsReady ≈4.6–5.8 s → autoStarted 紧随其后；
`autoWaitedMs` ≈3.9–5.3 s；hlod loadMs 64–336 ms。e2e 断言 `appReadyAt ≤ sceneReadyAt ≤ assetsReadyAt ≤ autoStartedAt`。
最新一次（W31 FINAL FREEZE union b377130b）：4714.1 → 5502.7 → 6387.4 → 6390.0 ms，autoWaitedMs 5679，hlod loadMs 180。）

1. `init()` 里 `ready=true`、`showStart()` 之后 → `scene.executeWhenReady` → `onOverviewCineSceneReady()`；
2. `armOverviewCineAutoStart()`：先查 `overviewCineAutoBlockReason()`（not-ready / not-full-route / hike-mode / query-off /
   reduced-motion / session-seen / already-active / not-title）→ 通过则等 700 ms（`OVERVIEW_CINE_AUTO_SETTLE_MS`，
   让标题屏先稳定，也让「秒点启程」的测试/用户优先）；
3. `ensureOverviewCineAssets()`：加载 **26 站 hlod.glb**（5,646,440 B，43,667 tris，26/26 ready，e2e 实测 64–159 ms）；
   等待期间再查一次 gate（如果用户已点启程则取消）；
4. `startOverviewCine({source:'auto', auto:true})` → 记 sessionStorage → 进入 title 模式。

任何资源没 ready（或 scene 尚未 ready / HLOD 未齐）都不会开播：e2e 在 `ready` 首次为 true 时采样到
`active=false, autoStartedAt=null`（`gate.notBeforeReady`），随后才 `auto.startsAfterReady`。

## 4. 相机模型（纯函数，`src/attractions/mountainOverviewCine.ts`，schema v3）

**13:42 用户反馈定稿：「只是不要拐弯了，不改变原来的视角和效果」。** → focus 近景机位完全沿用 W34a 原版；
**仅 travel 改掉**：不再沿 routeLine 的回头弯走 s，而是从上一站 focus 结束机位到下一站 focus 开始机位的**水平直弦**，
竖直方向只做过脊用的光滑抬升。

- 数据：`ENTRY_VISTA.routeLine`（496 点 / 20 m 步长全路线折线）+ `MAP_STATIONS` 26 站 + world.v3 hero lookAt。
- `buildMountainOverviewCine({ focusTargets })`（app 从 attractionRegistry 建 25 个 hero lookAt；daimiao 用路线锚点）：
  - `sLook_i = nearestRouteArcS(lookAt_i)`（最近路线弧长，clamp 0..sMax）；`focusStartS_i = max(sLook_i − 70, cursor)`，
    `focusEndS_i = min(focusStartS_i + 24, sLook_i − 2)`；`travelEndS_i = focusStartS_{i+1}`；
  - 时间：intro 2800；focus 850 / hero 1400；`travelMs = clamp(Δs / 210 m/s, 600, 12000)` → **totalMs 78,709.6**；
  - `travelLiftM_i`（`OVERVIEW_CINE_TRAVEL_LIFT_M`，25 个烘焙数）：5 段过脊直弦加 `lift·sin(π·f)^0.5` 抬升
    （经石峪→壶天阁 86 m、万仙楼→斗母宫 28 m、朝阳洞→对松山 18 m 等），其余 0；端点（focus 机位）不动。
    lift 是对 `public/data/landscape/terrain-standard.json`（zones 6 m + 主网格，bilinear）逐弦扫描算的最小值，保证 ≥25 m 净空。
- `overviewCinePoseAt(plan, t)` → `{ position, lookAt, fovDeg, s, altitudeM, phase, stationIndex, stationName, ... }`：
  - **focus**：s 从 focusStartS→focusEndS（smooth），`position = pathPositionAt(s)` = 路线点(s) + 横向 `6·sin((s+36)/240)` m +
    高度包络 `altitudeAt(s)`（前缀最大 `routeY + 34 + 32·smoothstep(s/sMax)`）；`lookAt = beat.lookAt` → 与改直线前**完全相同**的近景；
  - **travel**：s 仅作流式锚点（lerp focusEndS→focusStartS）；**position = 水平直弦** A→B（`f = smoother01(tt)`：x,z 线性；
    y = lerp + `lift·sin(πf)^0.5`）；lookAt 用 **yaw/pitch 方向混合**（当前 hero 方向 → 下一站 hero 方向，dist 同步 lerp）——
    避免把 lookAt 点线性插值穿过相机（长弦 经石峪→壶天阁 上点插值曾 82°/16ms 抽一下，方向混合后最大 3.1°/16ms）；
  - **intro**：position mix(southPose, pathPosition(focusStartS₀))，lookAt mix(south lookAt, 岱庙 lookAt)，fov 46→52；
    s 从 −244.3（正阳门外 spawn s）→ −70；
  - **outro**：s → sMax（easeOutCubic），路径位 +26 m 抬升 +18 m 东移，视线从拱北石→东侧天际
    `[last.x+250, alt+34, last.z−40]`，fov 52→46。
- **直弦转场证据**：`plan.transit = { mode:'straight-chord', chordTotalM: 7674.2, routeTotalM: 9287, cutM: 1612.8, liftApplied: 5 }`
  → 比沿路线少 1.6 km 回头弯；unit：travel 段 20 个采样对 A→B 水平弦的偏离 < 1e-6 m，某段离 route 走廊 > 80 m（实测 130 m）；
  e2e 新增 `plan.chordTransit`（chord<route、cut>1000、liftApplied≥1、focus S 单调）。
- **close-up**：focus mid 的 `stationDistanceM` 49–92 m；e2e 阈值恢复 `20 < d < 95`（直线版用的 60–1300 已撤）。
- **手动进入也加载 HLOD（修 bug）**：原 `startOverviewCine` 只在 `opts.auto` 时 `await ensureOverviewCineAssets()` → reload 后点 FAB 的 immersive 飞览无 26 站 HLOD，只见地形没有站体（e2e 截图曾如此、原版自动播不受影响）。
  已改为对所有来源都 `await ensureOverviewCineAssets()`（`app.ts` startOverviewCine 一处）；e2e 51/51 后 05–09 截图恢复为站体 HLOD 近景（中天门 / 玉皇顶 大庙体量可见）。
- **26/26 站覆盖**：`beats.length=26`、`coverageCount=26`；`midMs` 时 `stationIndex===i && phase==='focus'` 且 `pose.lookAt === beat.lookAt`；
  `visited` 6× 整段 `[0..25]`；e2e 25 ms 采样 `pose.s` 单调：−244 → 9887（`coverage.sPathInOrder`）。
- **连续性**：16 ms 采样最大位移 6.36 m、最大视角变化 3.1°（无 60°+ 抽动；app 层 yaw/pitch 低通仍保留，seek dt=0 直接对齐）。
- 高度：170 m（intro 起）→ 1626 m（outro 末，含 +26 抬升）；running max 只在 5 次越脊 lift 之后回落 < 25 m
  （越脊弧线本身，整体仍是「低→高」）。
- `MountainOverviewCinePlayback`：start / tick / pause / resume / togglePause / seek / seekStation / nextStation /
  prevStation / setRate(0.25–32) / skip / exit；完成条件 `tMs >= totalMs` → endReason='completed'。

## 5. 飞览期间的流式与远景

- **world stream**：`tickOverviewCineStreaming()` 每帧 `zone.tickStreaming(pose.s + 70)` —— v3 的 `pose.s` 是**路线弧长**（intro −244.3→−70；focus=路线 s；
  travel=两站 focus 之间 lerp；outro→sMax），让 route cell（路面/石阶/植被/街道/景观点）随站序加载；
  `tickLandscape` / `cityStreet.tick` / `streetC.tick` / `tickLife` 在 cine 时改用 `this.streamAnchorS()`；
  `sceneryAltitudeM()` 用相机高度（云海/雾等随海拔变化）。
- **site stream 暂停**：cine 期间 `tickSiteStream()` 直接 return（不加载 26 个 LOD0，避免 10 km 飞行的重载卡顿）。
- **26 站 HLOD 远景层**（`src/attractions/mountainOverviewHlods.ts`）：加载每站 `hlod.glb`（5.6 MB / 43,667 tris），
  cine 时 setActive(true, suppressed=LandmarkRuntime 已驻留的站)；`daimiao`（LOD0 已驻留）由 landmarkRuntime 自己显示，避免重复。
  退出时 setActive(false)，`tickSiteStream(true)` 立刻按玩家 `lastS` 重算窗口并重新加载站点。
- 退出后 `zone.tickStreaming(lastS)` 重新锚定；streamer 从飞行期间加载的远处 cell 收回（evict 由 streamer 负责）。

## 6. 公开 API（`window.__openworld`，仅 dev / VITE_E2E）

`overviewCine()`（完整 debug：plan/beats + gate + autoGate + playback + pose + camera + visited）,
`overviewCineStart({auto?, atMs?, rate?})`（async）, `overviewCinePause/Resume/TogglePause/Skip/Exit`,
`overviewCineSeek(ms)`, `overviewCineSeekStation(index|id)`, `overviewCineNextStation/PrevStation`,
`overviewCineSetRate(rate)`, `overviewCineResetAutoSession()`。

`overviewCine()` 顶层字段：`active/paused/tMs/totalMs/progress/phase/stationIndex/stationId/stationOrder/stationName/s/rate/auto/source/skipped/startedAt/endedAt/endReason/pose` +
`plan{totalMs,stationCount,coverageCount,routeSMax,stationIds,beats[...lookAt,sLook,focus*/window*]}`、
`gate{appReadyAt,sceneReadyAt,assetsReadyAt,autoArmedAt,autoStartedAt,autoWaitedMs,assetsLoading,hlod{...},blockedReason}`、
`autoGate{enabled,played,sessionKey,reducedMotion,queryDisabled,reason}`、`visited[]`、`camera{position,target,fovDeg}`、
`overlayVisible/overlayMode/fabVisible/screen/playerS/enabled`。

## 7. 测试与证据

- 单测：`tests/unit/mountainOverviewCine.test.mjs` — **12/12 pass**
  （26/26 站顺序与窗口、**直弦偏离<1e-6、cut>1km**、**focus 近景 20–95 m**、越脊 lift、低→高、hero focus lookAt、连续性 max 16 ms 位移 <14 m 且 look turn <15°、intro/outro、播放状态机、skip/exit/completed、taglines、route helpers）。
  运行：`npm run pano:overview:unit` / `node --experimental-strip-types --test tests/unit/mountainOverviewCine.test.mjs`。
- e2e：`tests/pano-overview-e2e.mjs` — **51/51 pass**（1440×900；`?quality=standard`，默认 mainline full route；在 W49 P1c FINAL world 797d387c 上跑完；历史：f6e2015b、d38126de、4b4daf39、b37713 上也曾 51/51）：
  `npm run pano:overview:e2e`（需 4180 dev 或 `OPENWORLD_URL=`）。
  证据：`evidence/pano-w34/overview-e2e.json`（checks 明细 + samples）、`evidence/pano-w34/shots/*.png`（11 张）。
  覆盖：gate / auto / title 交互不被挡 / pause / skip / once-per-session reload / 永久按钮 → immersive /
  5 站 seek+lookAt+截图（focus 20–95 m 近景）/ Esc 退出 / 6× 速通 26/26（visited 与 25 ms 采样 seen 都是 0..25）/ **plan.chordTransit（chord 7674 < route 9287，cut 1612.8，lift 5 段）** /
  **coverage.sPathInOrder（s 单调，−220→9887）** / 自然完成恢复 /
  退出后键盘（M 地图、Esc 暂停/恢复）+ simulate 行走 / pointerLock 未占用 / reduced-motion 不自动但按钮可用 / `?overview=0`。
- 截图（`evidence/pano-w34/shots/`）：
  `01-title-auto.png`（首页自动播胶片条）、`02-title-paused.png`、`03-title-after-skip.png`、
  `04-immersive-intro.png`、`05-station-25-yuhuangding.png`、`06-station-01-daimiao.png`、
  `07-station-11-zhongtianmen.png`、`08-station-20-nantianmen.png`、`09-station-26-riguanfeng.png`、
  `10-title-after-exit.png`、`11-title-after-completion.png`。

关键 e2e 数值（**W49 P1c FINAL contentHash 4997064cd74b8e0d**，union，v3 51/51；sha16 **w2 e3bb50e0d4cd0036 / w3 bba552e5321ef8f7 / w4 01b2e7c389b3f044**；post-FINAL#3 stationSource sync：attractions.json c98e5c6a0d08f964 / inventory 1d293ac0088cc790 / route-stations aa92bee9366293cc；union 0a86a610cf984450 / manifest ee401c17de3bd44d / spatial 25ab59c4d474125e / attractions ad9e1925a84a9366 / interiors 2d00039554336e45 / shoulder 98875979d807b60b）：
最近一轮（W49 P1c FINAL，18:46，机器负载高）gate 69059 → 72138 → 80613 → 80619，autoWaitedMs 69627，hlod loadMs 7759；
此前 W49 P1 候选 d4d26458：gate 44009 → 45337 → 48867 → 48869（44488 / 2820）；W47 step1 轮 10603→11477→13036→13037（12118 / 857）；
此前负载波动：18:47 11114→12067→14000→14001（12793 / 1224）；18:08 19940→…→24003（20137 / 2258）；load≈91% 50456→…→58542（54100 / 5388）—— e2e 均 51/51；
W47 visual carve（LOD0 13,745 tris / lod1+hlod 38 files / terrain cap 3656）后 unit 12/12、e2e 51/51，transit/时长/flight 数值均未变；
plan totalMs **78,709.6**；transit chord 7674.2 / route 9287 / cut 1612.8 / lift 5；e2e 5 站 focus 距离 63.2 / 63.3 / 64.0 / 69.0 / 83.7 m；seen=visited=[0..25]；sRun n=246–393 sStart−244 sEnd 9887；
（W37 src union-seam 修复 14:06 后也重跑 51/51。）
（v2 直线版曾 51/51；W31 b37713 上也 51/51）。
注：`seen` 是 25 ms setInterval 采样器，负载高时可能漏掉一个短 beat（hike-merge / 我各见过一次漏 13/18）；`visited` 是 app 每帧记录，是权威 26/26 证据，`seen` 只要求有序（≥20）。
（历史 49/49：union 927bf18a、W33 bc70ee98、W34 frozen 2012082d。）
注：共享机器上偶发 Chrome `net::ERR_CACHE_WRITE_FAILURE`/`Failed to load resource` 噪声——e2e 把它与真实 console/page error 分开记（`samples.resourceErrors`），真实 pageerror/app console error 仍判 FAIL。

## 8. 文件

新增：
- `src/attractions/mountainOverviewCine.ts`（纯 timeline/camera/playback 模型）
- `src/attractions/mountainOverviewHlods.ts`（26 站 HLOD 远景层）
- `src/ui/mountainOverviewOverlay.ts`（overlay DOM/CSS + 永久按钮 + 26 点轨）
- `tests/unit/mountainOverviewCine.test.mjs`、`tests/pano-overview-e2e.mjs`
- `evidence/pano-w34/overview-e2e.json`、`evidence/pano-w34/shots/*.png`
- `docs/plans/PANORAMA-W34-OVERVIEW.md`（本文件）

修改：
- `src/game/app.ts`（W34 接线；W35 在本文件之后合入）
- `package.json`：+`pano:overview:e2e`、+`pano:overview:unit`；`test:unit` 追加 `tests/unit/mountainOverviewCine.test.mjs`

未改：`src/main.ts`、world / world-src / public/data（W34 不写 world）。

**用户反馈（13:22 → 多次更新）— 旧站 4174 最终态（非 W34 文件）**：
- 旧站 `D:/project/opensource/shuyou-taishan` 回到 4174（vite dev）；openworld dev 4180；旧站其余未动。
- 旧站 `SiteHeader/SiteFooter` 的「键盘徒步」已 `git checkout` **还原为旧站自己的 #/hike**（实测 4174/#/hike 旧 HikePage：h1「泰山，走进去。」，body `hike-immersive`）。
- 旧站 `SiteHeader` 的 `.site-header__side` 新增 1 个入口：「进入数游泰山游览」→ `http://127.0.0.1:4180/`（target=_blank，data-entry=openworld）；旧站 diff 仅 SiteHeader 1 行。
- openworld 4180 首页按钮（键盘徒步→`4174/#/hike` 新窗、回官网→`4174/`）由 W35/hike-merge 改 `src/main.ts`。
- 旧方案「旧站键盘徒步→4180/#/hike / src/lib/entry.ts」已撤回（entry.ts 已删）。
## 8.1 回归抽检（worldStreamer 恢复 + W35 合并后）

- `node tests/smoke.mjs` → **4/4 cases PASS**（street/stairs × standard/high；keyboardMovedM 2.24；walk ok；0 errors）。
- `node tests/entry-vista-e2e.mjs` → **77/77 PASS**（首页自动播与 entry vista 建立镜头/启程/存档 gate 互不干扰；
  首跑 76/77 仅 `errors.console` 为一次瞬时 `Failed to fetch`，重跑 77/77）。
- `npx tsc --noEmit` → PASS（worldStreamer 恢复后）。
- 说明：W34 只抽检了上述 + 自己的 e2e/unit；`npm run check` 全量由 W41 / lead 重跑。

## 9. 已知限制

- 站间直弦 → 5 条弦要越脊，靠 `travelLiftM·sin(πf)^0.5` 抬升（最多 86 m）；抬升后 altitude 在越脊后回落 < 25 m（整体仍 170→1626 低→高）。
- 直弦是 26 个 focus 机位之间的折线（每个 focus 处仍换方向，但不再沿御道逐弯绕）：直弦总长 7674 m vs 沿路 9287 m（省 17%）。
- 飞览远景仍用 26 站 **hlod.glb**；site stream 在 cine 期间暂停（退出恢复；daimiao LOD0 照常显示）。
- 自动播放依赖 `sessionStorage`（不可用时退化为每次加载都自动播）与 `matchMedia`（不支持时视作不 reduced）。
- 6× 快放或手动连续 seek 时远景可能瞬时未加载（正常 1× 有 lookahead）；不建议在慢机用 6× 快放看画质。
- intro 段 170 m 低空掠过岱庙院墙/屋顶附近，偶尔近景屋檐入镜（可接受）。
- `plan.chordTransit` / `coverage.sPathInOrder` / unit 的直弦共线断言是 v3「不拐弯」的证据；若以后再改路径模型需同步改 §4 + 这些断言。

## 10. 复现

```
npm run typecheck
npm run pano:overview:unit
npm run pano:overview:e2e     # 需 dev server 4180（或 OPENWORLD_URL=...）
```

e2e 也支持 `OPENWORLD_URL` / `OVERVIEW_E2E_OUT` / `OVERVIEW_SHOT_DIR` / `OVERVIEW_EXTRA_QS` 环境变量；证据输出含 checks + samples。

**world / 当前证据**：**W49 P1c FINAL contentHash `4997064cd74b8e0d`**（sha16 v2 e3bb50e0d4cd0036 / v3 bba552e5321ef8f7 / v4 01b2e7c389b3f044；union 0a86a610cf984450、manifest ee401c17de3bd44d、spatial 25ab59c4d474125e、attractions ad9e1925a84a9366、interiors 2d00039554336e45、shoulder 98875979d807b60b；src digest `9a08c791785ce2e6`，118 文件）。`node tests/pano-overview-e2e.mjs` 默认 **51/51**（证据已绑定 797d387c）。`overview-e2e-union.json` 是旧 49/49 历史档（旧模型，仅存档）。

## 附：W47 步骤1 visual carve（2026-12-21 20:00）

- 20 个 landmark LOD0 按 W8 shell 裁 13,745 tris；contentHash 仍 `4997064cd74b8e0d`；新 sha：attractions.json `c98e5c6a0d08f964`、attractionsHash `ad9e1925a84a9366`、v3 `bba552e5321ef8f7`、v4 `01b2e7c389b3f044`；v2 `c8f479e9` / union / graph 不变。
- 重跑 unit 12/12、e2e **51/51 PASS**（gate 10603→11477→13036→13037，waited 12118，hlod loadMs 857）；evidence 已改绑。

## 附：W49 P1c FINAL（2026-12-21 20:20）

- contentHash `4997064cd74b8e0d`；v2 `e3bb50e0d4cd0036` / v3 `bba552e5321ef8f7` / v4 `01b2e7c389b3f044`；attractions.json `c98e5c6a0d08f964`、attractionsHash `ad9e1925a84a9366`、route-stations `aa92bee9366293cc`、inventory `1d293ac0088cc790`；union 58aed72b / graph 25ab59c4 / shoulder 82e1825a / profile 2ad6f730 不变。
- LOD0 carve + lod1/hlod carve 38 文件 + terrain cap 3656；unit 12/12、e2e 51/51；src digest 更新 `9a08c791785ce2e6`（app.ts 89e68938510f84c5，20:18）。

## 附：W49 P1c FINAL（2026-12-22 18:46）

- contentHash `4997064cd74b8e0d`；v2 `e3bb50e0d4cd0036` / v3 `bba552e5321ef8f7` / v4 `01b2e7c389b3f044`；attractions `c98e5c6a0d08f964`、attrHash `ad9e1925a84a9366`、union `0a86a610cf984450`（manifest `ee401c17de3bd44d`）、shoulder `98875979d807b60b`、routeStations `aa92bee9366293cc`、inventory `1d293ac0088cc790`、interiors `2d00039554336e45`、merged `31c134cb4cda8e5c`；spatial graph `25ab59c4d474125e` 未变。
- unit 12/12、e2e 51/51（gate 69059→72138→80613→80619，waited 69627，loadMs 7759 — 负载很高）；src digest `9a08c791785ce2e6`（118 文件）未变，app.ts `b1f8af930114bc6b`、main.ts `9ba519390a3035da`。
- 此前 W49 P1 FINAL（d4d26458）→ P1b（2933e1e9）→ P1c（4997064c）连续重烘；W34 只绑最终 4997064c。
- e2e 手動進入 waitFor 已由 5s 调到 30s（W47 后 HLOD 8.9MB、reload 后 FAB 手动进入 await ensureOverviewCineAssets 需更久）。
