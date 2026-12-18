# M4 反馈与返修简报 — 雄伟实景大场景 + 旅游向首页 + 精修碧霞祠

用户反馈（2026-12-18 晚，附旧首页截图）：

> 建议把所有模型都放到一个雄伟泰山的大场景里面，原来的粗模型是否可以在缩小的时候作为占位，慢慢放大进入精模型，要把泰山的底模做好，做精致。现在的开始游览，没有宏大的泰山，甚至泰安市周边等宏大的底模。要做到真实的实景还原的登山游览以及场景给你的转换切换镜头，体现登山游览过程。碧霞祠 81k tris（建议重点 250–350k 未达），但通过本轮 25k 最低线；继续精修。包括元君神像，香炉等，碧霞祠作为核心寺庙要高度还原。不要把我们建模相关的内容放到页面上，网站定位是数游泰山，通过三维漫游，实现泰山的游览，实现泰山旅游的宣传，实现泰山文化的宣传。还是恢复之前的首页（或者更科学合理美观的实现完善）。去掉模型档案。

## M4 目标（按优先级）

1. **卫星实景全山大世界**：把当前等高线着色地形升级为 1:1 卫星影像铺地 + 真实 DEM 地形，范围必须覆盖整个泰山山体与泰安城区（现有 bbox 23.7×23.6 km 已含城区；`media/terrain/satellite.jpg` 1536²）。要有天空/光照/雾/空气透视、山脊起伏、城市底模；远看雄伟，近看可信。首页主视觉与 #/tour 行走段共用。
2. **26 站模型统一进入同一大场景**：按 `data/v2/landmarks.seed.json` 的 local x,z 与高程/地形标高，把 26 站详细 GLB 放在同一世界坐标系内（与场景地形、路线、标记一致）。浏览器性能允许的范围内按距离/相机焦点懒加载；远景用轻量占位（光点/标记/简模/代理），靠近时淡入详细模型。**旧 v1 粗模型的坐标/比例与 1:1 世界不一致，不要直接拼接；可以在说明里解释这一点**。要能看到站点模型从占位过渡到精模。
3. **恢复旅游向首页（参考用户附的旧首页截图）**：大气户外感/暗墨金视觉，大幅书法「数游泰山」+「会当凌绝顶，一览众山小」+ 卫星实景泰山主视觉（含泰安城区）、26 站标记、晨岚/晴昼/夕照、全山/山顶/红门/岱庙等视角、简要 stats（1532.7m / 9.5km / 7000+ / 26 处）、步入红门/展开全山按钮；下方用胜迹/路线/影像/文化等内容引导，不要工程数据表、26 站建模索引、'数据基准/1:1/垂直夸张/tris/机位/材质'等建模前台展示。可参考旧 `src/pages/HomePage.tsx` 与 `src/styles/home.css` 的版式（旧页面不再使用）。
4. **#/tour 行走段升级**：用新的卫星大世界做开场/行走段（宏大泰山 + 泰安城区 + 路线蜿蜒），把章节速度、十八盘节奏、海拔读数保留；停靠段进入该站精雕/室内，镜头切换更连贯：至少要有平滑过渡（推近/叠化/景深/机位飞行均可实现其一），不能是突兀硬切；开场的航拍泰山要足够震撼。可把旧的“方法卡”换文化旅游解说；不展示建模流程/中心线点数/机位数/三角面等。
5. **精修碧霞祠**：81k→目标 250–350k tris；对正殿、元君神像（碧霞元君：凤冠、衣褶、面容、持物、坐姿、莲台）、香炉（大香炉/铜香炉）、供桌、御碑亭、山门、铜瓦等继续高保真；保持 1:1 结构、5 机位/参考图；更新 glb/layout/hero renders/research。若时间允许还能再加灯光/仙气气氛（但模型是主要交付）。
6. **去建模档案、清页面**：`#/making` 完全从导航/路由/页脚/文案中移除（旧 URL 重定向到 `#/`）；不要出现「模型档案 / 建模 / 精雕流程 / tris / 三角面 / layout / 机位 01/N / 数据卡 / DATA CARD / 1:1 REAL SCALE / 尺度与数据 / M1 / v2 / v1 / preview」等建模/开发前台字样。观众看到的是数游泰山—三维漫游—登泰山—文化/旅游叙事。`#/pilot/<id>`、`#/tour`、`#/routes`、`#/atlas`、`#/media` 的站点入口保留，但前台文案转向游客。来源/版权可在页脚/关于中保留（不要大段数据口径）。

## 共享数据

- `data/terrain.json`、`media/terrain/satellite.jpg`（1536²，bbox 与 heightmap 同）。注意当前 `TerrainWorld.buildTerrainGeometry` 只有等高线着色（无 UV/texture），新卫星铺地需自行生成 UV，使卫星与 DEM 对齐（UTM / corners / terrainFrame）。
- `data/v2/landmarks.seed.json`：26 站 local {x,y,z elevation}；model paths: R2 三站在 `public/v2/models/pilots/`，23 站在 `public/v2/models/landmarks/`；`public/v2/layout/<id>.json` 里 `glb`。模型局部坐标通常原点=场地中心（需检查各 layout originNote），朝北 −Z，1 unit=1m。
- `data/v2/geo/hongmen-centerline.json`：873 点；`data/v2/tours/hongmen.json`：864s/57beats；`data/v2/geo/cableways.json`；`data/v2/routes.json`。
- 当前 `src/v2/TerrainWorld.tsx`（等高线 + 标记）与 `src/v2/tour/WalkWorld.tsx`（tour 行走的世界）；`src/v2/tour/TourPlayer.tsx` 在 dwell 时硬切到 `StopStage`。
- 旧首页 `src/pages/HomePage.tsx`、`src/styles/home.css`、`src/components/PanoramaScene.tsx` 仍保留源码，可参考版式；但旧 panorama GLB 的尺度（1u=846m，5.9× 垂直夸张）不可直接当 1:1 底模；旧 `route` 旧模型同理。

## 任务分工（建议）

- **grand-world**（新）：`src/v2/grand/**` + 修改 `src/v2/tour/WalkWorld.tsx`。构建卫星地形/大世界、泰安城区底模、天空光照、26 站统一放置/懒加载/远景占位 LOD，并给首页导出 `GrandWorld` 组件；升级 WalkWorld 用同样世界。独立测试/截图；文档 `docs/v2/M4_WORLD.md`。
- **home-restore**（新）：`src/pages/HomePage.tsx` 新旅游首页（可以新文件/新 CSS），主导航/路由接入、移除模型档案（App/hash/SiteHeader/SiteFooter/styles/index/README）。需要等 grand-world 的 `GrandWorld` 组件，先做壳/旧图占位也可以。文档 `docs/v2/M4_HOME.md`。
- **tour-visual**（wake tour-ui）：`src/pages/TourPage.tsx`、`src/v2/tour/TourPlayer.tsx`、`TourNarration.tsx`、`tour.css` 等：用新版 WalkWorld（grand-world 改）做开场/行走宏大场景；停靠过渡动效；删除方法卡/技术数据；文案旅游化。不要改 WalkWorld 核心（grand-world 负责）。
- **bixia-refine**（wake daimiao-v2）：只改 `models/v2/projects/batch-summit-a/**`、`public/v2/models/landmarks/bixiaci.glb`、`public/v2/layout/bixiaci.json`、`research/v2/batch-summit-a.md`（Bixia 段）等；目标 250–350k tris，神像/香炉大精修。
- **site-cleanup / QA**：可在 UI 完成后由 lead 或新小任务处理（PilotPanel/PilotViewer 文案、Atlas/Media 可见模型字样、全部页面禁用词扫描）。

## 验收（关键）

- 首页新主视觉可通过旧首页截图气质：全屏卫星大场景（包含城市）、26 标记、晨/昼/暮、视角按钮、大标题；首页默认不出现建模术语/模型档案；26 站仍能从主视觉/索引/深链进入。
- 大场景：26 站 anchors 全部布置；接近站点时可看到该站详细 GLB（真实位置/1:1），远处有占位/标记；在首页与 #/tour 都能看到从远景到精模的过渡。
- #/tour：行走篇有卫星实景大泰山&城区、路线跟随、章节/十八盘节奏与读海拔；停靠切换有过渡；结尾索道保持；`?stop` / `?t` 仍可用。
- 碧霞祠新 GLB：250–350k tris；元君像与香炉有明显精修；布局/渲染/研究更新；`validate:batch` 仍 26/26。
- `#/making` 不可访问（重定向）；无可见「模型档案/建模」与版本字样；所有旧功能（#/tour/#/routes/#/atlas/#/media/#/pilot）仍可用；typecheck/build/Playwright 通过。
