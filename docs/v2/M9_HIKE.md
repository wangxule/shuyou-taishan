# M9 · 键盘徒步 #/hike — 全部红门御道，可操作上山 / 穿门 / 下山俯瞰

2026-12-19 · task-45（tour-ui）。在 M8 UnifiedWorld 上新增一个可键盘操作的全程徒步页面：同一条 10.4 km 中心线、同一套卫星地形 / 23 个 LOD1 / 贴地 trail / 近处 LOD0 / 26 站，没有新场景或第二套资产。

## 1. 入口

- **主导航新增「03 键盘徒步」** → `#/hike`（原 全山路线/景点志/影像志 顺延 04/05/06）。SiteFooter「游览」也加入口。
- `#/hike?stop=<id>` 可作为起点深链（例如 `#/hike?stop=zhongtianmen` 直接到 6.27 km 中天门）；点站点列表跳转时用 replaceState 同步 `?stop=`。
- HikePage 链接：红门朝圣 `#/tour`、全山路线 `#/routes`、回全山 `#/`。Tour/Home 不改变。

## 2. 操作

| 输入 | 行为 |
|---|---|
| **W / ↑**（按住） | 沿红门中心线向上（+24 m/s 演示步速） |
| **S / ↓**（按住） | 退回 / 下山（−24 m/s），到 0 停 |
| **Shift** | 按住期间 ×3（72 m/s）「跑」；触摸端「跑」按钮为开关 |
| **A / ←、D / →** | 视线相对路切线左/右转（yaw offset，±1.35 rad/s） |
| **鼠标 / 触摸拖拽画面** | 环视：左右 yaw、上下 pitch（−0.85..0.95 rad） |
| **V** 或「俯瞰」按钮 | 第一人称（aerial→eye）与俯瞰（eye→aerial）平滑切换（指数混合 ~0.3s）；俯瞰时**滚轮**调高度（70–900 m，默认 170） |
| **R** 或「视线回正」 | yaw/pitch 归零 |
| 触屏按钮（右下） | ◀ 左转、▲ 上、▼ 下、▶ 右转、跑、俯瞰/步行；`pointerdown` 按住持续、`pointerup/cancel/lostpointercapture` 释放 |
| 26 站列表 / 里程滑杆 | 点任意站直接跳到该站 distM（并清视线）；滑杆可拖到任意里程（0–10412 m，step 5） |

- 键盘监听在 window；输入框（滑杆）聚焦时不抢键（滑杆仍可用方向键）。箭头/W 等会 preventDefault，避免滚页。
- 页面顶部 & HUD 上有完整按键提示条；移动端隐藏按键条，改为触屏按钮 + 拖拽。
- "回全山" → `#/`；"红门朝圣" → `#/tour`。

## 3. 世界 / 相机

- **场景**：`src/v2/hike/HikeWorld.tsx` 自己创建 renderer + `createGrandStage({... unified, mood:'day', showCity:false, lod0Radius:320, maxLod0:2})`（与 WalkWorld 同一套 `loadUnifiedWorldAssets()` 缓存/资产：卫星地形（含 terrainAnchors 融合）、23× LOD1（`grand-lod1=23/23`）、`trail.glb`、26 锚点）。没有独立 GLB、没有第二个场景。
- **中心线**：与 #/tour 同一 `hongmen-centerline.json`（10,412 m / 873 点）+ `buildCenterlineRuntime`。
- **第一人称高度**：`hikeEyeHeight() = max(blendedTerrain + 1.72 m, centerline.y + 1.72)`。混合地形按 M8 `terrainAnchors` 同公式（r 内全权重、r→2r smoothstep 融合）近似采样，并在前后左右 2.2 m 取环最大，避免台阶/坡面穿地；**没有用** `centerline.cameraYAt` 的包络（会悬得过高）。`cur.x/z` 沿中心线走，所以会从门洞/殿内穿过去：**无碰撞**，正是「穿过建筑」。
- **朝向**：路切线（d 与 d+14）→ 按 yaw offset 绕 Y 旋转；pitch 加在方向向量上；`camera.lookAt`。
- **俯瞰**：`cur + alt` 高、后 0.52×alt、看向前方 330 m（yaw 旋转跟随）；FOV 68→50；blend 用 smoothstep 混合位置/目标/FOV。`V` 切换时从当前相机平滑过渡。
- **近处 LOD0**：每帧找沿里程最近站；若 `|gap| ≤ 180 m` 作为 `stage.update(dt, camera, nearId, null)` 的 selectedId，强制该站 LOD0（同时 layer 的 lod0Radius=320 自动照顾邻近站，maxLod0=2）。走到站旁 LOD0 自动加载/淡入；离开后按层逻辑释放。
- **数据属性 QA**：`.hike-canvas` 持续写 `hikeReady, hikeDistance, hikeView, hikeYaw, hikePitch, hikeZoom, hikeLod0, grandUnified, grandTrail, grandLod1`；`.hike-page` 写 `data-hike-view / data-hike-distance / data-hike-ready`。
- **状态/渲染**：`requestAnimationFrame`；dt 上限 0.06 s；距离/朝向在 ref 中逐帧更新，React state 约 10 Hz 刷新 HUD（`onDistance`）。`onDistance` 从 HikeWorld 回调；滑杆/站点跳转通过 `seekDistance {value,seq}` 回写 ref。

## 4. UI

- 顶部 compact hero：「十里御道，走上去。」+ 按键 lede + 入口链接。
- 舞台 1440 ≈ 1040×560，HUD：左上模式徽标（第一人称·徒步 / 俯瞰·云上 + V）、右上 红门朝圣 / 回全山、顶部中央按键条、左下「第 N 站 · 章节 · 路段 / 站名 / 还有 X m · 海拔 · 里程」、右下触屏按钮、底部 26 tick 里程 rail（当前点 + 下一站）。
- 右侧（1440）：此刻（里程/海拔/下一站/剩余）、里程滑杆、视线回正/俯瞰按钮、26 站按章节分组列表（当前/下一站高亮，km 数）。
- 390：单列；hero 紧凑；舞台 58vh；侧栏与列表在下方可滚；无横向溢出（390/390）。触屏按钮 27px、2 行。
- 所有站可跳：列表、滑杆、`?stop=` 深链。

## 5. 验证（2026-12-19，dev 4174，最终树）

- `npx tsc --noEmit` → 0；`npm run build` → 0；`npm run validate:batch` → 472/0。
- 1440 fresh `#/hike`：stage 0.5 s 挂载，`hikeReady=1` 约 2.9 s（unified 1.1 s + trail/LOD1 + 像素）；`grandUnified=1, grandTrail=ready, grandLod1=23/23`；`hikeLod0=daimiao`（2.5 s 内存/解码后）。
- 键盘实测：`W` 1 s → distance 0→18.5 m（rAF 首帧延迟）；`Shift+W` 0.5 s → +34.8 m（≈72 m/s）；`A` 0.5 s → yaw 0→0.562 rad；`R` 归零；`V` → data-hike-view=aerial（hikeView=aerial、zoom=170）；再 V 回 eye。console/pageerror 0。
- 站点跳转：点「中天门」→ dist 6269，h2 中天门，`#/hike?stop=zhongtianmen`，2.8s 后 `hikeLod0=zhongtianmen`；红门宫 → h2 红门宫，lod0 guandimiao,hongmengong；十八盘 → shibapan；南天门 → shibapan,tianjie；碧霞祠 → tangmoya,bixiaci；玉皇顶 → wuyueduzun,yuhuangding。
- 390：scrollWidth 390/390；390 截图；点击列表 中天门 → dist 6269。
- 截图（docs/v2/screenshots）：`m9-hike-1440-daimiao.png`（起点第一人称，岱庙）、`m9-hike-1440-hongmengong.png`（红门宫穿门红墙）、`m9-hike-1440-zhongtianmen.png`、`m9-hike-1440-shibapan.png`、`m9-hike-1440-aerial-zhongtianmen.png`（中天门俯瞰）、`m9-hike-1440-nantianmen.png`、`m9-hike-1440-bixiaci.png`、`m9-hike-1440-yuhuangding.png`、`m9-hike-390.png`（移动端）。

## 6. 已知限制 / 说明

- 全程按中心线自动行进：不是自由 roam / 不走野路；转向是相对路线的环视（yaw offset），不离开路线。
- 无碰撞：为「穿过建筑」有意让相机沿中心线穿过门洞/墙体；有些贴在建筑内的位置（如红门宫门洞）画面会贴墙/看到墙背面，属预期。
- 第一人称地面来自 512² DEM + 融合；视觉近处是低精度地形 + trail 网格，不是测绘级；大步长下台阶细节有限。
- 速度是演示速度（24 m/s，Shift 72 m/s）：全程 1× 约 7.2 min、全程 Shift 约 2.4 min；真实徒步 4–6 小时（见行前小笺）。
- LOD0 需要异步加载，到站瞬间可能先看到 LOD1 再过 1–3 s 淡入 LOD0；第一人称近景依赖 LOD0。
- 没有保存位置/继续功能；刷新按 URL `?stop=` 或回起点。
- 未改 WalkWorld / grand / TourPage / 数据 / 原有 6:35 导览；只加 HikePage、hike 模块、hike.css、App/hash/SiteHeader/SiteFooter/styles.css 接线。

## 7. 修改文件

`src/pages/HikePage.tsx`（新）、`src/v2/hike/HikeWorld.tsx`（新）、`src/v2/hike/terrainClearance.ts`（新）、`src/styles/hike.css`（新）、`src/styles.css`（import）、`src/App.tsx`、`src/lib/hash.ts`、`src/components/SiteHeader.tsx`、`src/components/SiteFooter.tsx`、`docs/v2/M9_HIKE.md`、`docs/v2/screenshots/m9-hike-*`。


## M9 warp 后更新（2026-12-19 09:43）

- **行走线改用 trail.json 的平滑中心线**：`hike.trail = {points: trail.centerlineWorld[873], cumulative: centerline.cumulative}`（x/y/z）；`HikeWorld.sampleAt(d)` 沿它取点（缺 trail 时回退原 centerline）。原 OSM 中心线在十八盘段与平滑线最大差 9.1 m，不改会用脚尖对着 trail 边缘。`distance`/站点 distM/总长 10412 不变。
- **eye 高度使用 hike 专属 hints**：最终版 hike 读取 `terrain-anchors-hike.json`（920个，chain r3 / flank r10 / gate r18）与 `trail-hike.json`，与 hike 渲染地形同源；2.2m 环最大 + 1.72m。ready gate 等 trail/hints JSON。
- **post-warp QA**：`#/hike` ready 约 2.4 s（trail+hints 一起等）；`grandUnified=1, trail=ready, lod1=23/23`；点 十八盘 → dist 8431、h2 十八盘、lod0 shibapan；南天门 → 8890、lod0 shibapan,tianjie；W 0.7 s → 8431→8445.8/8906 前进；console 0；`#/hike?stop=zhongtianmen` 仍 6269。
- **已知视觉问题（交 world-builder/lead）**：warp 后 `#/hike` 第一人称站在十八盘 8431 时，前方路面出现一大块平的白/米色多边形遮住楼梯（像 trail/terrain corridor 补丁，非报错）；南天门 8890 eye 位在门洞墙里（无碰撞，可继续穿出）。`#/tour` 的 dwell 世界机位截图正常（slow18/shengxianfang/tight18 干净）；hike 这两处观感需 world-builder 的 trail/corridor 修整。已重拍 `m9-hike-1440-shibapan.png` / `-nantianmen.png` / `-aerial-shibapan.png`（post-warp）。
- 计数未变：tour 139/25；hike 仍沿同一条 centerline 的 0–10412 m。

- ⚠ **发现给 grand-world 的阻断点**：`src/v2/unified/worldAssets.ts:321` 仍把 terrain anchors 的 `radiusHintM` clamp 到 `Math.max(20, ...)`（M8 legacy）。warp 的 `shibapan-cl-*` 是 r=3、flank 是 r=10，因此 **运行时 buildSatelliteTerrainGeometry 用的是被钳成 r=20 的 hints，而 trail 是 world-builder 用 raw r=3/10 的 blended 地形采样** → 两者可能不一致（hike 十八盘 eye 看到大白面 / 南天门入墙可能与此相关）。hike 的 clearance 已单独读 raw hints（与 trail 同源），但实际渲染网格仍来自 clamped hints，需 grand-world 把 clamp 下限降到 r≥1 再复测。

- **更新（09:50 复核）**：grand-world 确认 worldAssets clamp 已是 `Math.max(1, …)`（文件 09:49:19）。reload 后 `#/hike?stop=shibapan` → 8431：视野干净——中央 3 m 米色 trail 带 + 两侧石阶/栏杆/望柱（之前大白面消失）；`#/hike?stop=nantianmen` → 8890：镜头在门洞拱券内（红墙 + 石拱，无报错）；console 0。截图 `m9-hike-1440-shibapan.png` / `-nantianmen.png` 已按此版重拍。


## FINAL 10:00 — dual terrain (tour r20 / hike r3)

- world-builder 把导览用 `terrain-anchors.json` / `trail.glb` 固定在 r20 走廊（tour tight18 干净、露出 78.5%），并新增 `terrain-anchors-hike.json` / `trail-hike.glb/.json`（chain r3、flank r10、gate r18，紧走廊）。
- `HikePage.tsx` 读 `trail-hike.json`、`terrain-anchors-hike.json`；`HikeWorld` 在 `loadUnifiedWorldAssets()` 后以 hike hints + `v2/world/trail-hike.glb` 覆盖 stage 的 `terrainAnchors`/`trailPath`。导览保持不变。
- 复测 `#/hike?stop=shibapan` → 8431：台阶/栏杆/3m 步道带可见（无 beige mound）；`#/hike?stop=nantianmen` → 8890（等 LOD0 到达后）位于城门拱洞视图；console 0。
- 代价：hike 与 tour 的十八盘走廊地形有最多 5.01 m 差异（同一坐标/资产，仅 blend 半径不同）；导览仍为 r20、hike 为 r3/r10。

- **✅ 双地形 hikeUnified 落地（10:00 复核，最终状态）**：world-builder/grand-world 为第一人称单独拆出窄走廊变体 `public/v2/world/{trail-hike.json,trail-hike.glb,terrain-anchors-hike.json}`（shibapan hints r=3×320 / r=10×576 / r=18×1），tour 继续用宽 r20 版。HikePage 改读 `trail-hike.json` + `terrain-anchors-hike.json`；HikeWorld 用 `hikeUnified = {...unified, terrainAnchors: clearanceAnchors, trailPath:'v2/world/trail-hike.glb'}` 建 stage（tour 仍用原 manifest 路径，互不影响）。重载后 **等 7.8 s**（LOD0/LOD1 交叉淡入结束）再截图：`#/hike?stop=shibapan` 8431 干净（石阶+栏杆+3m 米色 trail），`#/hike?stop=nantianmen` 8890 为门洞拱券内（红墙+石拱，非实心墙），land0 shibapan/lod1 23/23，console 0。`m9-hike-1440-shibapan.png` / `-nantianmen.png` / `-aerial-zhongtianmen.png` 已按此最终态重拍（7.8 s settle）；早先 09:55 回退警示作废/为历史。


> M11（2026-12-19）：`#/hike` 已改为独占全屏沉浸壳（pointer lock / HUD / 暂停设置 / F 全屏 / 触屏摇杆），见 [M11_HIKE_UI.md](M11_HIKE_UI.md)。M9 的输入与路线逻辑仍在 HikeWorld 内保留。
