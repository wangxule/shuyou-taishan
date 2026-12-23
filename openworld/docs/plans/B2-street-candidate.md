# 阶段 B2 · street ColliderProxy v1 候选文档（生成 + 验证）

> 状态：**CANDIDATE — 未接入 world.v2；未进行 B2 签收** · 2026-12-19
> 任务：task-11（b2-street-proxy）· 依据：`docs/plans/B2-collision-contract.md` §8.1–8.2、§7.3、§9；schema `world-src/schema/collider-proxy-v1.schema.json`
> 产物目录：`public/data/collision-candidate/`（新目录，只新增文件）

## 0. 结论（TL;DR）

- 新增 3 份 ColliderProxy v1 候选文档：`street-a/b/c.collider-proxy.json`；**460 proxies = 457 box + 3 ground ramp**，**4 portals**，合计 **212,887 B**。
- 现有 `scripts/validate-collider-proxy.mjs` **doc + qa 模式 PASS**：3/3 docs，0 error，0 warning（`--qa` 静态阈值全过）。
- 补充断言全过：457/457 box 字段逐位保真 + `sourceRef.pointer` 逐条回源同 id；AABB 复算 max |Δ| = **0.001385 m**（阈值 0.002）；两处接缝 `max |Δy| = 0`；portal 与 `portals-street.json` 审计 4/4 一致。
- **已知 blocker（Q-04）**：street-c 的 ground ramp 只能到 `s=1896.6`（`lane.points` 末行），route `sMax=1897.5` → 尾 **0.9 m** 无覆盖。**没有外推**（§7.5-4）；需要 B1/源 owner 修源后重新生成。
- **契约文字冲突**：§7.3 文字表/§11.1 注写 "street-b 3 个（含 tianjie）、street-c 1 个（hongmen）"，与其规范公式 `cell.s[0] < sRange[1] && cell.s[1] > sRange[0]` 及 validator Q-03 实现（street-b 2：yitianmen + kongzi；street-c 2：tianjie + hongmen）矛盾。**本候选按公式**（§4.2）。
- **未改** `public/data/world.v2.json` / build / runtime：street collision layer 仍为 `street-obbs-v1`，候选未写进 manifest。Havok 的 Q-05/Q-06/Q-08/Q-09 未跑，仅做了解析预检（§6，明确不当作签收）。

## 1. 产物与验证快照

### 1.1 三份文档

| cell | bytes | sha256(16) | sha256(full) | proxies | box | ramp | portals |
|---|---:|---|---|---:|---:|---:|---:|
| `street-a.collider-proxy.json` | 78625 | `6e7d97ed25a4882e` | `6e7d97ed25a4882e0d479e75add1a6b85c57e2ee343897cd3bfd3bde1ca63831` | 175 | 174 | 1 | 0 |
| `street-b.collider-proxy.json` | 103961 | `7d4de8777193c572` | `7d4de8777193c572f6b10518370265469a4bde8e86a0f343c045a6322564b5bf` | 228 | 227 | 1 | 2 |
| `street-c.collider-proxy.json` | 30301 | `014999603f1b34b5` | `014999603f1b34b5eea76686d62b83bc6ed861cb0ee1256537b18246ee311d99` | 57 | 56 | 1 | 2 |

> 每份文档的 `sha256(16)` 即未来接入时 `layers.collision.records[0].sha256` 的取值（前 16 位小写 hex）；`bytes` 为实际字节数（2-space 自定义排版 + 末尾换行）。

辅助文件（均在 `public/data/collision-candidate/`）：
- `street-candidate-build.mjs`：确定性生成器（只读源 → 写 3 份文档 + `reports/street-candidate-build.json`）；
- `street-candidate-verify.mjs`：doc 模式 validator 之外的补充静态断言 → `reports/street-candidate-checks.json`；
- `reports/street-candidate-validator.json`：`validate-collider-proxy.mjs --qa` 原始报告；
- `reports/street-candidate-checks.json`：补充断言 + blockers/warnings；
- `reports/street-candidate-build.json`：输入/输出 sha 快照 + ramp 构建信息（无时间戳）；
- `README.md`：如何复跑。

### 1.2 快照（`reports/street-candidate-checks.json` → `snapshot`）

- `world.v2.json` 验证时：`contentHash = 961077c45f73e071`，`generatedAt = 2026-12-19T08:56:21.469Z`，188231 B，file sha256(16) `2b6f99eceb6d05ab`。
- 验证命令执行于 2026-12-19T08:57:08.786Z（validator report）与 2026-12-19T08:57:09.325Z（checks report）之间。
- **并发注意**：B1（task-9）此时正在并行重建 `world.v2.json`（主要改 full route / decisions），`world.contentHash` 在本次工作期间多次变化（136059… → d1a856… → d9bd7f… → 961077…）。上列是最后一次验证时的快照。street 相关输入（cell `.s`、`street.normalized.json`、`street-layout.json`、`street-colliders.json`、per-cell colliders）**未变**；三份文档的 sha 始终稳定，validator 结果可复现。若 world 随后再变，以 `reports/street-candidate-checks.json` 的 snapshot 为准并重跑 §8 命令即可。

输入快照（sha256 前 16 位）:

| 输入 | bytes | sha256(16) |
|---|---:|---|
| `public/data/generated/street.normalized.json` | 269546 | `6eb58d20fd9e5733` |
| `public/data/street/street-layout.json` | 75459 | `eb07dd70116a54e1` |
| `public/data/street/street-colliders.json` | 210165 | `285362d1d057f7a8` |
| `public/data/street/cells/street-a.colliders.json` | 149186 | `262ca01974d199ff` |
| `public/data/street/cells/street-b.colliders.json` | 176665 | `21f1c24bf496249d` |
| `public/data/street/cells/street-c.colliders.json` | 88575 | `986a9e3e9c4263c6` |
| `world-src/route-audit/portals-street.json` | 996 | `a23cbe4855408a7b` |
| `world-src/route-audit/low-clearance-blocks.json` | 1884 | `7f827bfb8e57d1b7` |

注：`street-colliders` / `street-layout` 的 world.v2.sources[].sha256 与上表一致（285362d1d057f7a8 / eb07dd70116a54e1）。`world-src/route-audit/low-clearance-blocks.json` 也记在 report snapshot 里（sha16 `7f827bfb8e57d1b7`）。

## 2. 映射 §8.1：457 个 street OBB → `box`

### 2.1 规则（按契约逐条）

- 输入：`public/data/street/cells/<cell>.colliders.json#/colliders[]`（street-a 174 / street-b 227 / street-c 56，合计 457，与 manifest `layers.collision.bodies` 相等）。
- 新 `id = <cellId>:box:<old id>`（如 `street-a:box:step-L-00-step-lo`）；`kind` 原样（step / bay / post / stall / bollard）；`semantic: "solid"`，`layer: 2`，`mask: 3840`（blocking 类全部如此，step 也是阻挡盒，**不**当 ground）。
- `shape = {type:"box", center, halfExtents, yawRad}`：**逐位原样**拷贝，不重算、不四舍五入；`aabb` 只用于迁移断言后丢弃。
- `sourceRef = {sourceId:"street-colliders", confidence:"designed", license:"MIT-project-original", pointer:"/colliders/<raw index>"}`：raw index 指 **raw `street-colliders.json` 的 `colliders[]` 下标**（按旧 id 查，不用 per-cell 下标）。例：`street-a:box:step-L-00-step-lo` → `/colliders/0`；`street-b:box:post-L-40-awning-R` → `/colliders/184`；`street-b:box:bollard-yitianmen-fang-near-R` → `/colliders/446`。
- 可选的 `groupId = bayId` 已保留（457/457 有 bayId，合法 id pattern）；`side/suffix/type/storeys` 丢弃。
- 排序：ground ramp 在最前，其余 box 按 `id` 的 code-unit 字典序（§8.6 建议的确定性排序；因此不是旧文件顺序）。全 doc `id` 唯一。

### 2.2 数量与分布

| cell | colliders = box proxies | step | bay | post | stall | bollard |
|---|---:|---:|---:|---:|---:|---:|
| street-a | 174 | 76 | 38 | 43 | 17 | 0 |
| street-b | 227 | 100 | 50 | 41 | 28 | 8 |
| street-c | 56 | 32 | 16 | 2 | 2 | 4 |
| **合计** | **457** | **208** | **104** | **86** | **47** | **12** |

`semantic` 汇总：`ground=3, solid=457, rail=0, door=0, water=0, trigger=0`；`trimesh=0`。全部 457 个旧 id 恰好覆盖一次（raw ids 457 unique）。

### 2.3 迁移断言（verifier 实测）

- **AABB 复算**（§4.3 的 `ex = |cosθ|·hx + |sinθ|·hz`，`ez = |sinθ|·hx + |cosθ|·hz`）：457/457 样本，**max |Δ| = 0.001384552 m**（`step-L-00-step-lo`，阈值 0.002），**按 box 取最坏坐标差的 mean = 0.000639620 m**，>0.002 的失败 **0**。
- **pointer 逐条回源**：457 个 pointer 全部唯一（`pointerSeen=457`）、全部命中 raw `street-colliders.colliders[idx]` 且 `id` 与旧记录相同；`sourceId/confidence/license` 完全符合账本；mismatch **0**。
- **字段保真**：`kind`、`center`、`halfExtents`、`yawRad`、`groupId=bayId` 逐条 `===` 相等；`semantic/layer/mask` 规范；mismatch **0**。

## 3. 映射 §8.2：每 cell 一条 street ground `ramp`

### 3.1 构造规则

- 输入：`public/data/generated/street.normalized.json` 的 `lane.points`（245 行；`lane.repaired=true`；末行 `s=1896.6`）。**不是 raw lane**（发卡弯候选在 normalized 里）。
- 常量：`lats = [-2.7, 0, 2.7]`（`lane.halfWidthM=2.7`），`dys = [0, 0.035, 0]`（crown）；`overlapM = 1.2`（= `route.streaming.groundOverlapM`）。
- 每 cell：`sLo = max(route.sMin, cell.s[0] − 1.2)`，`sHi = min(route.sMax, cell.s[1] + 1.2)`；`rows` = `[sLo, sHi]` 内全部 guide 点 + 在 sLo/sHi 处线性插值补的端点测站。**端点必须补**（原 buildStreetGround 只 filter 会短最多 1 m）。
- 端点插值：对 6 列（s,x,y,z,tx,tz）按相邻两行线性插值；**插值后的 (tx,tz) 再归一化**（loader 也会归一化；validator 要求 `|hypot(tx,tz)−1|≤0.01`，见 §3.3 的 1731.8 反例）。s 值按 `round9`，xyz 亦按 `round9`，实数坐标 9 位小数。
- `id: <cellId>:ramp:street-ground`，`kind: "street-ground"`，`semantic:"ground"`, `layer:1`, `mask:3840`；`sourceRef`: `street-colliders` / `pointer:"/lane/points"` / `designed` / `MIT-project-original`；`decisionIds`: 仅当 ground 区间与 `hairpin-chord-candidate` 的 fromS–toS（1874.6–1896.6）相交 → street-c 为 `["hairpin-chord-candidate"]`，a/b 省略。
- `pointer:"/lane/points"` 按契约 §6.3 的映射指向 raw `street-colliders.lane.points`（修复前形状，245 行）；实际 rows 来自 normalized 的修复后 lane。`decisionIds` 明确标注了 street-c 的候选修复。

### 3.2 每 cell 结果

| cell | sLo | sHi（应覆盖） | ramp rows | raw guide + 插入 | 实际覆盖到 | decisionIds | Δs 范围 | max slope | maxAbsDyM | max tangent dev |
|---|---:|---:|---:|---|---:|---|---:|---:|---:|---:|
| street-a | 1652.6 | 1734.2 | 83 | 82 + 1 (1734.2) | 1734.2 | — | 0.60–1.00 | 3.03° | 0.0530 | 4.16e-5 |
| street-b | 1731.8 | 1847.35 | 117 | 115 + 2 (1731.8, 1847.35) | 1847.35 | — | 0.75–1.00 | 3.03° | 0.0530 | 4.75e-5 |
| street-c | 1844.95 | 1897.5 | 53 | 52 + 1 (1844.95) | 1896.6 | `hairpin-chord-candidate` | 0.65–1.00 | 8.10° | 0.1424 | 4.60e-5 |

所有 `lats=[-2.7,0,2.7]`、`dys=[0,0.035,0]`；全部 `Δs ∈ (0,5]`、无 riser 行（`Δs<0.05 且 |Δy|>0.05`）、`|Δy|≤0.30`、slope≤50°、`|hypot(tx,tz)−1|≤0.01`，validator `--qa` 的 Q-07e/f 静态阈值全过。

### 3.3 端点插值站（`interpolatedStations`，verifier 独立复算一致）

| cell | s | x | y | z | tx | tz | 线性插值 tangent 归一化前 hypot |
|---|---:|---:|---:|---:|---:|---:|---:|
| street-a | 1734.2 | -201.7704 | 233.135 | -1650.361 | -0.425806668 | -0.90481417 | 0.99998434 |
| street-b | 1731.8 | -200.9128 | 233.0238 | -1648.1592 | -0.106054823 | -0.994360284 | 0.986282352 |
| street-b | 1847.35 | -237.94125 | 238.3615 | -1751.557 | -0.326588472 | -0.945166636 | 1.000035299 |
| street-c | 1844.95 | -237.1581 | 238.24215 | -1749.2904 | -0.326588472 | -0.945166636 | 1.000035299 |

关键点：`1731.8` 处是两段不同切线（`-0.0243,-0.9997` 与 `-0.4258,-0.9048`）的线性混合，归一化前 hypot=**0.986282**（<0.99，若不归一化 validator 会报 `ramp_tangent_not_unit`）；归一化后 `(-0.106054823, -0.994360284)`。其余插入站为同切线插值，hypot≈1。

### 3.4 尾部缺口（blocker，详 §5.4）

- street-c 的 `sHi = min(1897.5, 1897.5) = 1897.5`，但 `lane.points` 末行只到 **1896.6**；`sHi` 在 guide 域外，无相邻点可插值。
- 按 §7.5-4「不得外推」：candidate 的 rows 止于 1896.6（52 个 raw 点 + 插入的 1844.95 起点），**不补** 1897.5 端点。`notes` 已写明；`checks` 报告把它列为 **Q-04 blocker**（详见 §5.4）。
- street-a / street-b 的两端都在 guide 域内，端点均补齐，无缺口。

## 4. §7.3：4 个 street portal 的字段映射与归属

### 4.1 字段映射（street-layout.json#/portals）

| 新字段 | ← 源字段 | 备注 |
|---|---|---|
| `id` / `name` | `portals[i].id` / `.name` | 原样 |
| `s` | `portals[i].s` | 原样（= sCenter） |
| `sRange` | `portals[i].clearanceS` | 原样 [s0,s1] |
| `clearWidthM` | `portals[i].portalWidthM` | **不是** `openings[].clearWidthM`（那个 = clearLengthM，纵向） |
| `clearHeightM` | `portals[i].portalHeightM` | |
| `center` | `portals[i].centerlineWorld` | 地面高度中心线点 |
| `yawRad` | `street-colliders.openings[id].yawRad` | 按 id 匹配（4 个 openings 各 1） |
| `passable` | `portals[i].open === true` | 4 个均 true |
| `sourceRef` | `street-layout` / `/portals/{i}` / designed / MIT-project-original | i：yitianmen=0, kongzi=1, tianjie=2, hongmen=3，与源数组一致 |

`notes` 仅 hongmen-arch 有（源不一致，见 §4.4）。未复制 `clearHalfM` / `clearanceM` / `depthM` / 源 `openings[].clearWidthM` 等语义不同的字段。

### 4.2 归属：按契约的规范公式（**与 §7.3 文字表冲突，已裁决按公式**）

规范公式（§7.3 同段，也是 `validate-collider-proxy.mjs` Q-03 的实现）：`cell.s[0] < sRange[1] && cell.s[1] > sRange[0]`。当前 cell：`street-a [1652.6,1733]`、`street-b [1733,1846.15]`、`street-c [1846.15,1897.5]`。

| portal | s | sRange | clearWidthM | clearHeightM | 命中 cell | source pointer |
|---|---:|---|---:|---:|---|---|
| yitianmen-fang | 1827 | [1825.075, 1828.925] | 2.65 | 2.8 | **street-b** | `/portals/0` |
| kongzi-denglinchu-fang | 1844 | [1841.85, 1846.15] | 3.1 | 3.1 | **street-b** | `/portals/1` |
| tianjie-fang | 1861 | [1859.15, 1862.85] | 2.5 | 2.8 | **street-c** | `/portals/2` |
| hongmen-arch | 1898 | [1892.5, 1897.5] | 2.95 | 2.6 | **street-c** | `/portals/3` |

→ 文档内 `portals`：**street-a 0；street-b 2（yitianmen-fang、kongzi-denglinchu-fang）；street-c 2（tianjie-fang、hongmen-arch）**；全程 4 个 portal 各出现恰好 1 次，无跨 cell 重复。

> **W-01 契约文字冲突（需 owner 修文档）**：B2 契约 §7.3 的表格 "归属 cell" 与正文写 **street-b 3 个（yitianmen、kongzi、tianjie）/ street-c 1 个（hongmen）**，§11.1 的注也重复了 "street-b 真实完整文档里应有 3 个（yitianmen、kongzi、tianjie）"。这与同一段的**规范公式**矛盾（也不符合当前 `cell.s`）：`tianjie-fang` 的 sRange [1859.15,1862.85] 完全落在 street-c [1846.15,1897.5]，street-b 在 1846.15 已结束。若按文字表把 tianjie 放 street-b，validator Q-03 会报 `portal_in_non_intersecting_cell` 和（street-c）`portal_missing_in_intersecting_cell`。**本候选按规范公式 + validator**；建议把 §7.3 表 "tianjie-fang 的归属 cell" 改为 street-c、总述改为 street-b 2 / street-c 2，并删 §11.1 的 3 个注。

### 4.3 字段/来源/审计一致性（verifier 逐项）

- 4 个 portal 全部字段与源一致：name、s、sRange、clearWidthM=portalWidthM、clearHeightM=portalHeightM、center=centerlineWorld、yawRad=openings yawRad、passable、sourceRef.pointer=`/portals/{i}` 且指向同 id。**12 项 × 4 portal 全 true**。
- 与 `world-src/route-audit/portals-street.json` 的 4/4 对齐：id、s、clearanceS、widthM、heightM 全部 |Δ|≤0.01（实际相等）。审计 count=4 == 文档 count=4。
- `passable:true` 硬阈值：W≥1.5 且 H≥2.0 → 4/4 通过；`--qa` 0 error。

### 4.4 hongmen-arch 的源不一致（W-02，按 §7.5-1 只记录不改）

- 源 `s=1898` > `route.sMax=1897.5`，且不在自身 `sRange [1892.5,1897.5]` 内（`sInSRange=false`；`sInWindow` 在 ±1 m 内 → validator 的 `qa_portal_s_out_of_window` 不触发）。
- `center` xz 距最后一个 guide 点（1896.6）**0.4329 m** > 0.25 m 软阈值（WARN）；y 差 0.204 m ≤0.25（按 s=1896.6、λ=0、含 crown 的 ground y=242.859）。
- 已在 `portal.notes` 写明，source 不改；Q-06 的净空按 `sRange` 测。`portals-street.json` 的审计值无 center/yaw，故审计比对只比 s/sRange/width/height。

## 5. 验证结果

### 5.1 现有 validator：doc + qa 模式（正式门）

命令（cwd = `openworld/`）：

```bash
node scripts/validate-collider-proxy.mjs \
  --docs-dir public/data/collision-candidate \
  --world public/data/world.v2.json --qa \
  --report public/data/collision-candidate/reports/street-candidate-validator.json
```

输出：

```text
OK   public/data/collision-candidate/street-a.collider-proxy.json [cell street-a] proxies=175 portals=0 bytes=78625 errors=0 warnings=0
OK   public/data/collision-candidate/street-b.collider-proxy.json [cell street-b] proxies=228 portals=2 bytes=103961 errors=0 warnings=0
OK   public/data/collision-candidate/street-c.collider-proxy.json [cell street-c] proxies=57 portals=2 bytes=30301 errors=0 warnings=0
PASS: 3 document(s), 3 valid; 460 proxies, 4 portals, 212887 bytes; 0 error(s), 0 warning(s) [--qa]
```

`--world` 在 doc 模式下只提供 **source/decision ledger 上下文 + pointer 解析**；它不会跑 world binding/record hash/route portal 一致性（那要等接入 world.v2 后的 world 模式）。为此 `street-candidate-verify.mjs` 另做了 binding 与归属断言（§5.3）。`reports/street-candidate-validator.json`：`mode=docs, qa=true, ok=true, errors=0, warnings=0`，validator `generatedAt=2026-12-19T08:57:08.786Z`。

### 5.2 对 §9 QA 的状态（本次能跑/不能跑）

| QA | 状态 | 依据 |
|---|---|---|
| Q-01 JSON Schema | **PASS** | validator doc+qa 3/3 ok，0 error（schema-equivalent 结构校验 + 跨字段/几何） |
| Q-02 binding | **通过（doc 侧）** | cellId/routeId/s/units/overlapM 全部 == manifest（verifier）；record/bytes/sha 未写入，不适用；contentHash 不动 |
| Q-03 引用/来源/归属 | **PASS** | validator `--world` 0 error；sourceRef 464/464 设计 confidence、pointer 可解析；decisionIds=1 条可解析；verifier 另验 portal 归属公式 = 实际 |
| Q-04 覆盖与接缝 | **FAIL（已知 blocker）** | 接缝 PASS（max Δy=0）；端点 sMin PASS；**sMax 无覆盖（0/7 列）**：1896.6–1897.5 缺口 0.9 m → 21/6860 列样本缺；见 §5.4 |
| Q-05 净空 | **未跑正式**（仅解析预检 0 命中） | 未用 Havok raycast；B1 topmost 的 street 低净空块仍在（W-03） |
| Q-06 门洞 | **部分**：硬阈值/字段/审计 PASS；实测未跑 | 解析预检：3/4 全过；hongmen 的 9 个 s 样本无地面（Q-04 引起）→ 未完整；见 §6 |
| Q-07 台阶/坡度 | street 适用部分 **PASS** | `--qa` 的 Q-07e/f 静态阈值全过：max slope 8.10°≤50°，Δs≥0.60；stairs 部分不属于 street |
| Q-08 过滤/阻挡 | **未跑** | 需 Havok 场景 |
| Q-09 固定 tick 走测 | **未跑** | 需 Havok 场景 |
| Q-10 非视觉网格/预算/确定性 | **PASS** | trimesh=0；无 url/glb/gltf（validator）；212,887 B = 旧 414,426 的 0.514×（≤1.5×）；单 cell max 103,961 B≤250 KB；builder 重复运行 sha 不变 |

### 5.3 补充静态验证（`street-candidate-verify.mjs`，摘要）

- `internalFailures = []`（verifier 自检全过）；`validatorOk=true`；`q04Pass=false`（已知 blocker，不算内部失败）。
- **binding**：3 cells 的 cellId/routeId/s/units/overlapM 全等；manifest 的 street 三层仍 `street-obbs-v1`，`candidateNotReferencedByWorld=true`（世界文件无 `collision-candidate` 字样）。
- **budget**：旧 street collision 合计 414,426 B；候选 212,887 B（**0.514×**，≤621,639 上限）；单 cell：a 78,625 / b 103,961 / c 30,301 B，全部 ≤250 KB。
- **provenance**：sourceRef 共 **464**（460 proxies + 4 portals）→ `designed=464, measured=0, estimated=0`；`street-colliders` 460，`street-layout` 4；`decisionIds` 引用：`hairpin-chord-candidate`×1；unresolved=0。全部为 designed，没有 measured 声称。
- **ids**：460 proxy id 全局唯一，4 portal id 唯一；每 doc 内 id 唯一。
- **AABB / pointer / 保真**：见 §2.3（457/457，0 失败）。
- **portal**：归属 `matches=true`；字段/审计 4/4 true；硬阈值通过；soft：仅 hongmen 有 warn（§4.4）。
- **Q-04 采样**（用 §9.0 的 groundY 数学，步长 0.25 m，7 列 λ）：
  - route：980 个 s ×7 = 6860 列样本；覆盖 6839；**缺 21**（3 个 s：1896.85、1897.1、1897.35；后续到 sMax 全缺）；覆盖处多 ramp 高度差 max 2.84e-14（<0.01）；
  - cell overlap 自覆盖：a 2289/2289；b 3241/3241；**c 1477 列样本里缺 28**（s=1896.7…1897.45；4 个 s×7）；
  - 接缝 1733 / 1846.15：各 35 样本，未定义 0，**max |Δy| = 0**（两处 PASS）；
  - 端点：sMin 7/7 PASS；**sMax 0/7**（Q-04 blocker）。
- **确定性**：`reports/street-candidate-build.json` 的 3 个 sha 与当前文档一致（`rebuildStable=true`）；builder 无时间戳/随机 id/数组下标 id；重跑 byte-identical。三份 sha 一直未因 B1 的 world 重建而变。

### 5.4 已知 blocker（`reports/street-candidate-checks.json` → `blockers`）

| id | code | 说明 |
|---|---|---|
| Q-04 | `q04_street_tail_gap` | street-c ground 止于 s=1896.6；route.sMax=1897.5 → 0.9 m 无覆盖。route 列样本缺 21（6860 中），cell overlap 缺 28，sMax 端点 0/7 列。根因是 `lane.points` 末行 1896.6 vs `lane.toS=1897.5`（契约 §7.5-4 的已知缺口，不是候选引入）。 |
| Q-06 | `q06_portal_gauge_incomplete_hongmen_tail` | hongmen-arch 的 sRange [1892.5,1897.5] 在 s>1896.6 没有 ground，声明包络无法完整测量；**被 Q-04 阻塞**（覆盖段解析预检 0 失败）。 |

**处置**：按 §7.5-4 / §8.2，不可以在候选里外推 guide 尾，也不改阈值/声明。B1/源 owner 需二选一：① 把 normalized `lane.points` 补到 1897.5（源级补点，同时 `lane.toS`、重算 source hash）；② 或把 route `sMax`/`cell.s` 改为 1896.6 并同步（重算 contentHash）。之后重跑 `street-candidate-build.mjs` → validator → verify。未修前 candidate 不能进 B2 签收（S4 fail）。

### 5.5 警告 / findings（`warnings`）

- **W-01** — §7.3/§11.1 portal 归属文字与公式冲突；按公式（见 §4.2）。建议修契约文字。
- **W-02** — hongmen-arch 源不一致（s=1898 > sMax；s 在 sRange 外；center xz 0.433 m >0.25 软限）；notes 已写（见 §4.4）。
- **W-03** — B1 的 `world-src/route-audit/low-clearance-blocks.json` **仍有 2 个 street 视觉 topmost 低净空块**：s 1872–1879（minExcess 0.53 m，8 行）与 1891–1899（0.50 m，9 行）。解析 box 净空预检 0 命中，说明它们不是 box proxy 造成（属 B1 visual topmost 待裁）；Q-05 签收仍受它影响（§9.3 前置）。
- **W-04** — candidate 按设计未接入：world.v2/build/runtime 未改，street collision layer 仍是 `street-obbs-v1`；接入需 bake 另做（§8）。

## 6. 解析预检（**不是** Q-05/Q-06 正式 QA；仅 box-only 辅助证据）

> 方法：竖直射线从 `y0+0.02` 到 `y0+H`，对 457 个 box OBB 做解析求交（box 局部坐标 slab + y 区间），同一 `y0=groundY(s,λ)` 的 groundY 用 §9.0 公式。**不含 Havok；不含 ramp 自身求交**；因此只作提示，不写「Q-05/Q-06 通过」。代码在 `street-candidate-verify.mjs`。

- **Q-05 预检**：6839 个有地面的 (s,λ) 样本（0.25 m × 7 列），命中（clearance<1.98）**0**，`minHeadroomM = ∞`（`null`）。21 个无地面样本无法评估（即 §5.4 Q-04 缺口）。B1 topmost 的 street 低净空块仍未裁（W-03）。
- **Q-06 预检**（`H = declared`；`env` = `[a,b]×[-(W/2-0.02), W/2-0.02]` 网格，`λ` ≤0.05 步；`usable` = `±(W/2+0.5)` 内 clearance(2.0)≥1.98 的含 0 连续段 span）：

| portal | env 列样本 | env fail | 最低净高 | minUsableWidthM（span） | 要求 ≥ W−0.05 | ground 缺失 s | 结论 |
|---|---:|---:|---|---:|---:|---:|---|
| yitianmen-fang | 2200 | 0 | ∞（≥H） | 3.65 | 2.60 | 0 | 覆盖段 PASS |
| kongzi-denglinchu-fang | 2835 | 0 | ∞（≥H） | 4.1 | 3.05 | 0 | 覆盖段 PASS |
| tianjie-fang | 1938 | 0 | ∞（≥H） | 3.5 | 2.45 | 0 | 覆盖段 PASS |
| hongmen-arch | 2562 | 0 | ∞（≥H） | 3.95 | 2.90 | 9 | 覆盖段 PASS；缺地面 → 未完整 |

说明：minUsableWidthM 是在 `±(W/2+0.5)` 扫描窗内的连续可用段 span（所以可能大于声明 W；它只证明「没有比扫描窗更窄」）；最低净高 ∞ 表示 H 探针内无命中（满足 ≥ H）。hongmen 在已覆盖段 0 失败、minUW 3.95 ≥ 2.90，但有 9 个 s 样本（s>1896.6）无地面 → Q-06 不能算全过，被 Q-04 阻塞。

## 7. 未做 / 未宣称

- 未改 `public/data/world.v2.json`、`scripts/build-world.mjs`、`src/**`、任何 runtime/build 文件；没有 `git` 操作；只新增本目录 + 本文档。
- 未接入 manifest；不是 B2 签收（S4 Q-04 fail）。`b2SignoffReady=false`。
- 未跑 Havok Q-05/Q-06 实测、Q-08 mask/阻挡、Q-09 固定 tick 走测；未做 Q-07 的 stairs（不属 street）。
- 未修 B1 topmost 的 street 低净空块（W-03），也未修 hongmen 源不一致（W-02）。
- 不宣称「street 可走」「B2 通过」；本文数字仅对上述快照与 `reports/street-candidate-checks.json` 有效。

## 8. 复跑 / 接入提示

```bash
# cwd = openworld/
node public/data/collision-candidate/street-candidate-build.mjs
node scripts/validate-collider-proxy.mjs --docs-dir public/data/collision-candidate --world public/data/world.v2.json --qa --report public/data/collision-candidate/reports/street-candidate-validator.json
node public/data/collision-candidate/street-candidate-verify.mjs
```

接入（后续 bake，不是本任务）：把三份文档放到 `public/data/collision/<cell>.collider-proxy.json`（或保留 candidate 路径），把每 cell 的 `layers.collision` 换成：`format:"collider-proxy-v1"`，`bytes`=文档字节数，`records:[{schemaVersion:"collider-proxy-v1", url:"collision/.../<cell>.collider-proxy.json", bytes, sha256:<前16>}]`，`proxies` / `semanticCounts` / `portals` / `overlapM:1.2`；删旧 `bodies`/`rows`/`ground`；重算 `cell.contentHash` 与 `world.contentHash`，再跑 world 模式 validator（会执行 Q-02、Q-03 route 级 portal 归属）并修 Q-04 源缺口。逐 cell 的 `bytes/sha16` 见 §1.1；semanticCounts 见 §2.2。

后续建议：① B1/owner 修 street 尾 guide → 重建候选（应自动把 ramp 加 1897.5 端点、Q-04 转 PASS）；② 修 §7.3/§11.1 文字；③ 裁 B1 street topmost 低净空块；④ 补 Havok Q-05/Q-06/Q-08/Q-09。

