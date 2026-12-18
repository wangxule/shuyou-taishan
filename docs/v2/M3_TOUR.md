# M3 · 红门朝圣自动游览（#/tour）实现说明

状态：已交付并接入主导航；`#/routes`、旧 `#/route` 重定向同轮接入。
数据：`data/v2/tours/hongmen.json`（57,066 B，864 s，26 dwell + 28 walk + intro + cableway + outro）；`data/v2/geo/hongmen-centerline.json`（873 点）。

## 入口

| URL | 行为 |
| --- | --- |
| `#/tour` | 从序（岱庙）自动播放：10 s 序 → 26 站停靠 → 中天门索道 36 s → 尾声 10 s |
| `#/tour?stop=<id>` | 直接进入该站停靠段（seek 到 `stops[].arriveT`）并开始播放；页面自动滚到播放器 |
| `#/tour?t=<sec>` | 直接 seek 到该秒；`t=818` 落在索道段起点，`818–853` 会以索道进度挂载 `CablewayStage`（`initialProgress`）；`t=854` 进入尾声 |
| `#/route`、`#/route?stop=<id>` | `replaceState` 重定向到 `#/tour`（保留 `stop` 等 query）；v1 RoutePage 不再挂路由（文件保留存档） |
| `#/routes` | 全山路线总览（routes-hub 的 `RoutesPage`，named + default export），正常显示页眉/页脚 |
| 导航 | 01 泰山世界 `#/` · 02 红门朝圣 `#/tour` · 03 全山路线 `#/routes` · 04 景点志 · 05 影像志 · 06 模型档案（桌面 + 移动菜单 + 页脚） |

播放过程中以 `history.replaceState` 静默同步 URL：停靠站用 `?stop=<id>`，其余用 `?t=<floor(sec)>`（每秒至多一次），不产生 hashchange 风暴、不增加历史记录。外部改 hash / 前进后退仍由 `useHashRoute` → props 触发 seek。页面正文不出现 v2 / M1 / v1 / preview 字样。

## 播放模型

- 时间基准 `totalDurationSec = 864`（1× = 14:24）。beat 取「最后一个 `t0 <= t`」；`t0..t1` 连续不重叠；播放循环按 `dt × speed` 推进，速度 0.5× / 1× / 2×。
- walk 段按数据契约线性插值距离：`f=(t-t0)/(t1-t0)`、`dist=distStart+(distEnd-distStart)*f`，再用 `cumulativeM` 在 873 点中心线上采样 x/z/y；不使用 `speed*dt` 积分。十八盘三段由 tour-data 切好 beat（慢 10 / 不紧不慢 6.5 / 紧 4.5 m/s，相对中天云梯 17.5），`sectionId`/`sectionName` 展示三段说明与 22 / 41 / 34 秒（含 dwell 时 t0..t1 跨 520–637）。
- dwell 段：按序 26 站，停靠 7–16 s。默认第 1 个机位（= layout defaultCamera），在 dwell 32% / 66% 自动切到下一机位（2 机位时 56%）；机位 chip 可手动切换（手动后该站不再自动切）。岱庙 hero → 天贶殿正面 → 室内，红门宫 hero → interior，十八盘 overview → tight18 等，全部直接取 `stops[].cameras`（53 个，已由 tour-data 校验存在）。
- 「上一站 / 下一站」：停靠时按站序前后跳；行走时上一站 = fromStop、下一站 = toStop；第 26 站后下一站 = 索道起点；索道/尾声时上一站 = 日观峰。带站名小标。
- 键盘：空格播放/暂停，← / → 退进 5 秒（输入控件聚焦时不拦截，range 自身方向键为原生）。
- 收尾：`t` 到 864 自动暂停并显示「已结束」，播放键变「重新播放」（回 0 并再播）；尾声面板有「再走一遍」「全山路线」「日观峰精雕」。

## 行走相机与 1:1 海拔

- 中心线 `points[i] = [x, y(海拔 m), z]`；`cumulativeM` 直接用数据文件（与 `lengthM=10412.2` 一致）。
- 海拔读数、剖面、readout 始终使用**中心线 y**（不拿 DEM 覆盖）。154 → 1,534 m；十八盘从 1,174 → 1,416 m。
- 相机地面基准：`raw = max(中心线 y, 用 terrain-corners 反双线性 + 三角剖分精确采样的 DEM 网格 y)`；再做 5 点 max 包络 + 9 点均值平滑（约 70–120 m），避免 DEM 比中心线最高高 ~54 m 的几处出现穿模/跳变。
- **相机位置**：在基准 `cameraY = 平滑包络 + 1.65 m 徒步眼高 + 0.55 m 网格安全余量` 之上，行走段后移 16 m、再加 5.5 m，look-at 取前方 26 m 的 `cameraY + 0.6 m`（FOV 56°）。原因：46 m DEM 网格下 1.65 m 眼高的第一人称会被单个三角面铺满屏幕（已实测），所以采用贴路线的低空追随视角；1:1 米制、中心线距离/高程和 18 盘减速均不变。序/尾声用全山建立镜头（FOV 34°）。
- 场景：复用 TerrainWorld 的 `buildTerrainGeometry` + `applyContourShader`（仅加 export），1:1 512² DEM、无垂直夸张；新增黎明渐变天穹、雾、暖色日光、金色路线带（2.4 m + 9 m glow）、26 个站点光点、序/尾声的 Line2 路线光。
- 时间构成：10 s 序 + 561 s 走线 + 247 s 停靠 + 36 s 索道 beat + 10 s 尾声 = 864 s；1× 走完全部 10.41 km 中心线。HUD 写「1:1 山世界 · 沿路线追随」。

## 26 站精雕与资源

- 进入停靠才挂 `PilotViewer`（该站 GLB 的 1:1 原尺度，layout 机位）；`PilotViewer` 仅新增可选 props：`initialCamera` / `cameraRequest` / `onCameraChange` / `glbBuffer` / `hideChrome`，首页行为不变（已回归 26 站首页与 pilot 深链）。
- `useTourAssets`：初始只载入当前站 + 下一站（序时 = 岱庙 + 岱宗坊；walk 时 = toStop + 再下一站；索道/尾声时全部释放）。实测 5 s 内只请求 `daimiao.glb, daizongfang.glb` 两个 GLB；跳到中天门才追加 `zhongtianmen.glb, kuaihuosanli.glb`；不再保留旧站。切停靠时旧 `PilotViewer` 卸载并 `forceContextLoss`，缓存条目删除。
- 布局 JSON 与 GLB 用 `fetch` + ArrayBuffer 预取（同一缓存），`PilotViewer` 走 `GLTFLoader.parse` 直接使用；不重复请求。
- 停靠段里「进入该站精雕」「进入 1:1 精雕检视台」两处链接均到 `#/pilot/<stopId>`（回到该站精雕检视台）；章节卡片每站也有 `↗` 直达精雕。
- 加载/错误态：模型加载时显示「正在载入 {站名}…」；失败显示重试按钮（重新取 layout + GLB）。

## 中天门索道

- 索道 beat `818–854`（36 s），**以 `CablewayStage` 为时钟**：`active={playing}`（暂停即冻结，继续即接着走），`onProgress(p)` 映射 `t = 818 + p×36`（readout/剖面/时间跟随），`onComplete` → `t=854` → 尾声 10 s → 864 结束。
- 直接深链 / 拖到索道段：用 `initialProgress=(t-818)/36` 挂载并从该进度继续；已在该段内再 seek 时换 `key` 重挂。索道动画 36 s（与 beat 1:1，速度按钮在索道段不改变它）。
- 索道 beat 时播放器切成单列：隐藏 aside，`CablewayStage` 占满整宽、自身决定高度（不套固定高度/overflow hidden 的容器）；尾声恢复 stage + aside。
- 索道面板/旁白包含：官方全长 2078 m、OSM 2024 m、单程 8–15 分钟、36 s 演绎、月觀峰 → 中天门、高差、ODbL 署名与示意声明。

## 页面结构

- `tour-hero`：标题、说明、4 个统计（10.41 km 量测 / 26 站 4 章 53 机位 / 154→1,534 m / 14:24）、开始按钮 + 全山路线。
- `tour-player`：stage（WalkWorld / StopStage / CablewayStage + HUD）｜aside（当前讲解 + 4 章 26 站可点 roster）｜transport（readout：此刻 / 当前海拔 / 累计距离 / 章节；可拖的 elevation profile + 章带 + 18 盘高亮；上一站 / 播放暂停 / 下一站；mm:ss / 14:24、状态；0.5×/1×/2×；键盘提示）。
- `tour-chapters`：四章卡片，每站显示序号、名称、海拔、可点跳转 + 精雕入口。
- `tour-method`：5 条口径（中心线/时间/海拔/精雕/索道）+ sources + 探索链接。

## 验证（2026-12-18）

- `npx tsc --noEmit` → exit 0；`npm run build` → exit 0（Vite 8.4.4，1.07–1.10 s）；`npm run validate:batch` → 26/26 layouts, 472 checks, 0 failures；`npm run validate:v2` → v2 checks 71 / failures 0，geo PASS 68 / FAIL 0。
- Playwright Chromium（1440×900 / 390×844，headless，WebGL）：`#/tour`、深链 `?stop=zhongtianmen`、`?t=820`、`?t=858`、自动 intro→daimiao（11 s）、空格/←→、0.5×/2× 实测时钟（2 s 墙钟 → 2× 4 s、0.5× 1 s）、下一站/上一站、roster 点十八盘（538 s 停靠）、章节卡片点中天门（自动滚到播放器 + 停靠）、索道暂停冻结/恢复/完成→尾声、结束→重播、`#/route?stop=zhongtianmen` 重定向、`#/routes`、`#/`、`#/pilot/zhongtianmen`、`#/atlas`、`#/media`、`#/making` —— 全部通过，**console error 0 / pageerror 0**。
- 资源验证：首屏 5 s 只请求 2 个 GLB（daimiao、daizongfang）；跳中天门后为 4 个（+zhongtianmen、kuaihuosanli）；跳对松山后为 6 个（+duisongshan、shibapan）。不是 26 个。
- 390：`document.documentElement.scrollWidth === 390` 于 hero / walk / dwell / cableway / outro 全部通过；无横向溢出。
- 页面可见文本不含 `M1` / `v2` / `v1` / `preview`（已用 innerText 检查；v2 路径字样已从方法与来源文案中移除）。

## 截图（`docs/v2/screenshots/`）

`m3-tour-1440-intro.png`（hero + 序）、`m3-tour-1440-full.png`（整页）、`m3-tour-1440-walk.png`（行走）、`m3-tour-1440-walk-shibapan.png`（慢十八盘）、`m3-tour-1440-dwell-zhongtianmen.png`（中天门停靠）、`m3-tour-1440-dwell-daimiao-interior.png`（岱庙室内机位）、`m3-tour-1440-cableway.png`（中天门索道）、`m3-tour-1440-outro.png`（尾声）、`m3-tour-1440-chapters.png`、`m3-tour-1440-method.png`；`m3-tour-390-hero.png`、`m3-tour-390-walk.png`、`m3-tour-390-dwell.png`、`m3-tour-390-dwell-narration.png`、`m3-tour-390-roster.png`、`m3-tour-390-cableway.png`、`m3-tour-390-outro.png`。

## 代码位置

- `src/pages/TourPage.tsx`：页面壳、hero、四章索引、方法、深链自动滚到播放器、章节卡片 seekRequest。
- `src/v2/tour/`：`types.ts`、`centerline.ts`（cumulative 采样 + DEM 精确网格采样 + cameraY）、`WalkWorld.tsx`、`StopStage.tsx`、`useTourAssets.ts`、`ElevationProfile.tsx`、`TourNarration.tsx`、`TourRoster.tsx`、`TourPlayer.tsx`（时钟/seek/相机自动切换/URL 同步/键盘）、`copy.ts`。
- 共享改动（最小）：`src/v2/TerrainWorld.tsx`（export 三个既有 helper，无行为变化）；`src/v2/PilotViewer.tsx`（上述可选 props，均缺省时行为不变）；`src/App.tsx`、`src/lib/hash.ts`、`src/components/SiteHeader.tsx`、`src/components/SiteFooter.tsx`、`src/styles.css`（引入 tour.css / routes.css）。
- `src/styles/tour.css`：所有样式以 `tour-` 类或 `.tour-page` 作用域；不污染首页。

## 已知边界

- 1× 14:24 是「时间压缩」的游览节奏，不是真实步行时间（官方 9.5 km、7,863 级）；方法区已写明。
- 相机不是 1.65 m 第一人称，而是「1.65 m 眼高基准 + 5.5 m 观景抬升、后移 16 m」的追随视角（原因见上）。
- DEM 只贡献地形外形；海拔、剖面、时间线取中心线/stop 控制点。
- 停靠时自动切机位的时机按 dwell 百分比（不是 layout 内自带动画）；手动点 chip 后该站不再自动切。
- 索道动画固定 36 s（与 beat 818–854 1:1），速度按钮不影响索道段；索道吊厢/塔架/垂度为示意。
