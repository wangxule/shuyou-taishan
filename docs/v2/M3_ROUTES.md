# M3 全山路线总览（#/routes）交付记录

**状态（2026-12-18）：已交付；tour-ui 已接入 App / hash / 导航与样式，集成验证通过（§5）。**
本轮未改 `data/`，未改 App/hash/nav，未 commit。

> 页面：`#/routes` · 组件：[RoutesPage.tsx](../../src/pages/RoutesPage.tsx) · 样式：[routes.css](../../src/styles/routes.css) · 数据：[routes.json](../../data/v2/routes.json)（只读）
> 官方快照 **2026-04-29** · 资料检索 **2026-12-18** · 不是实时数据

## 1. 交付结果

`#/routes` 是「全山路线总览」：把 2026-04-29 官方快照里的 **7 条开放线路（4 乘车 + 3 徒步）** + **3 条索道** + **1 条条件性天烛峰—后石坞后山线**（共 11 条路线卡）、**10 组推荐组合**、**3 条索道速查** 与 **27 条来源 / 数据口径**放在同一页，并提供直达 `#/tour` 与 26 站 `#/pilot/<id>` 的入口。

页面结构（自上而下）：

1. **Hero**：标题「全山路线总览」、快照一览（7 开放线路 = 4 乘车 + 3 徒步；3 索道；10 组合；1 条件线）、主 CTA「红门朝圣 · 自动游览」、快照日期 / 检索日 / 非实时提示。
2. **口径提示条**：不是实时时刻表；开放状态与时段取自 2026-04-29 官方快照；天气 / 检修 / 客流会临时调整；24 小时热线 0538-96008888；主快照链接。
3. **01 线路一览**：可筛选的 11 张路线卡。
   - 吸顶筛选条：全部 11 / 乘车 4 / 徒步 3 / 索道 3 / 条件线路 1；`aria-pressed` + `role="status" aria-live="polite"` 实时显示「显示 n / 11 条」。
   - 每张卡：编号、方式、2026-04-29 开放 / 条件线路标记、名称、短名、摘要、**2026-04-29 时段**、入口 / 出口、里程、台阶、难度（编辑评估条）、展开详情。
   - 展开详情：描述、亮点、适合人群与难度说明、支线时段、台阶口径、全部注意事项（含数据原句）、条件线的 7 条**开放状态时间线**（每条带来源链接）、该线路全部来源（标题 + 日期 + 来源 id + 外链）。
   - 每张卡底部「可衔接景点」= 人工整理的 `#/pilot/<id>` 深链（共 49 个，见 §4）；红门线另有「全线 26 站自动游览」→ `#/tour`，中天门索道卡有「看索道下山 · 自动游览尾段」→ `#/tour?t=818`。
   - 条件线路卡默认可见醒目的「仅限官方确认开放时进入」警示；不把条件线混入「徒步 3 条」的官方计数。
4. **02 推荐组合**：数据里的 10 组组合，每组含编号、名称、可点击的线路链（点击回到上方对应线路卡并自动展开）、摘要、适合人群、耗时参考、展开后的「推荐走法」步骤与注意事项；含红门线 / 中天门索道的组合有直达自动游览的链接。
5. **03 索道速查**：中天门 / 桃花源 / 后石坞三线区间示意、时段、全长、单程耗时、难度、关键警告；「查看完整线路卡」会回到上方对应路线卡并展开。
6. **04 来源与口径**：主快照卡（标题 / 发布机构 / 发布日 / 检索日 / 原文链接）、数据口径 7 条、全部 27 条来源两列可折叠清单（日期 + 类型 + 来源 id + 出版方 + 原文外链）。
7. **结尾 CTA**：回到 `#/tour` 与 `#/`。

**自动游览深链**：`#/tour` 从红门朝圣开始；`#/tour?t=818` 指向 `data/v2/tours/hongmen.json` 的 cableway beat（`t0=818`，总长 864s，中天门索道 818–854s）。该值在构建时从 tour 时间线读取，若找不到 cableway beat 则回退 `#/tour`。

## 2. 数据口径（页面实际使用）

- 直接 `import routesRaw from '../../data/v2/routes.json'`（`resolveJsonModule`，构建期解析）；数据被读取而非改动。
- `routes.json`：11 routes（7 条 `status=open` 的陆路 / 索道线路 + 1 条 `status=conditional`）、10 recommendedCombos、27 sources、6 notes。
- 「官方开放线路」计数只算 `status=open && mode!=='cableway'` → 7 条（4 bus + 3 walk）；索道单列 3 条；条件线单列 1 条。筛选「徒步」不包含条件线。
- 页面里的 2026-04-29 时段一律用 `route.officialTimes.display`；不在前端改写成「今日 / 实时」。
- 里程 / 台阶：只用数据中的 `lengthM` / `steps`；缺失的显示「未给出」，不估算。步行线 `lengthM>=5000` 以 km 显示（9.5 km、10 km、5 km）；中天门索道 2078 米按米显示（2,078 m）。
- 台阶「4,000 余级」由 `stepsNote` 含「余」得知；未用 `stepsNote` 的线路按「N 级」显示。
- 难度为编辑评估（非官方分级），按 `轻松 / 中等 / 较高` 对应 1 / 2 / 3 格；数据原 `difficulty` / `difficultyNote` 照录。
- 对 4 条含数据字段名的注意事项做了纯展示文字替换（不改事实）：`walk-taohuayu` → 「桃花峪进山口徒步线」；`lengthM 沿用 seed 的 10000（2026 快照口径）` → 「本页采用 10 公里（2026 快照口径）」；`本数据不填 lengthM` → 「本页不填长度数字」。其余文本照数据原文。
- 条件线路卡顶部警示与「数据口径」里的编辑说明（票价未收录、难度为编辑评估、组合非官方产品等）来自 `notes` 的编辑改写，不改变原意。
- 不展示 `snapshotNote` 里的内部 id 语法（`sources[id=…]`），改写为「主快照」链接 + 热线。

## 3. 来源事实

### 3.1 主快照

- 来源 id：`gxq-2026-04-29` · **《7条线路开放、“玉泉胜境”提质升级、赏花惠民活动延期至6月底 泰山景区发布“五一”节假日旅游服务温馨提示》**
- 发布方：泰安高新技术产业开发区网站（转载望岳新闻） · 发布 2026-04-29 · 检索 2026-12-18
- <http://gxq.taian.gov.cn/art/2026/4/29/art_350045_10332904.html>
- `officialTimesSnapshot.snapshotDate` = 2026-04-29，`sourceId` = gxq-2026-04-29。
- 交叉核对：`taian-daily-2026-04-29`（齐鲁网转泰安日报）七条线路文字与 gxq 快照一致；`my0538-2026-04-28` 发布会实录含索道时段 / 预约 / 岱庙南门信息。

### 3.2 11 条线路（页面卡片顺序）

| # | id | 线路 | 方式 | 2026-04-29 时段 | 里程 / 台阶 | 难度 | 来源数 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 01 | `bus-pinghu` | 天平湖游客中心（乘车） | 乘车 | 天平湖—中天门 7:00–17:00；天平湖—桃花源 7:00–15:30 | — | 轻松 | 5 |
| 02 | `bus-taohuayu` | 桃花峪游客中心（乘车） | 乘车 | 7:00–17:30 | — | 轻松 | 6 |
| 03 | `bus-huancheng` | 泰山景区游客换乘中心（乘车） | 乘车 | 7:00–16:00 | — | 轻松 | 4 |
| 04 | `bus-tianwaicun` | 天外村游客中心（乘车） | 乘车 | 7:00–21:00 | — | 轻松 | 6 |
| 05 | `walk-hongmen` | 红门游客中心（徒步） | 徒步 | 24 小时开放；夜间票达到限量阈值时 0:00–5:00 停止入园 | 9.5 km / 7,863 级 | 较高 | 7 |
| 06 | `walk-taohuayu` | 桃花峪进山口（徒步） | 徒步 | 8:30–16:00 | 10 km | 中等 | 8 |
| 07 | `walk-dongyudao` | 东御道（徒步） | 徒步 | 8:00–16:00 | 5 km / 4,000 余级 | 中等 | 5 |
| 08 | `cable-zhongtianmen` | 中天门索道 | 索道 | 6:00–18:30 | 2,078 m | 轻松 | 7 |
| 09 | `cable-taohuayuan` | 桃花源索道 | 索道 | 6:00–18:00 | — | 轻松 | 7 |
| 10 | `cable-houshiwu` | 后石坞索道 | 索道 | 8:00–16:30 | — | 轻松 | 7 |
| 11 | `walk-tianzhufeng` | 天烛峰—后石坞（徒步） | 徒步 · 条件 | 未列入 2026-04-29 七条开放线路，无当日开放时段 | — | 较高 | 9 |

补充事实（均取自 `routes.json` 对应条目）：

- **红门线**：9.5 km / 7863 级为 2026-04-29 官方口径；2019 官方页曾写「7000 余级」「4–6 小时」；24 小时开放但夜间票达到限量阈值时 0:00–5:00 停止入园；五一期间推荐从岱庙南门开始（8:00–17:30 开放，18:00 闭馆）。「五一」假期客流量较大。
- **东御道**：约 5 km、4000 余级（官方英文页）；2023-04-26 开放；官方英文页称全程约 2.5–3 小时。
- **桃花峪徒步**：2026 快照口径 10 km 至桃花源；2021 景点页写 13 km，两说并存；官方未给耗时；2024–2025 曾暂不开放，2026-04-29 快照列为开放。
- **天平湖**：两条支线时段不同（中天门 7:00–17:00 / 桃花源 7:00–15:30）；距高铁站约 7 km；「敢当号」一站直达。
- **换乘中心**：2024-09-29 官方发布会称该线「仅在法定假日恢复运营」；2026-04-29 快照列 7:00–16:00，为四条乘车线中收班最早；专线车约 35 分钟。
- **天外村**：7:00–21:00 为四条乘车线最晚；假日客流量较大；专线车约 30 分钟。
- **中天门索道**：2078 米（2019 官方页；另有 2082 米等异说，数据沿用 2078）；线路简介 / 速查写「单程约 8–15 分钟」，2019 官方页约 15 分钟；2024-09-13 曾因设备维护暂停。
- **桃花源索道 / 后石坞索道**：2026-04-29 快照未给长度与单程耗时，页面显示「快照未给」不估算；桃花源 6:00–18:00、后石坞 8:00–16:30；2024-09-13 均有停运记录。
- **后石坞索道运营 ≠ 天烛峰—后石坞步道开放**（页面在索道卡与页脚都写明）。
- **条件线证据（7 条时间线）**：2024-09-13 天烛峰地质灾害治理中；2025-03-04、2025-04-14 天烛峰至山顶徒步路暂不开放；2025-05-06 天烛峰管理区被称为「非开放区域」；2026-04-29 七条开放线路未列入天烛峰；2026-07-16 媒体探访见「因道路维修，天烛峰路线暂停开放」告示；2026-11-16 官方仍有天烛峰管理区道路维修采购公告；检索日 2026-12-18 未见恢复开放通告。页面不判定当前开放或关闭，未确认前严禁进入。
- **票价**：未写入本页（数据 notes 说明 2024-09-29 发布会所列票价为时点数据，以官方购票渠道为准）。

### 3.3 三条索道速查（页面 §03）

| 索道 | 区间 | 2026-04-29 时段 | 全长 | 单程 | 关键提醒 |
| --- | --- | --- | --- | --- | --- |
| 中天门索道 | 中天门 → 南天门 | 6:00–18:30 | 2,078 m | 8–15 分钟（2019 页约 15 分钟） | 大风 / 冰冻 / 检修可能临时停运；不含排队时间 |
| 桃花源索道 | 桃花源 → 南天门方向 | 6:00–18:00 | 快照未给 | 快照未给 | 若步行到桃花源，须在桃花峪进山口 16:00 前入山 |
| 后石坞索道 | 后石坞 → 北天门 | 8:00–16:30 | 快照未给 | 快照未给 | 索道运营不等于步道开放；属条件性线路周边 |

### 3.4 10 组推荐组合

| # | id | 名称 | routeIds | 标记 |
| --- | --- | --- | --- | --- |
| 01 | `classic-hongmen-cable-down` | 红门御道登顶 · 中天门索道下山 | walk-hongmen + cable-zhongtianmen | — |
| 02 | `hongmen-roundtrip` | 红门御道全程徒步往返 | walk-hongmen | — |
| 03 | `east-up-hongmen-down` | 东御道上山 · 红门御道下山 | walk-dongyudao + walk-hongmen | — |
| 04 | `tianwaicun-cable` | 天外村乘车 · 中天门索道登顶 | bus-tianwaicun + cable-zhongtianmen | — |
| 05 | `taohuayu-bus-cable` | 桃花峪乘车 · 桃花源索道登顶 | bus-taohuayu + cable-taohuayuan | — |
| 06 | `taohuayu-walk-cable` | 桃花峪徒步 · 桃花源索道登顶 | walk-taohuayu + cable-taohuayuan | — |
| 07 | `pinghu-bus-cable` | 天平湖乘车 · 桃花源索道登顶 | bus-pinghu + cable-taohuayuan | — |
| 08 | `huancheng-holiday` | 换乘中心 · 中天门索道登顶（法定假日） | bus-huancheng + cable-zhongtianmen | — |
| 09 | `night-sunrise-cable-down` | 夜爬红门 · 岱顶日出 · 中天门索道下山 | walk-hongmen + cable-zhongtianmen | — |
| 10 | `tianzhufeng-houshiwu-conditional` | 天烛峰—后石坞后山线（仅限官方确认开放时） | walk-tianzhufeng + cable-houshiwu | 条件性 |

- 组合 1–9 互有重叠：含 `walk-hongmen` 的 4 组（01、02、03、09）有「沿红门御道 · 自动游览」→ `#/tour`；含 `cable-zhongtianmen` 的 4 组（01、04、08、09）有「中天门索道 · 自动游览尾段」→ `#/tour?t=818`；组合 10 只有条件徽标，不提供 automatic tour 链接（红线未开）。
- 页面在组合区明确写：「根据官方线路与索道时段整理的 10 组走法，不是官方固定产品。」

### 3.5 来源清单（27 条）

类型计数：official-snapshot 1 · official-media 4 · official 17 · media 1 · gazetteer 4。
71 条 `sourceRefs` 引用全部能在 `sources` 中找到（校验 0 缺失）；5 条仅用于背景 / 景点条目（`tsgw-2021-daimiao`、`tsgw-2026-daimiao`、`tsgw-2026-hongmengong`、`taishanzhi-shibapan`、`taiandiquzhi-zhonglu`），不出现在线路卡的 `sourceRefs`，但都列在「全部来源」中。

- 官方快照 / 官方媒体：gxq-2026-04-29、taian-daily-2026-04-29、my0538-2026-04-28、iqilu-2025-03-07、taian-daily-2025-04-14。
- 官方资料（泰山景区管委会及英文站）：tsgw-2024-09-29、tsgw-2019-hongmen-route、tsgw-2021-hongmen-route、tsgw-2026-dongyudao、tsgw-2021-taohuayu、tsgw-2026-taohuayu、tsgw-2026-tianwaicun、tsgw-2019-tianwaicun、tsgw-2024-tianpinghu、tsgw-2021-tianzhufeng、tsgw-2026-tianzhufeng、tsgw-2024-09-13、tsgw-2025-05-06、tsgw-2026-11-16、tsgw-2021-daimiao、tsgw-2026-daimiao、tsgw-2026-hongmengong。
- 方志 / 地情资料：taishanzhi-shibapan、taiandiquzhi-zhonglu、shandong-suodao-pandao、taishanquzhi-shibapan。
- 媒体探访：sohu-2026-07-16（齐鲁晚报·齐鲁壹点，搜狐号转载）。

页面「全部来源」按 `routes.json` 原顺序展示全部 27 条，含发布日期、类型标签、id、出版方、原文链接（`target="_blank" rel="noreferrer"`）；默认展开，可折叠。

## 4. 交互、深链与可访问性

- **筛选**：5 个 `aria-pressed` 按钮；实测 全部 11 → 徒步 3（walk-hongmen / walk-taohuayu / walk-dongyudao）→ 条件线路 1（walk-tianzhufeng）→ 索道 3 → 乘车 4 → 全部 11；结果计数同步；无空结果。
- **展开 / 收起**：每卡「展开详情」`aria-expanded` + `aria-controls`；`hidden` 控制内容；筛选后「展开全部详情 / 收起全部详情」只作用于当前可见线路；组合「展开全部步骤 / 收起全部步骤」作用于 10 组。实测：全部展开后 11 个 details 可见、11 个 toggle expanded；组合 10 个；收起后归 0。
- **卡片定位**：点组合里的线路名 / 索道卡「查看完整线路卡」→ 强制筛选回「全部」、展开目标卡、滚到卡顶（`scrollIntoView`，「全部」筛选生效后 70ms）。1440 实测（等滚动停稳）：`#rt-route-walk-hongmen` 顶 = 160px（header 底 74；吸顶筛选条在 74 起）、`#rt-route-cable-zhongtianmen` 顶 = 160px。
- **#/tour**：Hero、红门卡、4 组红门组合、CTA 底部都链到 `#/tour`（起点）；中天门索道卡、含中天门索道组合、索道速查脚注链到 `#/tour?t=818`（cableway beat 起点，见 §1）；共 14 个 tour 链接（含尾段）。
- **#/pilot/<id>**：每张路线卡「可衔接景点」共 49 个深链，映射见 `ROUTE_STOP_IDS`（RoutesPage.tsx）。这是编辑整理的「可衔接」提示（不是官方路线顺序）；例如红门卡 9 个（岱庙、红门宫、经石峪、中天门、十八盘、南天门、碧霞祠、玉皇顶、日观峰·拱北石），中天门索道卡 5 个。全部 id 均来自 `src/v2/pilots.ts` 的 26 站。
- **可访问性**：语义 `main / section aria-labelledby / h2→h3`；`dl/dt/dd` 事实；纯装饰 icon `aria-hidden`；所有输入均为原生 `button` / `a`；外链带新窗口的 sr-only 文案；筛选组 `role=group` + `aria-pressed`；结果计数 `role=status`；`focus-visible` 用全局金色 outline；`details/summary` 支持键盘；`@media (prefers-reduced-motion: reduce)` 关闭动画；无重复 DOM id，0 个无名称 button/anchor（浏览器检查）。
- **不使用普通 `#anchor` 链接**（避免与 hash 路由冲突）；页内滚动走 JS `scrollIntoView`，导航/景点/来源链接均用真实 `href="#/…"` 或外链。
- **移动端**：≤760px 筛选条取消吸顶并换行、卡片单列、来源单列；≤520px 隐藏装饰性 glyph（标题单行）、入口/出口单列。390×844 实测 `scrollWidth = 390`（无横向溢出），唯一超出视口的元素是 hero 内被 `overflow:hidden` 裁切的装饰「路」字，不产生滚动；11 个卡名均 1 行。
- **文案扫描**：渲染后正文不含 `v2` / `M1` / `v1` / `PREVIEW` / 预览（0 命中；来源原文中的 `v1` 等也未出现）。
- **动态标题**：进入页面时 `document.title = '全山路线 · 数游泰山'`，卸载时恢复。

## 5. 验证

### 5.1 类型、构建与数据校验

- `npm run typecheck` → **0 errors**（最终状态，App / hash 接入后）。
- `npm run build` → **成功**：2286 modules；`dist/assets/index-*.js` 1,345.48 kB（gzip 382.82 kB）、CSS 180.10 kB（gzip 34.01 kB）；prebuild 的 `sync-public` 把 `data/v2` 复制到 `public/v2`。
- 生产预览（`npx vite preview`，4191）`#/routes`：11 卡 / 10 组合 / 3 索道 / 27 来源；active nav「03 全山路线」；tour href 仅 `#/tour`、`#/tour?t=818`；49 个 pilot 链接；3 个字体 loaded；筛选 徒步 3；展开全部 11；console / pageerror / 4xx = 0。
- `npm run validate:v2` → v2 checks 71 / failures 0；validate-geo PASS 68 / FAIL 0（`data/` 未改动）。
- 接线前的独立 harness 也通过：1440×900 与 390×844 均无横向溢出、11 卡 / 10 组合 / 3 索道 / 27 来源；harness 里唯一 console 404 来自临时 HTML 未引 favicon，正式页面无此错误。

### 5.2 集成浏览器验证（1440×900，`#/routes`，开发服务器）

- 进入 `#/routes`：`document.title` =「全山路线 · 数游泰山」；h1 =「全山路线总览」；active nav =「03 全山路线」；header / footer 正常；`scrollWidth=1440`；页面高 9885；11 卡 / 10 组合 / 3 索道 / 27 来源。
- 首次渲染链接：`#/tour` 与 `#/tour?t=818` 两种 tour href；49 个 `#/pilot/<id>` 链接；0 个 `v2` / `M1` / `v1` / `PREVIEW` / 预览 文案。
- 筛选（`aria-pressed`）：徒步 → 3（walk-hongmen / walk-taohuayu / walk-dongyudao）；条件线路 → 1（walk-tianzhufeng）；索道 → 3；乘车 → 4；全部 → 11；结果计数「显示 n / 11 条」同步。
- 展开：点「展开全部详情」→ 11 个 `.rt-card__details:not([hidden])`、11 个 `aria-expanded=true`，全部 `aria-controls` 指向现有 id；组合「展开全部步骤」→ 10；来源 `<details>` 点击可折叠 / 展开（true→false→true）。
- a11y 审计：重复 DOM id 0；无名称 button / anchor 0；anchor 180 个（其中外链 114 个，全部 `target=_blank` 且 `rel` 含 `noreferrer`）；线路卡来源链接 71 个（= sourceRefs 总数）；27 条来源卡；h2 为「01 线路一览」「02 推荐组合」「03 索道速查」「04 来源与口径」+ CTA。
- 联动一：点红门卡「可衔接景点 · 十八盘」→ hash `#/pilot/shibapan`，首页检视台正常渲染。
- 联动二：点中天门索道卡「看索道下山 · 自动游览尾段」→ hash `#/tour?t=818`，TourPage 载入；约 0.7 s 后播放推进到 `#/tour?t=819`，画面为「尾声 · 索道下山 / 月观峰 → 中天门」，含「中天门索道」。截图：`screenshots/m3-routes-1440-tour-tail.png`。
- 点组合的线路 pill → 筛选回「全部」、目标卡展开并滚动定位（§4）：滚动停稳后 `#rt-route-walk-hongmen` 顶 = 160px（header 底部 74、吸顶筛选条 74 起）；`#rt-route-cable-zhongtianmen` 顶 = 160px。
- 全流程 console error / pageerror / HTTP >= 400 = 0。

### 5.3 移动端（390×844，`#/routes`）

- `scrollWidth=390`（= innerWidth）；`scrollHeight=19069`；11 卡；主导航 `display:none`（`menu-toggle` 可见）；无 console / pageerror。
- 点筛选「徒步」→ 3 张，`scrollWidth` 仍 390；红门卡展开详情、注意事项、来源均正常。
- 11 个卡名均 1 行（≤520px 隐藏装饰性 glyph 后）；hero 装饰「路」字超出视口但被 `overflow:hidden` 裁切，不产生横向滚动。
- 截图见 §6。

## 6. 屏幕截图

全部来自集成后的 `#/routes`（1440×900 / 390×844，dev build，无 console error）。文件在 `docs/v2/screenshots/`：

| 文件 | 内容 |
| --- | --- |
| [m3-routes-1440-hero.png](screenshots/m3-routes-1440-hero.png) | Hero、快照一览、口径提示条、01 开头；新导航「03 全山路线」激活 |
| [m3-routes-1440-index.png](screenshots/m3-routes-1440-index.png) | 01 线路一览：筛选项 + 前 2 张路线卡 |
| [m3-routes-1440-hongmen.png](screenshots/m3-routes-1440-hongmen.png) | 第 05 张特色卡「红门游客中心（徒步）」折叠态 |
| [m3-routes-1440-hongmen-expanded.png](screenshots/m3-routes-1440-hongmen-expanded.png) | 红门卡展开：描述 / 亮点 / 适合与难度 / 注意事项 / 来源 |
| [m3-routes-1440-filtered-walk.png](screenshots/m3-routes-1440-filtered-walk.png) | 点击「徒步 3」筛选结果 |
| [m3-routes-1440-filtered-conditional.png](screenshots/m3-routes-1440-filtered-conditional.png) | 点击「条件线路 1」筛选结果（天烛峰—后石坞警示卡） |
| [m3-routes-1440-combos.png](screenshots/m3-routes-1440-combos.png) | 02 推荐组合：折叠态（前 4 组） |
| [m3-routes-1440-combos-expanded.png](screenshots/m3-routes-1440-combos-expanded.png) | 02 推荐组合：展开步骤与注意事项 |
| [m3-routes-1440-cables.png](screenshots/m3-routes-1440-cables.png) | 03 索道速查：3 张索道卡 |
| [m3-routes-1440-sources.png](screenshots/m3-routes-1440-sources.png) | 04 来源与口径：主快照 + 数据口径 + 全部 27 条来源 |
| [m3-routes-1440-tour-tail.png](screenshots/m3-routes-1440-tour-tail.png) | 点「自动游览尾段」后 `#/tour?t=818` 落在索道段（月观峰 → 中天门）；跨页联动证据 |
| [m3-routes-390-hero.png](screenshots/m3-routes-390-hero.png) | 390 首屏 Hero + 快照一览 |
| [m3-routes-390-index.png](screenshots/m3-routes-390-index.png) | 390 线路一览筛选项 + 首卡 |
| [m3-routes-390-hongmen.png](screenshots/m3-routes-390-hongmen.png) | 390 红门特色卡折叠态 |
| [m3-routes-390-hongmen-expanded.png](screenshots/m3-routes-390-hongmen-expanded.png) | 390 红门卡展开详情 |
| [m3-routes-390-combos.png](screenshots/m3-routes-390-combos.png) | 390 推荐组合 |
| [m3-routes-390-cables.png](screenshots/m3-routes-390-cables.png) | 390 索道速查 |
| [m3-routes-390-sources.png](screenshots/m3-routes-390-sources.png) | 390 来源与口径 |

## 7. 边界与未做

- **未改** `src/App.tsx`、`src/lib/hash.ts`、`src/components/SiteHeader.tsx`、`SiteFooter.tsx`、`data/` 与旧 `RoutePage.tsx`；接线由 tour-ui 做（App/hash/nav/footer/styles）。
- **未做官网数据抓取 / 翻译**：页面只用 `routes.json`；来源标题按数据原文（英文标题保留）。
- 页面没有把「可衔接景点」说成官方途经站点；地图上并未画出线路（本轮要求为总览页，不是地图）。
- 未写票价；未给无官方依据的耗时 / 长度 / 台阶；未判定天烛峰当前开放或关闭。
- 四条注意事项做了展示层文字清理（§2）；其余照录数据。
- `#/tour?t=818` 依赖 `data/v2/tours/hongmen.json` 的 cableway beat `t0`；若 tour 数据重新生成后 t0 改变，构建时会重新计算链接；若没有 cableway beat 则回退 `#/tour`。
- 临时验证 harness（`routes-harness.html`、`src/__routes_harness.tsx`）在完成后删除，不进交付。

## 8. 相关文件

- [RoutesPage.tsx](../../src/pages/RoutesPage.tsx) · [routes.css](../../src/styles/routes.css) · 本文件
- [M3_BRIEF.md](M3_BRIEF.md) · [routes.json](../../data/v2/routes.json) · [ROUTES.md](ROUTES.md) · [RESEARCH.md](RESEARCH.md)
- 集成路由：`#/routes`；旧 `#/route` → `#/tour`（tour-ui）；`#/tour` 与 `#/tour?t=818` 由 TourPage 处理。
