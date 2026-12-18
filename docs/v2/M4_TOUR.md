# M4 · 红门朝圣游览体验升级（tour-visual）

状态：已完成；卫星大世界（grand-world 的 WalkWorld）已接入并在 `#/tour` 验证。本任务未修改 `WalkWorld.tsx`，其 props 保持 `{ world, terrain, terrainCorners, centerline, stops, distance, mode:'intro'|'walk'|'outro', beatProgress, active }`。

## 1. 去建模化 → 游客向

**`src/pages/TourPage.tsx`**
- 删除 `METHOD_CARDS`（原 5 张「数据与方法」）与全部数据口径：中心线 873 点、53 机位、1:1、米制、DEM 数值、`data/v2/...` 路径、`MODEL`/`DATA` 字样。
- Hero 统计：御道里程 9.5 km（山道 10.4 km 含支线 · 7,863 级台阶）· 沿途胜迹 26 站四章 · 海拔 154 → 1,534 m · 1× 全程 14:24。
- 新「行前小笺」：起于岱庙，止于日观峰 / 十八盘，慢慢走 / 什么时候出发（24h、0:00–5:00 夜间限流、中天门索道 6:00–18:30）/ 带什么、穿什么（9.5 km、7,863 级、约 4–6 小时）；数字/开放信息取 `routes.json` 2026-04-29 官方快照。
- 探索入口：全山路线 / 26 站景点志 / 影像志 / 泰山世界；**无 #/making 链接**。
- 文案：章节导语与每站 ↗ 的 aria/title 改「走进 X 的三维实景」；加载「正在展开从岱庙到日观峰的山水长卷…」；错误「红门朝圣的行程未能载入」。
- 保留小字来源/版权（OpenStreetMap ODbL、官方快照）与「非官方、以景区当日公告为准」。
- Hero 背景加了 `media/terrain/satellite.jpg` 的暗色卫星底（叠在渐变/等高线纹下），让首屏先看见泰山与泰安城的真实肌理。

**`src/v2/tour/TourNarration.tsx`**
- 停靠：meta 只留 海拔 / 累计里程 / 停留 n 秒（删机位数）；CTA「走进X的三维实景」。
- 行走：十八盘段「长 … m · 升 … m · … 级台阶 · 本段约 … 秒」；hint「本段走完，便抵达 X，停下来细看」。
- 索道：去掉 OSM 量测/几何措辞；修正原「单程约 单程约」重复；保留 官方全长 2078 m / 单程约 8–15 分钟 / 起讫 / 高差；hint 说明吊厢塔架速度为示意 + ODbL。
- 尾声：「山高水长」+ 26 站 · 四章 · 御道里程 · 台阶；按钮 再走一遍 / 全山路线 / 日观峰·三维实景。
- 序：山道 10.4 km / 御道 9.5 km / 海拔 / 26 站四章；「自动播放中：从岱庙出发，沿红门御道一路登顶…」。

**`TourPlayer.tsx` / `StopStage.tsx` / `PilotPending.tsx`**
- HUD 右上「细看这一站」；walk 标「泰山实景 · 沿御道而行」；chip「视角 01」；intro/outro 的旧 HUD 让位给电影化字幕；readout 保留 此刻/当前海拔/累计距离/所在章节。
- 加载/错误文案去 1:1/精雕/机位/模型/layout/GLB，如「正在打开 X 的三维实景…」「这一站的三维实景暂时没有打开」。

**`src/v2/PilotPanel.tsx`（#/pilot 页面）**
- 删除 DATA CARD 整块：dimensionsM、三角面/顶点/对象/材质/文件/单位、GLB 载入实测、originNote、notes、bbox、sourceProject、`cleanNote`。
- 新 aside「VISIT · 到访小贴士」：海拔 / 顺位 / 章节 / 所在 + 参观提示（content.visitingNotes）+「本页三维实景为艺术化呈现，供游览与文化了解，不作为导航或测绘依据。」
- 文案：NOTES→STORY · 胜迹故事；REFERENCE→PHOTOS · 实景对照 / 对照实景照片 / 实景照片列表；加载「正在打开 X 的三维实景…」；「更多介绍正在整理，先读这段简述。」；头部「泰山胜迹 · 第 n 站 · 章」；meta 改为 海拔/所在/顺位。
- 保留：PilotViewer、prose/facts/quote、sources、实景照片切换、重试。

**`src/v2/PilotViewer.tsx`**
- 顶栏 `TAISHAN · 三维实景`；tags「可拖动环视 / 滚轮缩放 / N 个观景视角 / 殿内 · 暖光与香火」；去掉 1 unit/UTM/参考网格/layout。
- 机位→视角：上一视角 / 下一视角 / 选择观景视角 / 视角 01 / 05 / 视角菜单；去掉 FOV 数值。
- 底栏「泰山三维实景 · 随心环视」；loading/错误态去 1:1 精雕；`displayLayoutName` 去 M1/1:1/样板/精雕；`aria-label` 改「三维实景」。
- 功能保留：上一/下一视角、视角菜单、重置、自动旋转、拖动/缩放/平移、室内暖光香火氛围。

**其它**：`copy.ts` 四章短文与 `TourRoster` / `ElevationProfile` 本无建模词（未改其内容）；`tour.css` 增 `.v2-pilot .v2-statgrid` 间距（到访小贴士）。

## 2. 行走 ↔ 停靠：镜头过渡（不再硬切）

`TourPlayer.tsx` + `tour.css`：
- `.tour-player--intro|walk|dwell|cableway|outro` 决定动画：
  - **走进停靠**：world `tour-world-out` 0.9 s（opacity 1→0, scale 1→1.18）；停靠层 `tour-stop-in` 1 s（opacity 0→1, scale 1.16→1，晚 0.15 s）→ 推镜 + 叠化。
  - **离开停靠**：world `tour-world-in` 0.95 s（从 scale 1.09 / opacity 0 推回）；cableway/outro 类似（`tour-cable-in` / 1.3 s world in）。
  - `worldHold` state：离开 world 后 980 ms 内仍 `active=true` 给 WalkWorld，让 outgoing world 真能参与叠化，之后恢复 false 不长期占 GPU。
  - 停靠层 key=`dwellStop.id`，索道层 key=`cableNonce`，HUD key=phase+站 → 动画可重触发。
- **开场**：`tour-cinema--intro` brush 大字「红门朝圣」+「会当凌绝顶，一览众山小」+「从岱庙中轴，到日观峰顶 · 二十六站，一程山水」+「自动播放中 · 随时可暂停、拖动进度，或点选任意一站」；world 1.7 s scale 1.09→1；上下 dark shade + 暗角 vignette + 金边。
- **尾声**：`tour-cinema--outro`「山高水长」+「从岱庙到日观峰，一程山水，后会有期」。
- HUD 0.6 s `tour-hud-in`；`prefers-reduced-motion` 下动画/过渡压到 0.01 ms。
- 与 grand-world 的卫星大世界（新 WalkWorld 内部：卫星铺地、泰安城区、天空/光照、路线与站点光点；walk 阶段不再加载站点细节 GLB）自动叠加生效；本文件仅传原 props。

## 3. 验证（2026-12-18，最终集成树）

- `npx tsc --noEmit` → 0；`npm run build` → 0（Vite 8.4.4，1.89 s，dist 含 satellite 933 kB）；`npm run validate:batch` → 26/26 layouts, 472 checks 0 fail；`npm run validate:v2` → 71 checks 0 fail + geo PASS 68 FAIL 0。
- Playwright Chromium 1440×900 / 390×844（卫星 WalkWorld 最终版）：
  - intro（t=3）→ 卫星泰山 + 泰安城 + 金路线 + 红门朝圣 cinema；walk t=150 / 530 卫星山谷；dwell 中天门 / 岱庙室内 / 九宫格；cableway（t=824 停在 0:06 / 0.34 km 帧）；outro（t=858）「山高水长」卫星全山；`#/tour?t=2` intro cinema。
  - `#/tour?stop=zhongtianmen` 深链：落到中天门；`?t=820` → 索道 stage，暂停/继续可用；`#/pilot/zhongtianmen` 与 `#/pilot/daimiao` 通过「细看这一站 / 走进…三维实景」链接可达，PilotPage canvas 正常。
  - 交互回归：下一站→快活三里；roster 十八盘→`#/tour?stop=shibapan`；2× 2 s 墙钟 → 4 s；t=46 播放后自动进岱宗坊停靠（pilot canvas 出现）。
  - 390：`scrollWidth === innerWidth`（无横向溢出）；cinema / dwell / guide 可读。
  - 可见文本扫描：`#/tour` → M1/v2/v1/preview/1:1/精雕/机位/三角面/tris/layout/DATA CARD/模型档案/建模/中心线/尺度 **全部 false**；`#/pilot/zhongtianmen`、`#/pilot/daimiao` 同样 none；`a[href="#/making"]` = 0。
  - console error 0 / pageerror 0 / HTTP≥400 0（除无 favicon 的测试 harness）。
- WalkWorld FINAL（23:34:57：章节化航拍追随 山麓 110/70/850/44°、红门 90/130/700/44°、中天 70/190/560/46°、岱顶 50/210/420/46°；**walk 阶段站点细节 LOD 已关闭**——修复升仙坊 t=551–560 悬浮碎片后，行走只显示卫星地形、金路线与站点光点；停靠由 StopStage 负责）。M4 walk 截图已按该版重拍（walk t=150 / 530），t=551 复核无碎片；intro/walk/dwell/cableway/outro/深链/390 复测通过，console 0。

## M5 更新（详见 M5_CINEMA.md）

- 停靠镜头升级为「俯瞰 → 推近 → 穿门 / 入殿 / 登阶」序列：26 站、149 个 layout 镜头全部入镜；HUD 显示当前镜头标签与 `镜头 n/N`，底部为可点的镜头序列；可手动选镜并可「自动」恢复。
- 十八盘：14 镜（俯瞰 → 9 段登阶 → 2 处刻石细看 → 回望），登阶镜头叠加第一人称步频起伏；TourPage hero 与 特别镜头 band 新增「第一人称·登十八盘」CTA。
- 截图：`m5-tour-1440-cine-daimiao.png`、`m5-tour-1440-climb-shibapan.png`、`m5-tour-1440-cinecall.png`、`m5-tour-1440-hero-cta.png`、`m5-tour-390-climb.png`、`m5-cine-contact-26.jpg`（26 站联系表）。

## 4. 截图（`docs/v2/screenshots/`）

- 1440：`m4-tour-1440-intro.png`（hero + 卫星 cinema）、`m4-tour-1440-full.png`、`m4-tour-1440-walk.png`（斗母宫方向）、`m4-tour-1440-walk-shibapan.png`、`m4-tour-1440-dwell-zhongtianmen.png`、`m4-tour-1440-dwell-daimiao-interior.png`、`m4-tour-1440-cableway.png`、`m4-tour-1440-outro.png`、`m4-tour-1440-chapters.png`、`m4-tour-1440-guide.png`。
- 390：`m4-tour-390-hero.png`、`-intro.png`、`-walk.png`、`-dwell.png`、`-cableway.png`、`-outro.png`、`-guide.png`。
- 精雕页（去数据卡后）：`m4-pilot-1440-zhongtianmen.png`、`m4-pilot-1440-story.png`。

## 5. 改动文件

`src/pages/TourPage.tsx` · `src/v2/tour/TourPlayer.tsx` · `TourNarration.tsx` · `StopStage.tsx` · `src/styles/tour.css` · `src/v2/PilotPanel.tsx` · `src/v2/PilotViewer.tsx` · `src/v2/PilotPending.tsx` · `docs/v2/M4_TOUR.md`。未改 `WalkWorld.tsx`、App/hash/nav（home-restore 负责）、其他页面。
