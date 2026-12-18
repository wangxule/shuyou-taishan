# 数游泰山 · Shuyou Taishan

> **一眼千年，云上岱宗。** 泰山全景 + 红门御道二十六站的三维可视化导览应用。

[在线体验](https://wangxule.github.io/shuyou-taishan/) · [dsh-blender-anything 插件](https://github.com/wangxule/dsh-blender-anything) · [资料出处](docs/SOURCES.md) · [影像版权](docs/CREDITS.md) · [验证记录](docs/VERIFICATION.md)

> **v2 M1 样板预览（当前 `v2` 分支，未部署到 main 在线站）**：`#/v2` 是 1:1 米制世界与三件样板（岱庙、红门宫、十八盘三段）的验收闸门。先读 [开发方案](docs/v2/PLAN.md)、[M1 验收记录](docs/v2/M1_GATE.md) 与 [预览实现记录](docs/v2/PREVIEW.md)。这不是 v2.0 成品，25 景尚未铺开。
> 本地：`npm run dev -- --port 4174` → <http://127.0.0.1:4174/#/v2>；校验：`npm run validate:v2`。

![数游泰山首页](docs/screenshots/01-home.jpg)

## 这是什么

「数游泰山」是一个可以在浏览器里**旋转、穿行、阅读**的数字泰山：

- **全景** — 用 512×512 真实 DEM 与 1536×1536 卫星影像重建的泰山数字沙盘，可切换晨岚、晴昼、夕照三种天光，点击山体标记读景，或从六个相机预设飞往玉皇顶、南天门、中天门、红门、岱庙。
- **红门御道** — 沿真实相对位置与海拔抬升的 26 站数字长卷：从岱庙到日观峰·拱北石，每一站都有可辨识的建筑、石刻、松石与盘道，配文、图、海拔剖面、上一站/下一站、自动巡游与「行前须知」。
- **景点志** — 26 处胜迹的详细档案：180–240 字的正文、山史典故、不可错过、行山贴士与逐条出处；支持章节筛选与搜索。
- **影像志** — 39 张实景、新华社官方短片、7 条视频条目与官方导览图；每项附来源与版权说明。
- **模型档案** — 从参考、计划到 Blender 构建、对比复核与导出的完整制作记录，以及 dsh-blender-anything v0.2.0 在实战中新增的能力。

## 数字一览

| 维度 | 数字 |
| --- | --- |
| 红门御道 | 官方 9.5 km / 7000 余级石阶（26 站） |
| 沿线海拔 | 岱庙 154 m → 玉皇顶 1532.7 m |
| 景点档案 | 26 条，77 条引用 / 52 个来源 URL |
| 实景与视频 | 39 张实景、7 条视频条目、1 张官方导览图 |
| 全景模型 | 184,882 三角面 · 94,370 顶点 · 6.2 MB GLB |
| 御道模型 | 181,449 三角面 · 192,277 顶点 · 6.16 MB GLB |
| 模型证据 | 两组项目的 reference / plan / build / review / export 全流程产物 |

## 画面

| 红门御道 · 岱庙近景 | 红门御道 · 总览沙盘 |
| --- | --- |
| ![红门御道岱庙近景](docs/screenshots/02-route.jpg) | ![红门御道总览](docs/screenshots/03-route-overview.jpg) |
| **景点志** | **模型档案** |
| ![景点志](docs/screenshots/04-atlas.jpg) | ![模型档案](docs/screenshots/06-making-models.jpg) |
| **红门御道 · 南天门** | **全景 · 玉皇顶视角** |
| ![南天门](docs/screenshots/13-route-nantianmen.jpg) | ![玉皇顶视角](docs/screenshots/10-panorama-summit.jpg) |

更多截图见 [`docs/screenshots/`](docs/screenshots/)（包括行前须知、影像志、移动端、景点详情等 13 张）。
## 快速开始

要求 Node.js 24+。无需 API Key，也没有外部运行时依赖。

```sh
npm ci
npm run dev        # http://127.0.0.1:4173
npm run build      # -> dist/
npm run preview    # 预览构建产物
npm run validate   # 数据 / 媒体 / 模型 / 布局完整性检查
npm run typecheck
```

`npm run dev` 与 `npm run build` 会先执行 `scripts/sync-public.mjs`，把 `media/` 中应用所需的图片、视频、海报和导览图复制到 `public/media/`（该生成目录已 gitignore）；`media/` 原件仍在仓库里以保留来源记录。`public/models/` 是两组模型的最终导出。

站点为 hash 路由，纯静态部署：

| 路由 | 内容 |
| --- | --- |
| `#/` | 全景首页 + 数字沙盘 + 四章导览 |
| `#/route` / `#/route?stop=nantianmen` | 红门御道三维长卷 |
| `#/atlas` / `#/atlas?stop=yuhuangding` | 景点志与详情 |
| `#/media` | 影像志（图库 / 视频 / 导览图） |
| `#/making` | 模型档案与插件改进 |

交互：全景中拖动旋转、滚轮缩放、点标记或相机预设；御道中点击左侧站点 / 地图标记 / 海拔剖面的圆点，`←` `→` 可切换站点，自动巡游每 7.2 秒前进一站；图库点击放大，`Esc` 关闭，`←` `→` 翻页；御道左下「行前须知」展开门票、时间、行程与交通。移动端自动改为精简布局。

## 三维模型：由 dsh-blender-anything 构建

两组模型都不是成品素材下载，而是用 [dsh-blender-anything](https://github.com/wangxule/dsh-blender-anything) 的流程在 Blender 5.2 里从零生成的：

```text
references ──ingest──> plan.json ──build.py──> scene.blend ──review──> render / compare ──export──> GLB + manifest
```

| 模型 | 构建要点 | 项目 |
| --- | --- | --- |
| **taishan-panorama.glb** | 300×300 DEM 网格（178,802 面）；1536² 卫星影像内嵌；岩层裙边纹理；双层石质台座 + 金边；金线沿 26 站贴 DEM 样条；26 个 hotspot；6 个相机预设；7 轮迭代 | [`models/projects/taishan-panorama`](models/projects/taishan-panorama) |
| **hongmen-route.glb** | 26 站可辨识建筑/石刻/松/桥/门；192,277 顶点（含顶点色/法线拆分）；石阶盘道、787 级石阶、松林、云带、发光题刻与题字匾额；33 个 mesh 对象、33 种材质；26 站相机经 EEVEE 逐站验证；4 轮构建（2 次插件 build 记录 + 2 次 EEVEE 调整） | [`models/projects/hongmen-route`](models/projects/hongmen-route) |

每个项目都保留：`project.json`、`references/`（或证据台账）、`plan.json` / `plan.md`、`build.py`、`runs/` 日志、`renders/`（含 EEVEE 预览）、`reviews/` 对比图、`deliverables/`（GLB / blend / manifest / REPORT）。复跑方式见各项目的 `research/*-model.md` 与 `docs/MODELING.md`。

### 模型边界（请先读）

- 地形是真实 DEM + 卫星影像：DEM 最高点 1521 m，玉皇顶采样约 1514–1517 m，比官方 1532.7 m 低十余米——这是 30 m 级 SRTM 对尖峰的平滑，我们没有虚构抬升来「对齐」数字。
- 御道沙盘是**艺术化数字长卷**：站点相对位置 / 海拔取自资料，建筑体量与台阶数为了可读性放大或概括；它不是测绘复原，不能用于施工、导航或测量。
- 官方导览图、实景图片、视频、卫星底图均为第三方媒体，版权归原权利人所有。尤其 Esri World Imagery 仅带署名用于非商业演示，不在 MIT 范围内。
- 本应用不是泰山景区官方应用；门票、开放时间、索道与交通为检索时点资料（2024–2025 口径），出发前请以泰山景区最新公告为准。

## 资料与出处

- [`docs/SOURCES.md`](docs/SOURCES.md) — 官方线路 / 景点 / 票务 / 地方志出处，数据冲突与取舍。
- [`docs/CREDITS.md`](docs/CREDITS.md) — 39 张图片、7 条视频、导览图逐项来源与许可说明。
- [`research/stops.md`](research/stops.md) — 26 站逐站坐标、海拔与冲突考证底稿（~24k 字）。
- [`research/terrain.md`](research/terrain.md) — DEM / 卫星图 / 路线剖面 / 峰顶核对。
- [`research/media-notes.md`](research/media-notes.md) — 媒体采集笔记。
- [`data/stops.json`](data/stops.json) — 每站含 `sources`（77 条引用）。

## 项目结构

```text
src/                 React + Three.js 应用源码（全景 / 御道 / 景点志 / 影像志 / 模型档案）
public/models/       两个 GLB、布局 JSON、review 图
public/fonts/        本地化 Ma Shan Zheng + Noto Serif SC（OFL，许可见目录）
data/                stops / route-info / route-profile / terrain / media / model-*
media/               图片来源原件（images/thumbs/official/video/posters/terrain）
models/projects/     两组 dsh-blender-anything 项目（计划、脚本、渲染、交付）
scripts/             sync-public、validate-data、terrain 数据管道
research/            调研底稿与模型说明
docs/                来源、版权、建模、验证、截图
```

## 制作过程中对 dsh-blender-anything 的完善

制作这个应用暴露并解决了插件的四个真实问题，这些改动进入 **dsh-blender-anything v0.2.0**；随后 v0.2.1 又把视频摄取升级为 ffmpeg 优先、OpenCV 回退。

1. **EEVEE 纹理预览** — `renderEngine: 'eevee'` 配置与 `blender_anything_run { engine: 'eevee' }`。Workbench 看不到卫星贴图与 PBR 材质；EEVEE 预览保留场景灯光 / 世界，缺省时补临时灯光与世界，并采用 AgX / Medium High Contrast。
2. **长视频按次抽帧** — `blender_anything_ingest { max_video_frames: 1..60 }`，可对 6 分钟的参考视频做更密的关键帧采样而不改全局配置。
3. **−0.0 的 lossless JSON 修复** — 地形视图的相机 `rotationEuler` 出现负零导致 DSH lossless JSON 校验失败；取整路径统一归一为 0.0，并加回归测试。
4. **更完整的验证** — 0.2.0：JS 22 tests / Python 35 tests（含 14 项真实 Blender）/ validate 128 / E2E 88.7s；0.2.1：JS 25 / Python 44，CI 绿。
5. **ffmpeg 优先的视频解码（0.2.1）** — `videoBackend: auto | ffmpeg | opencv` 与 ffprobe 元数据：长参考视频的抽帧更稳，同时保留 OpenCV 回退。

详情：[插件仓库](https://github.com/wangxule/dsh-blender-anything) · [v0.2.1 release](https://github.com/wangxule/dsh-blender-anything/releases/tag/v0.2.1) · [插件实战案例](https://github.com/wangxule/dsh-blender-anything/blob/main/docs/case-study-shuyou-taishan.md) · [CHANGELOG](https://github.com/wangxule/dsh-blender-anything/blob/main/CHANGELOG.md)

## 验证

见 [`docs/VERIFICATION.md`](docs/VERIFICATION.md)：类型检查、数据校验、生产构建、Playwright 交互回归与截图复核、插件测试记录。

## 许可与致谢

- 本项目原创代码、原创文案与程序化模型：MIT，见 [LICENSE](LICENSE)。
- 第三方图片 / 视频 / 地图 / 卫星影像：版权归原权利人，仅用于非商业文化展示与学习，**不在 MIT 范围内**，见 [docs/CREDITS.md](docs/CREDITS.md)。
- 字体：Ma Shan Zheng、Noto Serif SC，SIL Open Font License 1.1。
- 资料：泰山风景名胜区管理委员会官网、山东省情资源库 / 泰安市情资料库、新华社、Bilibili 公开内容。
- 制作工具：Blender 5.2.1 LTS、dsh-blender-anything 0.2.0、React、Three.js、Vite。

---

**English summary.** Shuyou Taishan ("Digital Pilgrimage of Mount Tai") is an open-source interactive 3D guide: a satellite-draped SRTM terrain diorama with six camera presets and 26 hotspots, a 26-stop Hongmen-route diorama with detailed, source-cited attraction pages, an image/video archive, and a making-of archive. Both GLBs, their plans, build scripts and review renders were produced with **dsh-blender-anything v0.2.0**. Photography, video and satellite imagery remain the property of their respective rights holders and are used for non-commercial demonstration only. Not an official Mount Tai product; not a survey-grade reconstruction.