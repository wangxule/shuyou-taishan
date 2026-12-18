# M3 简报 — 红门朝圣自动游览 + 全山路线总览

用户已批准 M2（全 25 景 + 岱庙 = 26 站，commit 5ef9f05）。M3 目标：不新增 26 站模型本体，而是把现有 1:1 山世界、26 站精雕、真实中心线与官方线路数据变成可体验的 **自动游览** 与 **路线总览**。

## 交付范围（本轮）

1. **`#/tour`（红门朝圣 · 自动游览）**：从岱庙出发，沿 `data/v2/geo/hongmen-centerline.json` 的 873 点中心线，按实际距离/海拔从低到高到日观峰。
   - 行走段：3D 1:1 山世界里的沿路线相机（贴路线高程、有上坡/下坡/十八盘三段速度变化；至少 1× 完整约 10–16 分钟；可 0.5×/2×；暂停、拖进度、上下站）。
   - 停靠段：26 站按顺序停下，切到该站 1:1 GLB 的“机位影像”（默认 hero；岱庙加 interior、红门宫加 interior；其他站可选 defaultCamera + 1 detail）。每站旁白/要点来自 `data/stops.json`；章（山麓/红门幽境/中天云梯/岱顶天街）明确。
   - 节奏：真实 10.41 km 中心线（含经石峪支路；官方 9.5km 标注并存）；十八盘“慢/不紧不慢/紧”三段用真实段 duration/速度处理；海拔 154→1534m 与剖面显示当前点；从山顶完成后进入 **中天门索道下山动画**（缆线/塔架/吊厢沿索道运行、站房、时长信息；用 `data/v2/geo/cableways.json` 的 OSM 1:1 几何）。
   - 必须有：播放/暂停、进度拖拽、上一站/下一站、速度、章节/站点列表（26 站可点击跳转）、当前站/海拔/累计距离、可返回该站精雕；深链 `#/tour?stop=<id>` 或 `#/tour?t=<sec>`。移动端可用。
   - 首次进入不要一次加载 26 个 GLB；按停靠/相邻预取，切换时释放上一个。
2. **`#/routes` 全山路线总览**：从 `data/v2/routes.json` 读 7 条官方 2026-04-29 线路（4 乘车 + 3 徒步）+ 3 条索道 + 天烛峰/后石坞条件线；给：入口/换乘/时间/里程/台阶/难度/来源快照；推荐组合（10 个）、三条索道信息、时刻/状态免责声明；能给「沿某条路线上山/下山」的组合入口（至少红门线→tour，中天门索道→tour 尾段）。
3. **入口/导航**：主导航把 02「红门御道」指向新的 `#/tour`（不再用旧 v1 RoutePage），新增「全山路线」入口 `#/routes`。旧 `#/route` 重定向到 `#/tour`（`#/route?stop=<id>` → `#/tour?stop=<id>`）。旧 RoutePage 可移出路由（保留文件作存档即可）；不破坏 `#/` 26 站、`#/atlas`、`#/media`、`#/making`。新页面不能出现 v2/M1/v1/preview 字样。
4. **验证与文档**：`npm run typecheck`、`npm run build`、现有 `validate:batch` 仍通过；浏览器新页面 1440/390；截图；`docs/v2/M3_GATE.md` + `docs/v2/M3_PREVIEW.md`（或更新 PREVIEW）；证据表。目标用户验收后再进 M4。

## 数据契约（tour-data 负责）

`data/v2/tours/hongmen.json`（新，build 脚本 `scripts/v2/build-tour.mjs` 可复跑）：
- `id:'hongmen-pilgrimage'`, `routeId:'walk-hongmen'`, `name`, `centerline` 引用/统计（lengthM, officialLengthM, officialSteps 7863, pointCount 873）。
- `stops[]` 26 条（按 centerline stops 顺序）：`id, name, order, chapter, distM, elevationM, dwellSec, cameras:[...]（引用 layout.cameras.id）, narration {lede, points[], quote?}`。
- `timeline[]`：有序 beats `{t0,t1,type:'intro'|'walk'|'dwell'|'cableway'|'outro', stopId?, fromStop?, toStop?, distStart?, distEnd?, speedMps?}`。时间必须单调，总计 = `totalDurationSec`；走完所有 26 站、结尾 cab. 索道 `cable-zhongtianmen`（官方 2078m/推荐 8–15 分；动画、至少 25–40 秒）。
- 节奏建议：全程 1× 约 **12–16 分钟**（走线用时间压缩速度，18盘三段较慢；26 站 dwell 约 6–10 秒；重要站可 12–18 秒）；每站 camera 列表：hero + 1 个 detail；daimiao `['hero','tiankuang','interior']`、hongmengong `['hero','interior']`、bixiaci/summit 等按实际 layout id。
- 运行时也读原 `centerline` points 作为相机几何（y 绝对高程 + 1.65m 徒步眼高；若 DEM 地形与中心线高差冲突，可用 `max(centerlineY, sampledTerrainY)+1.65` 或给脚下一层走廊；在文档说明做法）。
- 所有数据源路径写进 `source`；不要编造路线长度/海拔。`totalDurationSec`/beats 供 UI 播放/scrub。

## 代码所有权

- **tour-data**：`data/v2/tours/**`, `scripts/v2/build-tour.mjs`, `research/v2/m3-tour.md`。
- **tour-ui**：`src/pages/TourPage.tsx`, `src/v2/tour/**`, `src/styles/tour.css`；装配/改写 `src/App.tsx`, `src/lib/hash.ts`, `src/components/SiteHeader.tsx`, `src/components/SiteFooter.tsx`, `src/styles.css` 以接 `#/tour`, `#/routes`, 旧 `#/route` 重定向。若需要，可给 `PilotViewer` 加最小 optional prop（例如 `initialCamera`）。
- **routes-hub**：`src/pages/RoutesPage.tsx`, `src/styles/routes.css`, `docs/v2/M3_ROUTES.md`；不碰 App/hash/nav（tour-ui 接路由）。
- **cableway-ui**：`src/v2/CablewayStage.tsx`, `src/styles/cableway.css`, `docs/v2/M3_CABLEWAY.md`；导出可嵌入 Tour 的组件（建议 `{active:boolean; onProgress?:(p:number)=>void; onComplete?:()=>void}`，内部自己动画/循环/完成；start/restart 可选），用 zhongtianmen 真实 OSM geometry；不要碰 App/hash/tour page。tour-ui 在结尾用 `<CablewayStage>`，双方协商 props。
- **lead**：最后集成、验收、提交、M3_GATE。

## 验收线索

- `#/tour` 可达；26 站全在 beats 内且按顺序；暂停/进度/速度/上一站下一站/章节列表生效；走完 26 站到索道；无 console error；1440×900 + 390×844 通过。
- `#/routes` 7 线路 + 3 索道 + 10 组合可读、来源标注，移动端通过。
- 现有 26 站首页从 `#/` 仍可用；`validate:batch` 26/26 472 checks 通过；`validate:v2` 通过。
- 相关截图/笔记进 docs/v2。
