# B4 导航 v1 — 跨 cell 路点图 + A*（full 66 cells）

> 任务：**task-39 / b4-nav-v1**｜日期：2026-12-19｜范围：只新增文件（未改 build / world / app，未做 git 操作）｜状态：**v1 数据 + 模块 + 单测交付；未接 runtime，不等于 B4 门通过**
>
> **2026-12-19 task-53 更新**：nav graph 已通过 stage 接入 world.v2 / validator / WorldStreamer（`world.v2.b4.json`，canonical 未 cutover）。当前状态、契约与回归见 **`docs/gates/B4.md`**；本文件保留 v1 设计与当时数字。
>
> **2026-12-19 task-54 更新（S11 cutover）**：`world.v2.b4.json` 已提升为 canonical `world.v2.json`（contentHash **42aded411afd8f0d**；full 66/66 nav layers，requiredLayers `["collision","navigation"]`），B1 gate 29/29 已 S11 重冻。详见 `docs/gates/B4.md` §9 与 `docs/gates/B1-s11-snapshot.md`。B4 整体仍不宣称通过（仅 full、无 NPC 寻路、非 NavMesh）。
>
> **2026-12-19 task-55 更新（S12 all-routes cutover）**：nav 已扩到 street 3 + stairs 11 cells（nav-cell-v1；`generated/nav/street/`、`generated/nav/stairs/`），canonical world contentHash **7dc11b8179f2715b**（80/80 cells nav-gated）、NavWorld 多 route 查询（`src/nav/navWorld.ts`，seam bridges；union 49,665 nodes 全连通）、e2e probe 30/30、B1 gate 29/29。详见 `docs/gates/B4.md` §11 与 `docs/gates/B1-s12-snapshot.md`。

## 0. 结论（TL;DR）

- 从 `full-profile.json`（13,042 rows，arc-length s）与 `world.v2.json` 的 full route 66 cells 构建了 `nav-graph-v1`：**66 cell blocks → 39,126 nodes / 117,371 undirected edges / 65 portals（455 portal edges）**，全图 **1 个连通分量**（BFS 从两端都可达 39,126/39,126 nodes）。
- **s≈1 → 终点可达**：start node 4（s=1.003 m，full-000）→ goal node 39124（s=9869.633 m，full-065）的 A* 路径 **13,041 nodes / 66 cells / 65 cell transitions**，cost **10169.178448587238 m**，与独立 Dijkstra 结果完全一致；反向（终点 → s=1）同样可达、同 cost。
- **65/65 个 cell 边界** mid-cell→next-cell 的 A* 全部可达，且每条路径正好跨 1 条 portal edge。
- **48 组 seeded 随机起终点 48/48 可达**，覆盖 **66/66 cells**；路径按 s 单调、cell 序列连续、每步为真实邻接边；每 4 组抽 1 组用 Dijkstra 复核 cost。
- `node --experimental-strip-types --test tests/unit/navGraph.test.mjs`：**12 tests / 12 pass / 0 fail**（本机约 1.1 s）；`npx tsc --noEmit` 0 error；builder `--check` 可重复、逐字节一致。
- **严格边界**：本任务没有把 nav 数据写入 `world.v2.json` 的 `navigation` 层（仍为 null），没有改 app/streamer/build，也没有接 NPC。B4 仍需要后续 NavWorld/streamer 接入、障碍感知与街段/宽场地 NavMesh；本文件不宣称 B4 门通过。

## 1. 输入快照（生成时绑定）

| 输入 | bytes | sha256 | 关键字段 |
|---|---:|---|---|
| `public/data/generated/full-profile.json` | 1,921,500 | `f3e1fc83b92845dafc95ae1890eba3ed6653f28f9a4a190a7c91e58f197349ee` | schema `m11-corridor-profile-1.0`；rows 13,042；arc sMax `9869.632718558894`；13 lat × crossSectionDy；stair tread + same-s riser rows |
| `public/data/world.v2.json` | 386,389 | `4a950e86d247a7c87d183e55d5c6096670b898f8141cda585ef0e4727fb8bd84` | contentHash `bc7b79a810fce2b7`；route `full` 66 cells，s ∈ [0, 9869.632718558894]；collision ground strip lats `[-2.3, 0, 2.3]` |

- `route.full.guide.sha256`（前 16 hex `f3e1fc83b92845da`）与 full-profile 实际 sha256 前缀一致，builder 会检查。
- 以上 sha 被写入 `public/data/generated/nav/manifest.json` 的 `sources`；单测第一条会重新读当前源文件并比对。**若 world.v2 / full-profile 再被改动，需要重新运行 builder（会更新 manifest 的 source sha），否则第一条测试会失败（故意防 stale）。**
- 生成时间为 2026-12-19，当前 `world.v2.json` 中 `layers.navigation` 仍全为 null；本任务没有改动它。

## 2. 新文件清单

| 路径 | 说明 |
|---|---|
| `src/nav/navGraph.ts` | 引擎无关的 nav graph 类型 + `NavGraph` 类 + A*（`findPathAStar` / `aStar`）+ `createNavGraph`；无 DOM/Babylon/Node 依赖 |
| `scripts/build-nav-graph.mjs` | 从 full-profile + world.v2 的 66 cells 确定性生成 nav manifest + 66 cell blocks；带 `--check` |
| `tests/unit/navGraph.test.mjs` | 12 条 `node:test` 单测：契约/hash/portal/连通性/A*/Dijkstra 对照/全线路/边界/48 随机对/几何/加载顺序/nearest 吸附 |
| `public/data/generated/nav/manifest.json` | `nav-graph-v1` 全局索引：sources、sampling、stats、checks、66 cell summaries、65 portals |
| `public/data/generated/nav/cells/full-000.nav.json` … `full-065.nav.json` | 66 个 `nav-cell-v1` 导航块（每个 cell 一个，25,487–123,605 B；合计 7,807,659 B） |
| `docs/plans/B4-nav-v1.md` | 本文件 |

没有修改任何既有文件（build 脚本、world.v2.json、world-src、src 既有模块、app、package.json 均未改）；没有执行 git。临时探针文件已删除。

## 3. 数据契约（nav-graph-v1 / nav-cell-v1）

### 3.1 全局 manifest（`public/data/generated/nav/manifest.json`，90,800 B）

- `schemaVersion`：`nav-graph-v1`；`routeId`：`full`；`units`：metres；`pointOrder`：`[x, y, z]`，`y` 向上。
- `lanes`：`[-1.6, 0, 1.6]`（m，沿右手法向；见第 4 节）。
- `sampling`：station 规则 + spacing 分位数；`sources`：输入字节数与 sha256；`adjacency`：边类型说明。
- `stats`：`{cells:66, stations:13042, nodes:39126, edges:117371, edgesByKind, portals:65, portalEdges:455}`。
- `checks`：builder 自检结果（`allPassed:true` + 下表的数字）；任何 check 失败 builder 直接抛错、不写文件。
- `cells[]`：66 项 `{id, s:[s0,s1], block, bytes, sha256, firstStation, lastStation, stationCount, firstNodeId, lastNodeId, nodeCount, edgeCount}`。
- `portals[]`：65 项 `{id, fromCell, toCell, s, fromNodeIds[3], toNodeIds[3], edges:[[from,to,cost]×7]}`（跨 cell 边只存在这里）。
- `sources` 绑定：full-profile sha + world.v2 sha + contentHash + guide sha 前缀校验。

### 3.2 每个 cell 导航块（`cells/<cellId>.nav.json`）

~~~jsonc
{
  "schemaVersion": "nav-cell-v1",
  "routeId": "full",
  "cellId": "full-000",
  "s": [0, 197.60974254964458],      // 与 world.v2 cell 同值
  "firstNodeId": 0,
  "lanes": [-1.6, 0, 1.6],
  "nodes": [ { "id": 0, "x": 24.981, "y": 154.018, "z": -4.044, "s": 0, "lane": 0 }, ... ],
  "edges": [ [0, 1, 1.599708098372947, "lateral"], ... ]  // [from, to, cost, kind], from < to, 无向
}
~~~

- **node id 公式：`id = profileRow * 3 + lane`**（profileRow 为全局行号 0…13041，lane 为 0/1/2）。全图 node id 连续 0…39125，落在各自 cell 的 `[firstNodeId, lastNodeId]` 区间内。
- `nodes[i].id === firstNodeId + i`；同一 station 的 ring 顺序为 lane 0 → 1 → 2；每个 cell 的 stations 是连续的 profile rows，因此节点区间也连续。
- `edges` 只存**cell 内**边：`kind ∈ {along, lateral, diagonal}`。**portal 边不在 block 中**，只存在 manifest.portals。
- `block.bytes` / `block.sha256` 是该 block 文件的精确字节 hash（含末尾换行）；单测逐个校验。
- 加载契约：`createNavGraph(manifest, blocks)` 需要全部 66 个 block（任意顺序）；缺 block、重复 block、manifest schema 错、node/edge count 不一致都会抛错。单测验证了 reversed / shuffled block 顺序得到完全相同的最短路径。

### 3.3 用法（浏览器/Node 同构，纯数据）

~~~ts
import { createNavGraph } from './src/nav/navGraph.ts'

const manifest = await (await fetch('/data/generated/nav/manifest.json')).json()
const blocks = await Promise.all(
  manifest.cells.map((c) => fetch('/data/' + c.block).then((r) => r.json())),
)
const graph = createNavGraph(manifest, blocks)

const start = graph.nearestNodeAtS(1)        // 默认 centre lane，s≈1 → node 4
const goal = graph.nearestNodeAtS(manifest.sources.world.sMax) // → node 39124
const path = graph.findPath(start.id, goal.id)
// path = { nodeIds, points, cost, expanded, cellIds, cellTransitions }
~~~

## 4. 采样、坐标与拓扑

### 4.1 Stations（直接复用 profile rows，不重采样）

- 1 station = 1 条 full-profile row；**未**另做 1 m 重采样，保留原始几何（含台阶）。
- 分位（弧长 s 差，正值 11,408 条；另 1,633 条零间隔是台阶 riser 行）：p50 `0.996393`、p90 `1.005783`、p95 `1.010198`、p99 `1.054274`、max `1.495740`、min `0.100499`。
- 台阶区：tread 行 0.30–0.56 m；riser 行与上一行同 s（dx=dz=0，dy 0.17–0.18 m，1,633 条），沿 s 照常连接（成本 = dy）。与 `stairSections` 的 stepRise 0.13–0.17 m / run 0.31–0.55 m 一致，不丢台阶。
- 每 cell 的 station 用**半开区间** `[s0, s1)` 划分（最后一个 cell 含 s1）：13,042 rows 全部恰好归属 1 个 cell，无重叠无漏行；cell 有 42–202 stations（最后一个 full-065 只有 42 行，因为 raw chunk 截断）。
- 边界处 station 略早于/晚于边界：首 station 距 s0 最大 0.5469 m，末 station 距 s1 最大 1.2576 m；跨 cell 边直接连接两侧边界 ring（正常相邻 profile rows，gap ≤1.26 m）。

### 4.2 3 条车道

- `lanes = [-1.6, 0, +1.6] m`；水平单位切向 $(t_x,t_z)$ → 右手法向 `(-t_z, t_x) / |t|`。
- `x = profile.x + u·nx`，`z = profile.z + u·nz`，`y = profile.y + crossSectionDy(u)`（按 `profile.lats/x` 线性插值；±1.6 时 +0.018，0 时 +0.035）。
- 坐标统一四舍五入到 mm（3 位小数）；node cost 用**舍入后**坐标的 3D 欧氏距离。
- 全图 39,126 nodes = 13,042 stations × 3 lanes。

### 4.3 邻接（全无向；cost = 3D 欧氏长度）

| kind | 规则 | 数量 |
|---|---|---:|
| `along` | 同一 lane，相邻 station（同一 cell 内） | (13042−66)×3 = **38,928** |
| `lateral` | 同一 station，相邻 lane（0↔1、1↔2） | 13042×2 = **26,084** |
| `diagonal` | 相邻 station，相邻 lane（|Δlane|=1；4 条/间隔） | (13042−66)×4 = **51,904** |
| `portal` | cell k 末 ring → cell k+1 首 ring；同 lane 3 条 + 相邻 lane 4 条 = 7 条/边界 | 65×7 = **455** |
| **合计** | | **117,371** |

- 度分布：min 3、max 8；无自环、无重复无向边、无非相邻 station 的边、无 lane 跳 2 的边。
- 端点 ring（第一/最后一个 station）度数为 3（edge lane）或 5（centre）；内部 station 更高。
- **走廊带检查**：collision `ground.lats` 给出 ±2.3 m 的 ground 带；所有节点/边采样（每条边 9 个采样点，按相邻中心线 + 法向插值）最大横向偏移 **1.600687 m**，距 2.3 m 边界余量 **0.699313 m**。这验证了 3 车道 + 对角边不越出 ground strip；但**不是**障碍物/墙体的净空证明（见第 8 节）。
- 跨 cell 边只通过 manifest.portals 提供：共 910 条有向 adjacency arc（=455×2），且任何跨 cell arc 都是 portal，无“偷连”。

## 5. A* 模块（`src/nav/navGraph.ts`）

### 5.1 导出

- `NavGraph`（class）：`nodes`、`adjacency`（对称弧表，按 (to, kind) 排序）、`edgeCount`、`manifest`、`centerLane`、`laneCount`、`cellIds`。
  - `findPath(startId, goalId, {maxExpanded?})` → `NavPath | null`
  - `findPathBetweenPoints(start, goal, opts?)` → 先 `nearestNode` 再 A*
  - `nearestNode(point, {cellId?, lane?, sMin?, sMax?, maxDistanceM?})`（3D 欧氏）
  - `nearestNodeAtS(s, {lane?, cellId?})`（默认 centre lane；用 |s−target| 最近）
- `findPathAStar(graph, startId, goalId, {maxExpanded?})` 与别名 `aStar`。
- `createNavGraph(manifest, blocks)`：校验 manifest/cell count/s ranges/node id/edge count 后组装，注入 portal 边。
- 常量/类型：`NAV_GRAPH_SCHEMA`、`NAV_CELL_SCHEMA`、`NAV_EDGE_KINDS`、`NavPath`、`NavGraphManifest`、`NavCellBlock` 等。

### 5.2 算法

- 二叉最小堆 + 懒删除（closed 标记），gScore Float64Array、parent Int32Array、closed Uint8Array；无递归，O((V+E) log V) 时间、O(V+E) 空间。
- **启发式**：3D 直线距离 `hypot(dx,dy,dz)` 到 goal；边权 = 3D 欧氏长度 → 启发式可采纳且一致 → A* 返回 **cost 最优**（同 cost 时按堆插入顺序确定性 tie-break）；等价于 Dijkstra 的最优 cost（单测用 Dijkstra 对照）。
- `maxExpanded` 是可选的硬上限（防病态图/实时预算）；超限返回 null，不返回次优解。
- `NavPath`：`{nodeIds, points([x,y,z]), cost, expanded, cellIds, cellTransitions}`；`cellIds` 为首次访问顺序（唯一），`cellTransitions` 相邻 node 的 cell 变化次数（全程 65）。
- 全线路查询的 `expanded` 约 39,089/39,126（走廊近似直线 → 3D 直线启发式弱；单次约 20 ms 本机 Node 24，可接受；后续可加 landmark/双向 A* 优化——不影响最优性）。

## 6. 验证证据

全部由 `tests/unit/navGraph.test.mjs` 断言（12 条，12 pass / 0 fail，约 1.1 s）。关键数字：

| 检查 | 结果 |
|---|---|
| source sha 绑定 | full-profile sha256 一致；world.v2 sha256 一致；contentHash 一致 |
| 66 blocks | 66/66 `bytes` + `sha256` 匹配 manifest；schema/cellId/s/firstNodeId 一致；节点 id 连续覆盖 0…39125 |
| 节点数 / 边数 | 39,126 / 117,371；edgesByKind `{along:38928, lateral:26084, diagonal:51904, portal:455}` 与公式一致 |
| portals | 65/65；每个 7 条（3 同 lane + 4 邻 lane）；跨 cell 有向 arc 910，全部是 portal，无其他跨 cell 边 |
| 连通性 | BFS(node 0)=39,126；BFS(node 39125)=39,126；1 个 component；66/66 cells 有节点；degree 3–8 |
| 几何 | 节点 lane 偏移误差 max 0.000691 m；y/s/x/z 与 profile 公式一致；edge cost 全部 = 3D 欧氏（误差 <1e-9）；max edge lateral 1.600687 m；地面带 2.3 m；余量 0.699313 m |
| **s≈1 → 终点** | start node 4 (s=1.003, full-000, centre) → goal node 39124 (s=9869.633, full-065, centre)；**13,041 nodes，66 cells，65 transitions，cost 10169.178448587238 m**；steps: along 12,889 / diagonal 86 / portal 65 / lateral 0；simple path；s 单调 |
| 最优性 | 同查询 Dijkstra cost = `10169.178448587238`；A* expanded 39,089 ≤ 39,126；反向 goal→start 同 cost、cell 序列逆序、65 transitions |
| 65 边界 | 65/65 mid-cell→next-cell 可达；每条 path 的 cellIds 恰为 `[full-k, full-k+1]`、`cellTransitions=1`、正好 1 条 portal step |
| 48 随机对 | seed `0x1234`，s∈[1, sMax−1] 与 lane 0/1/2 随机；**48/48 可达**；覆盖 **66/66 cells**；全部按 s 单调、cell 序列连续（升序或降序）、每步真实 adjacency、cost = 边权和、≥ 直线下界；每 4 组用 Dijkstra 复核（12 组）cost 一致 |
| 随机对规模 | path nodes 33–11,255（中位 3,456）；cost 33.1–8,430.2 m；expanded 77–36,457（中位 11,826） |
| A* 合成测试 | diamond：选短路（2 m vs 6.32 m detour）；start==goal、unreachable、非法 id 返回 null；`maxExpanded` 硬停；5×5 grid A* cost = Dijkstra = 8 且 expanded 更少；30-node 随机连通图 8 对 cost = Dijkstra |
| 加载契约 | blocks reversed / 固定 seed shuffle 建图 → 同 path/cost；缺/多 block、错 schema 抛错；重复无向边抛错 |
| 吸附帮助函数 | `nearestNode` 3D 精确命中、lane/cell/s 过滤、maxDistance 截断；`nearestNodeAtS` lane/cell 与越界 clamp；`findPathBetweenPoints` 两端 lane 选项 |
| 确定性 | `node scripts/build-nav-graph.mjs --check` → `OK: 67 files match a fresh deterministic build`；两次构建逐字节相同 |
| 类型 | `npx tsc --noEmit` 0 error |

产物规模：67 files / **7,898,459 B**；`manifest.json` 90,800 B（sha256 `bbb51609b078e5c00d6d853005d2ac59aee948afe6d266a95186cfd572fd9dd7`），66 blocks 合计 7,807,659 B（min 25,487 / max 123,605 / avg 118,298 B）；`manifest.stats` 与 `checks` 记录上述数字。
路径细节（供抽检）：start node 4 @ `(26.4, 154.045, −5.29)` s=1.003；goal node 39124 @ `(−1697.66, 1534.035, −6826.87)` s=9869.633；全程 3D cost 10169.178 m 相对水平弧长 9869.633 m 的差为弯道 + 高差 + 车道切弯所致，短于纯中心线链 10243.29 m。

## 7. 复现

~~~powershell
cd D:\project\opensource\shuyou-taishan\openworld
node scripts/build-nav-graph.mjs          # 重写 public/data/generated/nav（约 0.4 s）
node scripts/build-nav-graph.mjs --check  # 确定性校验（不写文件）
node --experimental-strip-types --test tests/unit/navGraph.test.mjs
npx tsc --noEmit
~~~

- builder 参数：`--profile <json> --world <json> --out <dir> --check --help`；默认路径固定到上述源/输出。
- 运行环境：Windows，Node v24.15.0。未启用浏览器/e2e；本 v1 没有 UI 或运行时展示。

## 8. 已知限制 / 明确不宣称

1. **未接 runtime**：`world.v2.json` 的 `layers.navigation` 仍为 null；未新增 navigation loader / NavWorld，未改 `worldStreamer.ts`、`app.ts`、`build-world.mjs`、`world-src`、`package.json`（遵守“只新增文件”）。因此 **B4 门尚未通过**；B4 验收还需要把 66 个 block + manifest portals 接入 navigation 层与 WorldStreamer/NavWorld，并用玩家/NPC 实际寻路验证。
2. **不是障碍感知导航**：v1 只用 full-profile 走廊 + collision `ground` 的 ±2.3 m 地面带。未消费 B2 的 ColliderProxy（墙、栏杆、门洞、桥、水/危险区），也未检查门洞净宽/净高。因此这里的“可达” = 走廊地面带内路点图可达，不代表任何被墙/门洞阻挡的精细可走性（B1/B2 的净空与碰撞门禁另算）。
3. **不是 Recast/NavMesh**：这是可行路点图 v1（每 ~1 m 的 3 车道 waypoint graph），非三角形 NavMesh、无动态障碍、无避让、无路径平滑（可后续在 A* 结果上做 string-pulling）。
4. **只覆盖 full route 的 66 cells**：legacy street（3）+ stairs（11）routes 未建（它们用的 guide 结构不同）；按任务口径“66 cells”。街段/宽场地提升 NavMesh 仍未做。
5. **非增量加载**：`createNavGraph` 需要全集（66 blocks）+ manifest；已验证 block 可逐个解析且顺序无关，但“加载 2–3 个相邻 cell 就让 NavWorld 局部寻路”的增量图未实现（后续可加 addBlock/removeBlock 或按 loaded block 重建）。
6. **source stale 保护**：单测第 1 条会把 manifest.sources.*.sha256 与当前源文件比对；若 `world.v2.json` / `full-profile.json` 之后被其他任务更新（例如 B2 bake 改 world.v2 的 collision），必须重新运行 `node scripts/build-nav-graph.mjs`（约 0.4 s）并重跑单测。builder 还会校验 guide sha 前缀、cell s 连续、profile arc s 对齐。
7. **A* 全线路 expanded 接近全体节点**（39,089/39,126，约 20 ms）；启发式是 3D 直线（可采纳但弱）。后续可用 landmark potential 或双向 A* 降 expanded；当前 48 随机 pair 最坏 36,457 expanded，单测总耗时仍 ~1.24 s。
8. **精度**：坐标/成本按 3 位小数舍入（mm），`s` 也 round3；因此 `node.s` 与 cell 边界比较用 ±0.001 m 容差。高度 y 来自 13-col crossSectionDy（与 3-col collision ground 有 ≤7 mm 差，属探针的简化误差）。
9. 未新增 npm script（package.json 未改）；测试命令见第 7 节。未执行 git commit/push/tag（按纪律）。

## 9. 下一步（建议，不属于本任务）

1. **写入 navigation 层**：把每个 cell 的 `nav-cell-v1` block 作为 `world.v2` `layers.navigation.records[0]`（`format` `nav-cell-v1`、`schemaVersion`、`url`、`bytes`、`sha256`），将 manifest.portals 作为 route 级 `navGraph` 元数据（或让 block 携带 boundary 引用），并更新 validator/loader。
2. **NavWorld**：把 block 加载接入 WorldStreamer 的 navigation loader；全部 66 块约 7.9 MB 全量内存可接受（约 39k nodes），或做局部窗口加载；NPC 用 `findPathAStar` 出 node 序列，再做路径平滑/转向。
3. **障碍与门洞**：接 B2 ColliderProxy 后，对 lane 节点/边做 wall/rail/door 净空过滤（或换 Recast NavMesh + 动态障碍）；街段和宽场地做 NavMesh。
4. **性能**：如果 NPC 多、寻路频繁，加 landmark heuristic / 双向 A* / 结果缓存；`maxExpanded` 已经提供预算护栏。
5. 若 lead 要求脚本名/入口名或包脚本命令，可在接线阶段把 `test:nav` 加进 package.json（本任务未改）。

---

**证据位置**：`public/data/generated/nav/manifest.json`（stats/checks/sources）、`tests/unit/navGraph.test.mjs`（可重跑断言）、本文件第 6 节；上述所有数字均来自 2026-12-19 的生成 + 单测运行。
