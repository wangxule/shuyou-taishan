# M11 r6：全御道边界停点诊断 + 连续 simulateFollow 尝试

状态：task-66 调查完成（timebox）· 2026-12-19 · 结论：**两个边界停点是真实的走廊几何自重叠，不是 steering lag**。

## 1) 结论：switchback 自重叠（upper leg 压在 lower path 上方）

- **s1890 起点**：profile y=241.59，但 `groundAt(topmost)`=243.81 → 正上方 2.2 m 处有另一段走廊面。按 profile y 生成/站立时正好被挡住（stuck 1890）。
  - 说明：之前用 `__hikePhysics.teleport(x,z)` 做的「lookahead 可通过 1890→1966」是假象——teleport 用 groundAt 把玩家放到了 243.8 m 的**上层分支**。
- **s8855.5**：feet 1399.75，但 `groundAt`=1402.4（2.65 m 上方）；前方 3 m 的 groundAt=1409.6。chunk 56 网格在 lane 上方有 1403.1 m 的顶点；截图 `m11r6-blocker-s8855.png` 可见台阶带从上方压下来挡住去路。
- 各种尝试均无法通过：jump（1.5s）只到 8857.1；strafe ±1s 到 lat ±2.7 后 steer 仍 8855.5–8856.1；贴边 lat −3.2 到 8860 仍停；lat −4.9 到 8859.7；run 速度 8855.8。
- **s1878**（从 s0 连续走）：profile y 239.9，groundAt=241.59 → 上方 1.7 m 另一段。full run 停在这里。
- 与 world-builder 的 switchback overlap 区 `[8584–8602] / [8854–8884]` 一致（当时只跳过 balustrade）。结论：**需几何层修复**（裁掉重叠区上层/肩部，或对重叠区挖掉上层碰撞）。

## 2) simulateFollow steering 改进（保留，向后兼容）

- 旧：每 0.5s 用当前行切线 (tx,tz) 重设 yaw + lateral 回正。
- 新：每 0.1s（6 步）朝「前方 lookAhead=3 m 的中心线点」瞄准 `yaw=atan2(-(tx-x), -(tz-z))` + clamp(lateral·0.15,±0.3)，strafe=clamp(−lateral·0.7,±0.6)；每 0.5s trace；默认 `stopAt=8320`（18pan 60m QA 兼容），可传 `stopAt:10412`。
- 回归：8251.5 → 8320.3 allG；s0 → 125 (45s)；s1652 → 1760 allG。
- 未通过：8840 → 8855.5（几何 blocker）、s1890 起步 stuck 1890。

## 3) 连续 s0 全御道 sim（部分）

- 起 s0（corridor 模式，无地形 collider），`simulateFollow(30)` × 26 + 900 ms 让 rAF 流加载，检查点：
  - s **329** (y158.1) → **815** (y173.8) → **1301** (y205.6) → **1789** (y235.6) → 最后 **1878** (y240.6) 停。
  - 途中 street 流加载正常（streams.street=true / 457 OBB / colliders 460），chunks 流过 [0,1,2] → … → [9,10,11]。
  - 26 次调用，卡住 2 次后停（1878）。
- 从 s1960 继续：到 **3014** 正常（checkpoint 2041/2528/3014, all grounded）后某次 state 变 y=5.1、corridorS 4165（离路/掉落），随后 fall-respawn 回起点循环 → 未遂；疑似 3.1k+ 另一处问题（未查）。
- 未完成 s0→10412 全程（阻塞于 s1878 几何自重叠）。

## 4) 文件 / 复现

- src/pages/HikePhysicsPage.tsx：simulateFollow 改为 lookahead steering + `opts {stopAt, lookAhead, steerEvery}`；新增 `profileAt(s)` hook。
- 截图：docs/v2/screenshots/m11r6-blocker-s8855.png（上层台阶带挡在下层路上方）、m11r6-blocker-s1878.png。
- 复现：`#/hike?area=corridor&s=8855.5` → 前进即止；`#/hike?area=corridor&s=0` → simulateFollow 30×26 → 1878。