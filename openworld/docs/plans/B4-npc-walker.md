# B4 NPC Route Walker — 固定 tick 的 NavWorld 路径跟随（NPC 占位）

> 任务：**task-57 / b4-npc-walker**｜日期：2026-12-20
> 依赖：`src/nav/navWorld.ts`（S12 all-routes NavWorld）、`src/game/fixedStep.ts` 的 `FIXED_DT`（1/60 s）
> 范围：**只新增文件**（未改 `app.ts` / `world/**` / `nav/**` / `package.json`；未做任何 git 操作）
> 状态：**NpcWalker 模块 + 11 个单测 + 本文件交付**。NPC 占位是纯运动学 waypoint follower，**未接入 app/runtime**；**B4 门仍不宣称通过**（§7）。
>
> **2026-12-20 task-60 更新**：NpcWalker 已接入 app（`src/game/npcRuntime.ts` + `app.ts`，`?npc=` / `window.__openworld.npc*`），`tests/b4-npc-e2e.mjs` **34/34 PASS**；见 `docs/plans/B4-npc-runtime.md` 与 `docs/gates/B6.md` §10。本文「未接入 app」描述为 task-57 时点记录。

## 0. TL;DR

| 项 | 结果 |
|---|---|
| 新模块 | `src/game/npcWalker.ts`（816 行）：`NpcWalker`、`createNpcWalker()`、`buildNpcWalkerPlan()`；schema `npc-route-walker-v1` |
| 新单测 | `tests/unit/npcWalker.test.mjs`（904 行）：**11 tests / 11 pass / 0 fail**，`duration_ms` ≈ 1118，墙钟 ≈ 1.3 s |
| 测试命令 | `node --experimental-strip-types --test tests/unit/npcWalker.test.mjs`（`package.json` 未改，未加进 `test:unit` 列表） |
| 类型检查 | `tsc --noEmit` exit 0（含新模块） |
| 真实走测 | street 3 cells / 2 portals → **6,962 ticks** 到达；stairs 11 cells / 10 portals → **26,345 ticks**；full 66 cells / 65 portals → **305,043 ticks**；**street → full → stairs**（2 seam）→ **214,958 ticks** 到达；反向同样到达 |
| 0 fall / 0 stuck | 6 条真实走测全部 `fallEvents=0, stuck=false, stuckEvents=0, groundedTicks=ticks, maxOffPathM=0, maxVerticalErrorM=0` |
| watchdog 反证 | 慢速（0.01 m/s）→ tick 10 触发 `stuck`；合成 2 m 落差 → 1 次 `fall`（reason `drop`）；平面小世界 → 0 fall |
| 约束 | 只新增 3 个文件；未改 app/world/nav/package.json；未 git |

数据绑定：`public/data/world.v2.json` contentHash **7dc11b8179f2715b**（sha256 `ecd8561a…bb1aff8`，2026-12-20 当前 canonical，80/80 cells nav-gated）。world 重新生成后需重跑本单测。

### 0.1 真实路径走测总表（默认 2.0 m/s、`dtSeconds = FIXED_DT = 1/60 s`）

| # | 走测（path 来源） | waypoints | 几何长度 m | ticks | 途经 cells | cellTransitions | portal | routeTransitions(seam) | fall | stuck |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | street 全段（`findPathBetweenS` 1653.9 → 1896.3） | 244 | 232.049 | 6,962 | 3 | 2 | 2 | 0 | 0 | 0 |
| 2 | stairs 全段（`findPathBetweenS` 8251.8 → 8889.8，`routeId:'stairs'`） | 3,263 | 878.163 | 26,345 | 11 | 10 | 10 | 0 | 0 | 0 |
| 3 | full 全段（`findPathBetweenS` 1.3 → 9868.4327，`routeId:'full'`） | 13,039 | 10,168.089 | 305,043 | 66 | 65 | 65 | 0 | 0 | 0 |
| 4 | full 短跨 cell（`findPathBetweenS` 190 → 210） | 21 | 20.049 | 602 | 2 | 1 | 1 | 0 | 0 | 0 |
| 5 | **street → full → stairs**（`findPathAcrossRoutes` 1660 → 8880） | 9,797 | 7,165.242 | 214,958 | 51 | 50 | 48 | 2 | 0 | 0 |
| 6 | 反向 **stairs → full → street**（`findPathAcrossRoutes` 8880 → 1660） | 9,797 | 7,165.242 | 214,958 | 51 | 50 | 48 | 2 | 0 | 0 |

- `ticks` = 实际 `step()` 次数 = `plan.expectedTicks = ceil(totalDistanceM / (speedMps*dtSeconds))`（6 条全部相等）。
- 第 5/6 条：`path.cost = 7165.742`（= 几何长度 7165.242 + 2 × 0.25 m seamPenaltyM）；walker 的 `totalDistanceM` / `expectedTicks` 用**几何长度**。
- 第 5 条：cellTransitions 50 = 48 个 nav portal 边 + 2 个 seam（route）跨越；第 1/2/3 条的 cellTransitions 全部是 portal。
- 0 fall 是运动学 watchdog（§2.5），不是 Havok 物理 grounded 结论。

## 1. 范围与文件（只新增）

| 文件 | 内容 |
|---|---|
| `src/game/npcWalker.ts` | `NpcWalker`（固定 tick waypoint follower）、`createNpcWalker()`、`buildNpcWalkerPlan()` 与全部类型/常量 |
| `tests/unit/npcWalker.test.mjs` | 11 tests：plan 结构、street/stairs/full 全段、full 短跨 cell、street→full→stairs 正反向、dt 变体、stuck watchdog、合成 fall watchdog、校验/空路径/单点路径/参数校验 |
| `docs/plans/B4-npc-walker.md` | 本文件 |

明确**未改**：`src/game/app.ts`、`src/world/**`、`src/nav/**`、`src/game/fixedStep.ts`、`package.json`、`public/data/**`、`scripts/**`、任何 gate/evidence 文件。**未执行 git**。

因 `package.json` 不在本任务写范围（`test:unit` 列表未加本测试文件），单测用直接命令运行；见 §5。

## 2. 设计

### 2.1 路径来源：`NavWorld.findPathBetweenS` + `findPathAcrossRoutes` + 任意 NavWorld path

| API | 行为 |
|---|---|
| `walker.walkBetweenS(fromS, toS, {routeId?, fromLane?, toLane?, maxExpanded?})` | 调 **`NavWorld.findPathBetweenS()`**（单 route、跨 cell A*），成功则 `loadPath` 并开始走。省略 `routeId` = 当前 active route；**不会修改 `NavWorld.activeRouteId`**。找不到返回 `null` 且不改已有 walker 状态 |
| `walker.walkAcrossRoutes(from: NavWorldEndpoint, to: NavWorldEndpoint, opts?)` | 调 `NavWorld.findPathAcrossRoutes()`（seam bridges 可跨 route）；`{seams:false}` 时跨 route 返回 `null` |
| `walker.loadPath(path \| null)` | 直接装一个 `NavWorldPath` 或 `NavWorldCrossRoutePath`（如外部已算好的 path）；`null` = 清空（`clear()`） |
| `walker.loadPath(path)` → `NpcWalkerPlan` | 校验并建立 plan；校验失败 `throw`，**原状态保持不变**（先 build 后 clear） |

`NpcWalkerPath = NavWorldPath | NavWorldCrossRoutePath`。是否 cross-route 由 path 上是否存在 `nodeKeys` 判定：

- route-local：所有 waypoint 的 routeId = `path.routeId`，nodeId 取 `path.nodeIds[i]`；
- cross-route：`path.nodeKeys[i]` 为 `routeId#nodeId`，逐项校验其 nodeId 与 `path.nodeIds[i]` 一致。

### 2.2 `buildNpcWalkerPlan(world, path, {speedMps, dtSeconds})`

纯函数，把 NavWorld path 变成 walker 的 waypoint plan：

1. 每个 waypoint 经 `world.graph(routeId).nodes[nodeId]` 取 `cellId / s / lane / x,y,z`。
2. 校验 `path.points[i]` 与 nav 节点坐标一致（≤ 1e-6 m），否则 `throw /does not match nav node/`；node 不存在 → `throw /does not exist/`；未知 route → `throw /unknown route/`。
3. 同 route 相邻 waypoint：查 `graph.adjacency[prev.nodeId]` 中 `to === nodeId` 的边，无则 `throw /is not a nav edge/`；`edgeKind = arc.kind`。
   - `arc.kind === 'portal'` → `transition = 'portal'`（**portal 事件**）；其余 `along/lateral/diagonal` → `transition = 'edge'`。
   - 相邻 waypoint 的 routeId 不同 → `transition = 'seam'`（**route 事件**，NavWorld seam bridge，非 gameplay portal）。
   - 起点 → `transition = 'start'`。
4. 计数：`portalCount`、`cellTransitions`（cellId 改变次数，portal + seam）、`routeTransitions`（routeId 改变次数 = seam 数）、`routeIds`（按出现顺序）、`cellIds`（first-visit 去重）。
5. 几何：`segmentLengthM = |p[i]-p[i-1]|`，`cumulativeM = Σ`，`totalDistanceM = cumulativeM[last]`；`pathCost = path.cost`；`maxGapM`、`maxDropM = max(prev.y − next.y)`。
6. `expectedTicks = ceil(totalDistanceM / (speedMps*dtSeconds))`；总长 0 → 0。

`NpcWalkerWaypoint` 字段：`index, nodeId, routeId, cellId, s, lane, point, segmentLengthM, cumulativeM, transition, edgeKind`。
`NpcWalkerPlan` 字段：`pathKind('route'|'cross-route'), path, waypoints, waypointCount, totalDistanceM, pathCost, expectedTicks, routeIds, cellIds, routeTransitions, cellTransitions, portalCount, maxGapM, maxDropM`。

例（street 全段）：`waypointCount 244`，`totalDistanceM = path.cost = 232.04940838758841`，`expectedTicks 6962`，`portalCount 2`（waypoint **80**、**193**），`cellIds ['street-a','street-b','street-c']`，`maxGapM 1.01943562817859`，`maxDropM 0`。

### 2.3 固定 tick follower

- **一 tick = 一次 `step()`**，`dtSeconds` 在构造时固定（默认 `FIXED_DT = 1/60 s`，与 `app.ts` 的 60 Hz 物理 tick 对齐）；没有可变 dt 的 step 重载。要换 tick 率/速度只能新建 walker（构造参数）。
- 第 `t` 个 tick 的目标弧长：`target = min(totalDistanceM, t * speedMps * dtSeconds)`（**单次乘法**，不是逐 tick 累加，避免浮点漂移；`t` 从 1 开始）。
- 从当前 `waypointIndex` 向后，依次“到达”所有 `cumulativeM <= target` 的 waypoint（可在一 tick 内跨多个 waypoint / portal / seam）；到达时写 position=waypoint.point、routeId/cellId/s，并按 §2.4 产生事件（含 fall drop 检查）。
- 若还没到下一个 waypoint：`f = (target − cum[i]) / (cum[i+1] − cum[i])`，在 `point[i]` 与 `point[i+1]` 间线性插值 `position`（`s` 同样线性插值）。
- 到达最后 waypoint 的那个 tick：state=`arrived`，tick 记为 `arrivedAtTick`，push `arrived` event；**位置精确等于最后 waypoint**（不超调）。
- 状态机：`idle → walking → arrived | stuck`。`arrived`/`stuck` 之后 `step()` 是 no-op（tick 不变、events=[]）；`loadPath()` 可重新开始。
- 单 waypoint path（起点=终点）：加载即 `arrived`，tick 0，push 一个 `{type:'arrived', tick:0, waypointIndex:0}`；`expectedTicks = 0`。
- `run(maxTicks = Infinity)`：循环 `step()` 直到 `arrived`/`stuck`（或 maxTicks），返回最后 snapshot。
- 每 tick 返回 `NpcWalkerTick`：`schemaVersion, tick, state, position(Vec3), routeId, cellId, s, waypointIndex(已到达的 waypoint), targetWaypointIndex(下一个), traveledM, remainingM, distanceToTargetM, progressM(本 tick 前进弧长), arrived, stuck, events[]`。

`waypointIndex` = 最近到达的 waypoint（加载时 0）；`targetWaypointIndex` = 下一个要到的 waypoint（到达后等于 `waypointIndex`）。沿途 `routeId/cellId` 取“当前所在 segment 起点 waypoint”的上下文，**到达**新 cell/route 的 waypoint 的那个 tick 才切换，并 emit 对应事件。

### 2.4 事件（`NpcWalkerEvent`）与 telemetry

| type | 触发 | 关键字段 |
|---|---|---|
| `portal` | 到达 `transition='portal'` 的 waypoint（同 route 的 nav `portal` 边，cell 改变） | `tick, waypointIndex, routeId, fromNodeId, toNodeId, fromCellId, toCellId` |
| `cell` | 任一 waypoint cellId 改变（portal 或 seam 都发） | `tick, waypointIndex, routeId, fromCellId, toCellId` |
| `route` | 到达 seam waypoint（routeId 改变；seam bridge，**不是** gameplay portal） | `tick, waypointIndex, fromRouteId, toRouteId, fromNodeId, toNodeId, fromCellId, toCellId, distanceM` |
| `arrived` | 到最后一个 waypoint | `tick, waypointIndex` |
| `stuck` | stuck watchdog 触发 | `tick, waypointIndex, ticksWithoutProgress, traveledM, remainingM` |
| `fall` | fall watchdog 触发 | `tick, waypointIndex, reason: 'off-path' 或 'drop', detail` |

- 同一 waypoint 到达时的事件顺序：`fall(drop)` → `cell` → `portal` → `route`；`arrived` 排在该 tick 最后。`events` 同时保存在 `step()` 返回值（本 tick）与 `walker.events`（当前 path 累计日志）。
- 计数一致性（测试断言）：`portalEvents.length === plan.portalCount`，`cellEvents.length === plan.cellTransitions`，`routeEvents.length === plan.routeTransitions`，且 `walker.events.length = cell + portal + route + arrived`（street 5 / stairs 21 / full 131 / cross 101）。
- `telemetry()` 字段：`schemaVersion, state, tick, simulatedSeconds, traveledM, remainingM, totalDistanceM, waypointIndex, waypointCount, portalsCrossed, cellTransitions, routeTransitions, fallEvents, groundedTicks, ungroundedTicks, offPathTicks, maxOffPathM, maxVerticalErrorM, maxWaypointDropM, stuck, stuckEvents, maxTicksWithoutProgress, arrivedAtTick, averageSpeedMps, planKind, expectedTicks`。

### 2.5 fall / stuck 是运动学 watchdog（**不是物理接地测试**）

**stuck**（对齐 `app.ts` simulate() 的 300-tick 无进展判定）：

- `walking` 时每 tick `ticksWithoutProgress += 1`；若 `traveledM − lastProgressTraveledM >= minProgressM`（默认 **0.2 m**）→ 归零并记录 `lastProgressTraveledM`。
- `ticksWithoutProgress >= stuckWindowTicks`（默认 **300 tick = 5 s @60Hz**）→ `state='stuck'`、`stuckEvents += 1`、emit 一个 `stuck` event；之后 `step()` no-op。
- 2 m/s、60Hz 时每 tick 0.0333 m，约每 6–7 tick 达到 0.2 m → 真实走测 `maxTicksWithoutProgress = 6 ≤ 300`，0 stuck。
- 反证：`speedMps:0.01, stuckWindowTicks:10, minProgressM:0.2` → tick 10 时累计 0.00167 m < 0.2 → `stuck`，正好 1 个 stuck event；重新 `loadPath(null)` 后复位可重走。

**fall**（路点跟随的脱轨/断崖代理）：

1. **off-path**（每 tick）：用二分 `pointAtTraveled(traveledM)` 重算“应在的 polyline 点”，`offPathM = |position − expected|`（3D），`verticalErrorM = |Δy|`；`grounded = offPathM <= fallOffPathToleranceM`（默认 **0.25 m**）。否则 `ungroundedTicks/offPathTicks/fallEvents += 1` 并 emit `fall` `reason:'off-path'`。`groundedTicks + ungroundedTicks === tick`。
2. **drop**（到达 waypoint 时）：`drop = prev.y − next.y`；`drop > fallDropToleranceM`（默认 **1.0 m**）→ `fallEvents += 1`，emit `fall` `reason:'drop'`, `detail=drop`。`plan.maxDropM` 是整条 path 的 `max(prev.y − next.y)`。

真实 3 条 route 的 `maxDropM`：street 0，stairs 0，full 0.037 m（cross 同 full）；**反向** full 的下降最多 **0.739 m**（< 1.0 m 阈值）→ 反向也 0 fall。上表 6 条真实走测（以及 §3.4 的反向 stairs / full 全段）`fallEvents=0, groundedTicks=ticks, maxOffPathM=0, maxVerticalErrorM=0`。

**明确边界**：walker 不做物理（无重力/碰撞/Havok）。“0 fall” = 未脱轨 + 无 >1 m 的 waypoint 落差 + 无 ungrounded tick；**不等价**于 B1/B2 的 Havok grounded 探针或碰撞门禁。

反证（合成 tiny NavWorld，`makeTinyWorld(ys)`）：4 节点 / 2 cell / 1 portal。平面 `ys=[0,0,0,0]` → 90 ticks 到达，0 fall，1 portal（wp2）。`ys=[0,0,-2,-2]` → `maxDropM=2`，128 ticks 到达，**1 个 fall event**（`reason:'drop'`, waypointIndex 2, detail 2），事件顺序 `['fall','cell','portal','arrived']`。

### 2.6 精度与确定性

- `target = tick * speedMps * dtSeconds` 单次乘法；实测 6 条走测 `actual ticks === expectedTicks`（6962 / 26345 / 305043 / 602 / 214958 / 214958）。
- 每个 tick 的 `traveledM` 与 `min(total, tick*step)` 误差 ≤ 1e-9；`progressM === traveledM 增量`（≤1e-12）；单 tick 位移 ≤ `speed*dt`（+1e-9）；`maxStep === speed*dt`（街道路段约 0.033333 m）。
- 同一 query 用第二个 walker 重走 → tick、终点位置、`events` 深比较、telemetry 完全一致（cross-route test 内断言）。无 RNG / Date / performance / DOM / Babylon 依赖；纯 ESM 数据模块，Node 与浏览器通用。
- 位置最终与最后一个 waypoint 完全相等；浮点断言用 `approx(…, eps)`。

### 2.7 默认常量 / 选项

| 常量 | 值 | 说明 |
|---|---|---|
| `NPC_WALKER_SCHEMA` | `'npc-route-walker-v1'` | schema 标识 |
| `NPC_WALKER_DEFAULT_SPEED_MPS` | 2.0 | 默认步速（m/s） |
| `dtSeconds` | `FIXED_DT` = 1/60 | 固定 tick（构造选项） |
| `NPC_WALKER_DEFAULT_STUCK_WINDOW_TICKS` | 300 | 无进展窗口 |
| `NPC_WALKER_DEFAULT_MIN_PROGRESS_M` | 0.2 | 重置 stuck watchdog 的最小前进 |
| `NPC_WALKER_DEFAULT_FALL_OFF_PATH_M` | 0.25 | off-path 阈值（m） |
| `NPC_WALKER_DEFAULT_FALL_DROP_M` | 1.0 | drop 阈值（m） |

选项：`speedMps, dtSeconds, stuckWindowTicks, minProgressM, fallOffPathToleranceM, fallDropToleranceM`。非法值（≤0、非有限、非整数窗口）构造时 `throw`。

## 3. 证据（真实路径走测，均为 `tests/unit/npcWalker.test.mjs` 断言）

复跑：`cd D:\project\opensource\shuyou-taishan\openworld` → `node --experimental-strip-types --test tests/unit/npcWalker.test.mjs`。

### 3.1 street 全段 — `findPathBetweenS(1653.9, 1896.3)`

- plan：244 waypoints，232.04940838758841 m，`expectedTicks 6962`，`cellIds ['street-a','street-b','street-c']`，`cellTransitions 2`，`portalCount 2`，`maxGapM 1.01943562817859`，`maxDropM 0`。
- 走完：**tick 6962 → arrived**；`waypointIndex 243`，`cellId 'street-c'`，`routeId 'street'`，位置 = `waypoints[243].point`（[−258.293, 242.859, −1777.816] 取 3 位）。
- 2 个 portal 事件：

| waypoint | tick | fromNode → toNode | fromCell → toCell |
|---:|---:|---|---|
| 80 | 2404 | 241 → 244 | street-a → street-b |
| 193 | 5783 | 580 → 583 | street-b → street-c |

- telemetry：`portalsCrossed 2, cellTransitions 2, routeTransitions 0, fallEvents 0, groundedTicks 6962, ungroundedTicks 0, offPathTicks 0, maxOffPathM 0, maxVerticalErrorM 0, stuck false, stuckEvents 0, maxTicksWithoutProgress 6, arrivedAtTick 6962, averageSpeedMps 1.9998512644721782`。
- 逐 tick 审计（`walkAndAudit`）：每 tick 位移 ≤ 2/60 m 且 ≈2/60；`traveledM` 单调；`traveledM == min(total, tick*step)`（≤1e-9）；`progressM == ΔtraveledM`。

### 3.2 stairs 全段 — `findPathBetweenS(8251.8, 8889.8, {routeId:'stairs'})`

- 先确认 `nav.activeRouteId === 'street'`，用显式 `routeId:'stairs'` 走完，**activeRouteId 仍是 street**（walker 不改 NavWorld 状态）。
- plan：3,263 waypoints，878.1625656729811 m，`expectedTicks 26345`，11 个 cell `stairs-00…stairs-10`，`cellTransitions 10`，`portalCount 10`，`maxGapM 0.5728`，`maxDropM 0`；`plan.cellIds === path.cellIds`。
- 走完：**tick 26,345 → arrived**，`waypointIndex 3262`，`cellId 'stairs-10'`；10 个 portal 事件 `fromCell→toCell` 依次为 `stairs-00→01 … stairs-09→10`（首个 wp 214 / tick 2357，最后一个 wp 3046 / tick 24790）；`walker.events.length 21`（10 cell + 10 portal + 1 arrived）。
- telemetry：0 fall / 0 stuck，`groundedTicks 26345`，`maxTicksWithoutProgress ≤ 10`。

### 3.3 full 全段 + 短跨 cell

**full 全段** — `findPathBetweenS(1.3, 9868.432718558894, {routeId:'full'})`：

- 13,039 waypoints，10,168.089314407829 m，`expectedTicks 305043`，`cellIds full-000…full-065`（66），`cellTransitions 65`，`portalCount 65`，`maxGapM 2.3053923744125115`，`maxDropM 0.03700000000003456`。
- 走完：**tick 305,043 → arrived**，`waypointIndex 13038`，`cellId 'full-065'`。65 个 portal 事件首尾 `full-000→full-001`（tick 5717）… `full-064→full-065`（tick 304098，wp 12999）；链式连续（`toCell[i] === fromCell[i+1]`）；`events.length 131`。
- telemetry：`portalsCrossed 65, cellTransitions 65, routeTransitions 0, fallEvents 0, groundedTicks 305043, stuck false, maxTicksWithoutProgress ≤ 10`。

**full 短跨 cell** — `findPathBetweenS(190, 210, {routeId:'full'})`：21 waypoints，20.049147577923023 m，**602 ticks**，2 cells `full-000 → full-001`，1 portal（wp 8，tick 241，node 598 → 601），cellTransitions 1；走完 tick 602 + 0 fall/0 stuck。

### 3.4 street → full → stairs 跨 route（seam bridges）

`walker.walkAcrossRoutes({routeId:'street', s:1660}, {routeId:'stairs', s:8880})`（= `nav.findPathAcrossRoutes(...)`）：

- **9,797 waypoints**，几何 7,165.241501391668 m，`path.cost 7,165.741501391668`（差 0.5 = 2 seam × 0.25 m penalty），`expectedTicks 214958`。
- **51 个 distinct cells**，`cellTransitions 50` = **48 portal + 2 seam**，`routeTransitions 2`，`routeIds ['street','full','stairs']`，`plan.cellIds === path.cellIds`（起 street-a，止 stairs-10）。
- 每 tick 的 route 上下文（`routeChanges`）：`tick 1 → street`；**tick 4096 → full**；**tick 210196 → stairs**（tick 1 是首个 tick 的快照）。
- 2 个 seam（`route`）事件，与 `path.seamEdges` 对齐：

| waypoint | tick | fromRoute → toRoute | fromNode → toNode | fromCell → toCell | distance |
|---:|---:|---|---|---|---:|
| 137 | 4096 | street → full | 430 → 5389 | street-b → full-008 | 0.397443 m |
| 9137 | 210196 | full → stairs | 32386 → 7636 | full-053 → stairs-08 | 0.240046 m |

- 走完：**tick 214,958 → arrived**，`waypointIndex 9796`，`routeId 'stairs'`，`cellId 'stairs-10'`；最后一个 portal tick 213835；`events.length 101`（50 cell + 48 portal + 2 route + 1 arrived）。
- telemetry：`portalsCrossed 48, cellTransitions 50, routeTransitions 2, fallEvents 0, groundedTicks 214958, ungroundedTicks 0, offPathTicks 0, maxOffPathM 0, maxVerticalErrorM 0, maxWaypointDropM 0.037, stuck false, stuckEvents 0, maxTicksWithoutProgress 6, arrivedAtTick 214958, averageSpeedMps 1.9999929757603816, planKind 'cross-route'`。
- 同 query 第二个 walker 重走：tick、终点、`events` 深比较、telemetry 全等（确定性断言）。
- **反向** `stairs → full → street`（8880 → 1660）：9,797 waypoints，7,165.241501391591 m，214,958 ticks；`routeIds ['stairs','full','street']`，首 cell stairs-10 → 末 cell street-a；seam 事件 tick 4770 / wp660（stairs#7636 → full#32386）、tick 210874 / wp9660（full#5389 → street#430）；48 portals / 50 cellTransitions；**`maxDropM 0.739`（< 1.0 阈值）→ fallEvents 0**，0 stuck。反向 stairs 全段（→ stairs-00）与反向 full 全段（→ full-000）同样到达、0 fall。

### 3.5 固定 tick 的 dt 变体（同一条 street path）

| `dtSeconds` | 每 tick 预算 | 预计/实际 ticks | portal ticks | 结果 |
|---:|---:|---:|---|---|
| 1/60（默认） | 0.0333 m | 6962 / 6962 | 2404, 5783 | arrived |
| 0.2 s | 0.4 m | 581 / 581 | 201, 482 | arrived，同终点、同事件签名（去 tick 后深比较）、逐 tick 位移 ≤ 0.4 m |
| 60 s | 120 m | 2 / 2 | tick 1 出 `cell:80,portal:80`；tick 2 出 `cell:193,portal:193,arrived:243` | arrived |

`dt=60` 细节：tick 1 `waypointIndex 119`、`traveledM 120`、`cellId 'street-b'`（一 tick 跨过 119 个 waypoint + portal 80）；tick 2 到 wp193 portal 并到达；`p.cumulativeM(wp80)=80.113`、`wp193=192.752`，都在两 tick 的 120 m 预算内。说明 leftover 预算跨 waypoint/portal 结转正确。

### 3.6 校验 / 空路径 / 单点路径（test 11）

- tamper `points[3]`（x +0.5）→ `buildNpcWalkerPlan` / `loadPath` `throw /does not match nav node/`；失败后 walker 仍 idle（先 build 后生效）。
- nodeId 999999 → `/does not exist/`；未知 `routeId` → `/unknown route/`；cross-route `nodeKeys[0]` 改成 `street#999999` → `/does not match nodeId/`。
- `seams:false` 跨 route → `null`；已有 walking 状态不被破坏（tick 不变）；idle 时保持 idle。
- `loadPath(null)` → idle，tick 0，events 清零。
- 单点 path（`findPathBetweenPoints(node,node)`）→ 加载即 `arrived`、tick 0、`expectedTicks 0`、1 个 arrived event；再 `step()` 不变。
- 非法选项：`speedMps:0`、`dtSeconds:-1`、`stuckWindowTicks:1.5`、`minProgressM:NaN`、`createNpcWalker(null)` → 相应 `throw`。

## 4. 单测清单（`tests/unit/npcWalker.test.mjs`，11 tests）

```text
✔ plan from findPathBetweenS (street): 244 waypoints, 232.049 m, 2 portals, 3 cells
✔ street end-to-end via findPathBetweenS: 6,962 fixed ticks, 2 portals, 3 cells, 0 fall, 0 stuck
✔ stairs end-to-end via findPathBetweenS(routeId: stairs): 26,345 ticks, 11 cells, 10 portals, 0 fall, 0 stuck
✔ full short hop via findPathBetweenS: full-000 -> full-001 through 1 portal in 602 ticks
✔ full end-to-end via findPathBetweenS: 66 cells, 65 portal crossings, 305,043 ticks, 0 fall, 0 stuck
✔ street -> full -> stairs via findPathAcrossRoutes: 2 seams, 50 cell transitions, 48 portals, 214,958 ticks, 0 fall, 0 stuck
✔ reverse direction stairs -> full -> street: 2 seams, 50 cells, 48 portals, 0 fall (max drop 0.739 < 1.0)
✔ fixed tick: larger dtSeconds keeps the same polyline/events and carries leftover budget across waypoints + portals
✔ stuck watchdog: stuckWindowTicks without minProgressM progress -> stuck event and state stuck
✔ synthetic tiny world: portal + flat 0 falls; a 2 m drop step records exactly 1 fall event
✔ validation: tampered path throws; seams:false -> null; null path resets; single-node path arrives at tick 0
ℹ tests 11
ℹ suites 0
ℹ pass 11
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1118.5099
```

（2026-12-20 运行；墙钟 ≈ 1.3 s。单测会 import `world.v2.json` + 3 条 route 的 manifest/80 个 nav block 建 NavWorld；和 `tests/unit/navWorld.test.mjs` 的 fixture 同源。）

## 5. 如何运行 / 集成示例

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
node --experimental-strip-types --test tests/unit/npcWalker.test.mjs
.\node_modules\.bin\tsc.cmd --noEmit
```

（`npm run test:unit` 目前**不包含**本文件——`package.json` 未在本任务写范围内，未改。若 lead 要接线：把 `tests/unit/npcWalker.test.mjs` 加进 `test:unit` 的列表，或加 `test:npc` 脚本。）

集成示例（示意；本任务**没有**把它接进 `app.ts`）：

```ts
import type { NavWorld } from '../nav/navWorld.ts'
import { createNpcWalker } from './npcWalker.ts'

// worldNav = await loadNavWorld(...) — 现有 NavWorld；walker 只读查询，不改 activeRouteId
const walker = createNpcWalker(worldNav, { speedMps: 2.0 }) // dtSeconds 默认 FIXED_DT = 1/60 s

// 1) route 内跨 cell：NavWorld.findPathBetweenS
walker.walkBetweenS(street.sMin + 1.3, street.sMax - 1.2)
// 或 2) 跨 route（seam）：NavWorld.findPathAcrossRoutes
// walker.walkAcrossRoutes({ routeId: 'street', s: 1660 }, { routeId: 'stairs', s: 8880 })

// 在现有 60Hz FixedStepClock 的每个 fixed tick 调一次：
while (walker.state === 'walking') {
  const snap = walker.step() // 一 tick 正好 dtSeconds
  // npc 位姿：snap.position [x,y,z]；上下文 snap.routeId / snap.cellId / snap.s
  // 过 portal / 跨 cell / 跨 route：snap.events（或 walker.events 全量）
  // 到终点：snap.state === 'arrived'；卡住：snap.state === 'stuck'
}
```

## 6. 与 B4 gate 的关系

- `docs/gates/B4.md`（S12 all-routes cutover）明确：**没有 NPC 在游戏里按图行走**。本任务交付的是**模块级 NPC 占位**（waypoint follower + 单测证据），**没有接入 `app.ts` / 场景实体 / 渲染**，所以该条仍未关闭；**B4 整体仍不宣称通过**。
- 本任务未修改 gate / evidence 文档与任何既有断言（只新增 3 个文件）。
- 如果要把它接到 runtime：在 `app.ts` 的 `FixedStepClock` 循环里每 fixed tick 调 `walker.step()`，把 `snap.position` 喂给 NPC 实体；用 `snap.events` 的 `portal`/`cell` 触发 coverage/streamer 的 cell 切换提示；`route` 事件只是 seam 查询级链接（不是 gameplay portal）。

## 7. 明确不宣称 / 限制

1. **未接 app / runtime / 渲染**：没有可玩的 NPC，没有 `app.ts` 改动，没有浏览器/e2e 证据；只有 Node 单测。
2. **纯运动学**：不模拟重力/碰撞/Havok，不做角色控制器滑移。“0 fall”是 §2.5 的运动学 watchdog 结论（不脱轨、无 >1 m 落差），**不是** B1/B2 的物理 grounded / 碰撞结论。
3. **不是 NavMesh**：走的是 3-lane 路点图（nav-graph-v1）的 A* 节点折线；无 string-pulling/平滑，无转向速率/朝向插值，无避障/避让/人群调度。
4. **seam ≠ portal**：`route` 事件是 NavWorld 的 query-level seam bridge（street ↔ full ↔ stairs 的几何重合链接）；只有同 route 的 nav `portal` 边才发 `portal` 事件。
5. **path.cost vs 几何长度**：cross-route 的 `path.cost` 含 `seamPenaltyM`（默认 0.25 m × 2 = 0.5 m）；walker 的 `totalDistanceM/expectedTicks` 用几何 polyline 长度（7,165.242 m）。
6. **覆盖范围**：只测当前 canonical world（contentHash `7dc11b8179f2715b`）的上述 6 条真实走测 + tiny synthetic；不是任意 s pair 的穷举（A* 本身已由 `navWorld.test.mjs` 单测覆盖）。world 变化需重跑。
7. **无 `package.json` / 无 git**：没有改 `test:unit` 脚本；未 commit / tag / push。

## 8. 下一步（建议，不属于本任务）

1. 接 `app.ts`：60Hz FixedStepClock 驱动一个 NPC 占位实体；用 `snap.routeId/cellId` 接 streamer；用 `portal`/`cell` 事件做统计；给 NPC 加朝向（由相邻两个 position 求 yaw）。
2. 动态障碍 / 净空过滤：在 NavWorld 级屏蔽被 ColliderProxy 堵住的边，或后续换 Recast NavMesh。
3. 多 NPC 调度：walker 彼此独立，无互相避让；多 NPC 时按 A* 缓存/错峰寻路。
4. 转向/加减速：当前固定速度 & 瞬时转向；可加 `turnRate`/加速度曲线或路径平滑。

