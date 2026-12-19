# M11 r4：全 10.4 km 御道走廊流式行走 + 十八盘 638.6m 道具碰撞 (r4b)

状态：完成（task-60）· 2026-12-19 · v2 · 入口 #/hike?area=corridor&s=<0..10412>

## 1) 全御道 corridor 区域（新）

- PhysicsArea 新增 corridor（label 全御道）；asPhysicsArea 接受 corridor；PHYSICS_AREA_OPTIONS 增加 { id:'corridor', label:'全御道', hint:'0–10.4 km 全御道走廊流加载 (?s= 起点)' }（shell 的 6 个 chips 自动拾取）。
- 入口： #/hike?area=corridor&s=0 | 1652 | 8251.5 …；无 s → s=0。s 由 HikePhysicsPage 从 location.hash 读取，clamp 0..10412。
- 只使用 corridor chunks trimesh collider：**不创建旧 46m 地形 collider**（createGamePhysics 第 4 参数 noTerrain=true；colliderCount 0、triangleCount 0）。旧 46m 地形网格仍作为视觉背景（stage.terrainMesh），但不参与物理。这样无需为 10.4km 挖洞，也避免旧地形覆盖/挡道。
- 初始 chunk：当前 s 所在 chunk ci 的 ci, ci+1, ci+2（3 块，约 400–600m）。
- 流加载：每 350ms 依据当前位置的 profile 最近行 s 计算 ci：
  - full corridor：desired = [ci, ci+1, ci+2] → 加载缺失、卸载身后（离开的 chunk）。
  - shibapan-corridor 保留原 [ci-1..ci+2] 窗口。
  - 每个 chunk = GLTF scene + trimesh collider（world.createCollider(trimesh)）；卸载时 removeCollider + removeFromParent。
  - HUD 显示 s 与 chunks（c000…）；host dataset physicsColliders / physicsTriangles 随加载更新。
- **掉落 → 重生**：当 |lateral| > 8 m 或 y < profileY(s) − 5 m（全 corridor 模式，无地形 collider）→ teleport 回初始 s 的 spawn 点，respawn 计数 +1（动画循环与 simulate 两处都做）。hook: __hikePhysics.respawns()；host data-physics-respawns。

## 2) 十八盘 638.6m 道具（props-shibapan.glb）— r4b 替换 60m 版

- **r4b：shibapan-corridor 区域改为加载 v3/corridor/props-shibapan.glb（全 638.6 m，s 8251.5→8890.1），不再加载 props-man18-60m.glb（不重复）。**
  - 831 props：635 balustrade / 60 pine / 45 cypress / 88 rock / 3 stele；144,534 verts / **69,782 tris** / 4.31 MB；GLB 单个 vertex-colour primitive（Kit_Shibapan_638m）。
  - skipBalustradeZones：s 8584–8602 / 8854–8884（switchback 重叠区不设栏杆，文档记录）；qa roadClearMinAbsLateralM 2.31、groundedMaxOffsetM 0.18。
  - 加载：GLTF scene 加入 stage.scene；loadGltfWithTrimesh 合并 → fixed trimesh collider（69,782 tris）；加入 visualRoots → SpringArmCamera collisionObjects。
  - 统计：colliders **6**（terrain 1 + chunks 4 + props 1）；triangles **611,098**（terrain 522,116 + chunks 19,200 + props 69,782）；host dataset physicsProps=69782；ready ~4.2 s（无明显变慢）。
  - 验证：simulateFollow(45) → s 8320.9, y 1196.2, allG, maxLat 0.43；横移 strafe 2.5s → lateral −0.01 → 2.33，再 2.5s 仍 2.33（被栏杆挡住，grounded true）。

## 3) 实测（1440×900，headless Chromium SwiftShader，0 console error）

| 起点 | 初始 chunks | simulateFollow | 结果 |
| --- | --- | --- | --- |
| corridor s=0 | [0,1,2] (colliders 3, tris 14,400) | 45 s → s=119 (y 155.6) allG | 100m+ 连续 |
| corridor s=0 继续 | — | 累计 90 s → s=239 (y 156.8) allG | 进入 chunk 1 → 流后 chunks [1,2,3]（卸载 0、加载 3），tris 14,400 |
| corridor s=1652 | [8,9,10] | 40 s → s=1760 (y 234.3) allG | 古街段 108 m 连续 |
| corridor s=8251.5 | [41,42,43] | 45 s → s=8320.9 (y 1196.2) maxLat 0.43 allG | 十八盘 60m 连续；流后 [42,43,44] |
| shibapan-corridor（r4b） | [40..43] + 638.6m props, colliders 6, tris 611,098 | 45s → s8320.9, y1196.2, allG, maxLat .43；横移 lat 2.33 被挡 | 60m 连续 + 栏杆有效 |
| 掉落测试 corridor s=0 | — | strafe 6 s | respawns=1，回到 spawn (26.6,154,−4.3) |
| 旧 street | spawn lane s1700, colliders 458 | — | 正常（−199.5,230.1,−1616）|
| 旧 hongmen | spawn −1720 | — | 正常（colliders 2）|

- simulateFollow 沿用 0.5s 切线块 + lateral 回正（来自 r3 结论）；full corridor 各段均 allG（trace 全部 grounded）、未用 jump。
- 未验证全 10.4 km 全程一口气（时间）；抽测 0/1652/8251.5 三段连续可行，流窗口按 s 生效。

## 4) 文件

- src/pages/HikePhysicsPage.tsx：corridor 区域与 s 参数；no-terrain 全走廊；流窗口；props 加载；掉落重生；统计/数据集/hook（respawns/chunkTris/propsTris）。
- src/game/rapierPhysics.ts：createGamePhysics 第 4 参数 noTerrain。
- 未改 HikePhysicsShell.tsx（tour-ui 负责）；未改旧 5 区逻辑（street/hongmen 已 smoke）。
- 截图：docs/v2/screenshots/m11r4-walk-corridor-s0.png、-s0-100m.png、-1652.png、-8251.png、-stream-239.png、m11r4-walk-man18-props.png（r4 旧 60m）；**r4b**: docs/v2/screenshots/m11r4b-shibapan-props.png、m11r4b-shibapan-60m.png。
- 已知限制：full corridor 的 props 仅 shibapan-corridor 区域加载（full 走 8251.5 段时无道具碰撞）；未做全 10.4km 一次走完；s 参数需刷新页面生效。
