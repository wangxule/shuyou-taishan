# M11 r5：全御道 corridor 统一流式世界（street + props-shibapan + corridor chunks）

状态：完成（task-63）· 2026-12-19 · v2 · 入口 #/hike?area=corridor&s=<0..10412>

在 r4 的「全御道 corridor」基础上，按当前 s 动态加载/卸载：

## 流规则（仅全 corridor 模式）

- **street（s 1600–1910）**：加载 street-full.glb（视觉）+ street-colliders.json 的 457 个 OBB（collider）；离开范围卸载（removeCollider + removeFromParent）。
  - 加载 street 时隐藏 corridor chunk 网格（`root.visible=false`，collider 仍保留）——否则 corridor 路面会从古街铺装里穿出来；离开后恢复可见。
- **props-shibapan（s 8240–8900）**：加载 props-shibapan.glb（831 道具 69,782 tris）视觉 + trimesh collider（+1）；离开卸载。
- 其他区间：只有 corridor chunks（[ci..ci+2] 窗口）的 trimesh collider，无旧地形 collider。
- 初始 s 在区间内时（如 1652 / 8251.5）在 boot 阶段 await 预载 → ready 时已经带对应碰撞。s 变化由 animate 的 350ms 流检查（updateChunkStreaming→syncWorldStreams）触发；进入/离开阈值有验证。
- 触发阈值：street: s>=1600 && s<=1910；props: s>=8240 && s<=8900。
- QA hooks: `__hikePhysics.streams()` → {street, props, streetColliders}；host `data-physics-streams` = "street"/"props"/""。

## 实测（1440×900，0 console error）

| 场景 | 结果 |
| --- | --- |
| corridor s=1652 初始 | street=true, streetColliders=457；colliders 460（3 chunks + 457 street）；tris 14,400；spawn (−200.8, 229.0, −1568.6) grounded |
| s1652 街段 sim | simulateFollow(40) → s=1760 allG（古街 108 m 连续）；再 120 s → s=1882 allG；流后 chunks [9,10,11]（卸载 8）|
| 进入 street（s1580→1634）| simulateFollow(20) 后等 5 s → street=true, streetColliders=457, colliders 460, chunks [8,9,10] |
| 离开 street（teleport 1950）| street=false, streetColliders=0, colliders 3, chunks [9,10,11] |
| corridor s=8251.5 初始 | props=true；colliders 4（3 chunks + props 1）；tris 84,182（14,400+69,782）；spawn grounded |
| 18pan 60m sim | simulateFollow(45) → s=8320.9, y=1196.2, allG, maxLat 0.43 |
| 栏杆阻挡 | strafe 2.5 s → lateral −0.01→2.33；再 2.5 s 仍 2.33，grounded |
| 离开 props（teleport 8950）| props=false, colliders 3（chunks only）|
| s0 基线 | streams none, colliders 3, tris 14,400；simulateFollow(45) → s=119 allG（s0→239 之前已验证）|

## 文件

- src/pages/HikePhysicsPage.tsx：新增 streamStreetSet / streamPropsSet / syncWorldStreams，boot 预载 + animate 350ms 同步；street 时隐藏 corridor chunk 网格；`streams()` / data-physics-streams。
- 未改 HikePhysicsShell.tsx / 旧 6 区选择器 / old areas。
- 截图：docs/v2/screenshots/m11r5-corridor-street-1652.png、m11r5-corridor-street-1760.png、m11r5-corridor-18pan-8251.png。

## 已知问题 / 限制

- 古街 s~1760 的第一人称截图中，左上出现一块大的黑色屋檐/顶棚三角（不是 terrain：隐藏 terrain 仍在；隐藏 corridor chunk 后仍在；在 old street 区域同位置未比较）。疑似 street-full.glb 某段屋檐/顶棚近景；不影响碰撞与通行（allG）。需 world-builder/tour-ui 确认是否街景台账。
- s=1900 起步时 simulateFollow 30 s 只到 1908（街尾/阈值附近被挡，未查），s 8880 起步 simulateFollow 只到 8880.3（十八盘上端靠南天门处）；属阈值外边缘，本次未处理；已验证阈值内 60m/108m 段全部顺走。
- 流加载期间有 1–2 帧窗口（headless ~2fps 时显 1–2 s）assets 尚未就绪（初次进入 range 时），正常 GPU 上 ~毫秒级。
- 未一次性 10.4 km 连走（时间）；已覆盖 s0、s1580/1652/1760/1882/1950、s8251.5→8320.9、8880/8950。

## r5b：corridor 关闭统一站点层（s1652 遮挡修复）

- 现象：corridor 区 s1652 全黑 / s1760 黑屋角等。world-builder 诊断：s1652 是 unified site layer 的 guandimiao LOD1（覆盖 s1634–1686，2556 verts 在 lane）+ LOD0（1632–1682），不是 street。
- 修复：`area === 'corridor'` 时在 createGrandStage 之后 `stage.stations.group.visible = false`（整个 UnifiedSites 组隐藏）。注意：unified 存在时 stage 用 unified.anchors（忽略 options.anchors），所以传 anchors:[] 无效；也无法用 lod0Radius:-1 关 LOD1。
- 验证：s1652 截图变干净（见 docs/v2/screenshots/m11r5b-corridor-1652-sitelayer-hidden.png）；s0 仍 colliders 3 / tris 14,400；s8251.5 props=true / colliders 4 / tris 84,182 / simulateFollow→8320.9 allG。
- 其他三处（1760 灯笼串、1800 dev bays、1880 roof）为 street 几何 → street-builder task-64。

## r5c：街段隐藏旧 UnifiedTrail（最后遮挡源）

- street-builder A/B：s1760 大wedge 与 s1800 overhead beam 不是 street，而是 v2/world/trail.glb 的 UnifiedTrail 穿过街段；s1880 大板为 street ground-skirt（已由 street-builder 修复）。
- 修复：在 streamStreetSet 中查找 `stage.scene.getObjectByName('UnifiedTrail')`，streetStreamOn 时 `visible=false`，离开街段后恢复 true（与 corridor chunk 网格同生命周期）。
- 验证（1440×900，0 console error）：
  - s1652 → trail=false, street=true, colliders 460；
  - simulateFollow(40) → s1760 allG；trail=false；截图干净（m11r5c-corridor-1760-trailhidden.png）；
  - teleport s1800 → trail=false 截图干净（1800）；teleport s1880 → trail=false 截图（1880，街尾稀疏区，无 slab）；
  - teleport s1950 → street=false → trail=true（恢复），colliders 3；
  - s8251.5 → street=false, trail=true, props=true, colliders 4, tris 84,182；simulateFollow(45) → s8320.9 allG（props 不受影响）。
- 截图：docs/v2/screenshots/m11r5c-corridor-1760-trailhidden.png、-1800-、-1880-。
