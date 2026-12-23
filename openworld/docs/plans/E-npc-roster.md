# E NPC 人口名单 · 24 造型 / 6 职业 / 5 命名 / 街市同时 ≥12 可见（设计级）

> task-80 · 阶段 E「P4 生活世界与内容」· 2026-12-20 · owner **e-npc-roster**
> 交付（全部**新文件**）：`world-src/npc/e-npc-roster.json`、`src/game/npcPopulation.ts`、`tests/unit/npcPopulation.test.mjs`、本文件 `docs/plans/E-npc-roster.md`。
> 状态：**设计级**数据 + 纯逻辑模块 + 单测 + 文档。未改 app / world / 既有文件 / package.json；未执行 git。
> 本文的 s 都是 street 域名义弧长上的**设计级摆位**，不是实测坐标；本文不构成 E 门放行证据。

## 1. 结论（TL;DR）

- **数据**（`e-npc-roster.json`，schemaVersion `e-npc-roster-1`，46,030 B）：**24 looks = 6 职业 × 4**、**6 professions**、**5 named NPC**、4 zone / 30 slot、24 shiftTemplate、**30 人 cast**（5 named + 25 ambient）。`validateNpcRoster(roster) → []`。
- **命名 NPC**：3 个沿用 C-slice 既有 NPC（`npc.cslice.gatekeeper` / `npc.cslice.tea` / `npc.cslice.porter`，dialogueRef 与 speaker 均对得上）；2 个 E 新增（`npc.e.street.pancake` 王桂香·红门煎饼摊主、`npc.e.street.guide` 张山·红门向导，dialogue 待写手补）。与 C 内容 **零 id 冲突**。
- **生成器** `generateNpcPopulation(roster, {seed?})`：确定、幂等、不改输入。默认 seed 20261220 → 30 实例；**24 个 look 全被用上、6 职业全覆盖**；10 个 seed 都满足 `summarizeNpcPopulation(...).meetsTargets === true`。seed 只影响 look 并列打破与每实例 seed，不动 slot / shift → 覆盖不随 seed 漂移。
- **街市同时 ≥12 可见**：`buildNpcCoverage` 15 分钟采样，**09:00–17:00 的 32 个采样点全部 ≥12；窗口内最小 26（10:00 = 27）**；峰值 **30 @11:30**；06:30–19:30 连续 ≥12；03:00 = 0。
- **相机可见池扫**：09:00–17:00 × 45 个相机 s（1665→1885 步 5）× 15 分钟步长 = **1,440 个 `buildNpcVisiblePool` 样本全部 ≥12，最小 13 @(s=1665, 09:00)**（`viewDistanceM=120`、`maxVisible=24`）。市场中心 s=1760 @10:00：**visible 23 = full 3 / reduced 3 / billboard 17**，`meetsStreetMinimum=true`。
- **LOD**：full ≤14 m（budget 6）/ reduced ≤34 m（10）/ billboard ≤120 m（20）/ culled；`hysteresisM=2.5`。超 `maxVisible` 或 tier 预算 → hidden `budget`；超 view → `out-of-range`；`mountain` / `rest` → `off-shift`；距离 culled → `culled`。
- **避让** `planNpcAvoidance`：只看前方 3.2 m 内、横向净距 < 0.8 m（玩家 1.5 m）的来者；候选目标从来者 clearance 与 self±1.0 m 生成并 clamp ±1.8 m，选代价最小的“清空”候选；两侧都堵 → slow 0.35 / hold 0（玩家 → `yield-player`）。30 槽无重叠，**最小间距 4.614 m**（> `minSpawnGapM` 1.5）。
- **接既有日程核心**：`toNpcScheduleBook(pop, roster)` → 30 条 `NpcScheduleDefinition`（fallback `rest`，rule priority 10）；`validateNpcSchedules → []`；与既有 `evaluateNpcSchedule` 在 30×206 个时刻逐点一致，`tickNpcSchedules` 的 `byActivity` 与覆盖采样一致。
- **测试**：`node --experimental-strip-types --test tests/unit/npcPopulation.test.mjs` → **43 tests / 43 pass / 0 fail**（约 0.31 s，Node v24.15.0，Windows）；`npx tsc --noEmit` → exit 0。

### 1.1 目标对照

| 要求（development-plan §阶段 E） | 本任务交付 | 实测（默认 seed） |
|---|---|---|
| ≥18–24 套造型 | 24 looks（6×4），24 个不同 silhouette + 24 个不同主色 + 24 个不同 id | `looks.length=24`；生成后 `distinctLooks=24` |
| 6 类职业 | tea / food / vendor / porter / temple / guide | `professions.length=6`；生成后 `distinctProfessions=6` |
| ≥5 个命名 NPC | 5 named（3 沿用 C + 2 新增） | `named.length=5`；10:00 / 15:00 5 个全部在街 |
| 街市同时 ≥12 可见 | 09:00–17:00 持续 ≥12 | 窗口最小 26 / 峰值 30；相机池 1,440 样本最小 13 |
| 日程（起床/摆摊/上山/用膳/收摊/休息） | 24 shiftTemplate，映射到既有 5 activity（`rest` 为 fallback；`mountain` = 上山） | 24 templates；`toNpcScheduleBook` 与既有 core 一致 |
| 避让 | `planNpcAvoidance`（personal space / player bubble / slow / hold）+ spawn spacing | 7 个避让测试；最小间距 4.614 m |
| LOD 池化 | 3 档 + culled，滞回、tier 预算、maxVisible、named 优先 | 1,440 相机样本；visible=23 @ centre 10:00 |

> 口径说明：这里的“起床/摆摊”等叙事动作映射为既有 `npcSchedule` 的 5 个 activity：`stall`（摆摊/在岗）、`mountain`（上山）、`meal`（用膳）、`closeStall`（收摊）、`rest`（休息，fallback）。**没有新增 activity 枚举**，避免与 C-stage `npcSchedule.ts` 断裂。

## 2. 输入与口径

### 2.1 读过的输入

| 输入 | 用途 |
|---|---|
| `docs/development-plan.md` §3 阶段 E（L160–167） | 目标：≥18–24 造型、6 职业、≥5 命名、街市同时 ≥12；日程/避让/LOD 池化；E 门退出 |
| `world-src/gameplay/c-street-slice.content.json` | 3 个既有 street named 的 npcId / dialogueRef / speaker（`dlg.cslice.gatekeeper` / `dlg.cslice.tea` / `dlg.cslice.porter`）；零冲突约束 |
| `world-src/routes.json` | street 域 `sMin=1652.6`、`sMax=1897.5`（`area` 取自此处） |
| `world-src/route-stations.json` | 关帝庙 1649.247 / 一天门·孔子登临处 1868.782 / 红门宫 1874.419 —— 只作区域语义参照，**没有**用作 slot 锚 |
| `src/gameplay/npcSchedule.ts` | 既有 5 activity 枚举、`NpcScheduleDefinition`、`evaluateNpcSchedule` / `tickNpcSchedules`（桥接与对照） |
| `docs/plans/C-npc-schedule.md`、`C-npc-wire.md` | 既有单一 vendor 的 schedule / activity 语义；E 要的“多人化”入参 |

### 2.2 s 与设计级口径

- **s = street 域名义弧长（m）**（与 `routes.json` 的 street 域 1652.6–1897.5 同一把尺；和 full arc s 不是同一把尺，不混用）。
- 30 个 slot 的 s/lateralM 是**设计级摆位**：沿街约 4–10.5 m 一岗、横向 ±1.2–1.5 m；**不是**测绘实测、不是 `sNearestCurrent`、未按 world v2 的 x/z 或 `offsetAtSM` 校正。真接入时需按 `docs/plans/B1-stations.md` 的 s 口径复核位置。
- 文案（name / title / hook / blurb / dialogueTopic）为**设计级**；既有 3 个 named 的 `title` 与 C-slice speaker 一致；`name` 是新拟人名，只作 roster 展示，**不改** C-slice 既有对白。
- 2 个 E 新增 named 暂无 dialogueRef（留给 E 写手；本任务不碰 dialogue 表）。
- 没有做 3D 资产、没有 app / world 接线；见 §9。

## 3. 数据：world-src/npc/e-npc-roster.json

顶层 key / 计数：

| key | 值 |
|---|---|
| `$comment` / `schemaVersion` / `id` / `title` / `status` | `e-npc-roster-1` / `e-npc-roster` / 设计级（`design-level`） |
| `references` | 4 条（plan / c-street-slice / routes / route-stations） |
| `targets` | lookCount 24 · professionCount 6 · namedCount 5 · streetMarketMinConcurrentVisible 12 · streetMarketSustainedWindow `[09:00, 17:00]` |
| `area` | routeId `street` · sMin 1652.6 · sMax 1897.5 |
| `market` | 4 zoneIds · visibleActivities `stall / meal / closeStall` |
| `zones` | 4 zones / **30 slots** |
| `looks` | **24** |
| `professions` | **6** |
| `named` | **5** |
| `shiftTemplates` | **24** |
| `population` | seed 20261220 · size 30 · distribution `{tea:5, food:6, vendor:7, porter:4, temple:4, guide:4}` · namedCount 5 / ambientCount 25 · policies |
| `lod` | viewDistanceM 120 · maxVisible 24 · minStreetVisible 12 · hysteresisM 2.5 · 3 tiers（6/10/20） |
| `avoidance` | 9 个数值参数（见 §7） |
| `notes` | 4 条设计边界说明 |

### 3.1 24 looks（6 职业 × 4；每个 look 有 silhouette / palette / garments / props / tags）

| 职业 | look id | label | build / ageBand | 身高 m | silhouette |
|---|---|---|---|---|---|
| tea | look.tea.owner | 红门茶肆老板 | female / adult | 1.58 | 盘发银簪 · 月白斜襟袄 · 靛蓝长围裙 |
| tea | look.tea.master | 长嘴壶茶博士 | male / adult | 1.72 | 青布包头 · 靛青短褂 · 长嘴铜壶 |
| tea | look.tea.granny | 烧水阿婆 | female / elder | 1.5 | 蓝布包头 · 藏青大襟袄 · 蒲扇 |
| tea | look.tea.boy | 茶肆小童 | youth / teen | 1.33 | 总角红绳 · 月白小褂 · 提梁壶 |
| food | look.food.pancake | 红门煎饼摊主 | female / adult | 1.57 | 蓝花头巾 · 姜黄围裙 · 鏊子 |
| food | look.food.douhua | 豆腐脑大叔 | male / adult | 1.68 | 黑毡帽 · 灰蓝棉袄 · 木桶 |
| food | look.food.noodle | 面馆娘子 | female / adult | 1.62 | 低髻木梳 · 藕荷罩衫 · 白围裙 |
| food | look.food.tanghulu | 糖葫芦小贩 | youth / teen | 1.55 | 褐色毡帽 · 朱红短袄 · 糖葫芦草靶 |
| vendor | look.vendor.incense | 香烛摊主 | male / adult | 1.7 | 黑缎瓜皮帽 · 赭石长衫 · 线香 |
| vendor | look.vendor.hawker | 一天门货郎 | male / adult | 1.66 | 竹编斗笠 · 竹青短打 · 货担 |
| vendor | look.vendor.mountain | 山货阿婆 | female / elder | 1.52 | 土黄头巾 · 灰褐大襟袄 · 竹篮 |
| vendor | look.vendor.tiger | 布老虎匠人 | female / adult | 1.6 | 素色发带 · 黛绿碎花衫 · 布老虎 |
| porter | look.porter.tea | 担茶挑夫 | male / adult | 1.74 | 白布包头 · 粗布短褂 · 茶篓 |
| porter | look.porter.goods | 担货挑夫 | male / adult | 1.78 | 竹斗笠 · 褐布短打 · 货箱 |
| porter | look.porter.water | 送水挑夫 | male / adult | 1.7 | 短巾束发 · 青灰坎肩 · 木水桶 |
| porter | look.porter.elder | 歇脚老挑夫 | male / elder | 1.64 | 旧毡帽 · 旧棉背心 · 磨旧扁担 |
| temple | look.temple.gatekeeper | 关帝庙守门人 | male / elder | 1.76 | 黑色道冠 · 靛青道袍 · 扫帚 |
| temple | look.temple.incense | 红门宫香火道人 | male / adult | 1.7 | 道髻木簪 · 青灰道袍 · 铜铃 |
| temple | look.temple.sweeper | 扫院庙役 | male / adult | 1.63 | 布巾 · 土黄短褂 · 大竹帚 |
| temple | look.temple.bell | 钟楼值钟人 | male / elder | 1.72 | 布帽 · 深褐长袍 · 钟槌 |
| guide | look.guide.guide | 红门向导 | male / adult | 1.75 | 竹斗笠 · 藏青短打 · 指路旗 |
| guide | look.guide.ranger | 护林巡山人 | male / adult | 1.78 | 带檐布帽 · 松绿巡山服 · 柴刀 |
| guide | look.guide.sweeper | 扫阶人 | female / adult | 1.56 | 草帽 · 灰蓝布衫 · 竹帚 |
| guide | look.guide.herbalist | 采药山民 | male / elder | 1.66 | 布巾 · 墨绿短袄 · 药篓 |

- 24 个 look id / silhouette / 主色**互不重复**（tests 校验）。
- 每个 look 有 `palette {primary, secondary, accent}`（#RRGGBB）、`garments {head, top, bottom, shoes}`、`props[]`、`tags[]`（named look 带 `named` tag）、`heightM`（1.33–1.78）、`build`/`ageBand`。
- **设计级**：这些是造型规格（silhouette + 色板 + 服饰 + 道具），不是 3D 模型资产。

### 3.2 6 professions

| id | label | walkSpeedMps | lookIds (4) | areaIds | shiftTemplateIds（ambient 循环序） |
|---|---|---|---|---|---|
| tea | 茶肆茶摊 | 0.8 | look.tea.owner, look.tea.master, look.tea.granny, look.tea.boy | street.guandimiao, street.market | tpl.tea.mid, tpl.tea.late, tpl.tea.split, tpl.tea.early |
| food | 食肆小吃 | 0.75 | look.food.pancake, look.food.douhua, look.food.noodle, look.food.tanghulu | street.market | tpl.food.noon, tpl.food.full, tpl.food.late |
| vendor | 香烛杂货 | 0.9 | look.vendor.incense, look.vendor.hawker, look.vendor.mountain, look.vendor.tiger | street.market | tpl.vendor.full, tpl.vendor.day, tpl.vendor.mid, tpl.vendor.mountain |
| porter | 挑山挑夫 | 1.15 | look.porter.tea, look.porter.goods, look.porter.water, look.porter.elder | street.market, street.yitianmen | tpl.porter.street, tpl.porter.mountain, tpl.porter.morning, tpl.porter.evening |
| temple | 庙祝香火 | 0.85 | look.temple.gatekeeper, look.temple.incense, look.temple.sweeper, look.temple.bell | street.yitianmen, street.hongmengong | tpl.temple.day, tpl.temple.morning, tpl.temple.dusk |
| guide | 向导巡山 | 1.05 | look.guide.guide, look.guide.ranger, look.guide.sweeper, look.guide.herbalist | street.hongmengong | tpl.guide.mountain, tpl.guide.early, tpl.guide.roam |

- `areaIds` 是 ambient 占位时的 zone 消费顺序（见 §4.2）；`shiftTemplateIds` 是 ambient 的循环顺序。
- `walkSpeedMps`：tea 0.8 / food 0.75 / vendor 0.9 / porter 1.15 / temple 0.85 / guide 1.05（设计级速度，未接 walker）。
- named 的职业分布：tea 1、food 1、vendor 1、temple 1、guide 1、porter 0。

### 3.3 5 named NPC

| npcId | name | title | profession | lookId | slot (s) | shiftTemplateId | dialogueRef | origin |
|---|---|---|---|---|---|---|---|---|
| npc.cslice.gatekeeper | 周守义 | 关帝庙守门人 | temple | look.temple.gatekeeper | slot.street.guandimiao.01 (1656) | tpl.temple.early | dlg.cslice.gatekeeper | c-street-slice |
| npc.e.street.pancake | 王桂香 | 红门煎饼摊主 | food | look.food.pancake | slot.street.market.03 (1705) | tpl.food.breakfast | — | e-new |
| npc.cslice.tea | 陈三娘 | 茶肆老板 | tea | look.tea.owner | slot.street.market.07 (1747) | tpl.tea.early | dlg.cslice.tea | c-street-slice |
| npc.cslice.porter | 李有福 | 一天门货郎 | vendor | look.vendor.hawker | slot.street.yitianmen.02 (1857) | tpl.vendor.day | dlg.cslice.porter | c-street-slice |
| npc.e.street.guide | 张山 | 红门向导 | guide | look.guide.guide | slot.street.yitianmen.04 (1867) | tpl.guide.street | — | e-new |

- **周守义**（关帝庙守门人）：守了三十年山门，先记得的是谁家孩子上山许过愿。
- **王桂香**（红门煎饼摊主）：鏊子一热，红门街的早晨才算开张。
- **陈三娘**（茶肆老板）：女儿茶一芽一叶，她能从水声里听出今天的山泉够不够甜。
- **李有福**（一天门货郎）：货担一头是红绳，一头是山外的消息。
- **张山**（红门向导）：哪块石阶被雨泡松了、哪条岔路能看见日出，他心里都有一本账。

- 3 个 C 既有：npcId 与 dialogueRef 原样复用；`title` === 既有 dialogue 首节点 speaker（测试断言）。
- 2 个 E 新增：`npc.e.street.pancake` / `npc.e.street.guide`，`dialogueRef: null`，`contentOrigin: e-new`。
- `name` 是新拟人名（设计级），不是 C-slice 既有台词里的称呼；C-slice 未改。
- 5 个 named 的 slot 互不重复：guandimiao.01 / market.03 / market.07 / yitianmen.02 / yitianmen.04。

### 3.4 zones / slots（4 zone / 30 slot）

| zone | label | sRange | slots | s 列表 |
|---|---|---|---|---|
| street.guandimiao | 关帝庙前 | 1652.6 – 1678 | 4 | 1656, 1662.5, 1669, 1675.5 |
| street.market | 红门街市主街 | 1678 – 1848 | 16 | 1684, 1694.5, 1705, 1715.5, 1726, 1736.5, 1747, 1757.5, 1768, 1778.5, 1789, 1799.5, 1810, 1820.5, 1831, 1841.5 |
| street.yitianmen | 一天门坊 | 1848 – 1876 | 5 | 1852, 1857, 1862, 1867, 1872 |
| street.hongmengong | 红门宫前 | 1876 – 1897.5 | 5 | 1880, 1884, 1888, 1892, 1896 |

- zone 按 order 首尾相接、合起来覆盖 area 的 1652.6–1897.5；slot s 均在各自 zone sRange 内；30 个 slot 的 id / s 唯一。
- 30 个槽位无重叠：**最小 pairwise 距离 4.614 m**（`npc.e.amb.guide.01` 1888, 1.2 ↔ `npc.e.amb.guide.02` 1892, −1.1）；远大于 `avoidance.minSpawnGapM=1.5`。
- 占位规则：named 用 `named.slotId`；ambient 按 profession.areaIds 的顺序消费该区内未被占用的 slot（结果见附录 A）。
- lateralM ∈ [−1.5, 1.5]，maxLateralM=1.8 留出避让余量。

### 3.5 24 shiftTemplates

- 结构：`{id, label, professionIds[], windows[{from,to,activity}]}`；窗口是**半开区间 [from,to)**，from<to 同日；窗口不重叠且升序；**未覆盖时段 = `rest`（fallback）**。
- 覆盖全部 5 个既有 activity；`mountain` 时段给出“上山”离街时段（tea.split 10:30–11:30；vendor.mountain 09:00–11:30；porter.mountain 07:00–11:30 & 12:30–14:30；guide.mountain 07:00–11:30）。
- 示例（`tpl.tea.early`）：05:30–11:30 stall → 11:30–12:30 meal → 12:30–17:30 stall → 17:30–18:30 closeStall → 18:30–05:30 rest（fallback）。
- 24 templates 全部被引用：profession.shiftTemplateIds 或 named.shiftTemplateId。

全部模板：

- tpl.tea.early — 茶肆早班（tea）：05:30–11:30 stall；11:30–12:30 meal；12:30–17:30 stall；17:30–18:30 closeStall
- tpl.tea.mid — 茶肆日班（tea）：08:00–11:30 stall；11:30–12:30 meal；12:30–18:30 stall；18:30–19:30 closeStall
- tpl.tea.late — 茶肆晚班（tea）：09:00–14:00 stall；14:00–15:00 meal；15:00–19:30 stall；19:30–20:30 closeStall
- tpl.tea.split — 茶肆上山歇脚班（tea）：06:30–10:30 stall；10:30–11:30 mountain；11:30–12:30 meal；12:30–17:00 stall；17:00–18:00 closeStall
- tpl.food.breakfast — 早市煎饼班（food）：05:30–10:30 stall；10:30–11:30 meal；11:30–16:30 stall；16:30–17:30 closeStall
- tpl.food.noon — 午市食肆班（food）：08:30–14:00 stall；14:00–15:00 meal；15:00–18:30 stall；18:30–19:30 closeStall
- tpl.food.full — 食肆全日班（food）：07:00–11:30 stall；11:30–12:30 meal；12:30–19:00 stall；19:00–20:00 closeStall
- tpl.food.late — 食肆晚市班（food）：09:30–14:30 stall；14:30–15:30 meal；15:30–20:00 stall；20:00–21:00 closeStall
- tpl.vendor.full — 香烛杂货全日班（vendor）：06:30–11:30 stall；11:30–12:30 meal；12:30–18:00 stall；18:00–19:00 closeStall
- tpl.vendor.day — 香烛杂货日班（vendor）：08:00–12:00 stall；12:00–13:00 meal；13:00–18:30 stall；18:30–19:30 closeStall
- tpl.vendor.mid — 香烛杂货午班（vendor）：08:30–14:30 stall；14:30–15:30 meal；15:30–20:00 stall；20:00–21:00 closeStall
- tpl.vendor.mountain — 香烛杂货上山补货班（vendor）：07:00–09:00 stall；09:00–11:30 mountain；11:30–12:30 meal；12:30–18:00 stall；18:00–19:00 closeStall
- tpl.porter.street — 街市挑夫班（porter）：06:30–11:30 stall；11:30–12:30 meal；12:30–17:30 stall；17:30–18:30 closeStall
- tpl.porter.mountain — 挑山往返班（porter）：06:00–07:00 stall；07:00–11:30 mountain；11:30–12:30 meal；12:30–14:30 mountain；14:30–17:30 stall；17:30–18:30 closeStall
- tpl.porter.morning — 挑夫早班（porter）：07:30–11:30 stall；11:30–12:30 meal；12:30–16:30 stall；16:30–17:30 closeStall
- tpl.porter.evening — 挑夫晚班（porter）：09:00–13:00 stall；13:00–14:00 meal；14:00–19:00 stall；19:00–20:00 closeStall
- tpl.temple.early — 庙祝早课班（temple）：05:30–11:30 stall；11:30–12:30 meal；12:30–16:30 stall；16:30–17:30 closeStall
- tpl.temple.day — 庙祝日班（temple）：06:30–11:30 stall；11:30–12:30 meal；12:30–17:30 stall；17:30–18:30 closeStall
- tpl.temple.morning — 庙祝上午班（temple）：07:00–11:00 stall；11:00–12:00 meal；12:00–16:00 stall；16:00–17:00 closeStall
- tpl.temple.dusk — 庙祝晚课班（temple）：09:00–12:00 stall；12:00–13:00 meal；13:00–18:00 stall；18:00–19:00 closeStall
- tpl.guide.street — 向导街口班（guide）：07:30–11:30 stall；11:30–12:30 meal；12:30–17:00 stall；17:00–18:00 closeStall
- tpl.guide.mountain — 向导带路班（guide）：06:00–07:00 stall；07:00–11:30 mountain；11:30–12:30 meal；12:30–17:30 stall；17:30–18:30 closeStall
- tpl.guide.early — 向导早班（guide）：06:00–11:30 stall；11:30–12:30 meal；12:30–16:30 stall；16:30–17:30 closeStall
- tpl.guide.roam — 向导巡山班（guide）：09:00–12:00 stall；12:00–13:00 meal；13:00–18:30 stall；18:30–19:30 closeStall

### 3.6 生成策略（population 字段）

- `distribution`：{tea 5, food 6, vendor 7, porter 4, temple 4, guide 4}，和为 30；每个职业 named 数 ≤ 其 distribution。
- `namedCount 5` / `ambientCount 25`；`policies` 在 JSON 里记录 lookAssignment / shiftAssignment / slotAssignment / seedScope 四条算法约定（与 npcPopulation.ts 实现一致）。
- `instanceId`：named = npcId；ambient = `npc.e.amb.<professionId>.<NN>`。

## 4. 生成器 `src/game/npcPopulation.ts`

**纯 TS、engine-free、确定**（无 DOM / Babylon / Date.now / Math.random）。输入不改。

### 4.1 导出 API（简）

| 分组 | 导出 |
|---|---|
| 校验 | `validateNpcRoster(value) → string[]`、`assertNpcRosterValid(value)` |
| 生成 | `generateNpcPopulation(roster, {seed?}) → NpcPopulation` |
| 日程 | `npcActivityAtMinute(tpl, minute)`、`getNpcActivityAt(inst, roster, minute)`、`isNpcStreetVisible(activity)`、`isNpcStreetVisibleAt(...)`、`countNpcStreetVisible(...)`、`toNpcScheduleBook(pop, roster)` |
| 覆盖 | `buildNpcCoverage(pop, roster, {stepMinutes?, fromMinute?, toMinute?})` |
| LOD | `classifyNpcLod(distance, lod)`、`stabilizeNpcLodTier(prev, distance, lod)`、`buildNpcVisiblePool(pop, roster, request)`、`npcStreetDistance(a,b)` |
| 避让 | `planNpcAvoidance(self, others, avoidance)`、`findNpcSpawnOverlaps(instances, minGapM)`、`minNpcSpawnGap(instances)` |
| 审计 | `summarizeNpcPopulation(pop, roster)` |
| 常量/工具 | `NPC_ROSTER_SCHEMA_VERSION`、`NPC_POPULATION_VERSION`、`NPC_LOD_TIERS`、`STREET_VISIBLE_ACTIVITIES`、`normalizeNpcMinute`、`hashNpcSeed`、`npcLodTierIndex` |

### 4.2 生成算法（确定性）

1. **校验** roster（不合法 → 抛 `Invalid NPC roster: ...`）。
2. **named**（按 `named[]` 数据顺序）：instanceId = npcId；slot / look / profession / zone / shiftTemplateId 逐字取数据；`seed = FNV1a(rosterId|npcId|seed)`。
3. **ambient**（按 `professions[]` 顺序；每个职业 `distribution[pid] − named数` 个）：
   - **slot**：依次取 `profession.areaIds` 各 zone 内尚未占用的 slot（zone 按 areaIds 列出的顺序、slot 按数据顺序）；
   - **look**：**均衡最少使用** —— named 的 look 先计 1 次；ambient 每次在 `profession.lookIds` 里取当前使用次数最少者，并列用 `seededShuffle(lookIds, FNV1a(...seed))` 的顺序打破 → 24 个 look 必被覆盖（任意 seed）；
   - **shiftTemplate**：`profession.shiftTemplateIds[i % n]`（i = 该职业第 i 个 ambient，0-based）；
   - **instanceId**：`npc.e.amb.<professionId>.<NN>`（01 起，按生成顺序）。
4. **一致性断言**：实例数 === `population.size`（30）；instanceId 唯一；30 slot 全占。
5. 返回 `{version, rosterId, seed, size, instances[30], namedIds[5]}`。

`NpcInstance` 字段：`instanceId, npcId, name|null, title, named, professionId, lookId, zoneId, slotId, s, lateralM, shiftTemplateId, seed`。

**seed 语义**：`seed` 只参与（a）look 并列打破（b）每实例 seed；slot / shiftTemplate / zone / 顺序全部不变 → 覆盖数字对 seed 稳定（测 10 seeds，coverage 逐点一致）。默认 `roster.population.seed = 20261220`。传 `{seed: 1}` 会改变 look 分配（测试断言），但不移动任何人。

### 4.3 生成结果（默认 seed）

- 30 实例：5 named（数据顺序）+ 25 ambient（tea 4 / food 5 / vendor 6 / porter 4 / temple 3 / guide 3）。
- 24 looks 全用上：usage = **18 个 1 + 6 个 2**（2 次的是 tea.granny / food.noodle / food.tanghulu / vendor.incense / vendor.hawker / vendor.tiger）。
- 30 slots 全占；每 zone：guandimiao 4 / market 16 / yitianmen 5 / hongmengong 5。
- 附录 A 是 30 行 slot → 实例 → look → template 的完整映射（默认 seed）。

## 5. 日程、街市可见口径与覆盖

### 5.1 可见口径

`STREET_VISIBLE_ACTIVITIES = ['stall','meal','closeStall']`：在街市岗位上（stall）、在街市用膳（meal）、收摊（closeStall）都算“街市可见”；`mountain`（上山）与 `rest`（休息）不算。`market.visibleActivities` 同此。

- `npcActivityAtMinute(tpl, m)`：先 `normalizeNpcMinute`（wrap 到 [0,1440)，非有限数抛 RangeError）；命中 `[from,to)` 返回 activity；否则 `rest`。
- 该实现与既有 `evaluateNpcSchedule` 在 30 实例 × 0..1439 step 7 上逐点一致（测试）。
- `toNpcScheduleBook()` 把每个实例的 template windows 转成 `NpcScheduleDefinition {npcId: instanceId, name: name??title, fallback:'rest', rules:[{id: tplId#i, ...window, priority:10}]}` → `validateNpcSchedules → []`；可直接喂 `createNpcScheduleState` / `tickNpcSchedules`。

### 5.2 覆盖结果（15 分钟采样，96 样本）

`buildNpcCoverage(POP, roster)` 默认从 00:00 到 24:00 step 15。

- **目标窗 09:00–17:00 = `[540, 1020)`：32 个样本，全部 ≥12；`targetMinVisible = 26`（09:00）；10:00 = 27（全部 stall）。
- 峰值：`peakVisible = 30`，`peakMinuteOfDay = 690`（11:30，首个峰值），`peakStallOnly = 30`。
- 连续采样窗：`sustainedWindow = 06:30 → 19:30`（[390, 1170)，首尾采样均 ≥12）；03:00–05:00 与 21:00–23:59 为 0。
- `meetsStreetMinimum = peakVisible ≥ minStreetVisible` → true；`sustainedMeetsTarget` = 目标窗内每样本 ≥12 → true。

按整点的 streetVisible（完整 96 样本由 buildNpcCoverage 返回）：

| 时刻 | 00 | 01 | 02 | 03 | 04 | 05 | 06 | 07 | 08 | 09 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| streetVisible | 0 | 0 | 0 | 0 | 0 | 0 | 7 | 14 | 20 | 26 | 27 | 26 | 30 | 29 | 29 | 30 | 30 | 29 | 23 | 13 | 3 | 0 | 0 | 0 |

- 10:00 断面：`streetVisible 27`，`byActivity {stall:27, mountain:3, meal:0, closeStall:0, rest:0}`；`visibleProfessions` 6 个全；`visibleNamedIds` 5 个全；`byZone {guandimiao:4, market:14, yitianmen:5, hongmengong:4}`。
- 10:00 与 15:00 五个 named 都在街（测试断言）。
- 选项：`{stepMinutes, fromMinute, toMinute}`；`buildNpcCoverage(..., {fromMinute:540, toMinute:1020})` → 32 样本，sustainedWindow = 09:00–17:00，min 26。
- 参数守卫：step=0 / step>1440 / from≥to / to>1440 → RangeError。

### 5.3 相机可见池与“同时 ≥12”

`buildNpcVisiblePool(pop, roster, {s, lateralM?, minuteOfDay?, viewDistanceM?, maxVisible?, previousTiers?, preferNamed?})`（详见 §6）。

- **相机扫**：`s ∈ {1665, 1670, …, 1885}`（45 个）× `minuteOfDay ∈ {540, 555, …, 1005}`（32 个）= **1,440 个池**，用默认 `viewDistanceM=120`、`maxVisible=24` → **每个池的 entries ≥ 12，最小 13 @ (s=1665, 09:00)**。`meetsStreetMinimum` 全 true。
- 市场中心 s=1760 @10:00：entries 23（full 3 / reduced 3 / billboard 17），inView 23，streetVisible 27，hidden 7（off-shift 3 + out-of-range 4）。
- 若不裁剪（minute=null 忽略班次）：streetVisible 30，inView 25，visible 24（budget 1）。
- 备注：这是**设计级可达**证明（基于 roster 的 s/lateral 与默认 view 参数），不是引擎内实测帧；接入后需用真实相机 / 遮挡复测。

## 6. LOD 与可见池

### 6.1 配置

| tier | maxDistanceM | budget | 含义 |
|---|---|---|---|
| full | 14 | 6 | 全模型：头身 + 主道具 + 骨骼动画（idle/walk/work）；近景 |
| reduced | 34 | 10 | 减面：合并配件、去次要道具，半频骨骼；中景 |
| billboard | 120 | 20 | 轮廓卡：主色 + 头饰剪影，无骨骼，朝向相机；远景 |
| culled | —（>120 或超预算/超 maxVisible） | — | 不渲染 |

- `viewDistanceM=120`、`maxVisible=24`、`minStreetVisible=12`、`hysteresisM=2.5`；tier budget 和 36 ≥ maxVisible 24。
- 距离 = `npcStreetDistance` = sqrt(Δs² + Δlateral²)，即 street 弧长 s 轴 + 横向位移的欧氏距离（设计级近似；接入后可用真实 3D 距离）。

### 6.2 分类与滞回

`classifyNpcLod(d, lod)`：d ≤ 14 full；≤34 reduced；≤120 billboard；否则 culled（非有限 → culled）。

`stabilizeNpcLodTier(prev, d, lod)`：
- 要“变远”，需 `d > 当前 tier 的 maxDistanceM + 2.5`（否则留在当前 tier）；
- 要“变近”，需 `d < 上一档 maxDistanceM − 2.5`；
- 从 culled 回来：需 `d ≤ 120 − 2.5 = 117.5`；
- prev 为空/不认识 → 直接 classify。

边界例（tests）：full@16.4→full，16.6→reduced；reduced@13→reduced，11.4→full；reduced@36.4→reduced，36.6→billboard；billboard@122.4→billboard，122.6→culled；culled@117→billboard，118→culled。

### 6.3 buildNpcVisiblePool 流水线

1. **班次**：有 `minuteOfDay` → activity 非 street-visible → hidden `off-shift`；`null` → 全部视作 visible。
2. **视距**：distance > viewDistanceM → hidden `out-of-range`。
3. **排序**：`preferNamed`（默认 true）named 在前，再按 distance 升序，instanceId 定序；`preferNamed:false` 则纯距离升序。
4. **maxVisible**：取前 N；其余 hidden `budget`。
5. **tier**：按 distance（或 previousTiers 的滞回）得 desired tier；若该 tier budget 满 → 依次向下一档降级；都满 → hidden `budget`；classify 为 culled → hidden `culled`。
6. 输出 `entries[]`（`instanceId,name,title,named,professionId,lookId,zoneId,s,lateralM,distanceM,activity,tier,rank`）、`byTier{full,reduced,billboard}`、`hidden[{instanceId,reason,distanceM,activity}]`、`counts{full,reduced,billboard,visible,inView,streetVisible,hidden}`、`meetsStreetMinimum = entries.length ≥ minStreetVisible`。

实测（默认 seed，s=1760）：

| 条件 | entries | 说明 |
|---|---|---|
| 10:00，默认 | 23 | full 3 / reduced 3 / billboard 17；inView 23；streetVisible 27；hidden 7 = off-shift 3 + out-of-range 4 |
| 12:00，默认 | 24 | streetVisible 30；inView 25；budget 1；hidden 6 = out-of-range 5 + budget 1 |
| 10:00，maxVisible=12 | 12 | inView 23；budget 11；hidden 18（off-shift 3 + out-of-range 4 + budget 11）；仍 meets true |
| minute=null | 24 | streetVisible 30；inView 25；hidden 6（out-of-range 5 + budget 1） |
| viewDistanceM=20 | 4 | inView 4；distance ≤20；meets false |
| 03:00 | 0 | 30 hidden 全 off-shift；meets false |
| 紧预算（maxVisible 6 / budget 1,2,3） | 5 | full 1 / reduced 1 / billboard 3；降级生效；meets false |

- **滞回在池里生效**：`npc.cslice.tea` @s=1760 d=13.086 → full；@s=1762 d=15.075 无 prev → reduced；带 @1760 的 previousTiers → 仍 full。`entries.length + hidden.length === 30` 恒成立。
- 说明：预算/降级顺序以 `entries` 的 rank 顺序（named 优先 → 近者）为准；`byTier` 与 entries 的 tier 一致。

## 7. 避让与间距

### 7.1 配置（avoidance）

| 参数 | 值 | 含义 |
|---|---|---|
| agentRadiusM | 0.28 | 人体半径（仅校验 personalSpace≥2r） |
| personalSpaceM | 0.8 | NPC–NPC 横向安全净距 |
| playerBubbleM | 1.5 | 玩家个人气泡 |
| lookAheadM | 3.2 | 只看前方这个 s 距离内的来者 |
| sidestepM | 1.0 | 一步横向步长（≥personalSpace，保证基础一步可清） |
| maxLateralM | 1.8 | 横向走廊边界（槽位 lateralM 绝对值 ≤ 1.5） |
| slowSpeedScale | 0.35 | 无清空候选但 gap>personalSpace 时的减速 |
| holdSpeedScale | 0 | gap≤personalSpace 或已被贴脸时的停步 |
| minSpawnGapM | 1.5 | 生成/摆放最小间距阈值（实际最小 4.614 m） |

### 7.2 planNpcAvoidance(self, others, config)

纯函数、确定性、**只做横向让位**（不改 s、不改路径）：
1. 取 `dir`（+1/−1/0；dir=0 用 |Δs|，可视为站立）。只把 `ahead ∈ (0, lookAheadM]` 的 other 当 hazard；`ahead = Δs*dir` 或 |Δs|。
2. `clearance = other.isPlayer ? playerBubbleM : personalSpaceM`；`conflict = |Δlateral| < clearance`。无 conflict → `continue`。
3. 取最近的 conflict（相同 ahead 按 instanceId）为 blocking。
4. 候选 lateral target：`self.lateralM ± sidestepM` 以及每个 conflict 的 `actor.lateralM ± (clearance + 0.1)`；全部 clamp 到 ±maxLateralM（四舍五入 0.001）。候选必须对**所有 ahead hazard** 都 clear（|Δlateral| ≥ clearance）。
5. 取 |offset| 最小者；并列 → 远离 blocker 的一侧 → 更宽的一侧（再并列用 `hashNpcSeed(instanceId)` 定）。
6. 有候选 → `sidestep-left/right`（非玩家，speedScale 1）或 `yield-player`（玩家，speedScale slowSpeedScale）。
7. 无候选 → 玩家 `yield-player`、非玩家 `slow` 或 `hold`（`gap ≤ personalSpaceM` 时 hold，speedScale 0）；offset 0。
8. 输出 `{instanceId, action, lateralOffsetM, targetLateralM, speedScale, blockingId, gapM}`。

实测（`self={s:100, lateralM:0, dir:1}`；见 tests）：

| 场景 | action | lateralOffset / target | speedScale |
|---|---|---|---|
| 前方 1.5 m 同车道迎面（b, lateral 0） | sidestep-right | +0.9 → 0.9 | 1 |
| 前方 1.2 m，b 在 lateral +0.3 | sidestep-left | −0.6 → −0.6 | 1 |
| self lateral 1.6，b 同 lateral，前 1.5 m | sidestep-left | −0.9 → 0.7 | 1 |
| 前 1.5 m：±0.4 两人 + ±1.3 两人 | slow | 0 | 0.35 |
| 同构但前 0.5 m | hold | 0 | 0 |
| 玩家前 1.6 m 同车道 | yield-player | +1.6 → 1.6 | 0.35 |
| 玩家前 1.6 m，lateral +0.8 | yield-player | −0.8 → −0.8 | 0.35 |
| 玩家前 1.2 m + ±1.6 两侧堵死 | yield-player | 0（slow） | 0.35 |
| 同前但 0.6 m | yield-player | 0（hold） | 0 |
| 只有后方 1.5 m / 前方 3.5 m / 横向 1.5 m | continue | 0 | 1 |

### 7.3 spawn 间距

`findNpcSpawnOverlaps(instances, minGapM)` 列出 < minGapM 的 pair；`minNpcSpawnGap(instances)` 返回最小 pairwise 距离。
- 生成后的 30 实例：`findNpcSpawnOverlaps(POP.instances, 1.5) → []`；`minNpcSpawnGap = 4.61410879802373` m。
- 30 个 slot 的 s 互异；最紧的簇在红门宫前（1880–1896），仍在 4.6 m 以上。
- 阈值 5 m 时能报出该簇（测试）；合成重叠（distance 0.5 < 1）能报 1 条。

## 8. 测试与验证

### 8.1 命令 / 结果

```
cd D:\project\opensource\shuyou-taishan\openworld
node --experimental-strip-types --test tests/unit/npcPopulation.test.mjs
npx tsc --noEmit
```

```
ℹ tests 43
ℹ suites 0
ℹ pass 43
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 313.9367
```

- Node v24.15.0（Windows），`npx tsc --noEmit` → exit 0（含新模块；无新增类型错误）。
- 本任务**未改** package.json / npm scripts：`npm run test:unit` 不会自动跑本文件；建议 lead 在集成时把它追加到 `test:unit` 列表（同 dMainline 等新增测试的处理方式）。
- 未改 app / world / 既有测试；未执行 git。

### 8.2 测试分组（43）

| 分组 | 数量 | 覆盖点 |
|---|---|---|
| roster 数据 / 校验 | 9 | 计数、24 looks 区分、5 named 绑定、C-slice dialogue 对账、zone/slots 几何、templates、LOD/避让配置、22 个坏数据 mutation、assert 抛错 |
| generator | 7 | 确定性/不改输入、distribution/命名/ambient pattern、10 seeds 24 looks、named 原样、ambient areaIds/slots、template cycle、seed 只动 look（无效 roster 抛错合在 assert 测试） |
| schedule / coverage / summary | 9 | 半开窗口、rest fallback、normalize、可见性、toNpcScheduleBook 与 evaluate 逐点一致、tickNpcSchedules byActivity 对照、09–17 32 样本 ≥12、峰值/夜静、分区/profession/named、受限采样、选项守卫、summary、10 seeds 全目标 |
| LOD / 可见池 | 9 | classify 边界、hysteresis 全边界、中心池 23、相机扫 1,440 样本、named 排序、maxVisible/budget、紧预算降级、池内滞回、null/off-peak/view 覆盖、参数守卫 |
| avoidance | 7 | continue、同车道迎面、偏移让位、clamp、slow→hold、player bubble 四态、站立/不改输入/坏输入 |
| spacing | 2 | 生成后无 overlap + 最小间距 4.614、合成 overlap 与对称距离 |

（测试名称全列表见 `tests/unit/npcPopulation.test.mjs` 的 `test('...')`。）

## 9. 边界与未做

- **设计级**：没有 3D 造型资产（looks 是 silhouette / 色板 / 服饰 / 道具规格）；没有动画、贴图、模型。
- **未接线**：没有改 `app.ts` / `gameplayController` / world / save；`npcPopulation.ts` 不被现有 app import（只被单测 import）。现有 `npcSchedule` 仍只挂 1 个 `npc_street_vendor`。
- **未改既有文件**：C-slice 内容、dialogue、route、world、package.json 全部未动；4 个交付路径均为新文件。未执行 git。
- **2 个新 named 没有 dialogue / quest / shop 内容**：dialogueRef 为 null；留给 E 写手（本任务不做对话系统）。
- **不包含「读档不瞬移」**：未做 save / restore 流程。稳定性基础是：实例 id / slot / look / template 对同一 roster+seed 确定 → 读档可按 instanceId 对齐；具体“位置从存档恢复而不是重新生成”属于运行时接线。
- **s 摆位未按真实世界几何复测**：没有读取 world.v2 的 x/z / 净空；只保证 s 在 street 域 1652.6–1897.5 内、位于 zone 内、slot 互异且 ≥4.6 m。接入前需按 B1-stations 口径复核（尤其 红门宫 s 1876–1897.5 与现有交互锚点重叠）。
- **可见性未考虑遮挡/视锥**：池是“相机 s ± viewDistanceM 的弧长球 + 班次”的抽象可见；没有 raycast / frustum。
- **LOD 无实际网格**：tier 只是标签 + budget；三层资产不在本任务。
- **避让**：只做横向一步 local 规划；无路径重规划、无与静态碰撞/玩家控制器的联调；`planNpcAvoidance` 未每 tick 接入。
- **未把 `validateNpcRoster` 接入 build / world:validate 脚本**（未改既有脚本）。
- **不构成 E 门证据**：E 门的 NPC 数量/内容密度/对话/任务/商店/存档回归仍由 E 门审计另判。

## 10. 接入建议（非本任务；给 lead）

1. import `generateNpcPopulation`, `buildNpcVisiblePool`, `toNpcScheduleBook`, `getNpcActivityAt`：
   ```
   const pop = generateNpcPopulation(roster)                    // 一次
   const book = toNpcScheduleBook(pop, roster)                  // 30 npcId → 现有 tickNpcSchedules
   const pool = buildNpcVisiblePool(pop, roster, { s: camS, minuteOfDay, previousTiers })
   ```
2. 现有 `NpcRuntime` 只驱动 1 个 marker；多 NPC 可先按 `pool.entries` 的 `tier` 做 LOD 渲染，`toNpcScheduleBook` 交给 `tickNpcSchedules` 做活动状态，避免另起 schedule。
3. `npc.cslice.gatekeeper/tea/porter` 3 个对话已存在可回接；2 个新 named（pancake/guide）待 E 写手补 dialogue 后再给 interaction。
4. 若要现场看密度，`summarizeNpcPopulation(pop, roster)` 一行输出所有目标布尔。E 门审计可复跑本文件的 coverage 数字（09:00–17:00 min 26 / peak 30 / 相机 1440 池 min 13）。
5. `npm run test:unit` 追加 `tests/unit/npcPopulation.test.mjs`；可选加 `npm run e:npc:test`。
6. 若把 roster 搬进 `world-src` 的 world build 校验：直接 `validateNpcRoster(JSON.parse(...))`，errors 为空才过。

## 11. 交付物 / 复现

| 文件 | 大小 | 说明 |
|---|---|---|
| `world-src/npc/e-npc-roster.json` | 46,030 B | 24 looks / 6 professions / 5 named / 4 zones / 30 slots / 24 shiftTemplates / lod / avoidance |
| `src/game/npcPopulation.ts` | 76,910 B · 1,894 行 | 校验 + 生成 + 日程/覆盖 + LOD/可见池 + 避让 + schedule 桥 + summary |
| `tests/unit/npcPopulation.test.mjs` | 51,703 B · 1,076 行 | 43 tests，node:test + --experimental-strip-types |
| `docs/plans/E-npc-roster.md` | 本文件 | 设计 / 证据 / 接入 |

### 附录 A：默认 seed 20261220 的 30 slot → 实例映射

| slotId | s | lateralM | 实例 | 职业 | lookId | shiftTemplateId |
|---|---|---|---|---|---|---|
| slot.street.guandimiao.01 | 1656 | 1.2 | npc.cslice.gatekeeper | named | look.temple.gatekeeper | tpl.temple.early |
| slot.street.guandimiao.02 | 1662.5 | -1.3 | npc.e.amb.tea.01 | tea | look.tea.granny | tpl.tea.mid |
| slot.street.guandimiao.03 | 1669 | 1.4 | npc.e.amb.tea.02 | tea | look.tea.boy | tpl.tea.late |
| slot.street.guandimiao.04 | 1675.5 | -1.2 | npc.e.amb.tea.03 | tea | look.tea.master | tpl.tea.split |
| slot.street.market.01 | 1684 | -1.5 | npc.e.amb.tea.04 | tea | look.tea.granny | tpl.tea.early |
| slot.street.market.02 | 1694.5 | 1.4 | npc.e.amb.food.01 | food | look.food.tanghulu | tpl.food.noon |
| slot.street.market.03 | 1705 | -1.2 | npc.e.street.pancake | named | look.food.pancake | tpl.food.breakfast |
| slot.street.market.04 | 1715.5 | 1.5 | npc.e.amb.food.02 | food | look.food.noodle | tpl.food.full |
| slot.street.market.05 | 1726 | -1.4 | npc.e.amb.food.03 | food | look.food.douhua | tpl.food.late |
| slot.street.market.06 | 1736.5 | 1.2 | npc.e.amb.food.04 | food | look.food.tanghulu | tpl.food.noon |
| slot.street.market.07 | 1747 | -1.5 | npc.cslice.tea | named | look.tea.owner | tpl.tea.early |
| slot.street.market.08 | 1757.5 | 1.4 | npc.e.amb.food.05 | food | look.food.noodle | tpl.food.full |
| slot.street.market.09 | 1768 | -1.3 | npc.e.amb.vendor.01 | vendor | look.vendor.incense | tpl.vendor.full |
| slot.street.market.10 | 1778.5 | 1.5 | npc.e.amb.vendor.02 | vendor | look.vendor.tiger | tpl.vendor.day |
| slot.street.market.11 | 1789 | -1.4 | npc.e.amb.vendor.03 | vendor | look.vendor.mountain | tpl.vendor.mid |
| slot.street.market.12 | 1799.5 | 1.3 | npc.e.amb.vendor.04 | vendor | look.vendor.incense | tpl.vendor.mountain |
| slot.street.market.13 | 1810 | -1.5 | npc.e.amb.vendor.05 | vendor | look.vendor.tiger | tpl.vendor.full |
| slot.street.market.14 | 1820.5 | 1.4 | npc.e.amb.vendor.06 | vendor | look.vendor.hawker | tpl.vendor.day |
| slot.street.market.15 | 1831 | -1.3 | npc.e.amb.porter.01 | porter | look.porter.goods | tpl.porter.street |
| slot.street.market.16 | 1841.5 | 1.2 | npc.e.amb.porter.02 | porter | look.porter.water | tpl.porter.mountain |
| slot.street.yitianmen.01 | 1852 | -1.1 | npc.e.amb.porter.03 | porter | look.porter.elder | tpl.porter.morning |
| slot.street.yitianmen.02 | 1857 | 1.3 | npc.cslice.porter | named | look.vendor.hawker | tpl.vendor.day |
| slot.street.yitianmen.03 | 1862 | -1.2 | npc.e.amb.porter.04 | porter | look.porter.tea | tpl.porter.evening |
| slot.street.yitianmen.04 | 1867 | 1.2 | npc.e.street.guide | named | look.guide.guide | tpl.guide.street |
| slot.street.yitianmen.05 | 1872 | -1.1 | npc.e.amb.temple.01 | temple | look.temple.sweeper | tpl.temple.day |
| slot.street.hongmengong.01 | 1880 | 1.3 | npc.e.amb.temple.02 | temple | look.temple.bell | tpl.temple.morning |
| slot.street.hongmengong.02 | 1884 | -1.2 | npc.e.amb.temple.03 | temple | look.temple.incense | tpl.temple.dusk |
| slot.street.hongmengong.03 | 1888 | 1.2 | npc.e.amb.guide.01 | guide | look.guide.ranger | tpl.guide.mountain |
| slot.street.hongmengong.04 | 1892 | -1.1 | npc.e.amb.guide.02 | guide | look.guide.sweeper | tpl.guide.early |
| slot.street.hongmengong.05 | 1896 | 1.3 | npc.e.amb.guide.03 | guide | look.guide.herbalist | tpl.guide.roam |

