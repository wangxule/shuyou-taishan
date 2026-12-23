# W17 / task-126 — 景点入场动画：地图点站 → 墨色转场 + 御道飞览 → 站名 → 第三人称落到 station approach → 交还行走

> 2026-12-20 · pano-entry-vista · 用户要求：点击进入景点时应有进入景点的动画，再自动到人物或起点。
> 复用 entryVista 的视觉语言（墨青 + 金 + 山绿、serif 站名、26 站海拔线）；不改 world/collision/gate；无 git。

## W17.1 体验

**触发**：御道全图（地图）里点击任意 26 站（行 / SVG 节点 / 键盘 Enter 都走 gotoStationFromMap）。
window.__openworld.enterStationCine(stationId) 走同一路径（QA / enterStation 接入用）。

**三段式（约 2.5–3.2 s，全可跳过）**

1. **veil · 墨幕**（~0.2–0.6 s，同时加载 landmark + 落点）
   - 全屏深墨青墨幕（radial 渐变）+ 顶部「数游 · 数游泰山 · 泰山御道」/「第 N 站 / 26」；
   - 中间「御道将启 · 云程发轫」；HUD / tour bar / 听山 隐藏（body.station-arrival-active）。
   - 墨幕之后：tourEnterStation 载入 landmark → landInFrontOfStation（W1 原样：非岱庙 = 站锚点前 15 m 朝站；岱庙 = 正阳门外 entry-vista spawn）。
2. **reveal · 御道飞览 + 站名**（1.5 s）
   - 左侧：章节「第三章 · 云梯天险」/ 巨大 serif 站名「中天门」/ 海拔 843 m · 坊门 · 御道 6.02 km / 章句；
   - 底部：**御道海拔线**（26 站海拔剖面，金→山绿渐变进度线从岱庙画到本站 + 本站脉冲点 + 站名/海拔标签 + 「6.02 / 9.89 km」）；SVG path 用 pathLength=1 dash 动画绘制；
   - **3D 镜头飞览**：camera 从该站 authored arrival view → 第三人称 approach 机位（stationArrivalFlight, easeInOutCubic 1.5 s）；画面即 3D 飞入。
   - 蒙层由墨幕换成左侧/底部 scrim（可看到 3D 飞览）。
3. **out · 交还行走**
   - tourLeave(false) → tour=walk；setCameraMode('third') → 第三人称人物；scrim 淡出；
   - toast「已到 <站名> 前方 · 可继续步行」；HUD 恢复；「轻点画面，继续前行」resume tip。
   - **不再需要 tour.exit()**：落地后直接可走（simulate(1s) ≥0.5 m，0 坠落）。

**跳过**：点击画面任意处 / Space / Enter / Esc（capture 阶段拦下，不触发跳跃/交互/暂停）。
跳过 = 快进（收尾 110 ms）；落点/朝向/第三人称/步行状态与完整播放完全一致；skipped=true、skipCount++、elapsedMs 明显更短。
window.__openworld.stationArrivalSkip() 同效（QA）。

**状态机 / debug**：window.__openworld.stationArrival() →
{ active, phase: idle|veil|reveal|out, stationId, skipped, skipCount, shownAt, revealedAt, finishedAt, startedAt, elapsedMs, flightActive, flightFrom, camera }。
mapTravel().last 仍返回 { ok, stationId, mode:'tour', s,x,y,z,grounded,fallRespawns }（与 W1 相同；mode 仍记 tour = 走 tour/landmark 路径）。
## W17.2 文件

| 文件 | 说明 |
|---|---|
| **新** src/ui/stationArrivalCine.ts | 自包含 DOM/CSS/SVG 覆盖层（StationArrivalCine + buildStationArrivalInfo + railSvg），无新贴图/GLB |
| src/game/app.ts | W17：import；fields；frame() 飞行相机 + 到达中冻结 fixedTick；openMap() guard；gotoStationFromMap 调 playStationArrival；新 playStationArrival / requestStationArrivalSkip / stationArrivalDebug / ensureStationArrivalCine / stationArrivalSleep；API stationArrival()、stationArrivalSkip()、enterStationCine(id) |
| **新** tests/pano-w17-station-arrival-e2e.mjs | 44 checks：全流程（veil→reveal→out→walk）、站名/章节/海拔线、flight 采样、第三人称落点/朝向/0 坠落、步行、空格跳过、点击跳过、岱庙落点正阳门外 48 m |
| tests/pano-map-entry-e2e.mjs | W17 后到达态 = walk + cameraMode third（原 guided/arrival）；landing 判据不变（26 站仍逐一落前 15 m / 岱庙 spawn、朝向、grounded、0 坠） |
| tests/pano-single-route-e2e.mjs | 地图点站后的断言改用 stationArrival + walk/third |
| docs/plans/PANORAMA-W17-ENTRY-CINE.md | 本文件 |
| evidence/pano-w17/ | e2e json、shots、logs、manifest |

**未变**：tourEnterStation / window.__openworld.enterStation / tour.snapshot() guided/arrival 语义（panorama-e2e、pano-site25-enter-e2e、pano-config-ui-e2e 等大量 API 测试仍用）；tourOverlay 的 26 站概览「进入」按钮仍走 guided（保持 P1 导览语义）；world/collision/entryVista/route-line 均未改。

## W17.3 关键实现点

- 入口：gotoStationFromMap() 里 visitable 分支改 landed = await this.playStationArrival(stationId); mode = landed ? 'tour' : 'walk'（原：await tourEnterStation + landInFrontOfStation）。若 landed=false 仍走原 walk 兜底（landingOffsets）。
- playStationArrival：cine.show(info) → sleep(240ms, 可跳过提前结束) → tourEnterStation（loadAttraction）→ 记 fromPose = tour.pose()（arrival view）→ landInFrontOfStation → tourLeave(false) → setCameraMode('third') → updateCameraFromState(0) → toPose=captureWalkCameraPose() → cine.reveal() + stationArrivalFlight={from,to,startedAt,ms:1500} → sleep(1560) → flight=null → updateCameraFromState → cine.finish（out 330ms）→ toast。
- frame()：if (this.stationArrivalFlight) 先用 easeInOutCubic 对 position/target/fov 插值写 camera（在 photo/tour/entryVista 之前）；if (!this.simulating && this.stationArrivalPhase === 'idle') 才跑 fixedTick（到达期间冻结玩家物理）。
- openMap()：stationArrivalPhase !== 'idle' 时返回 false（到达中不叠开地图）。
- 跳过：StationArrivalCine 在 window keydown capture 拦 Space/Enter/Escape（preventDefault+stopImmediatePropagation），root pointerdown capture 拦点击 → onSkip → app requestStationArrivalSkip() 设 skipped + cine.skip()（class is-skipped → 过渡 .01s）。stationArrivalSleep 每 24ms 轮询 skipped。
- 第三人称：setCameraMode('third') 会同步 settings.viewMode（与原 V 键同路径；用户可按 V 切回第一人称）。
- 不闪烁：veil 阶段墨幕 opacity 1 盖住 teleport；reveal 才淡出墨幕显示 3D 飞行；out 阶段 scrim 淡出。
## W17.4 e2e / 验证（隔离 e2e build · .tmp/pano-w17/e2e-dist · preview 4207 · app 7fa4cf3d · world 0fec749e）

| 项 | 结果 |
|---|---|
| npx tsc --noEmit | exit 0 |
| **tests/pano-w17-station-arrival-e2e.mjs** | **44/44 PASS**（evidence/pano-w17/station-arrival-e2e.json） |
| tests/pano-map-entry-e2e.mjs（W17 更新后，26 站全量） | **221/221 PASS**（evidence/pano-w17/map-entry-e2e-w17.json） |
| tests/pano-single-route-e2e.mjs（W17 更新后） | **25/25 PASS**（evidence/pano-w17/single-route-e2e-w17.json） |
| tests/entry-vista-e2e.mjs（W15-fix 新增 save.*） | **77/77 PASS**（evidence/pano-entry-vista/entry-vista-e2e.json） |
| tests/d-mainline-e2e.mjs（W15-fix reload 回归） | **450/450 PASS**（evidence/pano-entry-vista/w15/d-mainline-e2e-w15.json） |

关键 W17 断言（完整见 station-arrival-e2e.json）：
- 相位：veil → reveal → (out) → idle；flightActive 采到 true；reveal 时 .sac-rail-svg svg .sac-rail-prog 存在；站名 南天门、章节「第三章 · 云梯天险」、quotes；层隐藏 / body class 复原 / HUD 恢复 / tour-bar 隐藏。
- 落点：nantianmen s 8508.64（target 8508.39 = 站锚 8523.39−15）、dx=dz=0、facingErr 0.000、grounded、fall 0、cameraMode third、tour walk、stationId null、screen playing。
- 时长：完整 3033 ms；Space 跳过（240 ms 处）skipped=true/skipCount=1、仍落 bixiaci 且 0 坠、更快；点击跳过 tianjie（skipCount=2）；岱庙 map click → s=0 正阳门外 spawn (30.32, 240) dx=dz=0。
- simulate(1, {lookAhead:1.5})：moved 1.7 m、stuck=false、grounded；4 次到达 fallRespawns 全 0；console/page/api errors 全 0。
- 截图：evidence/pano-w17/shots/01-arrival-veil.png、02-arrival-reveal.png、03-arrived-nantianmen-third-person.png、04-walked-after-arrival.png、05-arrived-daimiao-gate-front.png。
- map-entry 26 站：落点仍在站锚前 15 m（岱庙 = 正阳门外 spawn）、朝向误差 ≤0.12 rad、grounded、0 坠落；到达态 = walk / cameraMode third；之后 simulate 1 s 仍 ≥0.5 m（unstick）。

复现：
    cd openworld
    npx vite build --mode e2e --outDir .tmp/pano-w17/e2e-dist --emptyOutDir
    npx vite preview --host 127.0.0.1 --port 4207 --strictPort --outDir .tmp/pano-w17/e2e-dist --bypass-lock
    $env:OPENWORLD_URL='http://127.0.0.1:4207'; node tests/pano-w17-station-arrival-e2e.mjs
（若 build 报 pwa-chapters stale：node scripts/pwa-chapters.mjs 后重试。）

## W17.5 备注 / 限制

- 只有「地图点站 / enterStationCine」走新 cinematic；enterStation API 与 tour-overview 的「进入」保持原 guided 语义（避免破坏 P1 大量 API e2e）。tour-overview 的 26 站向导仍是原样，不在本次范围。
- 到达后 cameraMode 被设为 third（与 V 键同路径，会写 settings.viewMode）——「落到第三人称人物」的要求；用户可按 V 切回。
- 到达中 fixedTick 冻结（约 1.5 s 飞行 + 0.3 s veil），到达完成后即恢复；0 坠落依赖原 W1/W2 landing 代码（未改）。
- 跳过在 landmark 下载中（tourEnterStation await）不能中断下载，只能省掉后续动画时间；正常已预热时约 0.7–1.1 s 完成。
- 同时段 W15-fix（用户反馈）：mainline entry-vista 载入不再用存档 s 覆盖正阳门外 spawn（进度照旧恢复），否则点「启程 · 走进正阳门」会落回岱庙内的存档点；见 PANORAMA-ENTRY-VISTA.md W15.7。
- 验证时 world 由其他 agent 频繁改动（e18aeadf → 0fec749e → 7e4c5242）；本清单固定为验证 build 快照 world 0fec749e。最终 app/world 由 gate-rebind 重跑。
