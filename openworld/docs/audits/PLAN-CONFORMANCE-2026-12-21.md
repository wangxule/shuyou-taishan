# 计划符合性审计 · PLAN-CONFORMANCE-2026-12-21

> 审计：`plan-conformance-audit`（team task-134） · 2026-12-21 07:50–08:15 +08（2026-12-20 23:50–00:15Z）
> 对照文本：`docs/development-plan.md`（28,836 B，sha256 `d3abddf3c8ead141`，mtime 2026-12-19 15:39:52 +08，自批准后未改）
> 性质：**只读的独立符合性审计**。未改代码 / 未改 gate / 未重跑会写 evidence 的测试；结论来自 plan 原文 × gate 报告 × evidence JSON × 源码与数据的静态重算。
> 这是审计报告，不是 gate，也不是新的 waiver。不得用它替代任何 gate signoff。
>
> **W42 注（2026-12-21 14:40 +08）**：本文件是 07:55 对 v1 `docs/development-plan.md` 的时点审计（快照 world 7e4c… / 2012082d）。`ONE-TAISHAN-V2.md` 的 Wave1/2 独立验收见 [`W42-ACCEPTANCE-REVIEW.md`](W42-ACCEPTANCE-REVIEW.md)。W31–W40 重烘后旧 gate 数字已 stale（W41 重绑中）——以下数字只作 07:55 历史。

---

## 0. 一页结论（先看这里）

### 0.1 三句话

1. **字面（literal）裁决：NOT PASS。** A–F 只有在 **waiver-aware** 口径才是“绿”：C/D/E/F 的 28 条退出条款 = **13 PASS / 0 FAIL / 15 NOT_DONE（15 全部 waived）**；B6 汇总 = **24 PASS / 0 FAIL / 5 waived NOT_DONE / 4 ADVISORY**；B2 QA 的 `pass=true` 是 `literalPass=false, waiverAwarePass=true`；B1 29/29 是 **candidate-level**（102 decisions / 73 active candidates / **0 accepted**）。不得对外写「A–F 全部通过」「E/F 阶段完成」「60 fps 达标」「无 P0/P1」「24 套 NPC 造型完成」「全部 portal 通过」「全部功能收口完成」。
2. **§1.3「全部功能收口」：未达到。** 按 §1.3 的逐句口径，**10 个域全部是 PARTIAL**——每域都有可复算的实质交付（细节见 §1），但也每域都有至少一条硬缺口：内容密度 0.68/100 m（目标 ≥3）、支线 2/10、可进内景 0、脚部 IK 无、门洞 4/20、桥 0、六层 cell layer 缺 gameplay/audio/hlod（80/80 null）、目标中端机性能/内存/首可操作全部未测、许可/隐私/文化审阅/RC 全无。
3. **§4 量化门：多数未测、少量部分达标。** 可确认的是**全路线可玩性**（533,900 tick 连续往返、0 fall / 0 stuck、25/25 路线站 ±2 m + 岱庙院落、1633/1633 台阶、camera 64,836 poses 0 violations、33 fps 7/7 变体）与 **30/60/120 Hz 一致性**（PlayerController 级）。**未确认**的是所有目标机时间/性能/内存/流式 p99/10 分钟长跑、首包传输、内容密度、无 P0/P1 缺陷。

### 0.2 口径表（literal vs waiver-aware，别混）

| Gate | literal 裁决 | waiver-aware 裁决 | 关键数字（快照 2026-12-20T17:39Z / 2026-12-21 01:39 +08） | 依据 |
|---|---|---|---|---|
| A | 2026-12-19 人工 PASS（历史） | — | 当时 2 routes / 5 cells；**没有机器报告，未对当前 80-cell 快照重绑** | `docs/gates/A.md` |
| B1 | **PASS**（candidate-level） | **PASS** | 29/29；0 FAIL / 0 NOT_DONE；blocking 28/28 | `evidence/b1-gate-report.json` · `docs/gates/B1.md` |
| B2 | **NOT PASS** | PASS（`pass=true`） | `literalPass=false`；Q-05 **272 hits**（literal 0-hit 未达，Q05-G1a waived）；stairs collision 333,581 B vs 232,891 B = **1.4323×**（D-04 waived）；`staticPass=true, physicsPass=true` | `evidence/b2-collider-qa-canonical.json` · `docs/gates/B2.md` |
| B3 | 部分（M4 已切，整体 NOT CLAIMED） | M4 PASS | B3 e2e 26/26；v2 默认；旧 streamer 停用未删；UI retry / 2D / 室内 / HLOD / 基准锁参未宣称 | `docs/gates/B3.md` · `evidence/b3-streamer-v2-e2e.json` |
| B4 | 部分（导航层 DONE，整体 NOT CLAIMED） | 窄口径 DONE | nav 80/80 cells，49,665 nodes / 148,974 edges / 77 portals；all-routes e2e 30/30；NpcWalker e2e 34/34；非 NavMesh、无 dynamic obstacles | `docs/gates/B4.md` · `evidence/b4-allroutes-e2e.json` |
| B6（B 门汇总） | **NOT_PASS** | **PASS** | 33 = 24 PASS / 0 FAIL / 5 NOT_DONE waived / 4 ADVISORY；exit 9/12 PASS，3 waived；scope 0/2 PASS waived | `evidence/b6-b-gate-report.json` · `docs/gates/B6.md` |
| C | **NOT_PASS** | **PASS** | 10 = 5 PASS / 0 FAIL / 5 NOT_DONE waived；health 13 PASS / 7 WARN / 0 FAIL | `evidence/c-gate-report.json` · `docs/gates/C-status.md` |
| D | **NOT_PASS** | **PASS** | 8 = 5 PASS / 0 FAIL / 3 NOT_DONE waived；health 15/15 | `evidence/d-gate-report.json` · `docs/gates/D-status.md` |
| E | **NOT_PASS** | **PASS** | 4 = 1 PASS (E-EXIT-2) / 0 FAIL / 3 NOT_DONE waived；health 18/18 | `evidence/e-gate-report.json` · `docs/gates/E-status.md` |
| F | **NOT_PASS** | **PASS** | 6 = 2 PASS (F-EXIT-2/3) / 0 FAIL / 4 NOT_DONE waived；health 37/37 | `evidence/f-gate-report.json` · `docs/gates/F-status.md` |

- **被 waiver 的 literal NOT_DONE 共 20 条**：C-EXIT-1/3a/4/5/7（5）· D-EXIT-5/6/7（3）· E-EXIT-1/3/4（3）· F-EXIT-1/4/5/6（4）· B6 exit.portals/exit.bridges/exit.midrange/scope.b3/scope.b4（5）。**waived ≠ 已修**，这些条款的 `status` 仍是 NOT_DONE。
- **不在退出条款里、但同样不是 literal PASS 的债**：B2 Q-05 272 hits + D-04 1.4323× 预算（`literalPass=false`）；B1 candidate-level（102 decisions / 73 active candidates / 0 accepted）；B3/B4 文档自述“整体不宣称”；4 条 B6 ADVISORY（B2 literal、G4 13-col 6 high/1 zone、B1 candidate、per-tick streaming witness 缺）。
- **waiver 来源与边界**：C `C-OWNER-WAIVER-2026-12-20`（owner 原话「允许进入 D」）；D/E/F 长期授权 + 各自 owner waiver；B6 `B6-OWNER-WAIVER-2026-12-20`。scope-limited、不继承（C 的 waiver 不替 D 作证），`--no-waiver` 负控仍是 exit 1 / literal NOT_PASS。详见 `docs/gates/*-owner-waiver-*.md`。

### 0.3 自动化的真实强度（可信的部分）

以 2026-12-20T17:39:09Z 的 `final-verification.json` 为准（app `f7c9d6a1…` / world `7e4c5242…`）：`npm run check` exit 0；**unit 1019 = 1017 pass / 2 skip / 0 fail**；typecheck 0；world validate 0 errors（warnings 242）；B1 29/29；B6 24P/5 waived/4 adv；C/D/E/F waiver-aware PASS。e2e：c-slice **309/309**、d-mainline **450/450**、e-npc **72/72**、e-save **32/32**、f-save-ui **89/89**、pwa **42/42**、b3 **26/26**、b4 **30/30**、b4-npc **34/34**、b5-wire **40/40**、panorama **523/523**、site25-enter **209/209**、map-entry **221/221**、guard **54/54**、gate-exit **19/19**、single-route **25/25**、street-city **78/78**、w16 **28/28**、w17 **44/44**、w18 **62/62**、pines **48/48**、entry-vista **77/77**、config-ui **53/53**、audio **44/44**、autoguide **47/47**、avatar-visual **121/121**、avatar-app **70/70**（07:45 W14 改后）等——**都是真浏览器/真测试跑出来的，不是文字 PASS**。

同时要看到这些数字的边界：全部是 headless Chromium / dev host；没有目标中端机；没有真人试玩；waiver 覆盖的 20 条 literal NOT_DONE 仍在；C-qa 的 QA 矩阵（限速/WebKit/弱算力）仍是 2026-12-19 的旧证据（`p1-webkit.json` / `p1-cpu-throttle.json`，C-qa-status `ev.qa.matrix = WARN`）。

### 0.4 快照与审计时点（可复算）

| 对象 | 值 |
|---|---|
| `docs/development-plan.md` | 28,836 B · sha256 `d3abddf3c8ead141…` · mtime 2026-12-19 15:39:52 +08 |
| `public/data/world.v2.json` | 472,383 B · sha256 `c214814abe65aaa7…` · contentHash **`7e4c5242ed684f3a`** · 3 routes / 80 cells · sMax 9887.018595794769（sourceSMax 10412.2） |
| `public/data/world.v3.json` | 1,017,281 B · sha256 `56ee29871ff232d6…` · attractionsHash `5e201d612ccc6f97…` · 26 attractions · 52 views |
| `public/data/generated/full-profile.json` | 1,720,291 B · sha256 `2d09eb0687e58b28…` · 13,042 rows |
| `src/game/app.ts` | 248,241 B · sha256 `f7c9d6a12630e55a…`（== B1 ledger appTsSha256） |
| `world-src/gameplay/d-mainline.content.json` | 137,672 B · sha256 `c4bcd6b76d018538…` · 4 quests / 26 stages / 26 stamps / 85 codex |
| `package.json` | 8,275 B · sha256 `aabb65123c0586dd…` |
| gate reports | B1 17:38:37.420Z · B6 17:39:08.716Z · C 17:39:08.971Z · D 17:39:09.129Z · E 17:39:09.248Z · F 17:39:09.402Z · final verify 17:39:09.445Z · extras 17:41:42.147Z（UTC） |
| **晚于 gate 的改动** | `src/game/avatarVisual.ts` 103,079 B · sha256 `cd58350783420811…` · mtime 2026-12-20T23:45:51Z（07:45 +08）——W14 披风默认移除；同批 `tests/avatar-app-e2e.mjs` 70/70、avatar-visual 121/121、avatar unit 63/63；**未重新过 gate**（app.ts/world hash 未变） |

**关于“用户提供的完整开发计划（与 docs/development-plan.md 应同版）”**：在 openworld 及可读仓库目录中未找到第二份计划全文（全文 grep `全部功能收口` / `量化门禁` 只命中 `docs/development-plan.md` 与引述它的 status/backlog）。本报告以磁盘上的 `docs/development-plan.md` 为准（sha 自 12-19 未变）。若用户会话中的原文与它有差异，需先 diff 再采信本报告的条款编号。

**方法/限制**：① 只读；未跑会修改 evidence 的脚本，未跑 gate（数字取自已落盘报告并做了静态一致性抽查）；② 直接重算 world 层数 / cell 大小 / dist JS gzip / 内容实体计数；③ 源码只读抽查用于 §5.2；④ 没有做新的人工试玩、目标机测量或视觉评审。

---

## 1. §1.3「全部功能收口」逐域核查

> 判定词：**达标** = 有可复算证据支撑该句；**部分** = 有实质交付但缺一条以上；**未达** = 无实现/无证据；**未证** = 仓内无证据可判，不写成达标。
> 注意：本节是审计判断，不是 gate 判定；`waiver-aware PASS` 只进入 §2，不会把这里的「未达」洗成「达标」。

### 1.3.1 世界与路线 — 部分

| 完成口径 | 状态 | 实际 + 证据 | 缺口 |
|---|---|---|---|
| 10,412.2 m 御道全线 | 达标（reparam 等价） | `full.sMax = 9887.018595794769` = **弧长**；`sourceSMax = 10412.2` 保留在 full-profile / 预算报告。`g2.arcLength` PASS，B6 连续 0→sMax→0 走测通过 | 对外数字要写明「10,412.2 源-s / 9,887.02 弧长 s 是同一路线」；不能再拿 10,412.2 当运行时 s |
| 26 站可达可停留 | 部分 | B6：25/25 路线站双向 ≤2 m（max gap 0.52 m）+ 岱庙院落（s<284）由 panorama 覆盖；W22 `pano-site25-enter-e2e` **209/209**（26 站逐页 enter→courtyard→wall）；D-mainline 450/450 | 「可达」= 走过 s±2 m / teleportAtS 进站；**不是** 26 个物理停点实体；「可停留」的 stop 交互用 s-proximity/teleport 模型；无 26 印台/NPC 实体 |
| 六类 hero 区 | 部分 | D 之后 PANORAMA 已把 **26 站 landmark** 做成有 LOD0/LOD1/HLOD/collision、可 enter、可走场院；W8 209/209、W9 terrain-fusion 17/17、W16 28/28、landscape 44/44 | D-status 仍写「0/6 达 D 级」（未按 PANORAMA 重审）；**没有 hero 区 Lock / 预算 / 定版**；W8 自述 15 站 guide 仍穿墙（1.15 m 走廊 carve 保走，非改线绕行） |
| 主路及安全支线 | 主路达标 · 支线未达 | 主路 66 cell 走测通过；地形/台阶/门洞等主线在 | **无安全支线**：无 branch route / 经石峪支线路线数据；D 内容只有站名/文案级提及 |
| 近景 1 m 级设计与碰撞 | 部分 | 26/26 站 collision 合计 ~36.4 MB（shell trimesh + ground + tree cylinder + boundary）；W8 结构壳 129,998 tris + 433 树柱；步行区 1.15 m carve | 无「1 m 级设计」的量化账本；collision 全为 designed（900/900），非实测；主路 carve 残留；门洞/桥不完整（见 1.3.4） |
| 46 m DEM 只做远山 | 未证 | `landscapeBackdrop` 用旧站 512×512 SRTM（23.7 km）分级网格 + corridor blend + DEM 侵蚀；`pano-landscape-e2e` 44/44 | 仓内未找到 46 m DEM 数据/口径的验证；无法按字面判达标 |

### 1.3.2 烟火街市 — 部分（缺口较大）

| 完成口径 | 状态 | 实际 + 证据 | 缺口 |
|---|---|---|---|
| 244.9 m 街段 | 达标 | `street` route s 1652.6→1897.5 = 244.9 m；3 cell；c-slice 309/309 | — |
| 104 开间全量重做 / 统一 PBR | 未证 | 全文 `开间` 在 openworld 只出现于 plan 与 portal 调研；无 104 开间账本/重建前后对照。W4 另建 348 m / **162 铺面** 的 `city-street`（8 类业态），是用户后加的岱庙→岱宗坊街景，**不能顶替** C 街市的「104 开间」指标 | 没有逐开间清单、PBR 前后证据或「104」计数；不能宣称达标 |
| 三坊一门净空正确 | 部分 | 已审 4 个街段 portal 的双向 clearanceS 通过：`hongmen-arch`（s=1898, 2.95×2.6）、`kongzi-denglinchu-fang`、`tianjie-fang`、`yitianmen-fang`；C-EXIT-3b/3c/3d PASS | **4/20 source portal objects**；16 未审（红门宫 3 侧门 + 岱庙 12 + 南天门 1）；「旧模型不穿模」无专项断言 |
| ≥10 种可辨店型/招牌 | 未达 | W4 city-street 有 **8 类**店招（16 个 sign 文案：8 匾 + 8 幌）与 162 铺面；该数字 <10 类；C 街市 104 开间的店型未点名 | 无 ≥10 类店型/招牌的清单；W4 是新增街段，不是 C 街市本体 |
| ≥3–5 家可进 hero 内景（最终 5–8 家） | **未达** | world.v2 / v3 无 interior cell（80 cells 只有 route；无 `kind: interior`）；无入口 interaction / 独立加载；`interiorCells 0` | 0/3–5；`interior` 的加载/碰撞/存档/逃生口全套未建 |
| 有店主的临街店可对话/消费/盖章 | 部分 | C 内容有 2 shops + wallet/交易 + 5 named NPC 名册；C-slice e2e 有商店/钱包；D 内容 26 站 seal/stamp | 无「店主绑定临街店 → 对话 → 消费 → 盖章」一条龙的场景证据；NPC 是轻量 marker / 日程，不是门店 owner 实体 |

### 1.3.3 角色与镜头 — 部分

| 完成口径 | 状态 | 实际 + 证据 | 缺口 |
|---|---|---|---|
| 第一/第三人称 | 达标 | `settings.viewMode`；`avatar-app-e2e` 70/70 含 third/first 切换（`V`） | 切换是直接切，无 blend/不跳变专项（C-status 曾记） |
| 走/快走/慢跑/跑/冲刺 | 达标 | 1.35 / 2.2 / 3.4 / 5.0 / 6.0 m/s；`playerB5.test` + `b5-wire-e2e` 40/40；连续加减速 | — |
| 跳跃落地、上下坡、上下阶 | 达标 | B5 coyote/input buffer/landing；`animationState` 与 `avatarVisual` 接线；W5 grounding 滞回（21/21） | 无独立 fall/land clip；落地用 Jump 截断（avatar 文档自述） |
| 动画状态机 | 达标 | `src/game/animationState.ts` → `avatarVisual.ts` 已接线；8 个 clip + `KneelMocap`；63 avatar unit、87 animationState unit、avatar-visual 121/121；`animationState.test.mjs` 已在 `test:unit`（50 个文件之一，1019 总数含它） | 无逐帧视频 QA；C-status 仍写「未接 app / 未进 test:unit」是旧文 |
| 脚部 IK | **未达** | 全仓无足底 IK；avatar 文档明写「无足底接触 IK」；仅有手臂两骨 IK（合十/作揖） | 未做 |
| 速度匹配 / 迟滞 | 达标 | animationState 时标/速度带；avatar e2e | — |
| 披风/斗笠等已有 v2 资产经审核后接入 | **未达** | 实际接入的是旧站 v3「泰山行者·云阶」GLB（80 骨/8 clip）；无 v2 资产来源/许可审核记录；**2026-12-21 07:45 W14 起披风默认移除**（用户反馈跑动脱体），仅 `cloak:true` opt-in；斗笠/礼仪动作在 | 「v2 资产经审核」无来源审计；披风默认不再显示；W13 数字人反馈（task-122）仍 pending |
| 弹簧臂不穿墙 | 部分达标 | camera sweep 64,836 poses / 23,514 blocked / **0 violations**（80 collider docs）；camera e2e 24 samples / 288 poses / 0；`exit.camera` PASS | 用单射线 + 0.22 m 球，非连续证书；只测 collider-proxy；不覆盖纯视觉几何 / 近平面；blocked 率 36% 是期望内 |

### 1.3.4 物理与导航 — 部分

| 完成口径 | 状态 | 实际 + 证据 | 缺口 |
|---|---|---|---|
| 独立碰撞代理（地面/台阶坡面/墙/柱/栏杆/门/桥/水/危险区） | 部分 | collider-proxy-v1 覆盖 79/80 cell（full-000 collision=null，岱庙场院由 landmark collision 独立提供）：896 proxies / 1,355,300 B；语义 ground 79 / solid 457 / rail 360；**door 0 / water 0 / trigger 0**；26 站 landmark collision ~36.4 MB（shell/ground/tree/boundary） | full-000 没有 v2 collision layer（靠 landmark 数据，数据层不完整）；door/water/danger 语义无使用；semantic 未用全 |
| 全部牌坊/红门宫门洞/桥面/台阶可走 | 部分 | 4/20 portal audited 双向通过；3 段 1633/1633 台阶 + 栏杆挡（Q-09）通过；B2 Q-07 rise 0.18 ≤0.2 / run 0.32 ≥0.3 | **16/20 portal 未审**（含红门宫 3 侧门）、**桥无 clearance 数据集/断言**、B6 exit.bridges NOT_DONE waived |
| 分块导航，NPC 可跨 cell 寻路 | 达标（窄） | 80/80 navigation layer；49,665 nodes / 148,974 edges / 77 portals；`b4-allroutes-e2e` 30/30；`npcWalker.test` full 66 cells 305,457 ticks 0 fall/stuck；`b4-npc-e2e` 34/34 | 3-lane 路点图，**不是 NavMesh / Recast**；无 dynamic obstacles / 净空过滤；seam bridges 仅 query-level |
| 30/60/120 Hz 与掉帧行为一致 | 达标（Controller 级） | `playerB5.test`：同时间输入轨迹 30/60/120 Hz 位置差 <1e-6 m、jump 高差 <1e-3 m、落地 ≤1/30 s；B6 fps33 7/7；FixedStepClock 追帧上限 5 | 这是 PlayerController 单测，不是全套 app 30/120 Hz 运行；高刷屏真实显示未测 |

### 1.3.5 流式与资产 — 部分（六层/HLOD/纹理压缩是最大缺口）

| 完成口径 | 状态 | 实际 + 证据 | 缺口 |
|---|---|---|---|
| 全线 cell 分层 visual/collision/nav/gameplay/audio/HLOD | **部分** | 我从 world.v2 重算：**visual 79/80、collision 79/80、navigation 80/80；gameplay 80/80 null、audio 80/80 null、hlod 80/80 null**（唯一 null visual/collision 是 full-000） | 「六层」只到三层；validate-world 242 warnings 正是 80×3 null；v3 attractions 的 26 个 hlod 文件存在但 `landmarkRuntime` 的 `LandmarkLodKey` 只有 `lod0|lod1`，**hlod 不加载** |
| 预取/取消/重试/缓存/卸载/引用计数 | 达标 | `worldStreamer.test` 48 tests：dedupe、abort、timeout/stall、backoff 400→800、terminal fail + retry、lease/refcount、LRU 预算、teleport hold、route switch；`probe-streamer-v2` 26/26（含注入 500 → 3 次 → freeze → retry → resume） | **无 UI 重试入口**（B3 自认未宣称）；无逐 tick gate 见证（B6 advisory） |
| LOD0/1/2/HLOD | 部分 | 26/26 attractions：lod0 276.4 MB 合计、lod1、hlod ≤2k；4 站 lod0 超 texture；LOD0 198k (daimiao) 等 | 无 LOD2；**hlod 不接 runtime**；`landmarkLodDistanceM` 只控 lod0/lod1 切换 |
| 贴图压缩、静态合批、实例化 | 部分 / 未达 | `ancientPines.ts` / `roadsideVegetation.ts` 有 instancing；landscape 植被实例化 | **无 KTX2/Basis 纹理压缩**（全仓搜无）；4 站 textureMaxDimension 超 2048（daimiao 4096、jingshiyu 4096、tangmoya 2552、wuyueduzun 2304）；无整体合批账本 |
| 按章节下载 | 部分 | PWA 3 个 route 级 chapter：street 12 files/14.2 MiB，stairs 57/99.9 MiB，full 220/159.6 MiB；street/stairs 离线 e2e 通过（717 / 664 ms 重载） | 「章节」是 route 级不是四章；**full 159.6 MiB 只单测，不走 e2e 真下载/断网**；无断点续传/取消 |

### 1.3.6 玩法与内容 — 部分

| 完成口径 | 状态 | 实际 + 证据 | 缺口 |
|---|---|---|---|
| 主线「一日登顶」四章 | 达标 | 4 quests / 26 stages / 82 objectives / 33 dialogues / 59 interactions / 85 codex；`d-mainline-e2e` 450/450（26 站 milestone、4 章、reload 续玩）；`dMainline` 14/14 | e2e 用 `teleportAtS` s-proximity，不是物理走到 26 站；无障碍/文化审校未完 |
| 26 站印章与图鉴 | 达标 | 26 stamps、26 regions、26 stops、26 seals、85 codex（station 26 / inscription 35 / tree 14 / culture 6 / chapter 4） | 设计级文本；名义 s 锚；无场景实体 |
| ≥36 处石刻/题刻与古树名木 | 达标（design-level） | inscription 35 + tree 14 = **49 ≥36**；全 240 实体 `designLevel:true` | 文字/年代/树龄为草稿，未做文化顾问校核、无新增 source 引用清单 |
| ≥10 条支线 | **未达** | 现有支线 **2/10**（`cslice.side.tea`、`cslice.side.market`）；指定题材（松石铭记 / 等一场日出）0 | 差 8 条 |
| 图鉴/摄影/分享/发现式快速回访 | 部分 | codex、photo 模式（P 键进/出、canvas PNG 导出）、地图 26 站点击直达（W1 221/221）、单路线入口（W6 25/25） | **分享明信片 0**；photo 是 canvas 原始分辨率，无明确 2K 导出；无「发现式快速回访」/季节回访 |
| 经济与商店 | 部分 | shop + wallet + 2 shops + 交易 e2e（c-slice） | 不是 26 站范围经济；无「店主绑定临街店」全链（同上） |
| 所有文案有来源或设计级标注 | 部分 | 240/240 designLevel:true；guide 21 条公开来源；attraction license 26/26 `claimed-not-legally-reviewed` | 无文化审校；无全量来源账本；部分 W 文案无引用 |
| 每 100 m ≥3 可感知点（§4） | **未达** | 67 interactions / 98.87 百 m = **0.68/100 m**（d-mainline 59 = 0.60）；无 density ledger | 差约 230 个点；无 see/hear/do/keep 分类账 |

### 1.3.7 活的世界 — 部分

| 完成口径 | 状态 | 实际 + 证据 | 缺口 |
|---|---|---|---|
| 游戏内 24 小时 | 达标 | `timeWeather` 50 tests（24h normalize、midnight rollover、day arithmetic）；HUD；设置可关时间 | — |
| 晴/阴/雾/雨/雨后/云海/雪 + 四季 | 达标（核心） | 6 weather 状态机 + 4 季 + wetness + snow-only-winter；sceneryFx 云海；weatherVisual e2e；night moon settings 26/26 | 云海是 weather-weighted 视觉，不是 gameplay 事件；无首日全天气端到端观感 |
| 日月、雾、湿度和声音联动 | 部分 | sun/moon 模型、fog、wetness、8 层声景随 weather/time/season/wind；`sceneryFx` e2e 60/60 | 「朝向」声场未见；无逐项感官/听感验收；湿度无画面 PBR 联动全链 |
| 晨钟暮鼓、开收市、节庆事件 | 部分 | NPC 日程有 stall/closeStall（开/收摊）5 活动；晨钟在文案/配乐名 | **无晨钟暮鼓定时事件系统、无节庆、无 wake**；`NPC_ACTIVITIES` 5/6 |
| ≥18–24 套 NPC 造型 / 6 职业 / 5 命名 / 街市同时 ≥12 可见 | 部分达标 | 30 cast · 24 looks · 6 professions · 5 named；10:00 23 visible / 27 active；09–17 采样 min 13；e2e 72/72 | 24 looks 是 **design-level 名册 + 120 个轻量 marker mesh**，不是 24 套模型；NPC 交易/任务条件未全绑 |
| 日程/避让/LOD | 达标 | npcSchedule 55 tests；npcPopulation LOD 3 档+hysteresis+maxVisible+yield；reload e2e 72/72；b4-npc 34/34 | 缺 wake 活动；单本「街市摊主」日程 |

### 1.3.8 音频与呈现 — 部分（音频本体是全项目最强的一项）

| 完成口径 | 状态 | 实际 + 证据 | 缺口 |
|---|---|---|---|
| Web Audio 总线（Master/Music/Ambience/SFX/Voice/UI） | 达标 | `audioBus` + 6 bus + ducking + pause/resume + volumes；unit、e2e | — |
| 随海拔/朝向/天气/时段的环境声 | 部分 | 8 层声景：山风/林鸟/虫鸣/溪流/飞瀑/街市人声/庙钟/雨，按路段+时段+季节+天气+风力混合；audio e2e 44/44 | 未见「朝向」驱动；无听感验收 |
| 分材质脚步、钟声、溪水、瀑布、街市人声 | 达标 | `avatarFootsteps`（stone/stairs/earth）；8 层声景含全部；6 首原创曲；26 站 10.4 分钟解说（113 cue）；封禅史 7 段、诗咏 | earth 在 app 内目前不触发（doc 自述）；脚步是合成音非实录；听感验收 0 |
| 最小 HUD、启动/加载/暂停/设置/对话/图鉴/地图/拍照 | 达标 | 全部 UI 存在并有 e2e：c-slice 309、map 221、photo、settings、codex、dialogue；入口/加载/标题 W14 copy audit | 部分布局/文案仍设计级；无障碍不完整（见 1.3.9） |

### 1.3.9 存档与包容 — 部分

| 完成口径 | 状态 | 实际 + 证据 | 缺口 |
|---|---|---|---|
| IndexedDB 版本化自动存档 | 部分 | SAVE_VERSION 2、checksum、revision lineage、lineage 校验；**默认 localStorage** 多槽；IndexedDB adapter 仅 fake-IDB 单测（opt-in，未接 app 默认） | IDB 非默认路径；跨浏览器未测 |
| 导出/导入、备份、迁移 | 达标 | save v1→v2 迁移、多槽、导出/导入、备份环、corrupt 原文保留、quota 不静默清；61 迁移单测、e-save 32/32、save-ui 89/89 | 迁移链只到 v2；无降级/回滚 writer |
| 画质/灵敏度/FOV/字幕/晕动/色弱/文字大小 | 部分 | quality 预设 3 档、renderScale、viewDistance、landmarkLod、sensitivity、fov、showSubtitle、reducedMotion、textSize（normal/large）、highContrast、time/weather/moon 开关、音量 6 轨 | **无色弱模式、无字幕速度/背景、无单声道/动态压缩**；无 a11y 完整矩阵 |
| 键盘全流程 | 达标 | 键盘可完成标题→玩游戏→pause/photo/dialogue/地图；11 动键重映射 + 持久化；e2e 覆盖 | 无屏幕阅读器/焦点环专项 |
| 手柄与键位重映射 | 部分 | 11 action 键位重映射（`cMapKeybinds` unit 17 + e2e 36）；c-slice 309 | **手柄 0**：`src` 无 `gamepad`/`getGamepads` |
| 拍照 2K 导出与分享明信片 | 部分 | photo 模式 + `canvas.toDataURL(image/png)` → `<a download>`，e2e 截图；photo 模式 23 条 | 未写明 2K；**无明信片合成/分享/水印**；无相册持久化 |

### 1.3.10 发行与运维 — 部分 → 多数未达

| 完成口径 | 状态 | 实际 + 证据 | 缺口 |
|---|---|---|---|
| PWA 与离线章节 | 部分（F-EXIT-2 literal PASS） | manifest + SW + 3 route 级 chapter + 配额/删除/更新 toast；`f-pwa-e2e` 42/42、pwa unit 12/12、buildId b-a05acc2f5a28；street 12 / stairs 57 离线重载成功 | 不是四章；full chapter 159.6 MiB 未 e2e 断网；无回滚到上一版；无断点续传 |
| 内容哈希、版本化 manifest、缓存更新/回滚 | 部分 | world contentHash / buildId / PWA 缓存版本 / 旧 shell 删除 / 更新提示 | **无上一版构建保留/回滚**；无 CDN 部署说明；无版本化 release manifest |
| 隐私说明、可选遥测与崩溃信息 | **未达** | 仓内无 `docs/legal` / privacy / telemetry 文档；telemetry=0；错误只本地 `errors[]` + fatal layer | 隐私说明 0；遥测 0；崩溃报告 0；保留期限 0 |
| 许可清单 | **未达** | 无 docs/legal/LICENSE-INVENTORY；`world-src/sources.json` 17 sources；26/26 attraction license = `claimed-not-legally-reviewed` | 无完整许可/版权清单；无文化审阅；Esri 类非商用数据未替换 |
| Tauri 2 Windows 壳（可选） | 未做（可选） | — | 计划明确「可选后置」，不阻塞 |
| CI、自动数据验收、性能与截图回归 | 部分 | `npm run check` / `check:e2e` / 各 gate 脚本本地可跑；baselines/a 12 张人工基线 | **openworld 无 .github workflow**（父仓 ci.yml 只跑旧站）；无自动截图 diff；无性能回归；QA 矩阵 throttle/WebKit 是 12-19 旧证据；C 之后截图未入 baseline |
| 发布候选 | **未达** | 无 RC / 版本文案 / 升级说明 / 回滚 / CDN；无缺陷台账 / 人工验收 / P0–P1 分诊 | F-EXIT-6 全 waived |

### 1.3 小结

- 10/10 域都有可复算的实质交付，**0/10 域可在字面上判「全部完成」**。
- 强项：主路线与走测（B1/B6）、碰撞代理 + 导航（B2/B4）、26 站 landmark 场域（PANORAMA）、音频体验、存档迁移、PWA 离线基础、26 站主线内容（design-level + teleport e2e）。
- 最大缺口集中在：**内容密度/支线/内景**、**性能/内存/首可操作/流式时延**、**portal/桥/许可/文化审阅**、**六层 cell layer + HLOD + 纹理压缩**、**无障碍/手柄/明信片**、**真人试玩/缺陷台账/RC/浏览器矩阵/CI**。

---

## 2. A–F 阶段门退出逐条核查（literal vs waiver-aware）

### 2.1 总表

| 门 | 是否有可自动复算的 report | literal 结果 | waiver-aware | 主要依据 |
|---|---|---|---|---|
| A（2026-12-19） | 否，人工表 | **历史 PASS**（当时）；未对当前快照重绑 | — | `docs/gates/A.md` |
| B1 | 是 | **PASS 29/29**（candidate-level） | PASS | `evidence/b1-gate-report.json` |
| B2 | 是 | **NOT PASS**（`literalPass=false`） | PASS | `evidence/b2-collider-qa-canonical.json` |
| B3 | 部分（自述） | M4 PASS；整体 **NOT CLAIMED** | — | `docs/gates/B3.md` |
| B4 | 部分（自述） | 导航层 80/80 cutover DONE（窄）；整体 **NOT CLAIMED** | — | `docs/gates/B4.md` |
| B6（B 门汇总） | 是 | **NOT_PASS**（5 waived blockers） | **PASS** | `evidence/b6-b-gate-report.json` |
| C | 是 | **NOT_PASS**（5 waived） | **PASS** | `evidence/c-gate-report.json` |
| D | 是 | **NOT_PASS**（3 waived） | **PASS** | `evidence/d-gate-report.json` |
| E | 是 | **NOT_PASS**（3 waived） | **PASS** | `evidence/e-gate-report.json` |
| F | 是 | **NOT_PASS**（4 waived） | **PASS** | `evidence/f-gate-report.json` |

**A–F 结论**：`A–F 已通过` 只在「B6/C/D/E/F 的 waiver-aware 汇总 + B1 真 PASS + B2/B3/B4 窄口径」下成立。**逐字面而言，B（B6）、C、D、E、F 都是 NOT_PASS**；B2 也不是 literal pass。**A 门是 12-19 的一次性人工表，不是当前 snapshot 的复验**（A 的验收对象是「5 个 cell」，现在是 80 个 cell / 26 landmark；其 4 象限 smoke / WebKit / CPU throttle 证据仍是旧快照）。

### 2.2 A 门（历史）

- 原文验收：schema/哈希/引用、5 cell 一键重建、四象限回归 + WebKit + 流式事件、tsc + 生产构建、无生产调试全局、来源许可 + confidence、两候选修法 ADR。
- `docs/gates/A.md` 逐条自判 PASS，并记录技术债（app.ts ~750 行、无自动像素 diff、CPU throttle 不稳定）。**无 `A-gate-report.json`，无自动复算**；后续 snapshot 变更未重绑。
- **本次裁决**：仅作为「该历史时点达到」的记录；**不能作为当前 1.3/§4 达标的证据**。按现在的标准重看，A 的「5 cell」已过时，A 遗留的 QA 矩阵/截图 diff 债务从未清。

### 2.3 B1（29/29 PASS，candidate-level）

- **通过项**：29/29 PASS（0 FAIL / 0 NOT_DONE / 0 advisory）：world validation、evidence snapshot chain、after-bypass zero + binding、probe binding、walk bidirectional/repeatability/perTickTrace/continuousRoundTrip/robustness/ciWired、g2 arcLength/maxSlope/stepAngle/minTurnRadius/selfIntersectionEndpoints、stairs QA、stations mapping/reachability/wired/sNearestCurrentMonotonic、portals coverage、g1 decisionsInManifest/fullRouteProvenance、g4 visualSource、g7 gateWired。
- **关键数字**：walk 双向；B6 的 roundTrip 533,900 tick、0 fall / 0 stuck / 0 teleport；25/25 路线站 ±2 m + daimiao courtyard；1633/1633 步；camera 64,836 poses 0 violations；33 fps 7/7。
- **必须一起写的限定**（来自 B1.md / B6 advisory）：
  - **candidate-level**：102 decisions / 73 active candidates / **0 accepted**；73 条 `candidate-pending-field-validation`。B1 不是测绘/设计验收。
  - G4 visual 13-col 全肩扫描：walkable band 0 flagged，但 **6 high / 1 zone** 余留。
  - walk robustness 只证 lookAhead 1.0–2.0（**2.5 会 stuck**）；33 fps 是 FixedStepClock 帧节奏（非真实渲染帧率验收）。
  - portal coverage 是按 W-P1 范围 waiver（4 个街段 portal）；不是 20 portal 全覆盖。
  - g2 阈值是 owner 签 W-R1（minTurnRadius 1.5 等），不是实测所得。

### 2.4 B2 · ColliderProxy v1（waiver-aware PASS）

- `status=complete, pass=true, staticPass=true, physicsPass=true`；`literalPass=false, waiverAwarePass=true, waived=true`。
- 当前 canonical QA：`waivedFailures = [Q-05: hits=272, groundSelfLocal=272, minHeadroomM=0.0201]`；Q-05 判 waiver（Q05-G1a）；**Q-09 89/89 `literalPass=true`**（Q09-R1 方向化 grounded 判据已被纳入）；`failures=[]`，warnings=3。
- **D-04**：stairs collision 333,581 B vs budget 232,891 B = **1.4323×**，其中 over-budget waived（不是预算 PASS）。world 总 collision 1,355,300 / 2,426,147 = 55.86%。
- **文档瑕疵（必须指出）**：`evidence/b6-b-gate-report.json` 的 `adv.b2.literal` 条目标题/描述还留着旧数字「Q05-G1a (375 hits), Q09-R1 (13/90 literal)」，同一检查的 `data` 已是 272 / 89；`exit.seams` 的 detail 还写「Q09-R1 reverse grounded literal fails retained 89/90 literal」。当前 canonical QA 的 `q09.literalPass=true`、waiver 只 applied Q05-G1a。**以 canonical QA JSON 为准，B6 文字要修**（不是数据假，是叙述 stale）。
- 其他数字：896 proxies / 79 cells（full-000 无 collision layer，见 §1.3.4）；provenance 900 items 全部 `designed`（measured 0）；Q-07 riseMax 0.18 ≤0.2, runMin 0.32 ≥0.3；Q-08 truth table pass。

### 2.5 B3 / B4（窄口径 DONE；整体自述 NOT CLAIMED）

- **B3**：M4 默认 `WorldStreamer v2` 对 street/stairs/full 全部生效，旧 `streetWorld`/`stairsWorld` 已不在 app 引用链（但文件未删，M5 只停用）；`b3:e2e` 26/26；`probe-streamer-v2` 含失败注入（500 → 3 次 → cell.failed → simulate 冻结 → retryStreaming → 恢复）。**文档自述仍缺**：UI retry、2D/室内/HLOD、benchmark lock、完整 requiredLayers 三元组（实际 requiredLayers 是 collision+navigation）。
- **B4**：80/80 navigation layer；49,665 nodes / 148,974 edges / 77 portals；`b4:e2e` 30/30；`b4:npc:e2e` 34/34；NpcWalker 单测跨 66 cell 305,457 tick，0 fall/stuck。**自述不宣称**：非 Recast NavMesh（3-lane 路点图）、无 dynamic obstacles / 净空过滤。

### 2.6 B6 / B 门（waiver-aware PASS，literal NOT_PASS）

- 33 checks = **24 PASS / 0 FAIL / 5 NOT_DONE waived / 4 ADVISORY**；exit 组 12 = 9 PASS / 3 waived；aggregate 14/14；scope 0/2（waived 2）。
- 5 个 waived blocker（`B6-OWNER-WAIVER-2026-12-20`，scope-limited）：**exit.portals**（4/20 audited）、**exit.bridges**（无数据/断言）、**exit.midrange**（无目标中端机）、**scope.b3**、**scope.b4**。
- 4 ADVISORY：`adv.b2.literal`、`adv.visual13col`、`adv.b1.candidate`、`adv.perTickStreaming`。
- B 门 literal 未达的还有：portals/bridges 无全覆盖、无目标机实测、B2 literal QA 债、B1 candidate debt。**不能把 B6 的 waiver-aware PASS 写成「B 门字面通过」**。

### 2.7 C 门退出条款（5 PASS / 5 NOT_DONE waived；literal NOT_PASS）

| 条款 | literal | 一句话 | 缺口 |
|---|---|---|---|
| C-EXIT-1 20 分钟新人试玩 | NOT_DONE · waived | `docs/reviews` 只有 b1-bypass-review；无 playtest | 0 条真人记录 |
| C-EXIT-2 无软锁 | PASS | c-slice 309/309；B6 533,900 tick 0 fall/stuck | 无真人/对抗 fuzz；对话后需点一下重获 pointer lock（有提示） |
| C-EXIT-3a 门洞问题 0 | NOT_DONE · waived | 4/20 portal audited；16 未审（含红门宫 3 侧门） | 旧模型不穿模无专项 |
| C-EXIT-3b 台阶问题 0 | PASS | 1633/1633；B2 Q-07；B6 exit.stairs | waiver-aware 口径（B2 literal false；Q-05 272 hits；D-04 1.43×） |
| C-EXIT-3c 栏杆问题 0 | PASS | Q-09 stairsRail push 0.172 m ≤0.5；Q-08 | 同上 waiver 口径 |
| C-EXIT-3d 镜头问题 0 | PASS | camera sweep 64,836 poses 0；e2e 288 poses 0 | 单射线+0.22m 球；非连续；不覆盖视觉几何 |
| C-EXIT-4 目标中端机 1080p 60fps / p95≤16.7ms | NOT_DONE · waived | 无目标机测量；budget=baseline-only | dev-host baseline 非验收 |
| C-EXIT-5 首包/首可操作/流式卡顿达标 | NOT_DONE · waived | 无 network trace / cold-warm / p99 / 10 分钟 / 内存 | 5 类测量全缺 |
| C-EXIT-6 存档继续正确 | PASS | c-slice 的 reload 检查；后续 E/F save v2 更强 | C-status 仍写「只有 localStorage 单槽」是旧文；其**未被 C 快照复验**的新 save 不在 C 门数据里 |
| C-EXIT-7 所有已完成功能有验收记录 | NOT_DONE · waived | 自动门/gate 已接；缺人工验收/试玩、C QA 矩阵、截图 baseline、hash binding | C QA 矩阵是 A 期旧证据 |

### 2.8 D 门退出条款（5 PASS / 3 NOT_DONE waived；literal NOT_PASS）

| 条款 | literal | 证据 / 缺口 |
|---|---|---|
| D-EXIT-1 机器人 0→10412→0 不卡不掉不跳门槛 | PASS | B6 roundTrip 533,900 tick，0 fall/stuck/teleport，jump:false；s=弧长 9887.02；candidate 级 |
| D-EXIT-2 26 站全可到 | PASS | 25/25 路线站双向 ≤2 m + daimiao courtyard；W22 209/209 |
| D-EXIT-3 4 章主线 + 26 站印章 | PASS | 4 quests / 26 stamps；dMainline 14/14；app 450/450；**e2e 用 teleportAtS**、world gameplay layer 80/80 null |
| D-EXIT-4 每站 1 个停点 | PASS | 26 stops / 26 seals / 26 stops objectives；同上 teleportAtS |
| D-EXIT-5 全部 portal 通过 | NOT_DONE · waived | 4/20 audited；7-portal 4/7；**桥无数据** |
| D-EXIT-6 基准机 60 fps | NOT_DONE · waived | 无目标中端机 1080p 测量；dev host only |
| D-EXIT-7 每 cell 有许可/来源/预算 | NOT_DONE · waived | 80 cells 无 cell 级 license/source/budget；gameplay/audio/hlod 80/80 null；stairs 1.4323×；26/26 license claimed-not-reviewed |
| D-EXIT-8 无「空有模型无互动」站 | PASS | 26/26 design-level stop+seal+stamp+region+codex；app e2e；无 26 个实体印台/停点；停点触发是 s-proximity |

另：D 阶段「六类 hero 区」在 D-status 里仍为 **0/6 达 D 级**（§5.1）；D 之后 PANORAMA 的 26 landmark 已实质推进场景/碰撞/可进入，但**没有重审/重判 hero 区 D 级**。D 的「LOD/HLOD/贴图压缩/实例植被/建筑合批全部 NOT_DONE」也被 PANORAMA 部分改写（26 站 LOD/HLOD 文件、植被 instancing 已有），但 cell 层 hlod 仍空、HLOD 未接 runtime、纹理压缩未做。

### 2.9 E 门退出条款（1 PASS / 3 NOT_DONE waived；literal NOT_PASS）

| 条款 | literal | 证据 / 缺口 |
|---|---|---|
| E-EXIT-1 内容密度与 NPC/事件数量达标 | NOT_DONE · waived | 密度 0.68/100m（需≥3）；支线 2/10；内景 0；日程 5/6 缺 wake；节庆 0；24 looks 非 24 模型 |
| E-EXIT-2 对话/任务/商店/收集/Save migration 回归通过 | **PASS** | unit 1017/1019；c-slice 309；d-mainline 450；e-npc 72；e-save 32；typecheck 0；SAVE v2 |
| E-EXIT-3 发布候选内容锁定 | NOT_DONE · waived | 无 RC / content lock / 冻结哈希 |
| E-EXIT-4 无 P0/P1 缺陷 | NOT_DONE · waived | 无 defect ledger / QA 轮次 / 60–90 分钟试玩 / 崩溃·内存回归 |

### 2.10 F 门退出条款（2 PASS / 4 NOT_DONE waived；literal NOT_PASS）

| 条款 | literal | 证据 / 缺口 |
|---|---|---|
| F-EXIT-1 性能/内存/LOD/纹理流送达标 + 报告入库 | NOT_DONE · waived | dev-host baseline only；无内存/流式 p99/10 分钟；LOD/纹理流送清理未做 |
| F-EXIT-2 PWA 离线基础 | **PASS** | f-pwa-e2e 42/42；f-pwa-unit 12/12；build b-a05acc2f5a28；precache 313；street 12 / stairs 57 离线 |
| F-EXIT-3 存档迁移/导入导出/损坏恢复/错误边界/离线提示 | **PASS** | e-save 32；save-ui 89；fatal layer；offline banner |
| F-EXIT-4 许可/隐私/版权/文化审阅/遥测同意 | NOT_DONE · waived | 0 份 legal 文档；26/26 license claimed-not-reviewed；文化 0；无遥测/期限 |
| F-EXIT-5 浏览器/设备矩阵 | NOT_DONE · waived | Chrome headless 四象限 4/4；WebKit 4/4 方向性（旧）；Firefox/Safari 26+/iOS/Android/微信/真机 0 |
| F-EXIT-6 发布候选 / 版本文案 / 回滚 / CDN / 人工验收 / 无 P0P1 | NOT_DONE · waived | 无 RC、无回滚、无 CDN、无缺陷台账、无人验收 |

### 2.11 文档与证据一致性检查（审计发现的 caveat）

1. **gate 之后有未再过 gate 的改动**：`avatarVisual.ts` (cd583507) + avatar e2e/test 在 2026-12-20T23:45–23:47Z 更新（W14 披风默认移除），gate 报告仍是 17:39Z 的 snapshot。app.ts / world hash 未变，故 B1 snapshot 仍匹配；但 E/F 的 freshness（“最新输入 mtime”）可能判 stale，需重跑 gate 才可称“当前快照”。**本报告按 gate 快照判 gate，按最新 hash 判现状（并在对应处标注 W14）**。
2. **C-status/C-qa-status 的 scope 段已过时**：仍写「NPC 只有 1 个日程摊主」「动画状态机未接 app」「声音仅 2 条 drone」「无 NPC」等，已被 E/PANORAMA 大幅超越（30 cast/23 visible、avatar 接 animationState、6 乐章/8 声景/26 站解说）。`ev.animation.state` 还写「未接 app」。**不能引用这些旧段当当前事实**。
3. **README 顶部仍是 A 阶段文案**（「阶段 A 进行中（2026-12-19）」「P1 首轮」），与当前默认 full/mainline、26 站、PWA 等状态矛盾；快速开始还指向旧入口。
4. **B6 的 B2 文字 stale**（375 hits / 13/90）与 canonical QA（272 / 89）不符，见 2.4。
5. **D-status 的 scope 段是 PANORAMA 之前的**（六 hero 0/6、LOD 完全 NOT_DONE）；E-status 的密度等部分是 PANORAMA 之后、但同样未涵盖 26 landmark/音频/avatar 的新数字。**gate 的 exit 条款计数仍是当前，scope 叙述需人工重审。**
6. **W22 自述一轮偶发 flake**（bixiaci wi1 stuck 142 tick，无法复现，4/4 隔离通过）；最终 209/209。`audio-autoguide` 也曾 flake（0.28<0.3），重跑 47/47。**不是隐瞒，但属于残余 flaky 风险**。
7. **文档重复版本很多**（docs/plans 100+ 文件、多个过时数字），本审计只以 gate report 的 `generatedAt` 为「当前」；更早的 snapshot 数字（如 9869.63 → 9887.02 的 sMax、373 hits → 272、10,412 等）需要读者自己核对代际。

---

## 3. §4 量化门禁逐项核查（目标 → 现状）

> §4 的抬头写得很清楚：**「目标，需目标中端机实测，不是当前成绩」**。下面严格按这条判：无目标机实测的一律「未测」，不拿 dev-host / headless 数字冒充达标。

| # | 量化项 | 硬目标 | 实测 / 现状（快照） | 裁决 | 依据 |
|---|---|---|---|---|---|
| 4.1 | 首可操作 | 中端 PC 50 Mbps：冷 ≤10 s；热 ≤3 s | **未测**。仅 dev-host 无节流 smoke 启动 `wallReadyMs`：street standard 1107 / high 934；stairs standard 1024 / high 875 ms；**不是默认 full/mainline 的首可操作**，无 cold/warm 区分、无 50 Mbps 限速 | 未测 | `b6-budget-report.walk.smokeStartup`；C-EXIT-5 |
| 4.2 | 首包 / 首屏 | 能开始走的最小集 ≤15–20 MB（压缩传输）；初始 JS ≤2–3 MB gzip | 我重算 `dist`：**初始 chunk `index-JuFXvsQc.js` 3,530,085 B raw / 894,538 B gzip**（在初始 JS 线内）；全 dist JS 218 files 5,350,532 B / 1,371,445 B gzip。**首包传输量无 network trace 测量**。PWA 章节 raw：street 14.2 MiB / stairs 99.9 MiB / full **159.6 MiB**（不是「最小集」的实测） | 部分（JS 线内；首包未测） | 重算 `dist/assets`；`public/pwa-chapters.json` |
| 4.3 | Cell | 3–10 MB；2–3 并发；有取消/重试；下一 cell 提前 ≥150 m；保留身后 50–100 m；一次失败不丢已有进度 | 我重算 80 cell：**最大 cell（visual+collision）6.02 MiB（street-b），28 cell >3 MiB，0 cell >10 MiB**；1 个 cell 的 visual/collision 为 null（full-000）。并发上限 **2**（B3）。取消/重试：有（U-08/09/10/11 + 注入 500 的 e2e）。窗口：street 85/40、stairs 70/20、**full 300/100** → **street/stairs 的 150 m 提前量与 50 m 保留量不达标**。注入 500 → 3 attempts → 冻结 → retry → resume，`fallRespawns 0` | 部分 | 重算 world.v2；`b6-budget-report.streaming.policy`；`probe-streamer-v2` |
| 4.4 | 性能 | 中端独显 1080p 60 fps、p95 ≤16.7 ms；WebGL2 中端核显 720–1080p 30–60；手机约 30 fps | **未测**。仅 dev-host headless 观察：probePerfObserved avgFps 7.8 / p95 250 ms（headless，**不是验收**）；smoke 四象限 4/4；无手机/低端机 | 未测 | `b6-budget-report.walk.probePerfObserved`、`.gap`；D-EXIT-6/F-EXIT-1 |
| 4.5 | 流式卡顿 | p99 ≤50 ms；每 10 分钟 >33 ms 卡顿 0；无「可走空 cell」 | **无 p99 / 无 10 分钟长跑**。只有末态计数器：attempts 135 / cancels 65 / evictions 59 / **stalls 0** / retries 0 / dedupe 127；「可走空 cell」是 gate-level（每 tick await coverage；无逐 tick streaming 见证 → B6 advisory） | 未测（gate-level 部分） | `b6-budget-report.streaming.observedEndState`；`adv.perTickStreaming` |
| 4.6 | 内存 | 标准档 ≤1.5–2 GB；高画质 ≤2.5–3 GB；加载后不持续增长 | **未测**（b6 gaps 明写 memory budgets not measured；无 JS heap / CDP 指标） | 未测 | `b6-budget-report.gaps`；F-EXIT-1 |
| 4.7 | 全路线可玩 | 0→10412.2→0；26 站；全部 portal/桥/台阶；0 非法 fall/respawn；0 死卡 | **主走测 PASS**：533,900 tick = 272,055 正向 + 261,845 反向，0 fall / 0 stuck / 0 teleport；25/25 路线站 ±2 m + daimiao courtyard；1633/1633 台阶；栏杆 push 通过；camera 0 violation。**portal 4/20、桥 0 → 未全达** | 部分（核心走测过；portal/桥未达） | `evidence/b6-b-gate-report.json` exit.roundTrip/stations26/stairs/rails；D-EXIT-5、B6 exit.portals/bridges |
| 4.8 | 时间一致性 | 30/60/120 Hz 相同输入状态误差容差内；镜头不穿实体；门洞/栏杆通过 | `playerB5.test`：同时间输入 30/60/120 Hz → 位置差 <1e-6 m、jump 高差 <1e-3 m、落地 ≤1/30 s；B6 fps33 7/7；camera 64,836 poses 0 violations；**门洞仅 4/20**；栏杆通过 | 部分（controller 达标；portal 缺口） | `tests/unit/playerB5.test.mjs`；`b6-budget-report.camera`；`exit.camera/stairs/rails` |
| 4.9 | 内容密度 | 每 100 m ≥3 可感知点；街市/全路线指标见 §1.3；所有资产有 source/license/confidence | **0.68/100 m**（67 interactions ÷ 98.87 百 m，d-mainline 59 = 0.60）< 3，无 density ledger；无 per-cell license/source/budget（80/80 空）；26/26 attraction license = claimed-not-legally-reviewed；collision provenance 900/900 = designed（0 measured）；4 站 texture 超 2048 | 未达 | E-status E-EXIT-1；D-EXIT-7；重算 world.v3 budget |
| 4.10 | 完成质量 | 无 P0/P1 缺陷；全自动测试绿；人工试玩记录；存档可迁移；无生产 `window.__*` 依赖 | 自动化：**绿**（check 0 / unit 1019 / 各 e2e/gate）；存档 v1→v2 + 多槽 + 备份/导入导出 = 通过；production dist 静态检查：`installApi` 只作为死码定义出现 1 次，无调用、`__openworldApp` 不存在（但**无新一轮生产 surface 运行时探针**）；**无 defect ledger、无人工试玩 → 「无 P0/P1」无法断言** | 部分 / 未达 | final-verification；重算 dist；`docs/reviews`；C-EXIT-1/E-EXIT-4/F-EXIT-6 |

**§4 小结**：10 项中 **0 项可判完全达标**；5 项「部分」（4.2 首包 JS 线内但首包未测；4.3 Cell 大体线内但窗口不达标；4.7 全路线核心过但 portal/桥未达；4.8 controller 过但 portal 缺；4.10 自动化绿但无试玩/缺陷台账）；其余 5 项未测/未达（4.1/4.4/4.5/4.6/4.9）。**不要拿 dev-host 数字代替目标中端机验收**。

---

## 4. §5.2 故障边界（「必须有测试」逐条核查）

> 判据是「**必须有测试**」。按测试/代码实际存在性判；不是把「有设计」当「有测试」。

| §5.2 条目 | 状态 | 已有测试 / 代码证据 | 缺口 |
|---|---|---|---|
| ① cell 下载失败/超时/取消/乱序/重复：指数退避、只留一 request、失败可重试、不步进缺 collision/nav 的 cell | **基本覆盖** | `worldStreamer.test` 48 tests：U-06 dedupe（50 ensure 共享一次）、U-08 abort（queued/loading，晚到 resolve 不 commit）、U-09 stall 3s / timeout 15s / 3 次 terminal、U-10 backoff 400→800、U-11 terminal 3 次 + retry()、U-13 dispose、U-15/16 teleport；`probe-streamer-v2` 26/26 里注入 500 → 3 attempts → cell.failed → simulate freeze（0 fallRespawn）→ retryStreaming → resume；U-04/05 gate 不等于全部 layer 齐 | **无 UI 重试入口**（B3 自述未宣称）；「乱序」只有 seq/abort 的机制，无专门乱序 e2e；无浏览器断网下载失败 e2e（只有 500 注入） |
| ② 跨边界快速回退/反复横跳/传送/回起点：不闪退、不重复 body、不遗留 mesh/material；新 cell 未就绪前暂停物理并以 HLOD/遮蔽填补视觉 | **部分** | `worldStreamer.test` U-15 teleport hold（旧 cell 保留到新 gate ready；abort 旧 in-flight；连续 teleport 只认最后一次）、U-16 teleport 失败回滚、U-17 10 次边界往返无 reload/evict/leak、U-18 switchRoute；U-13 disposal order/抛错继续 dispose；`probe-streamer-v2` reset/evict；app 用 `ensureCoverage` gate 住前一步 | **无 HLOD/遮蔽填补**（hlod 80/80 null 且 runtime 不加载）；无「暂停物理 + cover」的实现，只有 gate 等待；无重复 body/material 泄漏的专项计数断言（dispose 单测为主） |
| ③ 标签隐藏、失焦、pointer lock 失败/丢失、全屏拒绝、移动端触摸：明确暂停/继续/回退；不能靠 pointer lock 才能开始 | **部分 · 缺口大** | pointer lock 丢失 → `paused`（app.ts:1183–1208）；pointer 未锁定时有「点击画面继续」tip（3199–3207）；`begin()` 先 transition('playing') 再 requestPointerLock（3132–3168）→ 不依赖 lock 开始；全屏拒绝 try/catch toast（3185–3191）；`input.ts:84` window blur 只清键 | **无 visibilitychange / 失焦自动暂停**（只有 pwa/register.ts 监听 visibility）；**无 pointerlockerror 处理**；**无移动端触摸**（`src` 无 touch 路径）；这些场景**没有任何 e2e**；`blur` 仅清键不清时间/不暂停 |
| ④ 低 fps/掉帧/高刷：固定 tick 不受渲染帧率影响；有限追帧上限；掉落/超时处理有日志 | **覆盖** | `fixedStep.ts`：accumulator clamp 0.25s、**maxCatchupTicks=5**、`droppedTicks` 计数并在 perf diagnostics 暴露（app.ts 4244/4462）；`playerB5.test` 30/60/120 Hz；B6 `exit.fps33` 7/7 变体；`probe-full-route-walk` 有 fps33 | 高刷 120 Hz 真实显示未测；droppedTicks 只在 perf/诊断，无持久日志；无 longtask 报告 |
| ⑤ WebGL 上下文丢失/WebGPU 设备丢失：停表、恢复界面、清 GPU 资源、不重复 init；WebGPU 不可用回退 WebGL2 | **未达** | WebGPU 首次不可用 → WebGL2：`quality.ts` `probeWebGPU` + `createRenderer` 回退；smoke 四象限（WebGPU/WebGL2）4/4；`normal` 能跑 | **全仓 `src` 无 contextlost / deviceLost 监听（grep 0）**：无停表、无恢复 UI、无 GPU 资源清理、无 e2e/单测；无 WebGPU fallback 的专项测试（只有 smoke 两档都跑） |
| ⑥ 存档损坏/旧版本/配额满/无痕模式/跨版本：备份读取、迁移失败回退、导出恢复提示，不静默清进度 | **覆盖好** | `saveMigration.test` 61 tests：v1→v2、corrupt main→backup、无 backup 不删原文、quota 失败保留旧档、null storage no-op、多槽、导出导入、checksum、未知/未来版本拒绝；e-save 32/32；f-save-ui 89/89（错误提示/导出导入）；`SaveService` localStorage fallback | IndexedDB adapter 非默认路径（仅 fake-IDB 单测）；跨浏览器未测；无「无痕模式」专项（no storage safe 已测） |
| ⑦ 任务/交互重复触发、冷却、退出对话/拍照/暂停后状态错误：事件幂等、one-shot flag、事务式效果；存档只在稳定点写入 | **覆盖** | `gameplayCore.test`：start 幂等、interactions cooldown、once 持久阻断、失败 effect 回滚、inventory 集合幂等、integrated 两 quest 各完成一次；c-slice e2e 含 pause/photo/dialogue 退出；d-mainline 450/450 含 reload；save on pointer-unlock/pagehide 等稳定点 | 无对抗性 fuzz；dialogue.cancel 仅单测；「存档只在稳定点」是约定（pointer-unlock/pagehide/节点）无逐次审核 |
| ⑧ NPC 卡住/引用未释放/跨 cell 目标不存在：超时重寻路、降级为停留、离区池回收；不能把 NPC 胶囊并进静态碰撞 | **部分** | `npcWalker.test`：stuck watchdog（stuckWindowTicks 不前进 → stuck 事件/state）；tampered path 抛错、null path reset；`npcRuntime.test` failed start 保留当前 walker；NpcWalker 是 kinematic（非 Havok）；未把 NPC 加入 collider（设计如此）；npcPopulation LOD/hysteresis/maxVisible/yield-player + reload e2e | **stuck 后无自动 repath**（只到 state=stuck）；无「跨 cell 目标不存在」专项；无引用释放/池回收的断言证据；无 NPC stuck 的 e2e 注入 |
| ⑨ 时间/天气边界：读档/跨日/时区、脚本与随机优先级、不可用退化成晴；关键日出/云海可脚本保证 | **覆盖（除脚本保证）** | `timeWeather.test` 50 tests：midnight rollover、season wrap、save legacy/unknown weather salvage、forceWeather 覆盖 schedule（timed/indefinite）、unknown→clear、weather transition/snow only winter、120 天覆盖 6 态；npcSchedule 55 tests 含 midnight/weather 转换；`timeWeather.ts:19` 明示 **in-world time only, no wall clock, no timezone** → 「时区」不适用 | **无「日出/云海脚本保证」的测试**（只有公式/权重/视觉 e2e）；无「读档跨日」的整 app e2e（单测有 save salvage） |

**§5.2 小结**：9 条中 **5 条覆盖较好**（①④⑥⑦⑨）· **3 条部分**（②③⑧）· **1 条未达**（⑤ context loss）。`§5.2` 原句「必须有测试」按字面没有完全满足。最需要先补的三项：**WebGL context lost / GPU device lost**、**visibilitychange 失焦暂停 + pointerlockerror + touch**、**NPC stuck 后的 repath/降级 + HLOD 遮蔽**。

---

## 5. Top gaps（按影响×可关闭性排序）

| ID | 缺口 | 受影响的门 / § | 建议的最小关闭动作 |
|---|---|---|---|
| G-01 | **literal 门债 20 条 waived NOT_DONE + B2 literal + B1 candidate**；对外却容易被读成「全过」 | C/D/E/F 退出、B6、B2、B1 | 对外口径永远写「waiver-aware PASS / literal NOT_PASS」；逐条列出 20 个 waived ID；`--no-waiver` 留作负控。撤销 waiver 才叫过。 |
| G-02 | **目标中端机与所有 §4 时间/性能/内存/流式时延未测** | C-EXIT-4/5 · D-EXIT-6 · F-EXIT-1 · B6 exit.midrange · §4 4.1/4.4/4.5/4.6 | 目标机（或明确标注「外部不可得」）做 1080p 标准档：冷/热首可操作、p50/p95/p99、10 分钟长跑、JS heap；写 `evidence/perf-harness`；不要用 dev-host 数字当验收。 |
| G-03 | **内容密度 0.68/100 m vs ≥3；支线 2/10；内景 0/5–8；节庆/晨钟暮鼓/ wake 缺；24 looks 只是轻量 marker** | E-EXIT-1 · §1.3 玩法/活世界 | 先做 `content-density` 账本（see/hear/do/keep 去重 + 空窗清单）；补 8 条支线、1 个 interior pilot；补 wake/节庆；把「24 造型」措辞改为「24 looks 名册 + marker」。 |
| G-04 | **portal 4/20；桥 0 数据；16 未审（含红门宫 3 侧门）** | C-EXIT-3a · D-EXIT-5 · B6 exit.portals/bridges · §4 4.8 | 建 `portal-clearance.json`：20 条逐条 s/宽/高/source/confidence/clearanceS；对可达 portal 用真实 collision 双向穿行；桥（云步桥/漱玉桥）至少补 2 条数据 + 断言；不能证的就保持 NOT_DONE。 |
| G-05 | **world.v2 六层只到三层：gameplay/audio/hlod 80/80 null；v3 的 26 个 hlod 不接 runtime；无纹理压缩；4 站 texture >2048；stairs collision 1.4323×** | §1.3 流式与资产 · D-EXIT-7 · F-EXIT-1 | cell 层至少补 hlod（或显式「不适用」账本）；landmarkRuntime 接真 hlod 档；KTX2/减面 4 站；per-cell ledger 手账（license/source/budget note）；超预算保持显式记录不抹掉。 |
| G-06 | **无障碍不完整 + 手柄 0 + 无明信片/2K 明示** | E-SYS-2/E-SYS-3/E-CONTENT-4 · §1.3 存档与包容 | 补字幕速度/背景、色弱（color matrix/CSS filter）、单声道、动态压缩；`gamepadInput.ts` + fake-pad 单测 + e2e；postcard 合成（≥1024/2K，含站名）、share。 |
| G-07 | **许可/隐私/版权/文化审阅 0；26/26 license claimed-not-legally-reviewed；无 docs/legal** | F-EXIT-4 · §1.3 发行与运维 | 建 LICENSE-INVENTORY / PRIVACY / COPYRIGHT；逐项状态（cleared/pending）；写「当前无远端遥测」；文化审阅仍为外部债务，不能写成已审。 |
| G-08 | **20 分钟/60–90 分钟真人试玩 0；无 defect ledger / P0–P1 分诊；无 RC / 回滚 / CDN；浏览器矩阵仅 Chromium headless** | C-EXIT-1/-7 · E-EXIT-3/-4 · F-EXIT-5/-6 | 建 `docs/reviews/DEFECT-LEDGER.md`；补本地 Firefox/移动模拟（标注不是真机）；PWA 上一版 build 保留 + rollback；RC+回滚文档。真机/真人是外部依赖，保持 NOT_DONE。 |
| G-09 | **§5.2 边界：WebGL context loss 完全无处理；visibilitychange 不暂停；pointerlockerror 无；touch 无；NPC stuck 无 repath；HLOD cover 无** | §5.2 ③⑤⑧② | 逐项补最小测试：模拟 `webglcontextlost` → 停表+恢复层；`visibilitychange`→pause、visible→resume tip；`pointerlockerror`→提示；mouse/touch 小按钮；npc stuck→state+repath/timeout 降级；至少把 3 条最缺的补上。 |
| G-10 | **证据/文档卫生**：README 还写「阶段 A 进行中」；C-status/ D-status / E-status 的 scope 文案落后于 PANORAMA；B6 adv.b2.literal 文字 (375/13-of-90) 与 canonical QA (272/89) 不一致；07:45 的 avatar W14 改动晚于 gate；W22 有 1 次偶发 flake | 全部门 · 审计可信度 | 统一改 README/gate scope 文案；重跑 E/F gate（freshness）；修 B6 文字；在 gate snapshot 中记录 avatar W14；W22 flake 写进已知风险。**这些不改数值，但会让人误信**。 |
| G-11 | **「六类 hero 区」未重审/D 级；「104 开间」无账本；「46 m DEM」无从验；「主路 15 站穿墙 carve」仍在；「1 m 级设计」无计量** | §1.3 世界与路线 / 烟火街市 | 生成 hero 区 re-adjudication 表（26 站/六区）；街市 104 开间清单；W8 的 carve 残留补改线；不要口称 D 级 / 104 / 46 m 达标。 |
| G-12 | **QA 矩阵与 CI**：openworld 无 `.github` workflow；C 后的 WebKit/throttle 未重跑；baselines 只有 A 的 12 张；无截图 diff；无性能回归；`c-slice-e2e.json` 无 hash binding | C-EXIT-7 · F-EXIT-1 | 把 existing suites 接进 CI（注意 `check:e2e` 会写 evidence）；补截图 baseline manifest + diff；e2e 报告内嵌 app/world sha；定 QA 矩阵。 |

### 5.1 对外可以说 / 不能说

- **可以**：「A–F gate 在 owner scope waiver 下 waiver-aware PASS；B1 29/29 candidate-level；B6 24 PASS/5 waived/4 advisory；C 5P/5w、D 5P/3w、E 1P/3w、F 2P/4w；全路线 533,900 tick 双向 0 fall/stuck；26 站 landmark 可进入 209/209；自动测试 1019 unit + 全套 e2e 绿。」
- **必须附带**：「literalVerdict 仍为 NOT_PASS；20 条 waived NOT_DONE 仍是 carry-forward debt；性能/内存/目标机/试玩/许可/文化审阅/portal/bridge/内容密度尚未达标。」
- **不能**：「A–F 全部通过」「E/F 阶段完成」「60 fps 达标」「无 P0/P1 缺陷」「24 套 NPC 造型完成」「全部 portal 通过」「104 开间全部重做」「六类 hero 区 D 级达标」「全部功能收口完成」「26/26 release-ready」。

### 5.2 最短的下一步（若只做 5 件）

1. **修文档口径**（半天）：README 顶部；C/D/E/F scope 文案；B6 adv.b2 文字；在 gate report 上标注 avatar W14 之后重跑 freshness。
2. **把 §5.2 的 3 个空白补成测试**（1–2 天）：contextlost 恢复、visibilitychange 自动暂停 + pointerlockerror、NPC stuck repath。
3. **portal/bridge 数据补齐 + 一条真双向穿行**（1–2 天）。
4. **内容密度账本 + hero 区/104 开间 re-adjudication**（先诚实记账，不先吹达标）。
5. **目标机性能/首可操作 harness**（即使拿不到中端机，也把「未测」写成可复算的缺口报告）。

---

## 6. 证据索引（可回查）

| 主题 | 文件 |
|---|---|
| 计划原文 | `docs/development-plan.md`（sha `d3abddf3…`） |
| gate 结论 | `docs/gates/C-status.md` · `D-status.md` · `E-status.md` · `F-status.md` · `B1.md` · `B2.md` · `B3.md` · `B4.md` · `B6.md` · `A.md` |
| gate JSON | `evidence/b1-gate-report.json` · `b6-b-gate-report.json` · `c-gate-report.json` · `d-gate-report.json` · `e-gate-report.json` · `f-gate-report.json` · `b2-collider-qa-canonical.json` |
| 预算/量化 | `evidence/b6-budget-report.json` · `evidence/b1-arc-reparam.json` · `test-results/world-v2-validation.json` · `public/pwa-chapters.json` · `dist/`（重算） |
| waivers | `docs/gates/C-owner-waiver-2026-12-20.md` · `D-owner-waiver-2026-12-20.md` · `E-owner-waiver-2026-12-20.md` · `F-owner-waiver-2026-12-20.md` · `B6-owner-waiver-2026-12-20.md` · `B2-owner-decisions.md` · `B1-owner-decision-2026-12-19.md` |
| 走测/流式/导航 | `evidence/b-full-route-probe.json` · `evidence/b-full-route-walk-extras.json` · `evidence/b-full-route-walk-trace.json.gz` · `evidence/b3-streamer-v2-e2e.json` · `evidence/b4-allroutes-e2e.json` · `evidence/b4-npc-e2e.json` · `evidence/b6-camera-collision.json` · `evidence/b6-camera-e2e.json` |
| C/D/E/F e2e | `evidence/c-slice-e2e.json` · `evidence/d-mainline-e2e.json` · `evidence/e-npc-runtime-e2e.json` · `evidence/e-save-migration-e2e.json` · `evidence/f-save-ui-e2e.json` · `evidence/f-pwa-e2e.json` · `evidence/d-mainline-integration.json` |
| PANORAMA / W 系列 | `evidence/p1-panorama-runtime/panorama-e2e.json`（523/523） · `evidence/pano-w8/pano-site25-enter-e2e.json`（209/209） · `evidence/pano-polish-travel/*` · `evidence/pano-polish-street/pano-street-city-e2e.json` · `docs/plans/PANORAMA-W22-SITE25-ENTRY.md` · `docs/plans/PANORAMA-POLISH-BACKLOG.md` |
| 内容/世界数据 | `public/data/world.v2.json` · `public/data/world.v3.json` · `world-src/gameplay/d-mainline.content.json` · `world-src/route-stations.json` · `public/data/generated/full-profile.json` |
| 最近快照汇总 | `.tmp/pano-gate-rebind2/final-verification.json` · `final-verification-extras.json` · `S16-W22-final-summary.md` |
| 源码（§5.2） | `src/game/fixedStep.ts` · `src/game/input.ts` · `src/game/app.ts`（pointer lock/fullscreen/installApi） · `src/game/quality.ts`（WebGPU fallback） · `src/world/worldStreamer.ts` · `src/game/npcWalker.ts` · `src/world/timeWeather.ts` · `src/game/avatarVisual.ts` |
| 单测 | `tests/unit/worldStreamer.test.mjs`（48） · `tests/unit/playerB5.test.mjs` · `tests/unit/saveMigration.test.mjs`（61） · `tests/unit/gameplayCore.test.mjs` · `tests/unit/timeWeather.test.mjs`（50） · `tests/unit/npcSchedule.test.mjs`（55） · `tests/unit/npcWalker.test.mjs` · `tests/unit/animationState.test.mjs` |

### 6.1 只读复算命令（不写 evidence 的）

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
node scripts/validate-c-gate.mjs --no-waiver   # literal 负控 → exit 1
node scripts/validate-c-gate.mjs --json
node scripts/validate-b1-gate.mjs --json      # 只读（不传 --report）
node -e "const w=require('./public/data/world.v2.json');let n={visual:0,collision:0,navigation:0,gameplay:0,audio:0,hlod:0};for(const r of w.routes)for(const c of r.cells||[])for(const k of Object.keys(n))if(!c.layers[k])n[k]++;console.log(w.contentHash,w.routes.map(r=>r.id+':'+r.cells.length).join(' '),n)"
```

期望：`--no-waiver` exit 1（literal NOT_PASS）；`--json` verdict PASS/literalVerdict NOT_PASS；B1 29/29；world 输出 `7e4c5242ed684f3a full:66 street:3 stairs:11 { visual: 1, collision: 1, navigation: 0, gameplay: 80, audio: 80, hlod: 80 }`。

---

## 7. 审计边界与不做的事

- 本报告是 **plan-conformance audit**（task-134），不是 gate/signoff，不修改任何 waiver、阈值或 evidence。
- 只写本文件（`docs/audits/PLAN-CONFORMANCE-2026-12-21.md`）；未改代码、未改 gate、未 git。
- 没有跑会改写 evidence 的 e2e；数字来自 17:39Z 的 final-verification 与之后落盘的 W22/avatar 证据；静态重算的 dist 大小/层数/内容计数在文中标注「重算」。
- 没有做真人试玩、目标机测量、文化/法务审阅、视觉审美评价。
- 审计时点：2026-12-21 07:50–08:15 +08。**若在此之后 repo 再变，请重新 hash 核对 §0.4 的快照表。**

_plan-conformance-audit · task-134 · 只读审计报告 · 2026-12-21_
