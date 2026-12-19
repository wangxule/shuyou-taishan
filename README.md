# 数游泰山 · Shuyou Taishan

> **登泰山，见山河。** 从岱庙的晨钟到玉皇顶的云海，沿红门御道走过四章二十六处胜迹。

[在线体验](https://wangxule.github.io/shuyou-taishan/) · [M10 全站地形融合](docs/v2/M10_GATE.md) · [M9 路徑 warp + 键盘徒步](docs/v2/M9_GATE.md) · [M8 统一世界](docs/v2/M8_GATE.md) · [M8 方案](docs/v2/M8_PLAN.md) · [M6 云上朝圣](docs/v2/M6_GATE.md) · [M6 泰山基模](docs/v2/M6_WORLD.md) · [M5 电影镜头](docs/v2/M5_CINEMA.md) · [M4 验收](docs/v2/M4_GATE.md) · [首页实现记录](docs/v2/M4_HOME.md) · [红门朝圣升级](docs/v2/M4_TOUR.md) · [资料出处](docs/SOURCES.md) · [影像版权](docs/CREDITS.md)

![数游泰山首页](docs/v2/screenshots/m4-1440-home-hero.png)

## 这是什么

「数游泰山」是一个在浏览器里**俯瞰、漫游、阅读**泰山的数字文旅应用：卫星实景铺就的泰山与泰安城、可驾驶镜头的三维大世界、一站一景的红门御道，以及可以慢慢读的景点志与影像志。

- **泰山全景（首页 `#/`）** — 全屏卫星实景大世界：真实高程的泰山山体与泰安城尽收眼底，26 处胜迹标记沿红门御道依次点亮；可切换晨岚 / 晴昼 / 夕照与全山 / 山顶 / 红门 / 岱庙视角。下方以「何以泰山」「胜迹」「红门御道四章」「影像」「文化」展开游览导引。
- **云上朝圣（`#/tour`，默认）** — 6:35 的俯瞰主线：先在高空看泰山与泰安城、御道与十八盘，然后只走进四处可穿越的古建——**岱庙 · 红门宫 · 南天门 · 碧霞祠**（穿门、入殿、抬头看匾），日观峰收束，乘中天门索道下山。页面有「26 处景点 · 点一处，放大看」自助点景；点非精华站会自动切到 **全山 · 26 站（14:24 / 139 镜头）**；也可随时手动切换。
- **全山路线（`#/routes`）** — 7 条官方开放线路（4 乘车 + 3 徒步）与 3 条索道、10 组推荐组合，入口、时长、里程与来源一页查清。
- **景点志（`#/atlas`）** — 26 处胜迹的详细讲解：山史典故、不可错过、行山贴士与逐条出处；支持章节筛选与搜索。
- **影像志（`#/media`）** — 39 张实景照片、7 条视频与官方导游图，逐项附来源与版权说明。
- **胜迹详情（`#/pilot/<id>`）** — 同一座泰山里的三维近景：进入页面即聚焦该站 LOD0，周围仍是同一片山体、道路与邻近景点；下方是胜迹故事、到访小贴士与实景对照。

## 首页：从全景走进泰山

1. **主视觉** — 1080p 级的卫星实景泰山与泰安城，大幅书法「数游泰山」、「会当凌绝顶，一览众山小」、26 站标记与主峰 1532.7 m / 红门御道 9.5 km / 7000+ 级石阶 / 26 处胜迹；「步入红门」直达红门朝圣，「展开全山」进入胜迹长卷。
2. **何以泰山** — 一座山与半部中国史；世界遗产、御道里程、胜迹数量三则事实。
3. **胜迹** — 六幅大图走进岱庙、红门宫、十八盘、碧霞祠、玉皇顶、日观峰；下方按四章列出 26 站索引，任意一站可进入 `#/pilot/<id>`。
4. **红门御道 · 四章** — 山麓 → 红门幽境 → 中天云梯 → 岱顶天街，每章一张卡片直达红门朝圣的对应停靠。
5. **影像** — 拱北石日出云海、云桥飞瀑、南天门云海、唐摩崖与新华社短片，一键走进影像志。
6. **文化** — 杜甫《望岳》、封禅、石刻、碧霞元君香火三张文化卡片。

「模型档案」已从网站导航、页脚、路由与正文中移除；旧地址 `#/making` 自动回到 `#/`。页面上不出现建模流程、面数、机位等工程术语。

## 路线与旧地址

站点为 hash 路由，纯静态部署：

| 路由 | 内容 |
| --- | --- |
| `#/` | 旅游向首页：卫星实景大世界 + 胜迹 / 路线 / 影像 / 文化 |
| `#/pilot/<id>` | 胜迹详情，`<id>` 为 26 个站点之一（如 `daimiao`、`bixiaci`、`shibapan`、`yuhuangding`） |
| `#/tour` / `#/tour?stop=shibapan` / `#/tour?t=818` | 红门朝圣：自动游览（26 站停靠、十八盘三段、中天门索道下山） |
| `#/routes` | 全山路线总览 |
| `#/atlas` / `#/atlas?stop=yuhuangding` | 景点志与详情 |
| `#/media` | 影像志（图库 / 视频 / 导览图） |
| `#/route` / `#/route?stop=nantianmen` | 旧红门御道地址 → 重定向到 `#/tour` |
| `#/v2` · `#/v2?pilot=<id>` | 旧预览地址 → 重定向到 `#/` 或 `#/pilot/<id>` |
| `#/?pilot=<id>` / `#/home` | 旧首页地址 → 重定向到 `#/pilot/<id>` / `#/` |
| `#/making` | 旧模型档案地址 → 重定向到 `#/` |

## 快速开始

要求 Node.js 24+。无需 API Key，也没有外部运行时依赖。

```sh
npm ci
npm run dev        # http://127.0.0.1:4173
npm run build      # -> dist/
npm run preview    # 预览构建产物
npm run validate   # 传统内容数据校验
npm run validate:v2 # 1:1 世界 / 路线 / 样板校验
npm run validate:batch # 26 站 layout / GLB / PBR / 视角 / 参考图全量校验
npm run validate:tour # 自动游览时间线 / 26 站 / 索道数据校验
npm run validate:placement # 26站世界放置清单 255 checks
npm run validate:world # 世界LOD/清理几何/贴地trail 28k checks
npm run typecheck
```

`npm run dev` 与 `npm run build` 会先执行 `scripts/sync-public.mjs`：把 `media/` 的图片、视频、海报、导览图复制到 `public/media/`，把 `data/v2/` 与 `data/terrain/` 复制到 `public/v2/data/` 与 `public/v2/terrain/`；`public/v2/models/`、`public/v2/layout/`、`public/media/terrain/satellite.jpg` 是场景与三维实景素材本身。

## 数字与来源

| 维度 | 数字 |
| --- | --- |
| 玉皇顶 | 官方控制点 1,532.7 m |
| 红门御道 | 官方 9.5 km / 7,863 级台阶（常称 7000+ 级） |
| 全山胜迹 | 26 处：岱庙 + 红门御道 25 站，四章 |
| 大世界范围 | 约 23.7 × 23.6 km，覆盖泰山山体与泰安城区 |
| 地形 | 512² DEM + 1536² 卫星影像；垂直方向 1:1（不做夸张） |
| 内容 | 26 处景点志、39 张实景、7 条视频、1 幅官方导览图 |

大世界的实现与验收见 [`docs/v2/M6_WORLD.md`](docs/v2/M6_WORLD.md)；云上朝圣与全山模式见 [`docs/v2/M6_TOUR.md`](docs/v2/M6_TOUR.md)；首页见 [`docs/v2/M4_HOME.md`](docs/v2/M4_HOME.md)。

### 世界与精度边界

- 场景按 1:1 米制（1 unit = 1 m，+X 东 / +Y 上 / +Z 南）构建，但属于**艺术化重建**，不宣称测绘级；不作为导航、施工或测量依据。
- DEM 来自公共高程数据（重采样 512²，格距约 46 m），峰值 1,521 m；玉皇顶 1,532.7 m 为官方控制点。
- 卫星底图来自 Esri World Imagery（© Esri, Maxar, Earthstar Geographics，仅带署名用于非商业演示，不在 MIT 范围内）；高程来自 SRTM / AWS Terrain Tiles；红门御道中心线为 OSM 走线量测。
- 神像、藻井、壁画等室内部分为艺术复原；碑记 / 题刻 / 匾额以公开资料校字；未在来源中出现的尺寸标为 estimated。
- 官方导览图、实景图片、视频均为第三方媒体，版权归原权利人所有。
- 本应用不是泰山景区官方应用；门票、开放时间、索道与交通为检索时点资料（2026-04-29 官方快照），出发前请以景区最新公告为准。

## 内容与数据

- [`docs/SOURCES.md`](docs/SOURCES.md) — 官方线路 / 景点 / 票务 / 地方志出处，数据冲突与取舍。
- [`docs/CREDITS.md`](docs/CREDITS.md) — 39 张图片、7 条视频、导览图逐项来源与许可说明。
- [`docs/v2/RESEARCH.md`](docs/v2/RESEARCH.md) / [`docs/v2/ROUTES.md`](docs/v2/ROUTES.md) — 世界、路线目录、各处胜迹的来源与证据。
- [`research/v2/geo.md`](research/v2/geo.md) — UTM、DEM 采样、红门中心线与地形角点。
- [`data/stops.json`](data/stops.json) / [`data/v2/landmarks.seed.json`](data/v2/landmarks.seed.json) — 站点资料与局部坐标。
- `public/v2/layout/<id>.json` — 26 处胜迹的三维实景观景视角、参考图与尺寸记录。

## 项目结构

```text
src/pages/HomePage.tsx     旅游向首页（#/）
src/pages/PilotPage.tsx    胜迹详情（#/pilot/<id>）
src/pages/TourPage.tsx     红门朝圣（#/tour）
src/pages/RoutesPage.tsx   全山路线（#/routes）
src/pages/AtlasPage.tsx    景点志（#/atlas）
src/pages/MediaPage.tsx    影像志（#/media）
src/v2/grand/              卫星实景大世界：GrandWorld、地形、天空、城区、26 站 LOD
src/v2/                    三维实景检视（PilotViewer）、游览播放器与数据适配
src/components/            站点头尾、导览与剖面等
src/lib/hash.ts            hash 路由与旧地址重定向
src/styles/home.css        新首页样式（hp-*）
src/styles/pilot-page.css  胜迹详情样式（pl-*）
src/styles/grand.css       GrandWorld 样式（gw-*）
data/v2/                   world、geo、routes、tour、landmarks 与内容数据
data/terrain/              heightmap.bin、meta、peaks、山体阴影
public/v2/models/          R2 样板 3 件 + M2 批量 23 件三维实景 GLB
public/v2/layout/          26 站观景视角 / 参考图 / 记录
models/v2/projects/        三维实景 Blender 工程与评审记录
docs/v2/                   M4_HOME / M4_TOUR / M4_WORLD、PLAN、RESEARCH、截图
scripts/                   validate、validate:v2、validate:batch、validate:tour
```

## 验证

- `npx tsc --noEmit` → 0 errors；`npm run build` 通过。
- Playwright 1440×900 / 390×844：首页 26 个标记、四种视角、三种天光、标记卡、`#/pilot/<id>`、旧地址重定向、移动端无横向溢出，console error 0。
- 可见文本扫描：首页、`#/pilot/<id>`、`#/tour`、`#/routes`、`#/atlas`、`#/media` 不含「模型档案 / 建模 / 精雕 / 三角面 / 机位 / layout / 1:1 / DATA CARD / M1 / v2 / preview」等工程术语；不存在 `#/making` 链接。
- 详细记录与截图见 [`docs/v2/M4_HOME.md`](docs/v2/M4_HOME.md) 与 [`docs/v2/M4_TOUR.md`](docs/v2/M4_TOUR.md)。

## 许可与致谢

- 本项目原创代码、原创文案与程序化三维场景：MIT，见 [LICENSE](LICENSE)。
- 第三方图片 / 视频 / 地图 / 卫星影像：版权归原权利人，仅用于非商业文化展示与学习，**不在 MIT 范围内**，见 [docs/CREDITS.md](docs/CREDITS.md)。
- 字体：Ma Shan Zheng、Noto Serif SC，SIL Open Font License 1.1。
- 资料：泰山风景名胜区管理委员会官网、山东省情资源库 / 泰安市情资料库、新华社、Bilibili 公开内容。
- 制作工具：Blender 5.2.1 LTS、dsh-blender-anything、React、Three.js、Vite。

---

**English summary.** Shuyou Taishan ("Digital Pilgrimage of Mount Tai") is an open-source interactive 3D travel guide. Its #/ homepage opens on a satellite-draped world of Mount Tai and Tai'an city, with 26 Hongmen-route markers, three light moods and four camera presets, followed by scenic, route, imagery and culture sections. A dedicated #/pilot/<id> page presents each of the 26 sites; #/tour is a guided pilgrimage; #/routes, #/atlas and #/media cover routes, the atlas and photography. Not an official Mount Tai product; not a survey-grade reconstruction. Photography, video and satellite imagery remain the property of their respective rights holders and are used for non-commercial demonstration only.
