# 全景游泰山 · 第七轮精修 W7 — 缺口复审与优先级 BACKLOG

> 2026-12-20 · owner `pano-gap-auditor`（task-115）· **只读审计 + 新建本文件**（未改代码 / gate / world / evidence）
>
> 审计基线快照：app.ts `e45d5522167e…`（211,493 B）· world.v2 contentHash `a55922c3543c803e` · world.v3 `6d441c69…`（969,535 B，26 attractions）· sMax 9887.0186 m · unit 967（965 pass / 2 skipped）· panorama-e2e 522/522 · `npm run check` exit 0（`.tmp/pano-gate-rebind2/final-verification.json`，2026-12-20T10:35:03Z；各 gate report 生成于 10:34:36–10:34:52Z）。
>
> 时序：W1–W6 正由 `pano-travel-guard`（task-112）、`pano-street-city`（task-113）、`pano-loco-smooth`（task-114）在基线之上实现；**本文不把 in-flight 工作算成已交付**。本页只描述基线缺口与可执行验收口径。W7 = 本页。
>
> 方法：对照 `docs/development-plan.md`、`docs/gates/*`、`docs/plans/PANORAMA-MASTERPLAN.md` 与全部 `PANORAMA-*.md`，并静态读 `src/` / `tests/` / `world-src/` / `public/data/world.v3.json` / `evidence/*gate-report.json`。本文未运行会改文件的测试或 gate；数字全部可在文末“证据索引”回查。

---

## 0. 一页结论（TL;DR）

1. **“A–F 已通过”只成立在 waiver-aware 口径；literal 没通过。** A、B1 是真 PASS；B6 33 项 = 24 PASS / **5 waived NOT_DONE** / 4 ADVISORY（literalVerdict NOT_PASS）；C 5/10 PASS（5 waived）；D 5/8（3 waived）；E 1/4（3 waived）；F 2/6（4 waived）。**C/D/E/F 共 15 条 literal NOT_DONE + B6 5 条 waived 仍是 carry-forward debt**。不得对外写「阶段 E/F 完成」「无 P0/P1」「60 fps 达标」「24 套造型完成」。
2. **全景“26/26 ready”是结构 ready，不是质量/发布 ready。** 26/26 有 lod0/lod1/hlod + collision + 2 views；P0 contract gate 33/33 PASS。但 inventory 质量 state 仍 **12 ready / 12 fix / 2 rebuild**（kuaihuosanli、tianjie）；**4 站 texture 超 2048 预算**（daimiao 4096、jingshiyu 4096、tangmoya 2552、wuyueduzun 2304）；26/26 license 仅 `claimed-not-legally-reviewed`；**HLOD 已生成但 landmarkRuntime 不加载**；16.04 MB / 3002 个 landmark collision proxies 在 boot 全量加载；world.v2 80/80 cells 的 gameplay / audio / hlod 层仍为 null。
3. **用户 7 点在基线上都是真缺口**（W1–W6 in-flight）：W1 地图 26 站列表不可点（`mapPanel.ts` 只有 onOpen/onClose）；W2 仅 4 站有边界墙 e2e，越界依然 `fallRespawns++ → resetPlayer()` 回 spawn；W3 出口 connector 已补，但纯向北仍滑出 45° ramp，且没有「门外→门洞→院→出口→s330→full-001」连续走测；W4 s 0→694 岱庙→岱宗坊没有城市街区；W5 support 单 tick 抖动即 grounded=false，动画随之 jump/fall；W6 默认仍是 street，`main.ts` 仍暴露「验证区 / 红门街 / 十八盘」入口。
4. **建议顺序**：W1–W6 落盘 → **P0 全链重冻**（gate 当前绑旧 app；E/F scope 文案已落后于 audio/avatar/HLOD/scenery 等实际）→ 低成本 P1 快赢（a11y、成就/明信片、许可隐私文档、RC 文档+PWA 回滚、本地性能内存基线、portal/bridge 数据、texture 预算）→ 内容密度 / 支线 / 内景 / NPC 接线 → 只有外部资源能关的 P2。
5. **不可宣称**：字面 A–F 全过；26 站 release-ready；每 100 m ≥3 可感知点；目标中端机 60 fps/p95；无 P0/P1；文化/法务已审；全设备矩阵；24 套 NPC 造型完成。

---

## 1. 口径、优先级、基线数字

### 1.1 优先级定义

| 级别 | 含义 | 何时做 |
|---|---|---|
| **P0** | 卡住「用户 7 点」的体验 / 本轮收口；不做就不能算本轮交付 | 现在（in flight）→ 本轮末 |
| **P1** | 无外部阻塞、1–2 轮可做出证据，且直接提升「可游 / 可信 / 可验收」 | W1–W6 之后 |
| **P2** | 需外部资源（真人试玩、目标中端机、法务/文化顾问、真机矩阵）；本机不能闭环 | 排期 / 对外验收前 |
| **P3** | 可选 / 后置 / 明确 out-of-scope | backlog 末尾 |

判定用语：**PASS** = 有可复算证据；**NOT_DONE** = 未做/无证据；**waived** = owner scope waiver 把 literal NOT_DONE 从 active blocker 里排除，**不改 status / 数字 / 缺口**。本文件所有「完成」都以「有 evidence + 可复跑命令」为准，不以口头为准。

### 1.2 基线数字（审计时点）

| 项 | 值 | 出处 |
|---|---|---|
| app.ts | sha256 `e45d5522167ed086…` · 211,493 B | final-verification / E-status 快照 |
| world.v2 | contentHash `a55922c3543c803e` · sha256 `34a43a5c…` · 460,312 B · 3 routes / 80 cells | `evidence/d-gate-report.json` |
| full-profile | sMax 9887.018595794769（sourceSMax 10412.2）· 13,042 rows | 同上 |
| world.v3 | sha256 `6d441c69…` · 969,535 B · attractionsHash `b9fc4d365131d854` · 26 attractions | `evidence/p0-panorama-contract/panorama-gate-report.json` |
| P0 contract gate | **pass 33/33**，0 errors，1 warning（license claimed-not-reviewed） | 同上，2026-12-20T10:09:27Z |
| gates | B1 29/29 PASS · B6 24P/5 waived/4 adv（literal NOT_PASS）· C 5P/5 waived · D 5P/3 waived · E 1P/3 waived · F 2P/4 waived | `evidence/*-gate-report.json` |
| tests | unit 967（965 pass / 2 skipped）· c-slice 309 · d-mainline 450 · e-npc 72 · e-save 32 · f-save-ui 89 · pwa 42 · b3 26 · b4 30 · panorama 522 · audio 44 · autoguide 39 · avatar 112/69 · entry 55 · config 53 | `final-verification.json` |
| attractions | 26/26 lod0+lod1+hlod+collision · 52 views · lod0 1,963,697 tris / 263.6 MB · lod1 12.86 MB · hlod 5.38 MB · collision 16.04 MB / 3002 proxies | world.v3 + panorama-e2e `boot.collisionLoaded` |
| inventory | state: ready 12 / fix 12 / rebuild 2；budget violations 4（texture > 2048）；license 26/26 claimed-not-legally-reviewed | `world-src/panorama/landmark-inventory.json` / world.v3.attractions[].budget |
| 默认入口 | 默认 `zone=street`；`main.ts:26` 有「验证区」zone-switch；tour 总览 26 按钮（O）只在 panel 端“总览”入口可见 | `src/game/app.ts:793`、`src/main.ts:16,26` |

---

## 2. 用户 7 点 → 基线缺口 → 验收口径（P0，本轮）

### 2.0 映射总表

| 用户点 | 用户要的结果 | 基线事实（19:11 前） | 本轮 owner | backlog |
|---|---|---|---|---|
| W1 地图点击直达 | M 地图 26 景点/名单可点 → 安全落点 → 关闭地图、定位 → tour 或可步行 | M 地图列表只读；O 总览 26 按钮虽在，e2e 只点过 daimiao（其余 25 站走 API）；无「地图点击 → 落点 → 可走」e2e | pano-travel-guard / task-112 | `P0-W1` |
| W2 全路线路边防坠 | 沿 full 路线与各场院外缘自动停住，不 fall 回起点；保留岱庙院内自由走 | 只有 4 站 wallStopsAtBoundary e2e；25 站只测 leaveRouteLandsOnTerrace；越界 → `app.ts:2809–2813` fallRespawns++ & resetPlayer() 回 spawn | pano-travel-guard | `P0-W2` |
| W3 岱庙出口衔接 | 正阳门外→庙内→出口→登山路→full-001 一路 grounded | connector ramp 已补；followGuide 到 s330 ✓；纯向北从缺口滑落；无连续全程走测 | pano-travel-guard | `P0-W3` |
| W4 岱庙→岱宗坊街景 | 250–450 m 泰安城市/香客街 cluster，不再零散草坪树 | s 0→694.13 无城市街景；`world-src` 无 city data / script | pano-street-city / task-113 | `P0-W4` |
| W5 跑动小起伏不跳 | 轻微起伏不播 jump/fall；真跳正常 | support 单 tick 抖动 → grounded=false → airTime++ → jump/fall；无滞回 | pano-loco-smooth / task-114 | `P0-W5` |
| W6 单一登山路线 | 默认只有 full/mainline 一条路线；旧 street/stairs/试玩入口不外露（内部测试可保留） | 默认 `zone=street`；`main.ts:26` 暴露验证区两链接；mainline/pano 链接是追加出来的 | pano-travel-guard | `P0-W6` |
| W7 计划缺口复审 | 对照 development-plan + PANORAMA-MASTERPLAN 更新 backlog / 优先级，补可实施的 E/F | 本文件 | pano-gap-auditor | 本页 |

### 2.1 P0-W1 · 地图即游览入口（26/26 点击直达）

**基线缺口（证据）**
- `src/ui/mapPanel.ts:272–285`：`MapPanelCallbacks` 只有 `onOpen / onClose`；`:335–338` 的 click 只处理 `#map-close-btn`；`:321` 的 26 个 `<li data-station-id>` 只是展示行，无 click/keyboard。
- `src/ui/tourOverlay.ts:125` 有 26 个 `#tour-stations button[data-station-id]`（O 总览）。但 panorama-e2e 只点过 `daimiao`（`panorama-e2e.mjs:205,464`）；batch1/batch2 的 25 站用 `window.__openworld.enterStation(id)`（:490）走 API。没有“地图 → 点站 → 落点 → 能走”的 e2e。
- `tourEnterStation()`（`app.ts:4008`）会 `teleportAtS(attr.s)` 并进入 guided arrival；这是现成可复用的「安全落点」实现（e2e `teleportedToStation` 断言 |s−station.s|≤1.2、|x−anchor.x|<0.7、|z−anchor.z|<0.7；26/26 通过）。

**可实现方案**
1. `MapPanelCallbacks` 加 `onSelectStation(id: string)`；把 `#map-stations li` 改为可聚焦 `<button>`（或 `role="button" tabindex="0"` + Enter/Space）；SVG node 同步可点（`data-station-id` 已有）。点击后先关地图，再调用 app 的新 `gotoStationFromMap(id)`。
2. `gotoStationFromMap(id)`：有 `tour` 就 `await tourEnterStation(id)`（guided arrival，自动落 `stationAnchor`、LOD0、tour overlay），随后用户可以 `tour.exit()` 继续走。没有 `tour` 的路径则 `teleportAtS(attraction.s)` + 关闭地图 + 恢复 playing。不要新造第二套落点算法。
3. 安全落点预检（build/QA 脚本，一次 26 站）：`teleportAtS(a.s)` 后等 0.5–1 s，断言 `grounded===true`、`fallRespawns===0`、与 `stationAnchor` 水平差 <0.7 m；若某站失败，选 s±2 m 的最近可行点并把该 `landing.s` 写入 `mapData`/`attractions` 的只读字段（不改 s 轴）。「不在墙内」用真实 collision 验证，不靠坐标表。
4. 行为与可访问性：点站前地图暂停态保持；点站后 `state.screen` 应为 `playing` / tour guided（允许 tour 读屏）；键盘支持；点空处/关闭不误触；点击后地图不可残留遮挡。
5. 新增 `tests/pano-map-entry-e2e.mjs`（真 Chrome，`?zone=full&mainline=1&quality=standard`）：循环 26 站「真实点击地图行 → 等 guided/arrival settled → 地图已关 → 断言落点 → tour.exit → 按 W/simulate 1 s → 无 fall → 能再开地图」。一次键盘 Enter 选中也要有 case。
6. 至少 1 张「地图点站前 / 落点后」截图；至少 3 站抽检可走 >1 m。

**验收口径（全部满足才算 W1 关闭）**
- e2e **26/26**：点击 →（map hidden）、（state.screen playing 或 tour guided）、`|s−station.s|≤1.2`、`|x−anchor.x|<0.7`、`|z−anchor.z|<0.7`、`grounded`、`fallRespawns 0`、退出后 1 s 可移动 ≥0.5 m 且不 fall；0 console/page error；0 api error。
- 键盘可达 26/26（或至少键盘路径 1 站 + 26 行均可 Tab 聚焦）；ARIA 角色为 button。
- 26 站落点预检 report（`evidence/pano-map-entry.json`，含 appSha256 / worldV3 sha）；若改 app，需走 `P0-G1` 的 B1 ledger amend。
- 回归：`c:slice:e2e` 地图既有 21 条断言更新后仍 PASS（c-slice 的 map 断言依赖现有 `li` 行/文本结构，需按新交互改预期，不能只改 DOM 不补断言）；`panorama:e2e` 522/522 仍 PASS。
- **反面**：不得仅在 O 总览点 daimiao 就宣称 26/26；不得用 debug API 直接 `teleportAtS` 冒充 UI 点击；不得把地图点击算成“已到达”（要断言真实落点与可走）。

**规模 / 依赖**：M（1–2 天）；依赖 `tourEnterStation`（已有）、collision 加载（已有）。owner：pano-travel-guard / task-112。

### 2.2 P0-W2 · 全路线路边防坠（不 fall 回起点）

**基线缺口（证据）**
- 越界重生的唯一兜底：`app.ts:2809–2813` → `if (snap.y < this.zone.lowestAllowedY) { this.fallRespawns++; this.resetPlayer(false); return }`；`resetPlayer` 回 `zone.spawn` 或 entry vista spawn。即“离开可走面 → 回起点”。
- 边界墙 e2e 只有 4 站：`g.daizongfang`、`g.guandimiao`、`g.tianjie`、`g.riguanfeng` 的 `wallStopsAtBoundary / wallNoPassThrough`（`panorama-e2e.mjs` ~690–698）；25 站的 `leaveRouteLandsOnTerrace` 只证「跳下路线能落到 terrace」，**没有证**「在场院边缘继续往外走会被挡」。full 路线两侧（没有 station terrace 的路线段）无采样。
- 岱庙院内自由走已有几条约 OK 的 courtyard e2e，W2 必须不破坏它（`courtyard.leaveRouteNoDeath` 等）。

**可实现方案**
1. **覆盖率审计先行**：对 26 个 collision doc 列 boundary 代理；对 full-profile 每 100 m 采样看两侧哪些地方有 ground 边界、哪些无。生成 `evidence/w2-boundary-coverage.json`。
2. **双层防线**：
   - 显式护栏：为所有 `ground` / terrace 的不可走外缘补 `boundary` 代理（沿用 25 站已有 boundary 生成器；缺的补；路线两侧无 terrace 段加“边缘围栏”，注意留出正常可走的出入口）；不要挡主路。Daimiao 院子保持可自由走（已有 test）。
   - last-safe 夹停：在 `fixedTick` 维护 last-safe ring buffer（连续 grounded ≥N tick 的最后位置）；一旦 `snap.y < lowestAllowedY` 或 support 掉出 + 下落距离 > 阈值，就回到 last-safe（位移 ≤1.5 m，计 `softClamps`，**不增 `fallRespawns`、不 reset 到 spawn**）；只有夹停仍失败才走旧 reset 并计失败。
3. 采样：≥30 个外推点（建议：全路线 16 个 s×左右侧=16、8 个 station 场院边缘、已有 4 站、2 个 daimiao 院内自由走对照）。每点从安全点向外按 run tier 推 2 s。
4. 新增 `tests/pano-guard-e2e.mjs`（或并入 panorama-e2e）：记录 push 前后 `s / x,z / y / fallRespawns / softClamps / screen`；断言位移≤2.5 m、y 不低于地面、fallRespawns 不变、screen 仍 playing、没有回 spawn（对比 spawn 坐标距离）。
5. 保留原 `B6` 全程走测、25 站 `leaveRouteLandsOnTerrace`、`walkOnTerrace`、岱庙 `courtyard.*` 全 PASS。不得靠调低 `lowestAllowedY` 或删 fall 检测来“通过”。

**验收口径**
- **30+ 采样点**：向外推 2 s 后 ≤2.5 m 内被挡/被夹停；`fallRespawns` 不增；`screen` 不变；0 次回 spawn（距 spawn > 10 m 或位移 <3 m）。
- 对照：岱庙院内继续可自由走（`courtyard.leaveRouteNoDeath` 等旧条仍 PASS）；正常路线 `B6` 0 fall；26 站 `walkOnTerrace` 不退化。
- 输出 `evidence/w2-guard-e2e.json`（含 30+ 点逐点结果）；无 console/page error；不得出现“每次外推都靠最后回 spawn 但 fallRespawns=0”的作弊（显式断言 final 位置）。
- 若使用 `softClamps`：需要 e2e 记录并写清「不是 teleport 回起点」；语义上仍算“自动停”。

**规模 / 依赖**：M–L（需要 collision 数据 + app fixedTick）。owner：pano-travel-guard / task-112。依赖 W3（Daimiao 出口 ramp 不能被新护栏堵）。

### 2.3 P0-W3 · 岱庙出口接登山路（正阳门外 → full-001）

**基线缺口（证据）**
- `PANORAMA-P2-DAIMIAO-ROUTE.md` 第13节：exit connector ramp 已补（full-profile rows s 278.64→284.0，末行 = full-001 ramp 首行 `(28.664727,155.323606,−217.108322)`）。`daimiao-gate-tree-exit-fix.json` `exitFollowGuide`：沿铺装/指引 W：s 278.6→279.8→284.3→289.8→330 一路 grounded ✓。
- 但同份证据明确：**`exitStraightNorth`：从缺口 x 28.5–33.5 各点纯向北直走 4 s 都会在斜向 ramp 边缘滑落**——出口 ramp 向 NE 45° 再转北，纯 W 不跟随铺装就会掉。且那是点测，不是「从门外一路走进 full-001」的一条连续 e2e。
- `entry-vista-e2e`（55/55）只覆盖：正阳门外 spawn → 岱庙坊 → 穿正阳门 → 院内；不覆盖院内→出口→s330→full-001。走测历史 `B6` 从 full s=0 起沿 guide，但那是 route 段，不覆盖正阳门外/院内自由走到出口。
- 用户原话是「检查岱庙出口与整个登山路线有没有连接起来」。

**可实现方案**
1. 先在浏览器里用真实输入做**一条连续走测**（新 `tests/pano-exit-connect-e2e.mjs`）：entry spawn → 正阳门 → 院内 → 北出口缺口 → connector → s 284 → s 330 → 全 001 cell；每 0.5 m/每 30 tick 记录 `s/x/y/z/grounded/speed`。走法用现有 e2e 的 W/转向引导（沿铺装/route guide），不用 teleport 跳段。
2. 若连续走测暴露 gap：对齐 `full-profile[278.6..335]` ↔ collision surface；抽样每 0.5 m 比较 `y` 差、地面是否存在；按 ramp 行逐行补；「剩余重合/错位」要修复到 `|Δy|≤0.15 m` 且 grounded 连续。
3. 「纯向北滑落」二选一：A) 在缺口 x 28.5–33.5 两侧加 funnel 护栏/导流（不挡主路），使从缺口直走也会被引到 connector；B) 若保持“沿铺装走”的设计，要在 HUD/地面给出指引箭头与文案，并把自动跟随/导向测试通过。验收以「真实玩家按看见的路走能通」为准；把「从出口以 ±2 m 内任意 x 直走 W」作为加强项，能覆盖则最好。
4. 重跑 `entry-vista-e2e` 55 条、`panorama-e2e` 的 `courtyard.* / g.*`、`B6` full walk，保证不退化。

**验收口径**
- `pano-exit-connect-e2e` PASS：从 entry spawn 到 `s≥330` 的一条连续 run：**0 fallRespawn、0 resetPlayer、0 teleport（s 单调中无跳变 >3 m/tick）、0 stuck**；grounded 采样率 ≥99%（建议 100%）；经过 `s≥284` 且进入 full-001 cell；最终 `screen=playing`。
- 出口缺口纯向北（或按选择的设计引导）有可复现测试记录；至少 1 张 s≈284 与 1 张 s≈330 的截图；有差距修复前后数字。
- `B6` 走测不退化、`entry-vista` 55/55、`panorama` 522/522 通过。
- 不可把「s 284 附近某点 teleport 到 s 330 能走」作为衔接证据。

**规模 / 依赖**：M。依赖 W2 的边界/夹停不堵出口；先做连续 e2e 再修。owner：pano-travel-guard / task-112。

### 2.4 P0-W4 · 岱庙—岱宗坊泰安街区街景

**基线缺口（证据）**
- 站点 s：`daimiao 0 → daizongfang 694.13 m`（`world.v3.attractions `）。两站之间约 694 m；当前只有 route 铺装、25 站 ground terrace（daizongfang 附近）、landscape/植被；`world-src` 下无 city/street 目录、无街景数据/脚本。
- `PANORAMA-P2-GROUND` 的 25 站 terraces 是「可行走地坪 + 边界」，不是「城市街景」；现有植被是 roadside vegetation + backdrop，不是街市。
- 用户原话：「岱庙→岱宗坊之间很远，要有泰安街区特色建筑/街景，不要零散草坪树」；polish plan 要求「250–450 m city/香客街 cluster（店招、灯笼、特产、石灯、树池、街面等），可加载/碰撞」。

**可实现方案**
1. **联网调研（先，引用可回查）**：查泰安岱庙周边/通天街/红门路/岱庙坊/遥参亭/岱宗坊的街区形态、店招、特产、建筑；写 `docs/plans/PANORAMA-W4-STREET-RESEARCH.md` 与 `world-src/street-city/sources.json`（URL + quote + confidence；不确定的标设计级，不编造历史）。
2. **数据**：`world-src/street-city/taian-street.json` 定义 250–450 m 连续街段（建议 s≈240–640，避开 daimiao 场院、不穿越 station terrace 碰撞），含：两侧建筑/店招（≥10 种不同店型/招牌，如香客用品、泰山煎饼、女儿茶、碑拓、茶棚）、灯笼、石灯、树池、摊位、街面；复用 v3 street kit 的网格/材质作为组件（多实例，不新造 26 套）。
3. **构建**：`scripts/build-city-street.mjs` 生成合并 GLB（建议 2–4 个 chunk，每 chunk ≤5–10 MB）与 collision 代理（box/trimesh + 地面沿用 route）；写进 `world.v3` 新字段或 `public/data/street-city/` + 让 app 在 `zone=full` 载入。不得改 26 站 s。
4. **接线**：app 在 full/mainline 默认加载 city chunk；按 s 流式/一次性加载（250–450 m 约 1–3 MB gzip 目标）；设置/画质可降密度；fallback 无影响。
5. **e2e**：`tests/pano-city-street-e2e.mjs`：① 进入 s=250→640 走得通 0 fall；② 建筑/店招具名数据存在（≥10 种招牌）；③ 无穿模：随机 20 个点从街心横向推墙会被挡；④ 截图 3 张（街口、街道中段、回望岱庙）；⑤ 不破坏 `panorama-e2e` 522 / `entry-vista` / `B6`。

**验收口径**
- **连续 250–450 m** 街区（以实际路长量 s 差）；两侧有建筑/店招/灯笼/石灯/树池/街面；≥10 种可辨店型/招牌（有清单）；≥3 个泰安/岱庙真实地名锚点（有来源；不编）。
- 走测：街段全程 W 走通、0 fall、0 卡；不在街心放置碰撞；所有碰撞外推 20 点被挡；画质 standard/high 至少截图验收（标准档不能不可用）。
- 来源可查：`PANORAMA-W4-STREET-RESEARCH.md` + `sources.json`（URL、quote、confidence）；明标 design-level 的部分。
- 性能：新增资产 bytes/tris 入账；不把全街景做成一个 100 MB GLB；standard 构建帧时/首可操作不显著恶化（记录前后）；同屏预算不超（参考 MASTERPLAN 3.3 节建议门槛，非锁参）。
- 不得用「多放几棵树/草坪」充数；不得占道影响 B6 走测。

**规模 / 依赖**：L（联网研究 + 建模/kit 生成 + 碰撞 + e2e，约 2–4 天）。owner：pano-street-city / task-113。若改变 world contentHash → 触发 P0-G1 全链。

### 2.5 P0-W5 · 跑动遇小起伏不跳（grounding 滞回 / 动画阈值）

**基线缺口（证据）**
- `playerController.ts:267–268`：`const support = this.controller.checkSupport(dt, DOWN); const supported = support.supportedState !== CharacterSupportedState.UNSUPPORTED`；`:279` `let contact = supported && this.vy <= 0`；`:308` `this.grounded = contact`；`:311` 若 !contact → `airTime += dt`。**没有 grounded 滞回 / grace**；`keepContactTolerance=0.12`（:241）、`maxStepHeight=0.26`（:232）是唯一缓冲。一次 support 抖动 → grounded=false → 下一 tick 动画状态机看到 airborne → 播 jump/fall。
- 动画：`animationState.ts` 的 `grounded` 权威；`jumpRiseSpeed 0.5` 等阈值；真实跳由 `jump` cue 区分。`avatarVisual` 在该状态机上做 clip。轻微起伏/台阶接缝就可能触发“跳一下”。
- 没有专门的「小起伏不跳」e2e/单测；B5/88 单测覆盖的是跳跃物理而不是“小起伏误触”。
- 复现由 task-114 补充（本文仅静态候选根因；必须先用采样确认，不先改阈值）。

**可实现方案**
1. **先量**：跑 Daimiao 院内/街道/十八盘接缝的 run 路线（≥30 s / ≥100 m），每 tick 记 `grounded / vy / airTime / support.supportedState / y / anim state`；统计 `jump`/`fall` 状态进入次数与 `landed` 次数、连续 false 时长。输出 before 数字（`evidence/pano-loco-before.json`）。
2. **滞回（physics）**：在 `PlayerController` 加「grounded grace」：若上一 tick grounded 且 `supported===false` 持续 ≤N tick（例如 6–10 tick = 0.1–0.16 s）且 `vy≤0` 且当前相对 lastSafe 下坠 < ~0.12 m，则保持 `grounded=true`（/snap 到 support）并重置 airTime；超过则真 airborne。另可加较宽松的 ground probe / 连续 support 平滑。**不得**改 `jumpSpeed`、重力、30/60/120 Hz 等价性。
3. **动画阈值（呈现）**：在 `animationState` 加：进入 `jump` 需 jump cue；进入 `fall` 需 `airTime ≥ ~0.12 s` 或 `vy < −0.8 m/s`；`land` 仅从真实空中返回时触发。轻微 step/小起伏不播 jump/fall。若做 visual-only 平滑，仅改 avatar 的 y 插值，不改物理。
4. **真跳与真落必须保留**：Space → jump；从 >0.5–1 m 台阶跳下 → fall + land；再跳高度/落地速度与 B5 参考一致（±2%）。
5. 加单测（`animationState`：抖动序列→不 jump/fall；真实跳/落仍触发；boundary）与 e2e（`pano-loco-smooth-e2e.mjs`，记录 before/after）。

**验收口径**
- e2e before/after：在 Daimiao/街道 run 路线，轻微起伏（support 断 ≤6 tick 的抖动）触发的 `jump/fall` 状态进入 **0 次**（before >0 要有记录）；`grounded` 连续率 ≥99%；无 `landed` 假触发。
- 真跳：Space 起跳 → `state=jump`；apex 与基线误差 ≤2%；落地 → `land`；从 1 m 以上台阶走落 → `fall`；真实跳跃 e2e 仍 PASS。
- `B5` / `b5:e2e` / `playerB5` 单测全过；30/60/120 Hz 等价性 old tests 仍过；`B6` walk 0 fall；`panorama` 522 全过。
- 新增单测 + e2e + 截图（小起伏 run 时态 + 真跳帧）；写明「不是把所有 fall 动画阈值调死」。
- 不可只改动画阈值而不修 grounding 抖动：物理 grounded 仍需稳定（≥99%）。

**规模 / 依赖**：M。owner：pano-loco-smooth / task-114；若需改 app.ts 与 task-112 协调（travel-guard 统一写 app）。依赖 W2 不把边界加进正常走道。

### 2.6 P0-W6 · 单一登山路线（默认只显示 full/mainline）

**基线缺口（证据）**
- `src/main.ts:26`：`<div class="zone-switch" aria-label="切换 P0 验证区"><span>验证区</span><a id="zone-link-street" href="?zone=street">红门街</a><a id="zone-link-stairs" href="?zone=stairs">十八盘</a></div>`；`:16` copy「独立验证场景 · 红门街 244.9 m」；`:25` `start-zone-chip`「红门街 · 244.9 m」。
- `app.ts:793` 默认 zone：`zoneParam === ... ? ... : this.panoramaRequested ? 'full' : 'street'` → 裸打开是 street。`app.ts:974–1008` 还会追加 `zone-link-mainline` 与 `zone-link-panorama`；`app.ts:2702–2704` 仍写「红门街 · 244.9 m 验证段」「十八盘 · 天梯段」文案。HUD `hud-zone` 在 street 下显示「关帝庙—红门宫古街」。
- 用户要的是：默认只显示 full/mainline 一条路线、隐藏/清理 zone selector、旧 street/stairs/试玩/测试入口与文案；内部测试代码保留但不外露。

**可实现方案**
1. 入口默认：`/` → `zone=full&mainline=1`（entry vista 默认开启）。可以保留 `?zone=street|stairs`、`?panorama=1`、`?dev=1` 作为**不列链接**的内部/回归入口（测试用）。
2. 标题屏：删除/隐藏 `.zone-switch`（默认 CSS `display:none` 或 JS 按 `?dev=1` 才显示）；删掉「验证区」「独立验证场景」「红门街 244.9 m」等验证文案；标题屏/加载文案改为单一「一日登顶 · 岱庙→日观峰」；按钮只留「开始行走」+ 地图/总览。
3. 清理旧入口链接：`zone-link-mainline`、`zone-link-panorama` 在默认 UI 不展示（或合并为唯一“开始”）；不显示 `?zone=stairs` 链接。HUD 提示去掉“验证段”。
4. 保持内部测试：所有 e2e 明确用 `?zone=street`/`?zone=stairs`/`?panorama=1` 的 URL 照旧能跑；`zone-switch` DOM 若仍需给测试查询，加 `?dev=1` gating 或明确 hidden。确保 `c:slice:e2e` / `stairs` 回归。
5. 新 e2e `tests/pano-single-route-e2e.mjs`：默认 URL → `state.zone=full`、`mainline` 开、`entryVista` 开；`document.querySelectorAll('.zone-switch:not([hidden])')===0`；无可见 `href*="zone=stairs"` / `zone=street` / “验证区/试玩” 文案；地图中不出现三路线切换；deep link 仍可进入测试区（内部）；截图 title + playing。
6. 同步 docs / README 的快速开始只给一个入口（旧 URL 放 test 附注）。

**验收口径**
- 默认裸 URL：`zone=full` + `mainline=1` + entry vista；`.zone-switch` 不可见；无可见的 street/stairs/试玩链接/文案；状态栏/标题不出现「验证区」。
- 全站只呈现一条主路线：地图/总览/主线入口一致；点地图也还是同一条路线。
- 内部旧入口不删：`?zone=street`/`?zone=stairs`/`?panorama=1` 测试仍全过；`c:slice:e2e` 309、`panorama:e2e` 522 不退化；新增 single-route e2e PASS + 截图。
- 不破坏 W1 地图、W3 入口、W4 街景。
- 文案清理清单：`main.ts:16,25,26`、`app.ts:2702–2704`、`app.ts:3529`、`app.ts:3567` 等的“验证区/验证段”字样要一并改。

**规模 / 依赖**：S–M。owner：pano-travel-guard / task-112。

### 2.7 W7 = 本文件（已交付）

- 未完成事项清单、优先级、可实现方案、验收口径：见第 3–5 节。
- 本页交付即 W7；如需下一版，在 W1–W6 落盘后按第 5 节的复审计流程重算（本页数字是 19:11 基线，会被 W 改变）。

---

## 3. 未完成项清单（非 W；按优先级）

> 这部分是 `development-plan` 的 A–F 退出债务 + `PANORAMA-MASTERPLAN` 的 P4/P5/全景门债务。编号用于跨文档引用。**已 waiver 的 literal NOT_DONE 不会因 waived 消失**；下表 P1/P2 就是它们 + MASTERPLAN 缺口。

### 3.1 P0 · 收口项（W1–W6 落盘后立刻做）

#### P0-G1 · 全链重冻 + gate scope 事实校正

**为什么 P0**：当前所有 gate 报告绑定 app `e45d5522…`、world `a55922c…`；W1–W6 会改 app（W4 可能改 world）。旧 gate 报告在改后会 stale，必须按既有 runbook 重冻。同时 **E/F 的 stage scope 文案与最新实现已不一致**（下文），不改会得出错误结论。

**要做**
1. 若只改 app：按既定流程做 B1 ledger 的 `appTsSha256` amend（保留 pre/post archive + pre/post gate 证据）；若 world contentHash 变（W4 或任何 collision 变化）：重跑 after-bypass audit、双向 probe、walk extras、visual/topology/corners/disposition、ledger，再 `b1:gate`。
2. 重跑：`npm run typecheck` → `npm run world:validate` → `npm run test:unit` → `npm run check:b1` → `npm run b6:camera` / `b6:camera:e2e` / `b6:gate` → `npm run check:e2e` → `npm run c:gate:report` / `d:gate:report` / `e:gate:report` / `f:gate:report` → `npm run panorama:e2e` / `audio:e2e` / `audio:autoguide:e2e`；另直接 `node tests/entry-vista-e2e.mjs`、`pano-config-ui-e2e.mjs`、`scenery-fx-e2e.mjs`、`pano-landscape-e2e.mjs`、`avatar-app-e2e.mjs`、`avatar-visual-e2e.mjs`（无 npm script，需直接 node）；最后更新 `.tmp/pano-gate-rebind2/final-verification.json` 同构的最终汇总（建议升格为仓库脚本，见 P1-Q1）。
3. **gate scope 事实校正**（会改变“当前事实”的文字，不改变 waiver，不开新 waiver）：
   - C-status 第4节还写「NPC 6–10 只有 1 个日程摊主」「动画状态机未接 app」「声音仅 2 条 drone」→ 已被 E（30 cast / 23 visible）、avatarVisual（animationState 接入）、audio（6 乐章+8 声景）超越。**重审文案**。
   - E 的 `stageEScope`：E-SYS-1 写「无海拔/天气/时段环境声…」→ 已实现 soundscape/audio；E-CONTENT-3 写「云海 0、瀑布 0」→ sceneryFx 云海 + audio waterfall；E-SYS-5/6 等已有新增。E-EXIT-1 的总体 NOT_DONE 仍成立（密度/支线/内景等），但明细必须更新。
   - D 的 5.4 节写「LOD/HLOD 全部 NOT_DONE」→ world.v3 的 attraction 已有 26 套 LOD/HLOD，但 world.v2 cell 层 80/80 仍是 null。两套口径要分清，避免误读。
4. `README.md` 还是 P1 时期文案（“A 进行中”“两段世界”等）；更新为当前单入口/全景状态。
5. 重冻后重写 `docs/gates/*-status.md` 的快照绑定；确认所有 gate 仍 waiver-aware PASS / literal NOT_PASS，任何 FAIL 都要写清不掩盖。

**验收口径**
- `npm run check` exit 0；`validate-b1-gate` 29/29；`b6:gate` 0 FAIL；C/D/E/F gate 0 FAIL 0 activeBlockers（waiver 合法）；所有 gate report 生成时间晚于最新输入；快照 hash == 当前 app/world。
- 旧 e2e 全绿（列表见 `final-verification.json`）；W1–W6 新 e2e 也绿。
- `docs/gates/*-status.md` 的 scope 文案与最新证据一致（逐条抽查 C 的 NPC/animation/audio、E 的 audio/云海、D 的 LOD）。
- 没有新增 waiver；如新 FAIL 无 waiver → 不能宣称 PASS。

### 3.2 P1 · 无需外部资源、可立即实施（按 ROI 排序）

> 每项都写「缺口证据 → 方案 → 验收口径」。**P1 的“可立即实施”指本机/代码/文档就能做，不需要真人、真机、法务签章**。规模 S≤0.5 d、M≤1.5 d、L>1.5 d（粗估）。

#### P1-E1 · 内容密度账本（E-EXIT-1 的硬核缺口） — M
**缺口**：`interactions 67 / 9887.02 m = 0.68 个/100 m`（d-mainline 59 = 0.60），目标 ≥3 → 缺口约 **230 个点**（297 目标 vs 67）；**没有**「可看/可听/可做/可留」分类账。E-EXIT-1 NOT_DONE 的核心。
**方案**：
1. 建 `scripts/audit-content-density.mjs` → `world-src/gameplay/content-density.json`：统一从 `d-mainline` / `c-street-slice` / `c-slice-extend` / `taishan-guide.json` / `taishan-pois.json` / attractions views / codex / stamps 取点；每项带 `id, kind∈{see,hear,do,keep}, s, source`；按 100 m bin × chapter 出表；dedupe 同 id 同 kind。
2. 真实现状：interactions 67、views 52、audio 26 站 + 28 POI、codex 91、stamps 28。**先把现有 4 类如实记账**（不把同类重复计 3 次），算出每 100 m 实际缺口；再把缺口落到「复用已有内容」——更多 audio POI、更多 view 机位、更多 codex/touch 点，而不是凭空造系统。
3. 产出「空窗 top list」：逐 bin 缺口 + 建议补点类型。
**验收**：`node scripts/audit-content-density.mjs --check` exit 0；每 bin 四类计数 + 合计；若声称达标，必须 **每 100 m 的并集（按 id 去重）≥3** 且 ledger 可复算；抽 5 个 bin 用 app e2e 证明对应点实际可触发；报告 before/after，不达标继续 NOT_DONE。
**禁止**：用「把音频算可看又算可听」凑数；用设计级条目（未在 app 触发）算达标。

#### P1-E2 · 支线 2 → 10（E-CONTENT-2） — M
**缺口**：`cslice.side.tea` + `cslice.side.market` 2/10；指定题材（松石铭记 / 等一场日出）0。
**方案**：在 `d-mainline.content.json` 追加 8 条 side quests（建议：松石铭记、等一场日出、守松人、挑山工、拓印师、茶棚小憩、云海观测、古树认养），每条：`id/startCondition/stages/rewards/codex/stationRefs`；复用现有 conditions DSL / quests.js 不改系统；到已验证的 26 站/审计点取数据。至少 2 条在 app e2e 走通（start → complete → reward → save/reload）。
**验收**：validator 通过；`quests.length ≥10`；单测数 ≥14 不变；`tests/pano-sidequests-e2e.mjs` 至少 2 条真实完成、奖励入库、重载后保持；无重复发奖。

#### P1-E3 · 可进内景 0 → 1 个 pilot（E-CONTENT-1） — L
**缺口**：`interiorCells 0 / 80`；无 interior 数据/碰撞/加载。目标 5–8 家。
**方案（先 pilot）**：选 **1 个**靠主路、有现成建筑的门面（如岱庙/红门宫旁；待 W4 kit 后可借城市街）→ 在 world.v2 新增 `kind:'interior'` cell（或 add `interior` 子图）→ 门洞 interaction + 独立小场景（10–25 m²）→ 进出加载/释放 + 存档位置不丢 + 碰撞 + 逃生出口；`interior` 的加载必须低于 300 ms/≤1 MB 量级。成功后复制到 3 家。
**验收**：pilot e2e：走到门口 → G 进入 → 真实走 2 m → 退出 → 回到门口（位置/朝向保持）→ 重载后可重进；`interiorCells ≥1`；不穿墙；0 error；`world:validate` 通过。**不要**把「有内景」扩展成 5–8 全做完才验收。

#### P1-E4 · 成就式体验 + 明信片 + 季节回访（E-CONTENT-4 / E-SYS-7） — M
**缺口**：`achievement` src 0；postcard 0；季节回访 0。
**方案**：① `src/gameplay/achievements.ts`：状态派生（codex≥N、stamps、走完全程、看云海、听 26 站讲解等）→ `GameplayController` 事件 → HUD toast / 成就面板；存档布尔集合；② Photo 模式加「生成明信片」：把 capture + 站名/日期/章节文案画到 canvas 导出 2K PNG；③ 季节回访：将 `timeWeather.season` 与 map/日记提示联动，显示“此景在某季有另一面”，并为至少 1 处季节标识做 e2e。
**验收**：至少 6 个成就可解锁（e2e 走 2 个）；明信片 1 张实际下载（≥1024×... 像素、含站名）；季节切换显示提示；单测通过；存档 reload 后保持。

#### P1-E5 · 可访问性补全（E-SYS-2） — M
**缺口**：settings 仅 `reducedMotion / showSubtitle / textSize / highContrast` 4 项；语速、色弱、单声道、动态压缩 0。
**方案**：`settings.ts` 增加 `subtitleSpeed(0.8–1.5)` / `subtitleBackground` / `colorBlindMode('off'|'protan'|'deutan'|'tritan')`（CSS filter/调色 token）/ `monoAudio`（AudioBus mixdown）/ `dynamicCompression`（DynamicsCompressorNode）；`settingsPanel` 控件 + 焦点/ARIA 已有模式；保存/恢复；e2e 断言 canvas/style/audio 参数。
**验收**：设置 UI 完整可 Tab 操作；每项真正生效（e2e 读值）；reload 保持；`a11y` 旧 4 项无回归；至少 1 组 screenshot（标准/高对比/大字号）。不要求真读屏器。

#### P1-E6 · 手柄支持（E-SYS-3） — M
**缺口**：`src` 无 `gamepad / getGamepads`（grep 0）。
**方案**：新 `src/game/gamepadInput.ts`（纯函数映射）；在 input 层 poll `navigator.getGamepads()`（左摇杆→move、A→jump、X→interact、B→exit/cancel、LB/RB→run、Y→map、Start→pause）；死区 0.15–0.2、边缘按键（按下优先于键盘或合并）；浏览器无手柄时不报错；看板提示“已连接手柄”。
**验收**：单测注入 fake pads → 轴/按钮事件正确（死区、归一化、无重复、热插拔）；e2e mock `navigator.getGamepads` 驱动一次移动+交互；键盘路径无回归。真实手柄真机验证归 P2。

#### P1-E7 · NPC 余项：wake 活动 / 对话交易条件 / 读档（E-NPC-5/6/8） — M
**缺口**：`NPC_ACTIVITIES = [stall, mountain, meal, closeStall, rest]` 无「起床」；NPC 未绑定 G 交互 / 无 NPC 交易、任务条件网；无 population reload e2e。
**方案**：① 加 `wake`，`shiftTemplates` 加一条起床；日程 6/6；② 把 5 个 named NPC 之一（如 周守义）接 `Interactable`：G 打开对话，按 `conditions` 可发任务/交易/查询；至少 1 个支线挂在 NPC；③ reload 专项 e2e：存/读后 activity、位置派生、LOD、visible 池一致，无瞬移。
**验收**：`activities.length 6` 且 `hasWakeActivity=true`；e2e 1 个 named NPC 的 G/对话/任务条件；population reload e2e PASS；unit 更新；不破 `c:slice:e2e` 309。

#### P1-E8 · 晨钟暮鼓 / 开收市 / 节庆（E-CONTENT-3 余项） — M
**缺口**：`晨钟暮鼓` 只有文案；没有 `开收市` 系统；节庆 0。云海与瀑布已有实现（见 `P0-G1` gate 文案校正）。
**方案**：用 `timeWeather` 到点事件（05:30 晨钟 / 18:30 暮鼓）触发 audio temple bell + HUD 字幕；晨开市/晚收市挂在 NPC schedule（已有 stall/closeStall）→ 事件；挑 1 个节庆（如 碧霞祠祭典）作为 `festivals.json` 设计+触发；可设置关闭。
**验收**：时间推进到点触发事件（e2e 用 `gameplaySetTime`）；关闭设置后不触发；3 类事件都有 evidence；不改时间核心稳定性。

#### P1-D1 · portal 16 条未审 + bridge clearance（D-EXIT-5 / B6 exit.portals、exit.bridges） — M–L
**缺口**：4/20 portal audited；7-portal 集 4/7（红门宫 3 侧门无 s）；16 未审（岱庙 12 / 南天门 1 / 红门宫 3）；桥无 clearance 数据或断言（云步桥、经石峪漱玉桥仍 text candidate）。
**方案**：整理 `world-src/route-audit/portal-clearance.json`：对每个 portal 给 `id, s|worldPos, widthM, heightM, source, confidence, clearanceS, audited`。能从已有 docs/联网 research 得的先填；s 未知的用邻居 route 投影推定并标 `estimated`；对能到达的 portal 用 collision/走测做 clearanceS 双向穿行（脚本化）。桥：为 2 条候选找可查证的 bridge 位置/宽度/净空，至少建立 `bridge-clearance.json` + 一份走测断言。
**验收**：≥20/20 portal 有显式记录（有 confidence，无 unknown 留白）；≥7-portal 集 7/7 或明确豁免；2 桥有 clearance+探针；gate `exit.portals/bridges` 从 NOT_DONE 有证据支撑再说 PASS；任何无法证的保持 NOT_DONE（不要假填）。跨门槛需更新 D/C gate 报告。

#### P1-D2 · per-cell 来源/许可/预算账本（D-EXIT-7） — M
**缺口**：`80 cells 无 cell 级 license/source/budget`；`80/80 gameplay/audio/hlod 层 null`；无 per-cell budget 账本；stairs collision 1.4323× 预算（B2 D-04 waiver）；D 内容无 source 账本。
**方案**：建 `scripts/audit-cell-ledger.mjs` → `world-src/cell-ledger.json`：每 cell 一行（id, kind, s, layers, sourceRefs, license, bytes, budget, notes）；从 `world.v2` / `sources.json` / `visualSource` 推导；对 null 层写明“不适用”（route cell gameplay 用 content 层面的引用，不是 layer 文件）或列缺；把 stairs 超预算显式记进账本，不擦掉；给 D 内容（d-mainline codex）补 source refs（至少 design-level 标注）。
**验收**：`audit-cell-ledger --check` exit 0：80/80 有记录，未解释的 null=0；总量/超预算条目与现有报告一致；D-EXIT-7 可以从“无账本”变成“有账本+有已知 waiver 项”；不删任何数字。

#### P1-A1 · 资产质量与预算收口（inventory / texture / license 文案） — M
**缺口**：`inventory.state` 仍 12 ready / 12 fix / 2 rebuild；4 站 texture 超 2048（daimiao 4096、jingshiyu 4096、tangmoya 2552、wuyueduzun 2304）；26/26 license `claimed-not-legally-reviewed`；「status ready」≠「quality ready」容易误读；budget violation 只当 flag，未阻断。
**方案**：
1. 用 `gltf-transform`/现有脚本把 4 张超预算贴图降到 ≤2048（或记录“保留不降”的明确豁免与原因）；若改 GLB → 重算 sha/bytes → restage world.v3 → 重跑 panorama gate/e2e；如果改 content hash，走 P0-G1。
2. 给 inventory 的 `fix/rebuild` 逐项写 disposition：已解决（如 alias 自烘、lod0 已减面）→ 更新 state/reason；未解决（no-reference-photos、partial-scope）→ 保留并登记 owner。禁止“为过 gate 直接改状态”而不给证据。
3. 在 `attraction` 或 `panorama` 增加 `quality` / `releaseReady:false` 之类不误导的字段（或文档注明）；「status=ready」读法写清楚。
4. 建 `docs/legal/…` 见 P1-F2（license 的完整清单）；「claimed-not-legally-reviewed」不因文档改成 reviewed，除非有真实审阅。
**验收**：`budget.violations` 0 / 或显式 waiver 清单；`landmark-inventory` state 与 reason 一一对得上（无 stale）；`panorama:gate` 仍 33/33；e2e 仍 522；license 状态保留诚实措辞。

#### P1-A2 · HLOD 接运行时 / 纹理流送（MASTERPLAN 3.3 / F-EXIT-1） — M
**缺口**：`landmarkRuntime` 只加载 lod0/lod1（`LandmarkLodKey = 'lod0'|'lod1'`）；26/26 `hlod` 生成但无 runtime 用途；texture > budget 4 站；无 KTX2/纹理流送；`D-EXIT-7` 80/80 hlod 层 null。
**方案**：在 `landmarkRuntime` 加入 `hlod` 档：距离 > 第二阈值（如 180–250 m）时优先 hlod（≤2k tris），并保留 backoff；验证 e2e：远处只有 hlod mesh，靠近 → lod1 → lod0；统计 tri/mesh 数下降；设置里 `landmarkLodDistanceM` 仍管 lod0。可选：用 `gltf-transform` 做纹理压缩试验（KTX2 需运行时支持，先试 1 站）。
**验收**：e2e 断言远/中/近三档 activeLod（新增 hlod）；far mesh/tri 明显降；无缺贴图/黑模型；不影响 panorama 522；测一版同机位截图。不能只看字段 ready 就宣称 HLOD 已用。

#### P1-F1 · 本地性能 / 内存 / 流式长跑基线（F-EXIT-1 的可本机部分） — M
**缺口**：`b6-budget-report.status = baseline-only-target-midrange-not-measured`；无内存测量；无 10 分钟流式 p99 / >33 ms；无 long task 报告；dev baseline avgFps 11.39 / p95 250 ms（headless，不是验收）。
**方案**：建 `scripts/perf-harness.mjs`（可对 `?zone=full&mainline=1`）：
- 首可操作（wall ms）、首屏 transfer（PerformanceResourceTiming）、JS gzip（dist 统计）；
- `performance.memory.usedJSHeapSize` 与 CDP `Performance.getMetrics` 内存；
- `PerformanceObserver longtask` 统计；每帧 rAF 采样 → p50/p95/p99；流式事件（streamer.stats）逐次耗时 → p99；
- 5–10 分钟自动化“走/传送”长跑 → 卡顿计数；输出 `evidence/perf-baseline.json`（host + 日期 + 脚本 + 可复算），并说明「dev-host baseline，不是目标机验收」。
**验收**：报告字段完整（FPS/timings/memory/longtask/stream p99 + gaps）；`perf-harness` 可重复 exit 0；能对比 W1–W6 前后；**不得宣称 60 fps / 内存达标**（仍需 P2 真机）。同时把 G4/HLOD 的 mesh/tri 数采样纳入。

#### P1-F2 · 许可 / 隐私 / 版权清单 + 遥测同意（F-EXIT-4 的文档部分） — S–M
**缺口**：无 openworld 的 license/privacy/copyright 清单（仅 `sources.json` 15 项 + 旧站 CREDITS）；无隐私说明；无远端遥测（13 处 telemetry 都是本地调试）；无文化审阅记录。
**方案**：
- `docs/legal/LICENSE-INVENTORY.md`：sources / 26 attractions / 音频（numpy 原创 + edge-tts）/ 旧站资产 / 字体/依赖；逐项出处、许可、状态（legally-reviewed vs claimed）；不把“claimed”写成“cleared”。
- `docs/legal/PRIVACY.md`：本地存档、localStorage/IndexedDB 存放项、AI guide endpoint 明文 key 风险与“无遥测”说明、可选同意机制与保留期限（若未来遥测）。
- `docs/legal/COPYRIGHT.md`：来源 URL/引用、TTS 声明、文化审校 pending；`sources.json` 的 26 attractions license 与 inventory 一致。
- 遥测：目前无远端上报 → 文档写明“当前无遥测”；若加，必须有 opt-in + 保留期限 + 数据清单；可在 `settings` 预留开关。
**验收**：三份文档落盘；`sources.json` / inventory / world.v3 license 计数对得上；reviewer 可从 `docs` 找到所有资产归属；**F-EXIT-4 仍不能因文档关闭「文化顾问审阅」部分**（P2）。另注明 Esri 等非商用数据商用前替换。

#### P1-F3 · 发布候选文档 + PWA 回滚 + 缺陷台账（F-EXIT-6 / F-PWA-6） — M
**缺口**：无版本文案/升级说明/CDN/部署说明/回滚；PWA 只有删旧 shell、无上一版构建/回滚开关；无 defect ledger / P0–P1 分诊（docs/reviews 只有 B1 review）。
**方案**：
1. `docs/release/RC-YYYY-MM-DD.md`：内容版本、app/world contentHash、changelog（W1–W7 等）、升级说明、回滚步骤（SW cache 旧 buildId、world 回滚到上一归档）、CDN/部署命令、已知缺口/waiver 清单。
2. PWA 回滚：`pwa-build.mjs` 保留 `previousBuildId` 与上一构建清单（有限大小），加 `?rollback=1` 或设置开关 + `pwa:rollback:e2e`：更新后能回上一版；配额不足时清旧；不破坏 42/42。
3. `docs/reviews/DEFECT-LEDGER.md`：P0–P3 台账（初始从 gate 的 waived debt 与 known gaps 建）；severity / owner / evidence / disposition；由 `validate-…` 检查格式。
4. `docs/release/DEPLOY.md`：dist 构建、precache、缓存头、回滚命令、内容哈希验证。
**验收**：文档 + 命令实际可跑（回滚 drill 有输出）；`pwa:e2e` 42+ 通过；`validate-release.mjs`（新）读版本/hash 与当前一致；缺陷台账至少列出 15 条 literal NOT_DONE 与 5 条 B6 waiver。**不宣称无 P0/P1**，除非台账清空并有人复核。

#### P1-F4 · Panorama 体验门（MASTERPLAN 第5节的 7 条）+ 26 站 shot 基线 — M–L
**缺口**：`panorama:gate` 是 **P0 contract gate**（33 checks：schema/contract/bijection/anchors/additive），**不是** MASTERPLAN 第5节的 7 条体验门；后者没脚本、没 report。逐条现状：
1. 26/26 attraction 记录 — **PASS**（contract gate）。
2. 26 LOD0+LOD1+HLOD+collision + anchored — **结构 PASS**；4 texture > 2k **未过**；「无 missing 贴图/空模型」无专项审计。
3. 0→sMax→0 连续走测 / 26 站可从主路走到 / 站全部到过 — B6 往返 532,214 tick PASS（17:12 之前）；**逐站「从主路走到」**未专项；且 W1–W6 后会 stale。
4. 每站 enter→view→interact→photo→exit — 26 站 enter/view/exit 走 API；**interact 0 条**；photo 仅 daimiao 5 条；其余 25 站无 4 模式证据。
5. 26 站定机位 baseline — 有素材（25 站 arrival/hero/extra + daimiao 01/03/04 等；85 张），**未纳入 baselines 管理 / 无 diff**。
6. Tour 4 模式往返不破坏位置/存档 — daimiao guided/orbit/photo/exit 有；26 站无；save 项无。
7. 每站 hash/bytes/tris 账本 + 中端机实测 — 账本有（`world.v3`、budget）；中端机无。
**方案**：建 `scripts/validate-panorama-experience-gate.mjs`（或 `docs/gates/PANORAMA-status.md` 汇总）+ `tests/pano-experience-e2e.mjs`：
- 逐站（26）真 UI/interact 至少 1 个（用现成 d-mainline stop/seal）→ photo → exit；给 26 站 shot 清单（放 `baselines/panorama-v1/` + manifest）；逐站「主路→站锚点」短走（由 navigate 走到 10 m 内）——至少报告。
- `validate-panorama-experience-gate` 只读聚合现有 evidence，输出每条 PASS/NOT_DONE + 证据路径 + gap（不造假）。
**验收**：报告 7 条都能回答 PASS/NOT_DONE（当前预计 1 条 PASS、若干 NOT_DONE）；26 站 shots manifest 24 张+/有 hash；4 模式覆盖数 26/26 或明确差距；有 diff 基线。这是「全景验收」下一步的刻度尺，不能再拿 33 项 P0 contract 当全景全过。

#### P1-Q1 · QA 入口统一 + 证据 hash 绑定（C-EXIT-7 的自动化部分） — S–M
**缺口**：`npm run check:e2e` 只跑 smoke、probe-state、b6-camera-e2e、b4-npc-e2e、c-slice-e2e；panorama/audio/avatar/entry/config/landscape/scenery 等十几套 e2e 不在统一入口（靠 `.tmp/pano-gate-rebind2` 的 ad-hoc 脚本）；`c-slice-e2e.json` 未内嵌 app/world hash（C-EXIT-7 明列）；`final-verification.json` 只在 .tmp；截图 baseline 未建（C 19 张 evidence 截图没有进 baselines，无 diff）。
**方案**：① 新 `scripts/check-panorama-all.mjs` / `npm run check:pano`：串/并行跑所有全景相关 e2e（总数十几套，加 `--quick` 分层），输出 `evidence/pano-regression.json`（每 suite total/pass/fail/sha）；② c-slice e2e 加 app/world hash 绑定（可以在不破坏 d-mainline 对 `evidence/c-slice-e2e.json` hash 绑定的前提下，写完再同步 integration hash）；③ baselines：`baselines/panorama-v1`（26 arrival + hero 摘要）+ `scripts/compare-screens.mjs`（阈值/截图 diff 报告）；④ 把 `final-verification` 升成仓库脚本 `scripts/final-verification.mjs`。
**验收**：`npm run check:pano` exit 0；输出包含 hash 绑定与逐 suite 计数；`c-slice-e2e.json` 有 appSha256+worldContentHash；`baselines/panorama-v1/manifest.json` 完整；重跑后 diff=0 或只允许阈值内。
**注**：更新 c-slice hash 会改变 `d-mainline-integration` 的 evidenceHashes；按 P0-G1 一起做。

#### P1-Q2 · 本地可做浏览器矩阵扩展（F-EXIT-5 partial） — S–M
**缺口**：只 Chromium headless（WebGL2/WebGPU 二档）；WebKit 旧 4/4 方向性；Firefox 未测；无真实移动端/iOS/Android/微信；无真机。
**方案（本机可做）**：① 安装 Playwright Firefox（当前 ms-playwright 只有 chromium/webkit 目录）→ 同 smoke 4 象限；② Chromium 移动设备模拟（Android viewport / touch）→ 一屏 + 开始按钮可点；③ 弱网 50 Mbps、切 tab/visibility hidden→visible、页面隐藏再显；④ 记录到 `evidence/matrix-local.json`。
**验收**：报告区分「本机模拟」与「真机」；不得写 Safari 26+/iOS 通过。关闭 Firefox/Safari 真机仍 P2。

### 3.3 P2 · 需外部资源 / 本机无法闭环（这些是字面门能否关闭的关键）

| ID | 缺口 | 依赖的外部 | 建议验收口径 |
|---|---|---|---|
| **P2-1** C-EXIT-1 / E-QA-1 / E-QA-2 | 20 分钟新人试玩 0 条（C）；60–90 分钟体验测试 / 关闭 ≥3 个「泰山瞬间」问题 0 条（E） | ≥1–3 名未参与开发者、真人、录屏/原话 | `docs/reviews/C-playtest.md` 记参与者/时长/原话/卡点清单/「愿意再走」；至少 3 个体验问题拿到关闭证据；再跑 C/E gate |
| **P2-2** C-EXIT-4 / D-EXIT-6 / F-EXIT-1 | 目标中端机 1080p 60 fps、p95≤16.7 ms；天气时段帧时/内存 | 目标中端 PC（独显/核显）、真机、Chrome/Edge | 目标硬件读数 + 录屏 + 同一 B6 权威走测 + p50/p95/p99 + 内存；不达标修到达标 |
| **P2-3** F-EXIT-5 / F-MATRIX | Firefox/Safari 26+/iOS/Android/微信/低端真机/真弱网/锁屏恢复 | 真设备/真浏览器/微信环境 | 每平台一行 device+build+结果；明确 pass/fail；不冒称 WebKit= Safari |
| **P2-4** F-EXIT-4 的文化审阅 + 法务签 | 文化顾问审阅 0；许可/版权清单无法律签章（claimed-not-reviewed）；Esri 等非商用数据 | 文化顾问、法务、授权方 | 审阅记录（谁/日期/结论/修改）；许可清单逐项 cleared/pending；未清项是否可发 |
| **P2-5** E-EXIT-1 的资产/内容规模 | 24 套 NPC 模型（现为 24 looks 名册 + 120 轻量 marker）；5–8 内景；10 条支线全量；内容密度 3/100m | 3D 美术、时间；可先 partial（P1 的 pilot/sidequest） | 造型=真模型+骨骼+贴图 24 套；内景 5–8 全可进；密度 ledger ≥3；每种有 e2e |
| **P2-6** E-EXIT-3 / E-EXIT-4 / F-EXIT-6 | RC 内容锁定、缺陷无 P0/P1、全量人工验收 | 内容冻结 + 试玩 + 缺陷分诊 + 时间 | RC manifest + 内容锁 + 缺陷台账 P0/P1=0；全量自动+人工验收报告 |
| **P2-7** B6 的 waiver 债 | exit.portals / exit.bridges / exit.midrange / scope.b3 / scope.b4；B1 candidate-level（102 decisions: 73 candidate-pending-field-validation, 0 accepted）；B2 literal QA（Q-05 270 hits、Q-09 12/89、D-04 1.43×） | 测绘/审签/owner 裁决/真机 | 逐项 owner 审计或数据补齐；keep waived ≠ PASS；不要由本文件擅自撤销 waiver |

### 3.4 P3 · 可选 / 后置 / out-of-scope

- **P3-1** Tauri 2 Windows 壳（F-PWA-7）：PWA 验收后评估，不阻塞发行。
- **P3-2** 远端遥测 / 崩溃报告（F-OPS-1）：当前无遥测，需要 opt-in + 保留期限 + 后端；远端服务与隐私评审。
- **P3-3** 手机完整世界 / 微信完整版：按 development-plan 1.4 节 仅「轻量体验」；当前仅模拟可做。
- **P3-4** 多语言解说 / 语音识别问答 / 3D 空间音频 / 句子级字幕高亮（PANORAMA-AUDIO 第11节）。
- **P3-5** 触摸/手柄真机测试（P1-E6 的实机部分）。
- **P3-6** 全 26 站 hero 美术升级、24 套「真造型」若成本过高，标注为复访内容；先文档化现状，不要夸称。

---

## 4. 可直接排期的「E/F 内容」快赢包（W7 的「补能实施的 E/F 内容」）

> 用户 W7 要求「补能实施的 E/F 内容」。下面按 1–2 轮工作量排 **无外部依赖** 的快赢；括号是上节 ID 与粗估。

| 顺序 | 快赢 | 覆盖的门缺口 | 估 |
|---|---|---|---|
| 1 | **可访问性 5 项**（字幕速度/背景、色弱、单声道、动态压缩）（P1-E5） | E-SYS-2 | M |
| 2 | **成就 6 个 + 明信片导出 + 季节回访提示**（P1-E4） | E-CONTENT-4, E-SYS-7 | M |
| 3 | **许可/隐私/版权清单 + 无遥测声明**（P1-F2） | F-EXIT-4 文档部分 | S–M |
| 4 | **RC 文档 + PWA 回滚 + 缺陷台账**（P1-F3） | F-EXIT-6, F-PWA-6 | M |
| 5 | **perf harness（内存/longtask/stream p99/10 min）+ 本地 baseline**（P1-F1） | F-EXIT-1 可本机部分 | M |
| 6 | **texture 预算 4 站 + inventory disposition**（P1-A1） | 全景 3.3 / D-EXIT-7 | M |
| 7 | **cell ledger + portal/bridge 数据补齐**（P1-D1/D2） | D-EXIT-5, D-EXIT-7 | M–L |
| 8 | **NPC 3 项小缺口**（wake / named 对话 / reload e2e）（P1-E7） | E-NPC-5/6/8 | M |
| 9 | **支线 8 条（design-level + 2 条 runtime e2e）**（P1-E2） | E-CONTENT-2 | M |
| 10 | **内容密度 ledger + 空窗补点**（P1-E1） | E-EXIT-1 | M |
| 11 | **1 个内景 pilot**（P1-E3） | E-CONTENT-1 | L |
| 12 | **全景体验门脚本 + 26 shot baseline**（P1-F4）+ `check:pano`（P1-Q1） | MASTERPLAN 第5节 + C-EXIT-7 | M |

**不要做**（不在本轮、也不应冒充）：假称 F 性能达标；用设计级数据写“已完成”；用 waiver 变更代替修复；往 gate 里加静态“PASS”。

---

## 5. 验收口径总则 & 建议执行顺序

### 5.1 通用验收规则（所有 W / P1 条目）
1. **先有 evidence，再谈完成**：evidence JSON 至少含 `generatedAt / appSha256 / worldContentHash / worldV3Sha256`（视范围）+ 测试命令 + 输入 hash；落 `evidence/`，更新 `docs/plans/*` 或 `docs/gates/*`。
2. **e2e 用真实 UI 输入**（click / keydown / pointer lock / 真实 W/鼠标）；不许只调 debug API 或 `teleportAtS` 就称“玩家可走”。每条 e2e 断言 0 console/page error。
3. **新鲜度**：重冻前确认 gate report 生成晚于最新输入；改 app 就 amend B1 ledger（`appTsSha256`）；改 world 就重跑 after-bypass/probe/walk/corners/topology/disposition/arc ledger → `b1:gate`；不把旧 evidence 装成新。
4. **不得降标准**：不能用「改 threshold」「降 lowestAllowedY」「删断言」使其变绿；修的是行为。
5. **waiver 只保留原范围**；新的 FAIL 不能被旧 waiver 覆盖；literal NOT_DONE 仍保留 literal 字样（`status: NOT_DONE`, `waived: true`）。
6. **不 git**：不 commit / push / tag（`development-plan` 的纪律）。
7. **对照组**：每个 W 都要有“修前失败点”的记录（至少 1 个 before 数字）与“修后通过”；没有 before 就不算修好。

### 5.2 建议执行顺序

| 轮 | 内容 | 退出条件 |
|---|---|---|
| **R0（现在）** | W1–W6 落盘（并行）；W7 本文件 | 5 个 owner 的任务完成；每项有 e2e/证据 |
| **R1** | `P0-G1` 全链重冻 + gate scope 校正（包 `P1-Q1` 的检查入口） | `npm run check` exit 0；B1 29/29；6 gate waiver-aware，literal 仍 NOT_PASS；所有 e2e 最新快照 |
| **R2（1–3 天）** | 快赢 1–6（a11y / 成就+明信片 / legal docs / RC+PWA rollback / perf harness / texture 预算） | 每项 e2e + evidence；无回归 |
| **R3（3–6 天）** | 快赢 7–12（cell/portal ledger、NPC 余项、支线、密度 ledger、1 个内景 pilot、全景体验门） | 每项按 3.2 节各自验收；E-EXIT-1 仍不假 PASS 除非数字到 3/100m |
| **R4（外部排期）** | P2（试玩、真机、法务、文化、RC 终审） | 逐项外部签署/读数；字面门才有机会逐条转 PASS |

### 5.3 建议的「一页状态板」字段（下次复审计）
- 每个 W：`before → after → evidence → PASS/NOT_DONE`；
- 每条 literal gate：`literal → waived → 还缺什么 → 外部/内部`；
- 全景 7 条：`PASS / NOT_DONE` + 证据；
- 数字看板：26 站 / 26 collision / 26 LOD / 52 view / 4 texture 违例 / 0 内景 / 2 支线 / 0.68 density / 0 成就 / 0 gamepad。

---

## 6. 证据索引 & 复核

| 主题 | 文件 |
|---|---|
| 计划 | `docs/development-plan.md`、`docs/plans/PANORAMA-MASTERPLAN.md`、`docs/plans/PANORAMA-POLISH-PLAN.md`（W1–W7 原定义） |
| gate 状态 | `docs/gates/C-status.md`、`D-status.md`、`E-status.md`、`F-status.md`、`B.md`、`B1-status.md` |
| gate 报告 | `evidence/c-gate-report.json`、`d-gate-report.json`、`e-gate-report.json`、`f-gate-report.json`、`b6-b-gate-report.json`、`b6-budget-report.json`、`b1-gate-report.json` |
| 最终验证 | `.tmp/pano-gate-rebind2/final-verification.json`（app e45d…；unit 967；e2e 列表；npm check exit 0） |
| 全景 contract | `evidence/p0-panorama-contract/panorama-gate-report.json`（33/33 pass）、`world-src/panorama/landmark-inventory.json`、`public/data/world.v3.json` |
| 全景 e2e | `evidence/p1-panorama-runtime/panorama-e2e.json`（522/522，含 inputs 哈希） |
| 各专题（局限/未做） | docs/plans/PANORAMA-P0-INVENTORY.md 第9节；PANORAMA-P1-BATCH1.md 第11节；PANORAMA-P1-BATCH2.md 第11节；PANORAMA-LOD-HLOD.md 第9节；PANORAMA-SCENERY-FX.md 第7节；PANORAMA-BACKDROP-VEGETATION.md 第6节；PANORAMA-P2-GROUND.md 第6节；PANORAMA-P2-WALKFIX.md 第8.4节；PANORAMA-P2-DAIMIAO-ROUTE.md 第13节；PANORAMA-ENTRY-VISTA.md 第7节；PANORAMA-CONFIG-UI.md 第8节；PANORAMA-AUDIO.md 第11/13.6节；PANORAMA-P1-AVATAR.md 第10–12节 |
| W1 基线代码 | `src/ui/mapPanel.ts`（272–285, 321, 335–338）、`src/ui/tourOverlay.ts`（110–126）、`src/game/app.ts`（4008–4033） |
| W2 基线代码 | `src/game/app.ts` 2809–2813、2827–2849；`tests/panorama-e2e.mjs` wall 断言 ~690–698 |
| W3 证据 | `evidence/p2-daimiao-route/daimiao-gate-tree-exit-fix.json`；`evidence/pano-entry-vista/entry-vista-e2e.json` |
| W4 基线 | `world.v3 attractions s`：daimiao 0 → daizongfang 694.13；`world-src` 无 street-city；`PANORAMA-P2-GROUND.md` |
| W5 基线代码 | `src/game/playerController.ts` 232, 241, 267–268, 279–311；`src/game/animationState.ts`（grounded / jumpRiseSpeed / jump cue） |
| W6 基线代码 | `src/main.ts` 16, 25–26；`src/game/app.ts` 793, 974–1008, 2702–2704, 3529 |
| 数据（ledger/统计） | `world.v3.attractions[].budget` → 4 violations；`landmark-inventory.stateCounts`；world.v3 license 26/26 claimed-not-reviewed |

**复核（只读，不改文件）建议**：

```powershell
cd D:/project/opensource/shuyou-taishan/openworld
npm run panorama:gate            # P0 contract gate（33/33）
npm run c:gate ; npm run d:gate ; npm run e:gate ; npm run f:gate   # waiver-aware PASS
npm run check:b1                  # B1 29/29
node -e "const v=require('./public/data/world.v3.json'); console.log(v.attractions.length, v.attractions.filter(a=>a.budget.violations.length).length)"
```

（完整 step-by-step 重冻见既有 `docs/gates/B1-s14-snapshot.md`、`.tmp/pano-gate-rebind2/*`；本文件未执行这些命令。）


---

## 6.1 附录 A · literal NOT_DONE → backlog 对照（完整清单）

> 15 条 C/D/E/F literal NOT_DONE + 5 条 B6 waived NOT_DONE。**waived ≠ 已修**。

| gate / 条款 | 一句话现状（基线） | backlog |
|---|---|---|
| C-EXIT-1 | 20 分钟新人试玩 0 条 | P2-1 |
| C-EXIT-3a | 4/20 portal audited；16 未审；旧模型不穿模无专项 | P1-D1 |
| C-EXIT-4 | 目标机 1080p 60 fps/p95 未测 | P2-2 |
| C-EXIT-5 | 首包 / 首可操作 / 流式卡顿无测量 | P1-F1 + P2-2 |
| C-EXIT-7 | 人工验收 0；QA 矩阵旧；截图 baseline 缺；c-slice 无 hash 绑定 | P1-Q1 + P2-1 |
| D-EXIT-5 | 16/20 portal、7-portal 4/7、桥无数据 | P1-D1 |
| D-EXIT-6 | 目标机 60 fps 未测 | P2-2 |
| D-EXIT-7 | 无 per-cell license/source/budget；80/80 gameplay/audio/hlod null | P1-D2 |
| E-EXIT-1 | 密度 0.68/100m（需≥3）；支线 2/10；内景 0；wake 缺；节庆0；24 looks 非 24 模型 | P1-E1–E8 + P2-5 |
| E-EXIT-3 | 无 RC 内容锁定 | P2-6 |
| E-EXIT-4 | 无缺陷台账 / QA / 试玩 / 崩溃·内存回归 | P2-6 + P1-F3 |
| F-EXIT-1 | 目标机性能/内存/流式/长任务未测；LOD/纹理流送清理未做 | P1-F1 + P1-A2 + P2-2 |
| F-EXIT-4 | 无 license/privacy/copyright 清单；文化审阅 0；遥测同意/保留期限缺 | P1-F2 + P2-4 |
| F-EXIT-5 | Firefox/Safari 26+/移动/微信/真机 0 | P1-Q2 + P2-3 |
| F-EXIT-6 | 无 RC 文案/升级/回滚/CDN；无 P0/P1 分诊；无人验收 | P1-F3 + P2-6 |
| B6 exit.portals | 4/20 audited（B waiver） | P1-D1 |
| B6 exit.bridges | 桥无 clearance/断言（B waiver） | P1-D1 |
| B6 exit.midrange | 无目标中端机实测（B waiver） | P2-2 |
| B6 scope.b3 | B3 整体未宣称：UI retry、2D/indoor/HLOD、benchmark lock 等 | P1-A2 / P2-7 |
| B6 scope.b4 | B4 整体未宣称：dynamic obstacles、NavMesh、增量加载等 | P2-7 |
| B1 candidate-level | 102 decisions / 73 candidate-pending-field-validation / 0 accepted（ADVISORY） | P2-7 |
| B2 literal QA | Q-05 270 hits；Q-09 12/89；D-04 1.43×（ADVISORY） | P2-7 |

---

## 7. 边界 / 审计声明

- 本文件只读 + 新增本文件；**没有**改 app / world / world.v3 / collision / gate scripts / evidence / docs/gates；未 git。
- 未运行 npm test/gate；数字来自已落盘的 evidence + 静态读代码。W1–W6 是 in-flight，不在本文验收范围；上表已注明 owner/task。
- 视觉质量（“好不好看”、hero 是否达标）未审计；“26/26 ready”不代表美术质量。
- 对「原因」的判断（W5 support 抖动、W4 街景缺失）来自代码/文档的静态证据；最终以 task-114/task-113 的复现为准。
- 没有新增或修改任何 waiver；是否撤销/重签由 owner/lead 决定。
- 审计时点：2026-12-20 19:11–19:21（Asia/Shanghai）；快照以 `final-verification.json` 的 10:35:03Z 为基线。

_生成：pano-gap-auditor / task-115 · 2026-12-20 · 只读审计后新增。_
