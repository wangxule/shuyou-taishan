# M4 · 旅游向首页返修（home-restore）

状态：已交付（2026-12-18）。新旅游首页 `#/`、新 `#/pilot/<id>` 详情页、导航 / 页脚 / 路由清理完成；`npx tsc --noEmit` 0，`npm run build` 通过；Playwright 1440×900 与 390×844 验收通过（console error 0）。

关联：[`M4_BRIEF.md`](M4_BRIEF.md) · [`M4_TOUR.md`](M4_TOUR.md) · [`M4_WORLD.md`](M4_WORLD.md)

## 用户反馈 → 本轮回应

| 反馈 | 本轮实现 |
| --- | --- |
| 恢复旧首页的雄伟实景大场景 | 全屏 `GrandWorld` 卫星实景主视觉：泰山山体 + 泰安城区，真实高程起伏；暗墨金遮罩与大幅书法「数游泰山」+ 岱宗印 + 「会当凌绝顶，一览众山小」；底部 1532.7 m / 9.5 km / 7000+ / 26 处 |
| 晨岚 / 晴昼 / 夕照，全山 / 山顶 / 红门 / 岱庙视角 | 主视觉右侧天光切换（三维天空、雾与光照渐变）、左下视角胶囊（镜头飞行）；受控 `mood` / `view` 状态与按钮 `aria-pressed` 同步 |
| 26 站进入同一大场景，点标记读景 | 26 个 `gw-marker` 标记全部落在 `landmarks.seed.json` 的 x/z 高程上；点选 → 镜头飞向该站、标记高亮、右下弹出胜迹卡（缩略图 / 海拔 / 类型 / 停留时长 / 走入该站 / 红门朝圣中停靠） |
| 恢复旅游向内容，不要工程数据表 / 26 站建模索引 | 首页下方改为「何以泰山 → 胜迹 → 红门御道四章 → 影像 → 文化 → 登泰山 CTA」；仅保留游客向的 26 站景点索引（名字 / 章节 / 海拔） |
| 去掉模型档案，别把建模内容放页面 | 导航 5 项、页脚 3 栏、首页 / pilot / tour / media 均无 `#/making` 链接与工程术语；`#/making` → `#/`；旧 `V2Page` 不再挂路由 |
| 保留既有功能 | `#/tour`、`#/routes`、`#/atlas`、`#/media`、`#/pilot/<id>` 深链全部保留；`#/route`、`#/v2`、`#/home`、`#/?pilot=` 等旧地址重定向保留 |

## 首页结构（新 `src/pages/HomePage.tsx`）

1. **主视觉 hero（100svh）** — `GrandWorld` 铺满全屏；左侧 veil 保证文案可读。
   - 眉题 `MOUNT TAI · DIGITAL PILGRIMAGE`、`h1 数游泰山`、`岱宗` 印、`会当凌绝顶，一览众山小。`
   - 导语：「从岱庙的晨钟到玉皇顶的云海，沿着红门御道拾级而上。在可旋转、可穿行的数字泰山里，重读一座山的千年文脉。」
   - CTA：`步入红门` → `#/tour`；`展开全山` → 平滑滚动到 `#home-scenic`；`向下阅卷` → `#home-intro`。
   - 右上 `晨岚 06:00 / 晴昼 12:00 / 夕照 18:00`；左下 `视角：全山 / 山顶 / 红门 / 岱庙`。
   - 底部 stats：`1532.7 m 主峰·玉皇顶`、`9.5 km 红门御道`、`7000+ 盘道石阶`、`26 处 沿线胜迹`。
   - 26 个标记：`GrandWorld` 对密集站点点位做屏幕空间散开（`is-spread`）避免叠压挡点击；桌面 `showLabels` 默认 true，由「不遮点、不重叠」规则显示 8 个站名标签（全山视角：日观峰·拱北石 / 望人松 / 快活三里 / 经石峪 / 万仙楼 / 一天门·孔子登临处 / 岱宗坊 / 岱庙），其余 hover / tap / 选中即显示；≤600px 隐藏未选中标签只留点位，避免压住标题。
   - 选中胜迹卡：缩略图 + 「胜迹 · 18 / 26 · 中天云梯」+ 名称 + 简介 + 海拔 / 类型 / 停留时长 + 「走入十八盘」+「在红门朝圣中停靠」。`Esc` / 关闭按钮取消选中，镜头回到上一个视角。
2. **何以泰山**（纸色）— 世界遗产 / 红门御道 / 26 处胜迹三则事实。
3. **胜迹**（暗）— 六幅大图卡片（岱庙、红门宫、十八盘、碧霞祠、玉皇顶、日观峰·拱北石）→ `/pilot/<id>`；下方 26 站四章索引（10 列为 3 列，3 列章节），每站显示序号 / 名称 / 海拔，点选进详情。
4. **红门御道 · 四章**（纸色）— 山麓 / 红门幽境 / 中天云梯 / 岱顶天街 4 张章卡，点选 `#/tour?stop=<该章首站>`；主按钮 `开始红门朝圣` → `#/tour`，`全山路线总览` → `#/routes`。
5. **影像**（暗）— 拱北石日出、云步桥飞瀑、南天门云海、唐摩崖、新华社短片 5 格拼图 → `#/media`；计数 `39 张实景 · 7 段影像 · 官方导览图`。
6. **文化**（纸色）— 杜甫《望岳》全文 + 封禅 / 石刻 / 香火 3 张文化卡 → 对应 `/pilot/<id>`。
7. **登泰山 CTA** — 以 `riguanfeng-2` 为底的「会当凌绝顶，一览众山小。」+ 步入红门 / 全山路线 / 景点志。

## 主视觉与 GrandWorld 接入

`HomePage` 用 `useV2Data()` 取 `world / terrain / terrainCorners / landmarks / routeLine` 原样传给 `GrandWorld`；`GrandWorld` 自行加载 `media/terrain/satellite.jpg` 与按需加载 26 站 GLB。

```tsx
<GrandWorld
  world={data.world} terrain={data.terrain} terrainCorners={data.terrainCorners}
  landmarks={data.landmarks} routeLine={data.routeLine}
  mood={mood} view={view} selectedId={selectedId}
  onSelect={handleSelect} onViewChange={setView}
  attribution={false} className="hp-world"
/>
```

- `mood`（`dawn|day|dusk`）、`view`（`full|summit|hongmen|daimiao`，用户拖动后由 `onViewChange(null)` 置空，可再次点击同一视角）、`selectedId` 均为受控；`showLabels` 用默认 true（GrandWorld 自带标签避让 / 点击避让）。
- `attribution={false}`：`GrandWorld` 的署名层原本位于 `gw-root` 内会被 hero veil 压暗，因此改在**页脚**放 `卫星影像 © Esri, Maxar, Earthstar Geographics · 高程 SRTM / AWS Terrain Tiles`（明确署名，符合 Esri 非商业演示要求）。
- 数据加载前显示占位渐变 + 文案；`GrandWorld` 自己显示「正在铺展泰山实景…」；数据载入失败时首页显示可重试的错误卡（`data.error` / `data.reload`）。
- 选择标记 → `GrandWorld` 的 `focusStation` 飞向该站，`onViewChange(null)` 取消视角高亮；关闭 / `Esc` → `leaveStation` 回到上一个视角（按钮重新高亮）。

## 26 站入口

| 入口 | 行为 |
| --- | --- |
| 主视觉 26 个 `gw-marker` | 点选弹出胜迹卡 → `走入<名>` → `#/pilot/<id>`；`在红门朝圣中停靠` → `#/tour?stop=<id>` |
| 胜迹 6 幅大图卡 | 直接 `#/pilot/<id>` |
| 26 站四章索引 | 每站按钮 → `#/pilot/<id>`（`aria-label="走入<名>"`） |
| 文化 3 张卡 | 岱庙 / 经石峪 / 碧霞祠 → `#/pilot/<id>` |
| 页脚「胜迹」列 | 岱庙 / 红门宫 / 十八盘 / 碧霞祠 / 玉皇顶 → `#/pilot/<id>` |
| 深链 | `#/pilot/<id>`（26 个 id 合法）、`#/?pilot=<id>` 旧链接重定向 |

## 路由（`src/lib/hash.ts`）

`RouteName = 'home' | 'tour' | 'routes' | 'atlas' | 'media' | 'pilot'`；`pilotId` 单独字段。

| 输入 | 结果 |
| --- | --- |
| `#/`、`#/`（空 hash） | home（`HomePage`） |
| `#/pilot/<合法 id>` | pilot（`PilotPage`） |
| `#/pilot/<非法 id>` / `#/pilot` | `#/` |
| `#/making`、`#/making?…` | `#/`（replace） |
| `#/v2` | `#/` |
| `#/v2?pilot=<id>` | `#/pilot/<id>` |
| `#/home` | `#/` |
| `#/?pilot=<id>` | `#/pilot/<id>` |
| `#/route?stop=…` | `#/tour?stop=…` |
| 其它未知路径 | `#/` |
| `#/tour`、`#/routes`、`#/atlas`、`#/media` | 原页面（+ `?stop` / `?t` 等参数） |

`App.tsx` 现在只挂 `HomePage` / `PilotPage` / `TourPage` / `RoutesPage` / `AtlasPage` / `MediaPage`；`V2Page.tsx` 与 `MakingPage.tsx` 已删除（连同只被 V2Page 引用的 `TerrainWorld.tsx`、`useStopAvailability.ts`，以及旧 `PanoramaScene.tsx`）。

## 导航 / 页脚 / 文案

- **主导航 5 项**：`01 全景` / `02 红门朝圣` / `03 全山路线` / `04 景点志` / `05 影像志`；删除 `06 模型档案`。`pilot` 详情页高亮 `04 景点志`。
- **页脚**：游览（全景 / 红门朝圣 / 全山路线 / 景点志 / 影像志）、胜迹（5 个直链）、关于（GitHub / 影像与来源 / 资料出处 / 景区官网 / 官方游览路）；底部增加卫星影像署名。删除「模型档案」链接、「1:1 精雕」「一山一米」等建模话术。
- **移动端菜单**：同 5 项；注脚改「岱庙 → 红门 → 十八盘 → 玉皇顶 / 四章二十六站 · 登泰山，见山河。」
- **`index.html`**：title = `数游泰山 · 三维漫游登泰山`；description / og 改为旅游文案，去掉 `1:1` / `UTM` / `精雕`。
- **`MediaPage.tsx`**：原来的「看看它们如何变成模型 → `/making`」按钮改为「走进红门朝圣 → `/tour`」（仅此一处最小编辑；该文件不属本任务写集，由 lead 批准）。
- **`TourPage.tsx`**：`#/making` 链接与建模文案由 tour-visual 在本轮清理，本任务未改。
- 首页 `HomePage` 不再引入 `PanoramaScene`（旧 v1 全景）；旧 `HomePage.tsx` 已整体替换为新版；旧 `home.css` 已整体替换为 `hp-*` 选择器，不再有旧 `.hero` / `.home-*` 规则污染。
- **响应式补充**：`≤860px` 时视角胶囊移到 header 下方左侧（避免压住 CTA 按钮）；`≤600px` 隐藏视角胶囊与未选中标记标签，`has-spot` 时隐藏 hero 文案让出胜迹卡；宽度扫测 1920 / 1280 / 1024 / 768 / 390 均无横向溢出。

## `#/pilot/<id>` 新详情页（`src/pages/PilotPage.tsx`）

旧的 V2Page 首页（26 站数据索引 + 数据口径）不再作为详情页。新 `PilotPage` 是轻量旅游详情：

- 顶部胜迹 hero：实景照片压暗 + 面包屑（泰山全景 / 景点志 / 本站）+「红门御道 · 章 · 第 n / 26 站」+ `h1` 名称 + 英文名 + 一句简介 + 海拔 / 类型 / 建议停留；右侧上一处 / 下一处按钮。
- 主体复用 `PilotPanel`（tour-visual 已将其改旅游向：三维实景 + 观景视角 + STORY 胜迹故事 + VISIT 到访小贴士 + PHOTOS 实景对照）。`PilotPage` 只负责加载数据与导航，**不显示** PilotPanel 自己的头部（`.pl-body .v2-pilothead { display: none }`，hero 已给出更完整的信息）。
- 底部上一处 / 下一处 pager + CTA「在红门朝圣中停靠」`#/tour?stop=<id>` / 「返回全山」`#/` / 「景点志」`#/atlas?stop=<id>`。
- 切换站点（上一处 / 下一处 / pager）只改 `#/pilot/<id>`，`App` 的 `pageKey` 变化会滚回顶部；`document.title` 设为 `<站名> · 数游泰山`。

## 文件清单

| 文件 | 变化 |
| --- | --- |
| `src/pages/HomePage.tsx` | 重写为旅游向首页（旧 v1 HomePage 删除） |
| `src/styles/home.css` | 重写为 `hp-*` 新首页样式 |
| `src/pages/PilotPage.tsx` | 新增 `#/pilot/<id>` 详情页 |
| `src/styles/pilot-page.css` | 新增详情页样式 |
| `src/App.tsx` | 挂 HomePage / PilotPage；移除 V2Page / MakingPage；`pageKey` 滚动复位；overlay = home / tour |
| `src/lib/hash.ts` | `pilot` 路由；`#/making` 重定向；旧地址兼容 |
| `src/components/SiteHeader.tsx` | 5 项导航、`pilot → 景点志` 高亮、移动端注脚旅游化 |
| `src/components/SiteFooter.tsx` | 3 栏旅游/胜迹/关于；去掉模型档案；加卫星影像署名 |
| `src/styles.css` | 引入 `pilot-page.css` |
| `index.html` | 标题 / description / og 旅游化 |
| `README.md` | 重写：旅游首页、导航、路由表、截图与验证 |
| `src/pages/MediaPage.tsx` | `/making` CTA → `/tour`（最小编辑） |
| `docs/v2/M4_HOME.md` | 本文件 |
| `docs/v2/screenshots/m4-*` | 首页 / 详情页截图（见下） |
| 删除 | `src/pages/V2Page.tsx`、`src/pages/MakingPage.tsx`、`src/v2/TerrainWorld.tsx`、`src/components/PanoramaScene.tsx`、`src/v2/useStopAvailability.ts`（orphan 清理，lead 批准） |

## 验证（2026-12-18，当前树）

- `npx tsc --noEmit` → 0；`npm run build` → 通过（2294 modules，dist assets 正常）。
- 数据校验：`npm run validate` 652 checks / 0 fail；`validate:v2` 71 / 0；`validate:batch` 26/26 layouts, 472 / 0（碧霞祠 252,554 tris）；`validate:tour` 1033 / 0。
- Playwright（Chromium，1440×900 / 390×844，WebGL）:
  - 首页 `#/`：`.gw-root[data-ready=true]`、`.gw-marker` = 26、`data-anchors=26`；console error 0 / pageerror 0。
  - 天光：点 `晴昼` / `夕照` / `晨岚`，`.hp-mood.is-active` 对应切换，截图可见天空 / 光照 / 雾明显变化（`m4-1440-home-hero{,-day,-dusk}.png`）。
  - 视角：点 `山顶` → 按钮 active 为 `山顶`；`红门`、`全山` 同理（镜头飞行 1.6s）；截图 `m4-1440-home-summit.png`。
  - 标记 → 卡片：点 `gw-marker[data-anchor-id=shibapan]` → `.hp-spotcard` = 1，`.gw-marker.is-selected` = 1，`.hp-view.is-active` = 0（进入站点视角）；卡片文案含「胜迹 · 18 / 26 · 中天云梯」「十八盘」「1228 m」「走入十八盘」「在红门朝圣中停靠」。等待 `data-grand-detail-state=ready` 后，十八盘详细 GLB 在同一世界视角中可见（`m4-1440-home-selected.png`）。
  - 卡片跳转：`.hp-spotcard__go` → `#/pilot/shibapan`，`h1` = 十八盘；浏览器后退 → `#/`，`.gw-marker` = 26。`Esc` 关闭卡片生效；关闭按钮后视角恢复 `全山`。
  - 详情 pager：`#/pilot/daimiao` → 下一处 → `#/pilot/daizongfang` → pager 下一处 → `#/pilot/guandimiao`，均滚回顶部、`document.title` 更新。
  - 重定向：`#/making` → `#/`、`#/making?x=1` → `#/`、`#/v2` → `#/`、`#/v2?pilot=shibapan` → `#/pilot/shibapan`、`#/home` → `#/`、`#/?pilot=daimiao` → `#/pilot/daimiao`、`#/route?stop=shibapan` → `#/tour?stop=shibapan`、`#/pilot/nope` → `#/`。
  - 移动端 390×844：`document.documentElement.scrollWidth === innerWidth === 390`；26 markers 可见；点 `shibapan` 标记出现 `.hp-spotcard`；`m4-390-*` 截图。
  - 全站正文禁用词扫描：`#/`、`#/pilot/daimiao`、`#/tour`、`#/routes`、`#/atlas` 命中 0；`#/media` 仅命中视频时长 `1:12` 的子串（非术语）。匹配集：`模型档案|建模|精雕|三角面|tris|layout|机位|数据卡|DATA CARD|1:1|尺度与数据|M1|v2|v1|preview`。
  - `a[href*=making]` / `button:has-text("模型档案")`：首页、tour、media = 0；`grep src/**/*.tsx` → 0（`V2Page` / `MakingPage` 已删除）。
  - 全站 6 条路由 `scrollWidth === innerWidth === 1440`（无横向溢出），h1 正常。

## 截图（`docs/v2/screenshots/`）

| 文件 | 内容 |
| --- | --- |
| `m4-1440-home-hero.png` | 首页主视觉（晨岚 · 全山） |
| `m4-1440-home-hero-day.png` / `-dusk.png` | 晴昼 / 夕照 |
| `m4-1440-home-summit.png` | 山顶视角 |
| `m4-1440-home-hongmen.png` | 红门视角（标签在页眉下） |
| `m4-1440-home-daimiao.png` | 岱庙视角（近景三维实景） |
| `m4-1440-home-selected.png` | 十八盘标记 + 胜迹卡 |
| `m4-1440-home-scenic.png` | 胜迹大图 |
| `m4-1440-home-index.png` | 26 站四章索引 |
| `m4-1440-home-route.png` | 红门御道四章 |
| `m4-1440-home-media.png` | 影像 |
| `m4-1440-home-culture.png` | 文化 |
| `m4-1440-home-cta.png` | 登泰山 CTA |
| `m4-1440-home-full.png` | 首页整页（全滚动懒加载后） |
| `m4-1440-pilot-daimiao.png` / `-viewer.png` | 岱庙详情页顶部 / 三维实景 |
| `m4-1440-pilot-bixiaci.png` | 碧霞祠详情页 |
| `m4-390-home-hero.png` / `-scenic.png` / `-index.png` / `-route.png` / `-media.png` / `-culture.png` | 移动端首页 |
| `m4-390-pilot-daimiao.png` | 移动端详情页 |

## 已知边界 / 交接

- 主视觉在 `full` 视角下，岱顶 6 站的标记点距离很近；`GrandWorld` 以屏幕空间散开（`is-spread`）保证每个点可点，`bixiaci` 等直接点选验证通过。`红门` 视角已由 grand-world 抬高目标修复（标签落在 74px 页眉下）；`daimiao` 视角为近景三维实景（`m4-1440-home-daimiao.png`）。
- 全山视角下，标签受「不遮点、不重叠」规则限制只显示 8 个站名（其余 hover / tap / 选中即显示），26 个点位始终可见；小屏（≤600px）仅显示选中标签。
- 旧 `V2Page.tsx` / `MakingPage.tsx` / `TerrainWorld.tsx` / `PanoramaScene.tsx` 与只被 V2Page 引用的 `useStopAvailability.ts` 已删除（lead 批准；删除后 `tsc --noEmit` 0、`npm run build` 通过）。其它早期 v1 文件（`RoutePage.tsx` / `RouteScene.tsx` 等）未被 App 引用，留待收尾。
- 大世界的 26 站 LOD、天气、视野等实现细节以 grand-world 的 `docs/v2/M4_WORLD.md` 为准。
- 卫星影像版权归 Esri / Maxar / Earthstar Geographics；仅作非商业文化展示，不在 MIT 范围内。