# 全景游泰山 · 第七轮精修 W1/W2/W3/W6 — 地图直达 / 全路线防坠 / 出口衔接 / 单一登山路线

> 2026-12-20 · owner pano-travel-guard（task-112）· app.ts 统一写窗口
> 基线：app E45D5522… · world.v2 a55922c3543c803e · world.v3 6d441c69… · full sMax 9887.018595794769 · unit 967（965 pass/2 skipped）
> 本文件记录改动、验收 e2e 数字、证据文件与遗留（W3 连续门内动线）。

## 0. 结论一览

| 项 | 结果 | 证据 |
|---|---|---|
| W1 地图 26 站点击直达 | **PASS 194/194** · 26/26 真实 UI 点击（含标题屏点站、键盘 Enter、SVG 节点各 1）→ 关图 → guided/arrival → 退出 → 1 s 可走 1.41–2.15 m · 0 fall | evidence/pano-polish-travel/pano-map-entry-e2e.json |
| W2 全路线防坠 | **PASS 53/53** · 36 外推点被挡（max 1.96 m）· 4 个 run 档 2.41 m · 0 fall · 0 recovery · 0 回 spawn · 岱庙/街宽地仍可走 4.27 m · 5623 凸起正常走不挡 | evidence/pano-polish-travel/pano-guard-e2e.json |
| W3 岱庙出口→s330+ | **出口 connector PASS 13/13**：s279.76→340.74 共 1674 tick **100% grounded**、0 ungrounded、0 fall、无 stuck、进入 full-001；反向 331.75→283.17 全 grounded（1313/1313） | evidence/pano-polish-travel/pano-exit-connect-e2e.json |
| W3 门内→出口 连续全程 | **PASS（task-117 续）**：新走通的庭院 waypoint route → spawn→s330 **16770 tick 全 grounded、0 fall/stuck**（见 PANORAMA-POLISH-W3.md） | evidence/pano-polish-travel/pano-gate-exit-connect-e2e.json |
| W6 单一登山路线 | **PASS 25/25** · 默认裸 URL = full+mainline+entry vista；zone-switch hidden（无可见 street/stairs 链接/验证文案）；?zone=street / ?zone=stairs / ?panorama=1 深链仍可进 | evidence/pano-polish-travel/pano-single-route-e2e.json |
| W4 街景 app 接线 | 已合入 6 处；pano-street-city 真机 e2e **78/78 PASS** | evidence/pano-polish-street/ |
| 回归 | npm run typecheck PASS · npm run test:unit **991 tests · 989 pass · 0 fail · 2 skipped**（+10 travelGuard 单测；pano-loco-smooth 的 W5 改动也在同一次 run 内） | — |

## 1. W1 — 地图即游览入口（26/26 点击直达）

### 改动
- **src/ui/mapPanel.ts**：MapPanelCallbacks 新增 onSelectStation(id)。26 个名单 li 变 role=button / tabindex=0 / aria-label + 可点；26 个 SVG .map-node 加 data-map-station / role=button；根节点事件委托点击 + keydown(Enter/Space)；键盘激活后 event.cancelBubble=true（避免 DesktopInput 把 Enter 当 G 交互）。行 CSS hover/focus/「前往 →」，新增 #map-select-hint。SVG 仍保留原 title 文案（旧单测断言不变）。
- **src/game/app.ts**：新增 gotoStationFromMap(stationId)：
  closeMap →（title/paused 时 startForTest 进 playing）→ entryVista 关闭 → tourEnterStation（复用 guided arrival：载入 LOD0/碰撞 + 落 stationAnchor + tour overlay）→ 关图 → 记录 mapTravel 结果；
  若 tour 不存在（内部 QA deep link）或落点未 grounded，走 teleportAtS(landingS) + landingOffsets() 兜底（walk 模式，toast「已到…」）。
  映射：**地图 s 轴 = 站点名义弧长**（world.v3 attraction.s），不再使用过期 sNearestCurrent。
- **src/ui/mapData.ts**：MAP_STATIONS[].s ← route-stations.s（= world.v3 attraction.s；修 7 站错位：经石峪 3678.9→3738.66、朝阳洞 7307→7276.04、南天门 8505.8→8523.39、五岳独尊 9474.2→9529.60、玉皇顶 9521.7→9601.52、望人松 7190.5→7197.69、碧霞祠 9161.8→9168.18）；x/z ← world.v3 stationAnchor（当前锚点）。MAP_FULL_ROUTE_S_MAX 不变。
  同时修边界 epsilon：名义末站 s=9887.018596 比 sMax 9887.0185958 大 2e-7 → inZone / mapSubPathD / mapPointAtS 用 1e-6 容差，26 站仍全部 in-zone，路径仍 27 点。
  新增 **MAP_STATION_LANDING_DS**：chaoyangdong=-0.5、duisongshan=-0.5（见下）。
- **entry-vista 数据**：world-src/panorama/entry-vista.json 的 26 站 s 同步新名义 s；scripts/build-entry-vista.mjs 改读 st.s；tests/unit/entryVista.test.mjs、cMapKeybinds.test.mjs 改按名义 s + stationAnchor 校验。
- **安全落点预检（真实 Havok）**：26 站 teleportAtS(attr.s) 全部 grounded / 0 fall（baseline-station-landings.json）。其中 2 站锚点会被碰撞推离：chaoyangdong 0.88 m、duisongshan 0.83 m → 统一 s−0.5 后落点回归锚点（horiz 0 / 0.10），s 差 0.5 ≤1.2；其余 24 站平地，零位移。app 在 landingDs 站 tourEnterStation 后 ensureCoverage + teleportAtS(landingS) 重试至 grounded。
- 结果：26/26 · |s−station.s| ≤ 1.2（max 0.68）· |x−anchor.x|<0.7、|z−anchor.z|<0.7（max horiz 0.69 @ wudafusong）· grounded · fallRespawns 0 · screen playing · tour guided/arrival。
- 点站后：tour.exit → simulate 1 s（末站 riguanfeng 反向 direction −1，stopAt=s−1.2）→ moved 1.41–2.15 m，fallΔ0，grounded，screen playing；能再次打开地图并继续下一站。
- 真实点击分布：title-row-click 1（daimiao，验证标题屏点站会进 playing）、keyboard-enter 1（daizongfang，Tab 可达 + Enter）、svg-node-click 1（guandimiao）、row-click 23。地图 26 行 role=button/tabindex=0/aria-label，26 SVG role=button。

## 2. W2 — 全路线路边防坠（不 fall 回起点）

### 新模块 src/game/travelGuard.ts（纯、无引擎；单测 tests/unit/travelGuard.test.mjs 10/10）
- edgeProbeAhead(feet, yaw, intent) → 沿意图移动方向（与 playerController 同 yaw 约定）在 0.46 m 前、feet.y+0.45→feet.y−1.65 的竖直向下射线。
- edgeProbeAllowsGround(hit, hitY, feetY)：命中且 hitY ≥ feetY−0.9 才算前方可走；空/悬崖=不可走。
- TravelGuard：last-safe 状态机。grounded 样本刷新 safe；空中样本仅在真实下坠时请求恢复：y<lowestAllowedY / 较 safe 下落 ≥0.95 m / 空中 ≥0.5 s 且 vy<−1 且已低于 safe ≥0.3 m。正常路面凸起（B1 trace 最大 0.70 m / 23 tick≈0.383 s）不触发。
- 恢复 = 回到 last-safe（不增 fallRespawns、不调用 resetPlayer、不回 spawn）；失败才走旧 reset 兜底（保留下限检测，未调低 lowestAllowedY）。
- 计数/调试：edgeStops（连续 block 视作一次停）、edgeBlockedTicks、recoveries、lastReason、safe。API：window.__openworld.travelGuard()。

### app.ts 接入（fixedTick，仅 full 路线；?guard=0 可关；street/stairs 回归区不动）
1. 步前：若本 tick 开始前 grounded 且意图非零 → 上述 Havok 射线（physics.raycast, membership 0x800 probe / collideWith 0x000f / shouldHitTriggers:false）；不通过 → intent 置零（前/侧/跳）+ noteEdgeBlocked → 胶囊在边缘前停住（仍有 ground deceleration 的 0.0x m 滑行，无 fall）。
2. 步后：TravelGuard.observe；若请求恢复 → noteRecovery + restoreToGuardSafe(safe)：player.teleport(last-safe) + 重算 lastS/lateral + snapshot/camera/avatar/npc 同步；不增 fallRespawns、不回 spawn。
3. teleportAtS / teleportAtPoint / resetPlayer / simulate 结束：resetSafe + recordSafe（避免旧 safe 污染）；simulate 本体仍走原 autopilot（不进 fixedTick 的 guard），所以 B1 走测不受影响。
4. 新增 travelGuard debug API；OpenWorldApi 类型补齐。

### e2e 数字（tests/pano-guard-e2e.mjs，默认 full+mainline）
- 36 个外推点（18 s × 左右；s=870,1270,2070,…,9670，远离 292–650 宽街段）：brisk 2.2 m/s 推 2 s（120 tick）→ 位移 1.95–1.96 m 停住，edgeStops=1，blocks 65–66，grounded=true，fallΔ=0，rec=0，距 spawn 最近 1035.9 m（没有回起点）。
- 4 个 run 档（5.0 m/s）外推：2.41 m 停住，0 fall / 0 recovery / edgeStops 1。
- 自由对照：岱庙 s=50 左右各推 2 s → 4.27 / 3.85 m；W4 街段 s=400 左右 → 4.27 / 4.27 m，edgeStops=0、fall=0（不夹 lateral，宽地照走）。
- 正常凸起：fixedTick 手动 autopilot 5610→5650（跨 5623 的 0.70 m bump）→ 1415 tick，endS 5650，fall 0、edgeStops 0、recoveries 0、grounded。
- 全程 recoveries 0（proactive ray 已拦住，fallback 仅作保险）；no api errors / no page/console errors。
- 说明：guard 开启时 s=300 已属 W4 宽街地（±7.25 m ground），会继续走到更外缘；选点避开街段，故 36 点数字不被街景影响。scan 清单（cityStreet=0）见 guard-scan-cityoff.json。

## 3. W3 — 岱庙出口→s330+ 衔接

- **实测（本次）**：从院外出口最后一段 s=278.64 连续 simulate 40 s → stopAt 340 → **startS 279.76 → endS 340.74，1674 tick 全部 grounded（ungrounded 0）**，fall 0，stuck false，trace 进入 full-001 cell，max Δs/30tick=2.02 m（无 teleport 跳变）；反向 331.75→283.17 1313/1313 grounded。s=284.3 单点 grounded（y155.49）。截图 shots/05-exit-connector-arrived-s330.png、06-exit-connector-s284.png。
- 证据：evidence/pano-polish-travel/pano-exit-connect-e2e.json（13/13）与 baseline-connector*.json。
- **未完成：正阳门外→门洞→院内→出口→s330 的一条连续 run**。现有数据下，autopilot / 手动 waypoint 在院内都卡在：
  - s=142.38（screen point x−14.30,y154.08,z−115.89；前方墙在 z≈−116.39，法线 z+0.99，0.5 m 处命中；guide y 自 154.51→155.02 上升，但碰撞是 ~1.2 m 直壁 → 后寝宫抬高地坪边）。从 25 / 60 / 100 / 135 起 simulate 均卡 142.38。
  - 从 145 起卡 145.44；从 150 起卡 157.90 → 院内 guide 与结构碰撞有多处不一致，不是单点。
  - 尝试：东/西侧局部绕行 waypoint（4 组）均被同一墙挡住；0.5 m raycast 网格 BFS 曾找到候选绕路，但真实胶囊在 (12.6,−123) 处再卡（网格 clearance 0.62 m 的近似不足），未作为验收。
  - 结论：这是 **world/full-profile guide 与 daimiao collision 的数据错位（P2 detour 后的碰撞残留）**，不是 app 走测逻辑；要修需改 full-profile / detour anchors 或 daimiao collision（加台阶 ramp），并重烘 world/重冻 B1 证据链——超出本 task-112 的 app 写窗口（lead 指定不 gate 重绑）。建议 follow-up：先对齐 s≈142–160 的 guide 行与结构 floor，再 + 薄 ramp 碰撞（后寝宫台缘）；修后把 pano-exit-connect-e2e 扩成院外 spawn→gate→院内→出口→s330 一条 run（backlog §2.3 验收原文）。
  - 已单独保留：entry-vista-e2e 覆盖 spawn→正阳门→院内；本任务的 connector e2e 覆盖 出口→s330→full-001。证据：w3-courtyard-route-blocker.json、courtyard-grid-path-05.json。

## 4. W6 — 单一登山路线

- **app.ts 默认**：无 zone 参数 → requestedZone=full；mainlineRequested=true（除非 ?panorama=1）；siteRuntimeRequested=true → mainline 内容 + tour + entry vista 建立镜头。?zone=full 裸（无 mainline）仍是内部 QA probe；?zone=full&mainline=1 / ?panorama=1 / ?zone=street / ?zone=stairs 行为保持。
- **隐藏旧入口**：main.ts .zone-switch 加 hidden；styles.css .zone-switch[hidden]{display:none!important}（d-mainline-e2e 仍能通过 DOM getElementById 找到 zone-link-mainline 并断言 active）。默认 UI 无可见的 zone=street/stairs 链接。
- **文案清理**：index.html title → 数游泰山 · 泰山御道全景游；main.ts 的 WEB-FIRST P0/验证区/独立验证场景/红门街 244.9 m/P0 · 可走性验证 等改为主路线文案；app.ts applyZoneCopy 的 QA 探针/验证段/验证场字样改掉；mainline chip/lead 加上「岱庙 → 日观峰」（仍保留 设计级 / 26 站 / 48 m / 正阳门，d-mainline 与 entry-vista e2e 的旧断言不破）。
- **e2e**（tests/pano-single-route-e2e.mjs 25/25）：默认裸 URL（只带 cache-bust 参数）→ zone full、gameplay.mode dmain、entryVista enabled、hud-eyebrow 含 D MAINLINE；.zone-switch hidden+display none；无可见 zone=street/stairs 链接；body.innerText 无 验证区/试玩/独立验证场景/WEB-FIRST P0/P0 · 可走性验证/QA 探针；开始行走→establishing（entry vista 默认）→关闭→playing；地图仍 full/26 站、无路线选择器；地图点 daizongfang 后仍 full 且 guided arrival；深链 ?zone=street / ?zone=stairs / ?panorama=1 均能 boot 且 zone-switch 仍隐藏。截图 shots/01..04。
- 测试兼容：原先默认 URL 当作 street 的 tests/avatar-app-e2e.mjs（2 处 goto）、tests/debug-launch.mjs、probe-hairpin.mjs、probe-stuck.mjs 已显式补 ?zone=street（内部回归用）。
- 说明：未改 README 的 P0→P1 历史正文；只在「快速开始」加了唯一默认入口与内部深链说明，并在自动验收加了一行 pano e2e 命令。

## 5. 改动的文件（sha256 前 16；2026-12-20 收尾值）

| 文件 | sha256_16 | bytes |
|---|---|---|
| src/game/app.ts | f2463e92a92d0edb | 224505 |
| src/game/travelGuard.ts（新） | 277ffb3907103599 | 8701 |
| src/ui/mapPanel.ts | 75c3370da8e8da94 | 28341 |
| src/ui/mapData.ts | 9914136daff88f48 | 5667 |
| src/main.ts | 04575461dd42023c | 5191 |
| src/styles.css | 2c3e188ee254626b | 8999 |
| index.html | b3695af08733ff0b | 697 |
| scripts/build-entry-vista.mjs | 6b4df648c84cae14 | 9892 |
| tests/unit/travelGuard.test.mjs（新） | ce1890c161b8a60a | 6833 |
| tests/pano-map-entry-e2e.mjs（新） | 9bfcc1c088e953a9 | 12996 |
| tests/pano-guard-e2e.mjs（新） | 08d17cd9746b8b54 | 10317 |
| tests/pano-exit-connect-e2e.mjs（新） | 33e2cd9bc96046c8 | 7981 |
| tests/pano-single-route-e2e.mjs（新） | b51e89fc0aafe72d | 12654 |

另：world-src/panorama/entry-vista.json（26 站 s 对齐）、tests/unit/cMapKeybinds.test.mjs、tests/unit/entryVista.test.mjs、tests/avatar-app-e2e.mjs 等 URL、package.json（pano:* 脚本 + travelGuard 进 test:unit）、README.md。W4 app 接线（cityStreet import/field/init/frame/API/dispose）+ pano-street-city 的新文件不在此表（其 e2e 78/78）。

## 6. 复跑

    cd openworld
    npm run typecheck
    npm run pano:travel:unit             # 10/10
    node tests/pano-map-entry-e2e.mjs    # 194/194 (约 3 分钟)
    node tests/pano-guard-e2e.mjs        # 53/53
    node tests/pano-exit-connect-e2e.mjs # 13/13
    node tests/pano-single-route-e2e.mjs # 25/25
    npm run test:unit                    # 991 tests: 989 pass / 0 fail / 2 skipped

默认 dev server：http://127.0.0.1:4180（现有 4180 进程，Vite HMR 已加载新 app）。

## 7. 遗留 / 不可宣称

1. **W3 连续「正阳门外→院内→出口→s330」未完成**（§3）；已证明的两段：entry-vista（spawn→院内）与 exit-connect（出口→s330→full-001）。这是 pre-existing 的 guide↔daimiao-collision 错位，修它需改 world 数据并重冻 B1，不属于 app 精修窗口。
2. **gate 未重绑**：本任务未跑/未改任何 B1/B6/C/D/E/F gate 报告（app.ts sha 已变，旧 gate 绑定过期；按计划交 pano-gate-rebind 统一重冻）。因此本文件不作 gate PASS 宣称。
3. W2 的 fallback recovery 在 36 点 + 4 run 点均为 0 次（proactive ray 已拦下）；fallback 只由单测覆盖（drop/air/below-min 三类 + 正常 bump 不触发）。
4. W4 街景的植被/数据重烘与 44/44 landscape e2e 由 pano-street-city 负责；W5 由 pano-loco-smooth 负责（本轮 unit 991 含其改动）。
5. 地图数据更新会让旧地图快照数字（如 sNearestCurrent 旧值）失效；按本文件 MAP_STATIONS 名义 s 为准。

---

## 8. task-118 — 用户截图反馈紧急修复（2026-12-20 20:1x–20:25）

用户截图：里程 s=739.6、横向 −3.59、全景 P1、疾跑（B5 sprint 6.00）——「人物卡住，上下自主跳动」；并反馈：「地图直达后，应该到景点门口前面，后一段距离，这样可以看到景点，不是直接到景点里面还穿模了。」

### 根因 / 修复 A — s=739.6 边缘跳动（W2 guard 刹车 bug）
- 该点 live：daizongfang 台地（landmark-ground-terrace）北缘 z≈−664；lateral −3.59 已在 route ground ±2.3 之外。朝前 0.46 m 处 ground ray 无 hit（真实露台边缘）。
- 旧 W2 guard 只把 intent 置零，没清水平速度 → sprint 6 m/s 的减速滑行约 0.75 m 冲出露台 → 下坠 → last-safe 回退 → 再冲 → 循环 = 上下跳动（probe 实测 rec 3、y 166.94→166.02 循环）。
- 修：PlayerController.haltHorizontal()（vx=0,vz=0,actualSpeed=0,controller.setVelocity(ZERO)，不动位置/高度）；app.fixedTick 在 guard edge-block 时调用。
- 实测 sprint 300 tick：moved 0.05 m、edgeStops 1–2、rec 0、fall 0、grounded true、y 166.82–166.94（maxJump 0.037，仅落点 settling）→ 不再跳动。
- 回归：tests/pano-guard-e2e.mjs 新增 guard.bobby739.sprintEdgeStopsWithoutBobbing；截图 shots/12-guard-sprint-edge-stop-s739.png；用户原图 evidence/pano-polish-travel/user-report-739-bobbing.jpg。

### 修复 B — 地图直达落点改为「景点前 15 m」
- mapData 新常量 MAP_STATION_APPROACH_M = 15（旧 MAP_STATION_LANDING_DS 保留但 app 不再使用）。
- app.gotoStationFromMap：tourEnterStation 后 landInFrontOfStation()：s = station.s − 15（clamp），落 guide 中线上，yaw = atan2(anchor.x−x, anchor.z−z) 直指站锚点（景点在前方）；daimiao 特殊 → 正阳门外 entry-vista spawn（48 m 外，面向正阳门）；仍进入 guided arrival。
- 实测 26/26：非 daimiao faceS 14.1–14.9 m（guide.nearest 0.5m 量化差）、dx/dz=0（对 guide 靶点）、anchorDist 13.3–14.5 m；facingErr 0.000 rad；26/26 grounded、0 fall、guided/arrival；退出后 1 s simulate 1.74–2.15 m。daimiao：spawn (30.32,240)、s=0、yaw=spawn yaw。
- W1 e2e 断言更新：landedInFrontOfStation + facingAttraction → 221/221 PASS。
- 截图：12-landing-in-front-daizongfang.png（s679.6 面向岱宗坊）、13-landing-in-front-daimiao-spawn.png、03-arrived-jingshiyu.png（更新）。

### 本轮变更（最终哈希）
- src/game/app.ts sha256 6c412f0334eed053177cb3e98056d199f2913baa9497735607254bb6f3aa56c1 (225851 B)
- src/game/playerController.ts sha256 ccdf6b1712de6fd5a74a0dae3f84e2357c70c0516f2dfe336935fa98fae75a31 (23119 B)
- src/ui/mapData.ts sha256 ca3b3a19e7c95ae9910ea614ed99251ce6b5e524de3ac54902662ec3321ca71c (6012 B)
- tests/pano-map-entry-e2e.mjs 262d4176… · tests/pano-guard-e2e.mjs 123e4760…
- world / guide / collision / gate 数据未改。app.ts sha 已变 → 需 gate-rebind 最终重绑。

### 最终 hash 上的复跑（20:22–20:25）
- pano-map-entry-e2e **221/221** · pano-guard-e2e **54/54** · pano-single-route-e2e **25/25** · pano-gate-exit-connect-e2e **19/19** · pano-exit-connect-e2e **13/13** · pano-street-city-e2e **78/78** · polish-loco-smooth-e2e **21/21** · npm run test:unit **991 (989 pass / 2 skipped / 0 fail)** · npm run typecheck PASS.
- 说明：pano-map-entry 自 194 条增至 221 条（新增 landedInFront / facingAttraction）；pano-guard 自 53 增至 54（新增 bobby739 回归）。