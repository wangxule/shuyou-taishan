# M11-A2 物理自由行走 spike（Rapier3D）

状态：完成（task-51）· 2026-12-19 · 分支 v2

目标：验证「同一张泰山世界 + Rapier3D 碰撞 + 胶囊体 CharacterController」能否支撑不锁路线的自由行走（WASD + 鼠标），作为 M11 Phase A 的可行性原型。**没有改 HikePage / hike.css**（tour-ui 的 M11 全屏重写并行进行），新页面独立。

## 入口

- #/hike?physics=1（默认红门）或 #/hike?physics=1&area=hongmen|daimiao|shibapan
- App.tsx 仅在 hike 路由且 physics=1 时渲染 HikePhysicsPage，否则照旧 HikePage。
- 页面上方有 红门 / 岱庙 / 十八盘 三个区域按钮（hash 切换 → 重新加载对应区域）。

## 新增 / 改动文件

| 文件 | 说明 |
| --- | --- |
| src/game/rapierPhysics.ts | Rapier 初始化；地形 trimesh 碰撞体；胶囊 KinematicCharacterController；站 LOD0 GLB → 合并 trimesh 的 loader |
| src/pages/HikePhysicsPage.tsx | 新页面：渲染器/场景/相机、键鼠输入、HUD、三区域 spawn、QA hooks；Rapier 动态 import（懒加载） |
| src/App.tsx | hike 路由 + physics=1 → HikePhysicsPage（否则 HikePage 不变） |
| package.json / package-lock | 新增 @dimforge/rapier3d-compat ^0.12.0（Rapier 0.12 compat，WASM 内联） |
| docs/v2/screenshots/m11-physics-*.png | 5 张截图 |

## 世界与碰撞体

- **渲染**：直接复用 createGrandStage（统一地形 + 天空/雾 atmosphere + 26 站 LOD1 + 近站 LOD0 + trail），mood day，lod0Radius 220 / maxLod0 2，无城市。
- **地形碰撞**：直接取渲染用 buildSatelliteTerrainGeometry 的同一个 512×512 几何 → Rapier ColliderDesc.trimesh(vertices, indices)：**522,242 三角形**，与视觉网格逐三角一致（M10 blendRule=nearest、1003 hints 全部包含）。实测构建 ~0.2 s 级（Rapier trimesh），世界无接缝、不会与画面错位。
- **站点碰撞**：按区域懒加载对应站点 LOD0 GLB（world-baked 坐标，合并 mesh → trimesh，fixed body）：
  - 红门 → hongmengong.lod0：175,170 tris（总 tris 697,412）
  - 岱庙 → daimiao.lod0：467,081 tris（总 989,323）
  - 十八盘 → shibapan.lod0：114,595 tris（总 636,837）
  含墙、台阶、栏杆、平台（未经额外的简化代理，是清理后的 LOD0 原几何）。
- **角色**：胶囊半径 0.32 m，半高 0.54 m → 总高 1.72 m；kinematicPositionBased body（中心位于脚上 0.86 m）；相机眼高 1.62 m。
- **KinematicCharacterController**：offset 0.06、enableAutostep(0.35, 0.18, true)、enableSnapToGround(0.35)、maxSlopeClimbAngle 50°、minSlopeSlideAngle 36°、character mass 70、applyImpulsesToDynamicBodies(true)；重力 −9.81；每帧 computeColliderMovement → computedMovement → setTranslation → world.step()。
- 输入：WASD / 方向键前后、A/D 平移、← → 转身、鼠标（点击画面 requestPointerLock）yaw/pitch、Shift 跑（2.7→6.0 m/s）、Space 跳（vy 5.2 → 约 1.38 m）、R 重生。
- HUD（左上，等宽字体）：位置 x/y/z、grounded、速度、fps、碰撞体数、三角面数、站点碰撞 tris、鼠标锁定状态、操作提示。
- QA hooks：window.__hikePhysics = { state(), groundAt(x,z), teleport(x,z), setView(yaw,pitch), simulate(seconds,{forward,strafe,run,jump,yaw}), addWall(...), colliders(), triangles(), stationTris(), stage(), camera() }；host 元素 data-physics-ready/area/x/y/z/grounded/speed/fps/colliders/triangles。
- 懒加载：@dimforge/rapier3d-compat 通过 await import(...) 在进入 physics 页才加载；build 产物中 rapier 独立 chunk（rapier.es ~2.05 MB / gzip 762 kB + rapierPhysics 2.57 kB），主 index 仅增 ~50 kB。

## 实测（Playwright 1440×900 Chromium SwiftShader；0 console/page error）

无 GPU 的 headless SwiftShader 下场景仅 ~2 fps，因此位移/爬阶等断言用 fixed-step 60Hz 的 __hikePhysics.simulate(seconds, input)（等同逐帧 step，不受渲染帧率影响）。

- **加载**（ready = .hp-host[data-physics-ready="1"]）：hongmen 5.3–6.1 s；daimiao 5.9 s；shibapan 4.4 s。colliders=2（地形 + 站点），tris 697,412 / 989,323 / 636,837。
- **红门**（spawn 位于 archways 相机 xz：−259.45, −1720；落到地形 ~243）：sim 6 s 前进 → z −1724（前进 4 m，y 243.0，grounded）；再 sim 6 s → z 仍 −1724 → 被红门宫建筑/台阶挡住，不能穿墙。
- **岱庙**（spawn 46.62, 369.07 → 落到 y 150.27）：sim 16 s 前进 → z 325.9（自由走 43 m，grounded）。用 addWall(46.62, 345, 0, 10×3×1) 触发碰撞：sim 8 s 停在 z 347.46，再 2 s → z 345.88（墙前沿 345.5 + 胶囊半径 0.32），被墙挡住 → 阻挡有效。
- **十八盘**（spawn kaishan 相机 xz −2058, −6247 → 落点 y 1174.74）：sim 2 s → (−2060.44, 1177.63, −6251.40)（前进 4.6 m，爬升 +2.89 m）；再 sim 2 s → (−2062.82, 1179.50, −6255.64)（累计爬升 4.76 m）→ 可以沿台阶/斜坡上行。再往前地形在 1.7 m 的硬台阶（ahead groundAt 1181.2 vs 脚 1179.5；M10 nearest 46 m 网格硬边）处被 autostep 0.35 挡住；对同一位置 sim 1.5 s 并 jump → (−2064.9, 1181.1, −6258.1) grounded → 跳跃可越过该 lip。
- **不穿地**：所有 sim 结束 grounded=true，groundAt 有命中；未出现掉出世界。
- 交互：keyboard 实际按键在 2 fps 下位移很小（每帧 dt≤0.05），符合预期；位移数值以上 fixed-step sim 为准。

## 截图

- docs/v2/screenshots/m11-physics-hongmen.png（红门，HUD）
- docs/v2/screenshots/m11-physics-daimiao.png（岱庙）
- docs/v2/screenshots/m11-physics-shibapan.png / m11-physics-shibapan-stairs.png（十八盘·kaishan 台阶）
- docs/v2/screenshots/m11-physics-wall-block.png（岱庙 addWall 阻挡测试）

## 限制 / 下一步

- 站点碰撞 = 完整 LOD0 trimesh（daimiao 467k）；没有做「墙/门洞简化盒」，门洞就是 LOD0 原几何。若性能或可走性有问题，下一步可做简化 collider 层（walls/gates/stairs 独立代理）。
- 没有第三人称；无动态物体；无交互/任务；addWall 仅 QA 用。
- 十八盘在 nearest 地形网格的 1.7 m 硬边需要跳（缺一个连续楼梯/坡道 collider）；若要纯步行连续登顶，需地形/台阶 collider 再处理（例如把台阶 LOD0 面与地形间隙填平，或加隐形 ramp collider）。
- headless SwiftShader 只有 ~2 fps，无法评估真实交互手感；真机 GPU 上应 60 fps 级。跑动/爬阶数值来自 fixed-step sim。
- 未触碰 HikePage / hike.css / 其它 M11 队友文件。
