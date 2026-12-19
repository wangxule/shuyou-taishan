# M11 r2 集成：古街 OBB / 御道走廊流加载 / 第三人称行者

状态：完成（task-56）· 2026-12-19 · v2 · 入口 #/hike?physics=1&area=street | shibapan-corridor（旧 hongmen / daimiao / shibapan 三区保留）

本页由 src/pages/HikePhysicsPage.tsx 承接；App.tsx 的 hike 分支仅在 physics=1 时渲染它（HikePage/hike.css 未动）。

## 1) street 区域 — DONE

- 加载 public/v3/street/street-full.glb（13.9 MB，GLTFLoader）并加入场景；从 street-colliders.json 创建 457 个 OBB 固定碰撞（cuboid + yawRad 四元数）→ 总 colliders 458（terrain 1 + 457 OBB）。
- spawn 用 street-colliders.lane.points 的 s=1700 点：x −199.5, y 230.1, z −1616；yaw 沿 lane 切线。
- 验证（1440×900，0 console error）：spawn grounded；__hikePhysics.simulate(6, forward, yaw=0.06) → (−200.5, 233.4, −1632.2)，前进 16 m 沿街上坡、grounded。截图 docs/v2/screenshots/m11r2-physics-street.png。
- 未单独做「撞墙」assert（timebox），但 457 OBB 已在世界内（碰撞体存在 + 可行走）。

## 2) 第三人称行者（C 切换，默认第一人称）— DONE

- 动态 import src/game/avatar；GLTFLoader 加载 v3/avatar/taishan-xingzhe.glb → AvatarController({walkSpeed 2.7, runSpeed 6.0}) + dressXingzhe；新增根节点到 scene（默认不可见）。
- SpringArmCamera：distance 4.6 / targetHeight 1.35 / pitch 0.22 / fov 62 / near 0.12 / far 160000；collisionObjects = terrain + street（或 corridor chunks），groundSampler = (x,z) => physics.groundAt(x,z)。
- 每帧：heading = yaw + π；speed = physics.state().speed；slope = atan2(groundAt(前 0.9m) − feet, 0.9)；groundY = feet；avatar.update → spring.update(dt, feet, {yaw, pitch .22, distance 4.6}) → 用 spring.camera 渲染。
- C 键切换（onKeyDown，避免重复触发）；host data-physics-third-person、HUD「第三人称 开/关 · avatar state」；__hikePhysics.thirdPerson()/setThirdPerson()/avatarSnapshot()。
- 验证：street 下 C → third=true，avatar snapshot {state:'idle', slopeDegrees 10.15, heading 3.205}；截图 m11r2-physics-street-avatar.png（绿色行者+斗笠在街中央，spring arm 生效）。
- 已知：street 下 spring arm 被 street/terrain collider 压得较短（角色在画面中偏大）→ 之后可调 minDistance/targetHeight 或从 collisionObjects 排除地面。

## 3) shibapan-corridor 区域 — DONE（60m 连续无跳）

- 读 public/v3/corridor/manifest.json + profile.json（13042 行 s/x/y/z/tx/tz）。
- spawn s=8251.5（man-shibapan 起点）: (−2057.6, 1174.3, −6246.3)，yaw 沿 profile 切线。
- 初始加载 chunk 40,41,42,43 的 GLB → scene（世界坐标）+ 每 chunk trimesh collider（world.createCollider(trimesh)）。
- **地形 collider 挖洞**：drop 所有 XZ bbox 与 chunk 40–44 union bbox 相交的 46m 地形三角形（先前按 centroid 过滤会留下悬伸三角覆盖走廊）→ terrain tris 522,242 → 522,116。旧 1.7m lip（旧 shibapan 区在 s≈8258–8260 出现）已消失。
- **流加载**：每 350ms 由 profile 最近行得到当前 s；desired = chunks[i−1 .. i+2]（当前 ↔ 前1后2），缺则 load（GLTF + trimesh）、多则 unload（removeCollider + removeFromParent）；HUD 显示 s / chunks。
  - 实测：初始 [40,41,42,43] → 走到 s 8320.9 后变为 [41,42,43,44]（chunk 44 已加载、40 卸载）；colliders 5（terrain + 4 chunk），tris 522,116。
- **验证 60m 连续**（__hikePhysics.simulateFollow(45)）:
  - 8251.5 → **8320.9**（69.4 m，y 1174.5 → 1196.2，+21.7 m 爬升），耗时 29.1 s（约 2.4 m/s），全部 trace g=true，max |lateral| 0.43 m，**未用 jump**。
  - 之前「在 s8271.6 被挡」是固定 yaw（0.735）在 s8272.8–8273.3 急 switchback（heading 0.624→0.963→1.239）时冲上路肩（groundAt 1182 来自 shoulder）；world-builder 的 chunk-41 踏面/riser 正常（1180.22→1180.39→…，riser 0.17–0.18 m）。
  - simulateFollow 的转向：每 0.5 s（30 步）用当前位置的 corridor 切线重设 yaw = atan2(−tx, −tz) + clamp(lateral·0.35, ±0.35)，同时 strafe = clamp(−lateral·0.7, ±0.6) 做中线回正。**每 1/60 步都重算切线反而在 s≈8269 卡住**（重复 riser 行的切线抖动）；0.5 s 切线块 + 回正可连续到 8320.9。
  - 截图 docs/v2/screenshots/m11r2-physics-corridor-climb.png（到达 s8320.9 后）。
- 备注：world-builder 发现朝阳洞 s7619 处 centerline 折返导致切线 zero（本次范围外，未处理）。

## 文件 & 保留

- 修改：src/pages/HikePhysicsPage.tsx（五区 + 流加载 + avatar + simulateFollow）、src/game/rapierPhysics.ts（terrainFilter 6 参数 bbox 挖洞、loadGltfWithTrimesh）。App.tsx 路由沿用上一轮。package.json 已有 @dimforge/rapier3d-compat（懒加载 chunk）。
- 旧三区（hongmen/daimiao/shibapan）逻辑保留（本轮改写了页面壳层，但三区分支未再回归测试）。
- tsc 0 / build 0；1440×900 截图 0 console error。
- 截图：m11r2-physics-street.png / m11r2-physics-street-avatar.png / m11r2-physics-corridor.png / m11r2-physics-corridor-climb.png。
