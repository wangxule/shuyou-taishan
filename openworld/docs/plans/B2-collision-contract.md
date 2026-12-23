# 阶段 B2 · ColliderProxy v1 碰撞数据契约

> 状态：**设计定稿（待实现）** · 2026-12-19
> 范围：`world.v2` 的 `layers.collision` 下一版数据契约。本文件只新增设计 + JSON Schema，不改任何代码、现有 `world.v2` 字段、`scripts/validate-world.mjs` 或 `scripts/build-world.mjs`。
> 相关：[ADR 0001](../adr/0001-world-v2-contract.md)（§7 要求 B 阶段统一为 `ColliderProxy[]`）、[开发计划](../development-plan.md) §2.3/§B2/§B6、[B1 审核底稿](B1-route-cleanup.md)、[JSON Schema](../../world-src/schema/collider-proxy-v1.schema.json)。
> 读时快照：`world.v2.json` `generatedAt=2026-12-19T07:17:59Z`，3 routes / 80 cells（street 3、stairs 11、full 66）。B1 正在并行改数据，本文凡引用具体数量处都注明「读时」；验收以 manifest 当时内容为准。

## 0. 一句话

一个 cell 的 `layers.collision` 指向一个 **`collider-proxy-v1` 文档**：`proxies: ColliderProxy[]`（6 种 shape union、6 种 semantic、显式 `layer`/`mask`、逐 proxy `sourceRef`）+ `portals: Portal[]`（净空声明）。运行时只把 `proxies[]` 实例化成 Havok 形状，**不再从 guide 或 GLB 合成任何碰撞**；`trimesh` 只允许是 bake 专门生成的碰撞几何，初版迁移应为 0 个。

## 1. 范围、依据与要解决的问题

### 1.1 依据（已读，2026-12-19 快照）

- [ADR 0001](../adr/0001-world-v2-contract.md) §7：B 阶段 collision 统一为 `ColliderProxy[]`；街段 OBB 与十八盘 ramp rows 只是临时表示，层记录必须写明 `format`。
- [开发计划](../development-plan.md) §2.3：`shape: box | cylinder | capsule | convex | ramp | trimesh`；`semantic: ground | solid | rail | door | water | trigger`；显式 collision layer/mask；台阶是「视觉台阶 + 连续坡面代理」；门柱与门洞净宽/净高同源。
- [validate-world.mjs](../../scripts/validate-world.mjs)：`layer.bytes = Σ records[].bytes`；每条 record 的 `url/bytes/sha256(16 hex)/schemaVersion` 必须命中真实文件；`cell.contentHash = sha256(JSON.stringify(cell.layers)).slice(0,16)`；`world.contentHash = sha256(JSON.stringify(routes)).slice(0,16)`。validator 目前不检查任何 format 内部语义。
- [worldContract.ts](../../src/world/worldContract.ts) 的 `WorldLayer / WorldLayerRecord / WorldCell / WorldRoute` 形状；`loadWorldDatabase()` 只校验 route/cell 连续性与 required layers 存在。
- [streetWorld.ts](../../src/game/streetWorld.ts)：`PhysicsShapeMesh` 由 guide **在运行时**生成 3 列 ground strip（`lane.halfWidthM=2.7`、`crown=[0,0.035,0]`、两端 `groundOverlapM=1.2`）；`street-obbs-v1` 的每个 OBB → `PhysicsShapeBox(center, halfExtents, yawRad)`；无 filter mask。
- [stairsWorld.ts](../../src/game/stairsWorld.ts)：`stairs-ramp-rows-v1` 的 3 列 ramp（`lats [-2.3,0,2.3]`、`dys [0,0.018,0]`）→ `PhysicsShapeMesh`；另在运行时按 guide 生成左右两条 `WALL_LEN=3.6` 的隐形 guard wall（`lateral ±2.48`、半高 `0.7`、中心 `y+0.62`、`yaw=atan2(dx,dz)`）；无 filter mask。
- [world.v2.json](../../public/data/world.v2.json) 读时：`street` 3 cells / `street-obbs-v1` / 457 OBB；`stairs` 11 cells（8251.5–8890.1）/ `stairs-ramp-rows-v1`；`full` 66 cells（0–10412.2）/ `corridor-ramp-strip-probe-v1`。
- 玩家胶囊（[playerController.ts](../../src/game/playerController.ts)）：`PLAYER_RADIUS=0.32`、`PLAYER_HEIGHT=1.72`、`EYE_HEIGHT=1.62`、`maxStepHeight=0.26`、`maxSlopeCosine=cos55°`（QA 容差）、`keepDistance=0.03`。B1 净空阈值为 **2.0 m = 1.72 + 0.28**。

### 1.2 现有碰撞的 5 个问题 → 本契约的关闭方式

| # | 现状（来自上列文件） | B2 v1 的关闭方式 |
|---|---|---|
| 1 | 三种 collision 格式、三个读取分支（street OBB、stairs ramp、full probe ramp） | 一种 `collider-proxy-v1` 文档、一个 loader（§3） |
| 2 | ground strip 与 stairs guard wall 在运行时由 guide 合成，rebake 后运行时行为可能变 | **一切碰撞都是 bake 产物**；运行时只实例化 `proxies[]`（§8） |
| 3 | 语义靠旧 `kind` 隐式表达；没有 layer/mask | `semantic` + `layer` + `mask`（§5） |
| 4 | 来源只到文件级；不知道哪个 proxy 来自哪条 source / 哪个候选决定 | 每个 proxy/portal 必填 `sourceRef`，回指 source ledger 与 decisions（§6） |
| 5 | 门洞净空散落 3 份且字段重名（源 `openings[].clearWidthM` 实为 `clearLengthM`） | `portals[]` 明确口径：`clearWidthM` 是横向净宽、`clearHeightM` 是净高（§7） |

### 1.3 设计不变量（实现不得违反）

- **N1 渲染网 ≠ 碰撞网**：碰撞文档不得含 GLB/GLTF URL，不得从视觉网格复制顶点/索引；`trimesh` 只能是 bake 专门生成的碰撞几何（§4.6），初版迁移 0 个。
- **N2 数据只读**：运行时不得写回、不得用 guide 补地面/补护栏、不得靠运行时几何修补掩盖数据缺口。
- **N3 单一定义**：同一 cell 的碰撞只此一份；门洞净空只在 `portals[]` 声明，gameplay feature 将来只引用 id（`featureId`）。
- **N4 可复现**：同一 source 两次 bake 的 collision 文档字节相同；排序、数字格式、id 必须确定。
- **N5 可验证**：每条几何/语义/净空要求都能被 §9 的 QA 读到并判定；不通过就阻断，不「带病签收」。

## 2. 坐标系、单位与 s / 横向约定

- 单位统一为米。世界系与 `world.v2.crs` 一致：**x=east, y=up, z=south**（右手系）。
- `s`：沿 route guide 的累计里程（m），只用于作者侧定位、QA 采样、流式对齐。碰撞计算只用世界坐标 `x/y/z` 与 ramp 的 `tx/tz`；**不得把顶点吸附回 guide**。
- 横向 `λ`：对任一测站切线 `(tx,tz)`（归一化）定义右向法线 `n = (−tz, 0, tx)`，`λ = (P − c)·n`。**λ>0 = 行进方向右手侧**。与 `streetWorld.ts` 的 `nx=-p[5], nz=p[4]`、`lateral=(x−px)*(−tz)+(z−pz)*tx` 完全一致。
- `yawRad`：绕 +Y 的右手旋转，`θ ∈ [−π, π]`，

```text
R_y(θ) = [  cosθ  0  sinθ ]
         [    0   1    0  ]
         [ −sinθ  0  cosθ ]
```

  即局部 +X → (cosθ, 0, −sinθ)，局部 +Z → (sinθ, 0, cosθ)，等价于 three.js `rotation.y` 与现有 `street-obbs-v1` 的 `yawRad`（**不要翻转符号**）。已用源 `aabb` 实测验证：457 个 street OBB 按此式重算 AABB，最大偏差 **0.0014 m**（源数据 3 位小数舍入），见 §8.1。
- 所有 shape 的坐标是**世界坐标绝对值**，没有 per-proxy 世界变换/缩放。`box` 用 `yawRad`；`cylinder`/`capsule` 直接给世界端点；`convex` 给世界点云；`ramp` 给世界测站。

## 3. 文档模型与 `world.v2` collision layer 的集成

### 3.1 一个 cell 一个文档

**唯一权威入口**是 `world.v2` → `routes[].cells[].layers.collision`。真实数据放在一个 JSON 文档内；建议路径 `public/data/collision/<cellId>.collider-proxy.json`（URL 记在 record 里，路径本身不是契约；同一 URL 只应被一个 cell 引用）。`world.v2` 内**不内联** proxies。

顶层字段（`additionalProperties:false`；完整约束见 schema）：

| 字段 | 必填 | 约束 / 说明 |
|---|---|---|
| `schemaVersion` | 是 | 常量 `collider-proxy-v1` |
| `cellId` | 是 | 等于所属 `cell.id` |
| `routeId` | 是 | 等于 `cell.routeId` |
| `s` | 是 | `[s0,s1]`，等于 `cell.s`，`s0<s1` |
| `units` | 是 | 常量 `m` |
| `overlapM` | 是 | 0–2.5，等于 `route.streaming.groundOverlapM`（读时全为 1.2） |
| `proxies` | 是 | `ColliderProxy[]`，≥1；文档内 `id` 唯一 |
| `portals` | 是 | `Portal[]` 净空声明，可为 `[]`（§7） |
| `generator` | 否 | 例如 `world-bake collision v1` |
| `notes` | 否 | `string[]` |

### 3.2 collision layer / record 的形状（改前 → 改后）

改前（`street-a` 当前真实读数）：

```json
"collision": {
  "format": "street-obbs-v1",
  "bytes": 149186,
  "records": [{
    "schemaVersion": "street-obbs-v1",
    "url": "street/cells/street-a.colliders.json",
    "bytes": 149186,
    "sha256": "262ca01974d199ff"
  }],
  "bodies": 174,
  "ground": {"derivedFrom": "route.guide", "halfWidthM": 2.7, "crownM": 0.035, "overlapM": 1.2}
}
```

改后（示意；数字为占位，不是字面值）：

```json
"collision": {
  "format": "collider-proxy-v1",
  "bytes": 83321,
  "records": [{
    "schemaVersion": "collider-proxy-v1",
    "url": "collision/street-a.collider-proxy.json",
    "bytes": 83321,
    "sha256": "<16 lowercase hex>"
  }],
  "proxies": 175,
  "semanticCounts": {"ground": 1, "solid": 174, "rail": 0, "door": 0, "water": 0, "trigger": 0},
  "portals": 0,
  "overlapM": 1.2
}
```

规则：

- 每个 cell **恰好 1 条 record**。`record.schemaVersion`、`layer.format` 都必须等于 `collider-proxy-v1`；`url` 相对 `public/data`；`record.bytes` 必须等于文档真实字节数；`record.sha256` 为文档 sha256 的前 16 位小写 hex（与 `validate-world.mjs` 的 `sha()` 相同截断）；`layer.bytes === record.bytes === Σ records[].bytes`。
- 层上的 `proxies` / `semanticCounts` / `portals` / `overlapM` 是**可选的汇总字段，但若写了必须与文档逐项一致**（validator 校验）。推荐都写：流式/调试能不解整个文档就得到计数。
- 旧 layer 字段 `bodies`、`rows`、`ground` 在切到 v1 后**一律删除**（否则 `ground` 与文档内 ramp 形成两个事实源）。`stats.colliderBodies` 旧语义不一致（street=OBB 数，full=1 个 mesh），建议改 `stats.colliderBodies = proxies.length` 并另记 `stats.colliderProxies`，或在 `stats` 里只保留新计数；它不属于 v1 契约。
- 文件写好后由 bake 重算 `cell.contentHash`（`sha256(JSON.stringify(cell.layers)).slice(0,16)`）与 `world.contentHash`（`sha256(JSON.stringify(routes)).slice(0,16)`）；**不得手改 manifest**。
- 现有 `scripts/validate-world.mjs` 的结构检查对新格式照样成立（records 存在、bytes/sha 对得上、JSON 可解析）；它不会检查新格式语义。B2 需新增校验器（§12），并把它接到 `npm run world:validate`。

### 3.3 Loader 契约（B3/runtime 实现者遵守）

1. 只从 `cell.layers.collision.records[0]` 取 `url`；若 `records.length !== 1`、`format`/`schemaVersion` 不是 `collider-proxy-v1` → 明确报错（`cell.failed`），**不得 fallback 到旧格式或 GLB**。
2. fetch `./data/<url>` → JSON.parse → 校验 `cellId/routeId/s` 与 manifest 的 cell 完全相等（`s` 精确到 1e-9）、`units === 'm'`、`overlapM === route.streaming.groundOverlapM`、`proxies.length >= 1`。schema 校验在构建/QA 时做；运行时至少有 top-level 这些断言。
3. 为 `proxies[]` 每个建立一个静态 Havok 形状（box→PhysicsShapeBox；cylinder/capsule/convex→对应 Havok 形状；ramp→等价三角带；trimesh→等价网格），并**设 filter mask**：`shape.filterMembershipMask = proxy.layer`、`shape.filterCollideMask = proxy.mask`（见 §5；Babylon 9.40 `PhysicsShape` 有这两个属性，Havok plugin 支持 `setShapeFilterMembershipMask/CollideMask`）。**不要**再为 guide/guard wall 建任何额外 body。
4. cell 卸载时，按该文档创建的 body/shape 全部 dispose；禁止遗留。
5. 碰撞 body 只来自本 cell 的 collision 文档；不可读取 `route.guide` 的 lane 点来造地面或护栏；不得使用 visual GLB 的 mesh 形状（`PhysicsShapeMesh` 只允许来自 `ramp`/`trimesh` 的碰撞数据展开）。
6. 未就绪的 collision cell 不允许 step 玩家（沿用现有 invariant：required layer 未到 → 不步进）。

建议在 `src/world/worldContract.ts` 的 `WorldLayer` 增加可选字段类型（`proxies?: number; semanticCounts?: Record<string, number>; portals?: number; overlapM?: number`）；可选，不阻塞契约。

## 4. ColliderProxy 记录与 shape

### 4.1 Proxy 字段

| 字段 | 必填 | 规则 |
|---|---|---|
| `id` | 是 | `^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$`；**文档内唯一**；跨 rebake 稳定。推荐 `<cellId>:<shape>:<来源 slug>`，例 `street-b:box:post-L-40-awning-R`、`stairs-00:ramp:stair-ramp`、`street-b:ramp:street-ground`。**不要用数组下标**当 id。 |
| `kind` | 否 | 小写分类标签 `^[a-z0-9][a-z0-9._-]{0,47}$`：`step / bay / post / stall / bollard / street-ground / stair-ramp / route-ground / guardrail …`。只用于查询、QA、内容分类，**不参与物理过滤**。 |
| `semantic` | 是 | `ground | solid | rail | door | water | trigger`（§5） |
| `layer` | 是 | membership bit：`ground=1, solid=2, rail=4, door=8, water=16, trigger=32`；必须与 semantic 的规范映射一致（schema 的 `if/then` 强制） |
| `mask` | 是 | contact channel bitmask：blocking 类 `3840`（`0xF00`）、sensor 类 `768`（`0x300`）；必须与 semantic 一致 |
| `shape` | 是 | §4.2–4.7 的 6 选 1 union（以 `type` 判别，`additionalProperties:false`） |
| `sourceRef` | 是 | §6 |
| `portalId` | `door` 必填 | 必须匹配本文档 `portals[].id` |
| `featureId` | 否 | gameplay feature id（只存引用，不复制定义） |
| `groupId` | 否 | 同组 proxy 的归属（例如同一门扇 / 同一 `bayId`）；v1 只存分组，状态切换留给 PhysicsWorld |
| `notes` | 否 | 自由说明；`shape.type === 'trimesh'` 时必填且 ≥8 字符（schema 强制） |

示例（真实数据，来自 `street-b` → `street-colliders`）：

```json
{
  "id": "street-b:box:post-L-40-awning-R",
  "kind": "post",
  "semantic": "solid",
  "layer": 2,
  "mask": 3840,
  "shape": {"type": "box", "center": [-233.992, 238.193, -1729.069], "halfExtents": [0.06, 1.08, 0.06], "yawRad": 1.911294},
  "sourceRef": {"sourceId": "street-colliders", "confidence": "designed", "license": "MIT-project-original", "pointer": "/colliders/184"}
}
```

### 4.2 Shape 总览

| `type` | 必填几何字段 | 用途 | 关键限制 |
|---|---|---|---|
| `box` | `center`, `halfExtents`, `yawRad` | OBB：建筑、柱、摊位、bollard、guardrail | `halfExtents` 每项 > 0；`|yawRad| ≤ π` |
| `cylinder` | `center`, `radius`, `height` | 直立圆柱：圆立柱、木桩 | 轴固定 +Y；`center` 是轴中点 |
| `capsule` | `a`, `b`, `radius` | 斜/直立圆杆、树干 | `|b−a| > 0`；总长 = `|b−a| + 2r` |
| `convex` | `points` (4–64 点) | 不规整石块、倒角体 | 世界点云；非共面；凸包体积 > 1e-4 m³ |
| `ramp` | `rows`, `lats`, `dys` | **地面/台阶坡面/桥面**：连续三角带 | §4.5：六列等长、s 严格递增、`len(lats)=len(dys)` |
| `trimesh` | `vertices`, `indices` | 前五者无法表达的**专用碰撞**几何（如拱洞内壁） | 不得复制视觉网格；需 `notes`；单 proxy ≤2048 tris、单 cell ≤4096 tris；初版迁移 0 个 |

### 4.3 box

```json
{"type": "box", "center": [cx, cy, cz], "halfExtents": [hx, hy, hz], "yawRad": 0.0}
```

- 世界坐标中心 `center`；全尺寸 = `2·halfExtents`（`hx,hy,hz > 0`）。
- 局部轴→世界（`θ = yawRad`）：`+X → (cosθ, 0, −sinθ)`；`+Y → (0,1,0)`；`+Z → (sinθ, 0, cosθ)`。等价于 `R_y(θ)`（§2）。
- 复算 AABB：`ex = |cosθ|·hx + |sinθ|·hz`，`ez = |sinθ|·hx + |cosθ|·hz`；`min=(cx−ex, cy−hy, cz−ez)`，`max=(cx+ex, cy+hy, cz+ez)`。迁移 Street 时必须用它对照源 `aabb`，误差 ≤0.002 m 才通过（实际最大 0.0014 m）。
- `yawRad` 应在 `[−π, π]`，超出先归一化；禁止把 `yawRad` 当 degrees。

### 4.4 cylinder / capsule / convex

```json
{"type": "cylinder", "center": [cx, yMid, cz], "radius": 0.15, "height": 2.0}
{"type": "capsule", "a": [x1,y1,z1], "b": [x2,y2,z2], "radius": 0.12}
{"type": "convex", "points": [[x,y,z], [x,y,z], [x,y,z], [x,y,z]]}
```

- `cylinder`：v1 轴固定 +Y；`center` 为轴中点，轴向范围 `center.y ± height/2`；`radius > 0`、`height > 0`。
- `capsule`：`a`、`b` 为两端半球球心；`radius > 0`；`|b−a| > 0`（退化成球请用 convex 或 cylinder）。总高 = `|b−a| + 2·radius`。
- `convex`：`points` 是**世界坐标**点云（4–64 点，无变换）；loader 求凸包；validator 须确认非共面（体积 > 1e-4 m³）。用于 boulder、不规则倒角；不要用它替代可以精确描述的 box。

### 4.5 ramp（地面 / 台阶坡面 / 桥面）

`ramp` 是**一条沿 s 连续展开的三角带**：中心线测站（SoA 六列） + 横向列 `lats` + 每列高差 `dys`。它直接覆盖现有 `buildStreetGround` / `buildStairsGround` 的数学，是 B2 的地面主体。

```json
{
  "type": "ramp",
  "rows": {"s": [1825.6, 1826.6], "x": [-230.035, -230.37], "y": [237.247, 237.3],
            "z": [-1731.315, -1732.26], "tx": [-0.334, -0.373], "tz": [-0.943, -0.928]},
  "lats": [-2.7, 0, 2.7],
  "dys": [0, 0.035, 0]
}
```

展开公式（`n = rows.s.length`，`m = lats.length = dys.length`；**validator 必须逐项校验下列前置条件**）：

```text
1) 对所有 i： (tx_i, tz_i) := (tx_i, tz_i) / hypot(tx_i, tz_i)     # loader 必须归一化
2) nx_i := −tz_i ;  nz_i := tx_i                                    # 右向法线（§2）
3) P(i,j) := ( x_i + nx_i·lats[j],  y_i + dys[j],  z_i + nz_i·lats[j] )
4) 对 i∈[0,n−2]、j∈[0,m−2]：（a=P(i,j), b=P(i,j+1), c=P(i+1,j), d=P(i+1,j+1)）
   三角形 (a, b, c) 与 (b, d, c)                               # lats 升序时法线朝上
```

前置条件（schema + validator）：

- `rows` 六列长度相等 `n`，`2 ≤ n ≤ 1024`；`s` **严格递增**；相邻 `Δs ∈ (0, 5]`（读时 full 最大 2.0，street 1.0，stairs 0.32–0.56）。
- `lats`、`dys` 等长，`2 ≤ m ≤ 16`；`lats` **严格递增**；`|lats| ≤ 30`、`|dys| ≤ 5`。推荐地面带包含负/正两侧并跨过 0（如 `[-2.7,0,2.7]`、`[-2.3,0,2.3]`）。
- `hypot(tx,tz)` 与 1 的偏差 ≤0.01（当前 raw profile 最大偏差 ≈0.0012）；loader 归一化后再算；`Δs=0` 的竖直 riser 行**不得**出现在 collision ramp（见 Q-07）。
- `s` 只用于 QA/定位；几何只由 x/y/z/tx/tz 与 lats/dys 决定，**不要用 guide 重新插值**。
- 一个 cell 的地面可以由 1 条或多条 ramp 组成（例如桥面单列）；但必须满足 Q-04 的覆盖/接缝。典型：street 每 cell 1 条 `[-2.7,0,2.7]/[0,0.035,0]`，stairs 每 cell 1 条 `[-2.3,0,2.3]/[0,0.018,0]`，full 每 cell 1 条 `[-2.3,0,2.3]/[0,0.035,0]`。
- 桥面：`semantic:ground` + `kind:bridge-deck` 的 ramp；桥侧栏杆用 `rail`（box）；桥台/挡墙用 `solid`。**没有单独的 bridge shape**。

### 4.6 trimesh（仅限专用碰撞几何）

```json
{"type": "trimesh", "vertices": [[x,y,z], ...], "indices": [[i0,i1,i2], ...]}
```

`trimesh` 是**仅供碰撞的独立几何**，不是「把视觉网格拿来当碰撞」的入口：

- `vertices`/`indices` 为世界坐标；三角形索引 `0 ≤ i < vertices.length`；至少 1 个三角形；单 proxy `indices.length ≤ 2048`、`vertices.length ≤ 4096`；单 cell 所有 trimesh 的三角形总数 ≤ 4096。
- **不得**从 visual GLB 复制/引用顶点、索引或 URL；collision 文档中任何层级都不允许 `url`、`glb`、`gltf` 字段（schema `additionalProperties:false` 也挡住未知字段）。
- 只有当 `box/cylinder/capsule/convex/ramp` 确实无法表达（例：拱洞内壁、不规则岩洞）时才允许；**必须写 `notes`**（≥8 字符）说明为什么；QA 报告要列出所有 trimesh 数量与原因。
- 三角面须非退化（面积 > 1e-6 m²）；建议朝外法线一致；不得有 NaN；不得有重复三角形。
- **B2 初始迁移（street/stairs/full）应产生 0 个 trimesh**：全部由 box、ramp 覆盖。出现 >0 需在 QA 报告里逐条签注。

### 4.7 几何合法性（validator 必须实现，schema 表达不了的跨字段规则）

- 全部数值有限；数值范围按上表；`id` 唯一；`semantic/layer/mask` 符合 §5 规范（schema 已强制）。
- `box`: `halfExtents` 均 >0；`yawRad ∈ [−π,π]`；迁移期可复算 aabb 验证。
- `cylinder`: `radius>0, height>0`；`capsule`: `radius>0, |b−a|>0`；`convex`: 4–64 点、非共面、体积 >1e-4 m³。
- `ramp`: 六列等长；`s` 严格递增且 `0<Δs≤5`；`len(lats)=len(dys)` 且 2–16、`lats` 严格递增；`|hypot(tx,tz)−1|≤0.01`；`|lats|≤30`、`|dys|≤5`；无 `Δs<0.05 且 |Δy|>0.05` 的竖直台阶（riser 必须剔除）。
- `trimesh`: 索引在范围内；每三角形面积 >1e-6 m²；三角形数量预算；`notes` 必填（schema）。
- `sourceRef` 可解析（§6）；`portalId` 必须出现在同一文档的 `portals[]`（§7）；文档内 `id` 唯一。

## 5. semantic、layer / mask 与接触通道

### 5.1 semantic（玩法/查询语义）

| semantic | 定义 | 物理/QA 行为 | 典型 `kind` |
|---|---|---|---|
| `ground` | 可行走支撑面 | **支持面**；可作为 floor；也是净空障碍（上层桥面/坡面从下方看是障碍）。`player/npc/camera/probe` 都会接触 | `street-ground`, `stair-ramp`, `route-ground`, `bridge-deck` |
| `solid` | 静态占用体（不可穿） | 阻挡 `player/npc`；挡相机与 probe | `bay`, `step`, `post`, `stall`, `bollard`, `wall`, `boulder` |
| `rail` | 栏杆/护栏/挡墙（细长阻挡） | 同 solid 阻挡；单独可查询为边缘安全语义 | `guardrail`, `parapet`, `fence` |
| `door` | 门洞/门柱/门楣/门扇 | 阻挡；**必须带 `portalId`** 指向本文档 `portals[]`；v1 中为静态（没有开关状态字段） | `portal-post`, `portal-lintel`, `door-leaf` |
| `water` | 水/危险区传感器 | **非阻挡**；`water|trigger` 只在 sensor overlap 查询里出现；不参与物理胶囊碰撞 | `stream`, `hazard` |
| `trigger` | 玩法触发体积 | **非阻挡**；仅 overlap 查询；可带 `featureId` | `stamp-zone`, `area-trigger` |

说明：

- **阻挡移动** = `solid | rail | door`（`SOLID_MASK=0x000E`）；**支持** = `ground`；**sensor** = `water | trigger`（`SENSOR_MASK=0x0030`）。
- **净空检查的障碍物集合**是所有非 sensor 层，即 `ground|solid|rail|door`（`RAY_MASK=0x000F`）：从下方看，上层 `ground` 也是会撞头的；自身所站的 floor 因为射线从 `floor+0.02` 起射，不会被自己命中。
- `water`/`trigger` 不得阻挡移动；v1 允许为空（当前 B2 迁移不产生它们）。不得用 `semantic:water` 当「不可走边界」——边界要用 rail/solid。
- 「可交互」不新增 shape/semantic：交互点属于 gameplay layer；碰撞层只提供 `trigger` sensor 体积（可选）与门洞 `portalId` 引用。
- `door` 的开关动画/状态机不在 v1：v1 的 door proxy 是静态阻挡；`passable:true` 的 portal 净空包络里不允许有 door/solid/rail。若将来做可开门，必须先改 schema v2。

### 5.2 layer / mask 常量（冻结）

世界层 membership（proxy 的 `layer`）：

| semantic | `layer` | hex | 说明 |
|---|---:|---:|---|
| ground | 1 | 0x0001 | 支持面 |
| solid | 2 | 0x0002 | 静态阻挡 |
| rail | 4 | 0x0004 | 栏杆/挡墙 |
| door | 8 | 0x0008 | 门洞相关（须 `portalId`） |
| water | 16 | 0x0010 | 水/危险 sensor |
| trigger | 32 | 0x0020 | 玩法 sensor |

接触通道 membership（consumer / 查询用）：

| 通道 | 常量 | hex | 谁 |
|---|---:|---:|---|
| player | 256 | 0x0100 | 玩家胶囊（r=0.32, h=1.72） |
| npc | 512 | 0x0200 | NPC 胶囊 |
| camera | 1024 | 0x0400 | 弹簧臂/相机球投射 |
| probe | 2048 | 0x0800 | 射线/交互/净空 QA 查询 |

规范的 proxy `mask`（v1 按 semantic 固定，schema `if/then` 强制）：

| semantic | `mask`（十进制） | hex | = 通道 |
|---|---:|---:|---|
| ground / solid / rail / door | **3840** | 0xF00 | player 256 + npc 512 + camera 1024 + probe 2048 |
| water / trigger | **768** | 0x300 | player 256 + npc 512 |

`0x0040–0x00FF` 与 `0x1000` 以上保留，v1 必须为 0；不得出现其他 `layer` / `mask` 值。

### 5.3 过滤规则与 Babylon 落点

任意两个 shape A/B 碰撞的判据（与 `PhysicsShape.filterMembershipMask` / `filterCollideMask` 的文档一致）：

```text
(A.layer & B.mask) !== 0  &&  (B.layer & A.mask) !== 0
```

消费者 profile（运行时按此设，不要散落魔法数）：

| consumer | membership | 物理 `collideMask` | 说明 |
|---|---:|---:|---|
| player | 0x100 | **0x000F**（ground|solid|rail|door） | 角色胶囊；不把 sensor 当物理碰撞 |
| npc | 0x200 | 0x000F | 同 player |
| camera | 0x400 | 0x000F | 弹簧臂球投射 |
| probe | 0x800 | 0x000F | 射线/交互/净空 QA |
| sensor query | 0x100 / 0x200 | **0x0030**（water|trigger） | 用 overlap 查询或单独逻辑；不能用物理胶囊 collider |

落点：

```ts
// 冻结常量（建议放 src/world/collisionConstants.ts，勿散落）
export const LAYER = { ground: 0x0001, solid: 0x0002, rail: 0x0004, door: 0x0008, water: 0x0010, trigger: 0x0020 } as const
export const CONTACT = { player: 0x0100, npc: 0x0200, camera: 0x0400, probe: 0x0800 } as const
export const RAY_MASK = 0x000f        // ground|solid|rail|door：净空/相机/物理
export const SENSOR_MASK = 0x0030     // water|trigger：overlap 查询
export const SOLID_MASK = 0x000e      // solid|rail|door：阻挡移动
// 建 shape 后：
shape.filterMembershipMask = proxy.layer
shape.filterCollideMask = proxy.mask
// 消费者（角色/相机）：membership = CONTACT.player/camera，filterCollideMask = RAY_MASK
// 物理射线：physicsEngine.raycast(from, to, { membership: CONTACT.probe, collideWith: RAY_MASK, shouldHitTriggers: false })
```

验证例子：

- player × ground：`(0x100 & 0xF00) ≠ 0` 且 `(0x001 & 0x000F) ≠ 0` → 碰。
- player × water：`(0x100 & 0x300) ≠ 0`，但 `(0x010 & 0x000F) = 0` → 物理不碰；用 sensor query `collideWith=0x30` 才命中。
- camera × water：`(0x400 & 0x300) = 0` → 不命中。
- 任意两个静态 proxy：`ground.layer(1) & solid.mask(0xF00) = 0` → 静态互不碰撞（不需要 body 间碰撞）。
- QA 的净空射线用 `probe`：能命中 ground（包括上层 ground）与 solid/rail/door；不命中 water/trigger。

## 6. sourceRef 与来源账本（provenance）

### 6.1 字段（每个 proxy 与 portal 必填）

| 字段 | 必填 | 规则 |
|---|---|---|
| `sourceId` | 是 | 必须等于 `world.v2.sources[].id` 之一（来源账本只有这一个 registry）。 |
| `confidence` | 是 | `measured | designed | estimated`；必须等于 source 账本的同名字段（不许把 designed 写成 measured）。 |
| `license` | 是 | 必须等于 source 账本的 `license`（当前为 `MIT-project-original`）。 |
| `decisionIds` | 否 | 字符串数组（去重）；每一个 id 必须能在 `world.v2.decisions[].id` 或 `world-src/decisions/*.json` 中找到。表达「这条 proxy 经过了哪些候选/设计决定」。 |
| `pointer` | 否 | 源文档内 RFC 6901 JSON Pointer，例如 `/colliders/184`、`/lane/points`、`/arrays`、`/portals/0`。若给出，validator SHOULD 校验可解析。 |
| `note` | 否 | 短说明（≤400 字符）。 |

示例：

```json
"sourceRef": {
  "sourceId": "street-colliders",
  "confidence": "designed",
  "license": "MIT-project-original",
  "pointer": "/colliders/184"
}
```

### 6.2 规则与解析

- `world.v2.sources[]` 已经为每个 source 记了 `path / role / license / confidence / bytes / sha256`。**`sourceRef` 不重复写 hash**（避免双账本）；需要时按 `sourceId` 回查即可。`world.v2.sources[].sha256` 就是本 source 在 bake 时被固定住的版本。
- validator 必须逐 proxy 检查：`sourceId` 能解析；`confidence`、`license` 与账本 string 完全相等；`decisionIds` 能解析；若写 `pointer` 则回源验证。任何不通过 = BLOCKER。
- **不允许伪造 source**：若需要新来源（例如 stairs 的 QA guardrail），先写入 `world-src/sources.json`（再经 bake 进入 `world.v2.sources`）并登记 decision，之后才能引用。不得借用 `corridor-profile` 冒充。
- 当前 `world.v2.decisions[]` 只含 `decisions.repairs`（`hairpin-chord-candidate`、`stairs-riser-omit`）；`fullBypasses` / `fullCurves` 的 id 只存在 `world-src/decisions/data-repairs.json`。**B2 实现时**应把生效 decisions 纳入 `world.v2.decisions[]`（推荐），或让 validator 兜底扫描 `world-src/decisions/*.json`；二者至少取一，否则 `decisionIds` 解析失败。
- `confidence` 的当前口径：**全部为 `designed`**（读时账本如此）；没有任何 `measured`。凡依赖 ADR 0002 候选（发卡弯弦、riser 删行）或 B1 bypass/curve 的 proxy 都必须在 `decisionIds` 中显式列出，**不得悄悄溶入测量数据**。
- QA 报告必须输出按 confidence 的计数（预期 `measured=0, designed=N, estimated=0`）与未解析 source 的清单。

### 6.3 当前 source → proxy 的映射（B2 实现直接照做）

| 产物 | sourceId | pointer | confidence | decisionIds |
|---|---|---|---|---|
| street OBB → box | `street-colliders` | `/colliders/{i}`（`street-colliders.json` 中的下标，按旧 id 查） | designed | `[]` |
| street ground → ramp | `street-colliders` | `/lane/points` | designed | `hairpin-chord-candidate`（仅行区间与修复区间 1874.6–1896.6 相交的 cell，读时为 street-c；其余 `[]`） |
| stairs ramp | `corridor-profile` | `/arrays` | designed | `["stairs-riser-omit"]` |
| full ramp | `corridor-profile` | `/arrays` | designed | `["hairpin-chord-candidate", …该 cell 生效的 fullBypasses/fullCurves id]` |
| stairs guardrail → box（rail） | **新登记**，建议 `stairs-guardrail-design` | 新设计文件 pointer | designed | 新登记 `b2-stairs-guardrail-candidate` |
| street portals | `street-layout` | `/portals/{i}` | designed | `[]` |

说明：street ground 的来源是 raw `street-colliders.lane.points`（`street.normalized.json` 的 lane 是它的 candidate 修复版本）；pointer 写 `/lane/points` 即可（validator 若用 raw 文件解析要注意 normalized 文件是 repair 后的形状）。stairs/full 的 pointer `/arrays` 指 `corridor-profile` 的 `arrays`。

## 7. portals：门洞 / 牌坊 / 拱洞的净空声明

### 7.1 它是什么

`portals[]` 是**净空声明**（期望值），不是碰撞体：不产生 physics body，不额外阻塞。几何仍在 `proxies[]`（门柱/门楣/门扇用 `solid` 或 `door`），净空由 §9 的 Q-06 按声明测量。`passable:true` 的 portal 必须真的可穿行；`passable:false` 的跳过净空 QA。

portal 条目与 `proxies[]` 同文档、同 hash、同 `sourceRef` 规则；`semantic:door` 的 proxy 必须带 `portalId` 指向本文档的 portal。**v1 的 door 是静态的**（开关状态不在契约内）。

### 7.2 Portal 字段

| 字段 | 必填 | 约束 / 语义 |
|---|---|---|
| `id` | 是 | 稳定 portal id；**route 内唯一**（跨 cell 文档重复时须是同一对象、同 id 同值） |
| `name` | 否 | 展示名，如 `一天门坊` |
| `s` | 是 | 中心 s（源 `sCenter` / `portals[].s`）；允许与 `sRange` 有源级偏差，须在 QA 报告里列出 |
| `sRange` | 是 | `[s0,s1]`，净空测量纵向窗口（源 `clearanceS`） |
| `clearWidthM` | 是 | **横向设计净宽**；源 `portalWidthM`。**不是**源 `openings[].clearWidthM`（那个等于 `clearLengthM`） |
| `clearHeightM` | 是 | 设计净高（从地面起算）；源 `portalHeightM` |
| `center` | 是 | 门洞中心线处、**地面高度**的世界点（源 `centerlineWorld` / `worldCenter`） |
| `yawRad` | 否 | 开口平面朝向（源 `openings[].yawRad`，或由 guide 切线推） |
| `passable` | 是 | `true` = 必须可穿行（Q-06 测量）；`false` = 关闭/不可通行（跳过） |
| `featureId` | 否 | 未来 gameplay feature id（`feature` 与 portal 同源，只引用） |
| `sourceRef` | 是 | 见 §6；`street-layout` + `/portals/{i}` |
| `notes` | 否 | 说明（如已知源不一致） |

### 7.3 从 street 源数据迁移（4 个门户）

权威源：`street-layout.json#/portals`（`public/data/street/street-layout.json`；也对应 `world-src/route-audit/portals-street.json` 的审计值）。字段映射：

| 新字段 | ← 源字段 | 备注 |
|---|---|---|
| `id` / `name` | `portals[i].id` / `.name` | 原样 |
| `s` | `portals[i].s`（= `sCenter`） | 原样 |
| `sRange` | `portals[i].clearanceS` | 原样 `[s0,s1]` |
| `clearWidthM` | `portals[i].portalWidthM` | **不要用 `openings[].clearWidthM`** |
| `clearHeightM` | `portals[i].portalHeightM` | |
| `center` | `portals[i].centerlineWorld`（= openings `worldCenter`） | 地面高度中心线点 |
| `yawRad` | `street-colliders.json#/openings[j].yawRad`（或 guide 切线） | 可选 |
| `passable` | `portals[i].open === true` | |
| `sourceRef` | `street-layout`，pointer `/portals/{i}` | 下标：yitianmen=0, kongzi=1, tianjie=2, hongmen=3 |

读时 4 个门户（来自 street-layout / B1 审计）：

| id | name | s | sRange | clearWidthM | clearHeightM | center | 归属 cell |
|---|---|---:|---|---:|---:|---|---|
| `yitianmen-fang` | 一天门坊 | 1827 | [1825.075, 1828.925] | 2.65 | 2.8 | [-230.519, 237.321, -1732.631] | street-b |
| `kongzi-denglinchu-fang` | 孔子登临处坊 | 1844 | [1841.85, 1846.15] | 3.10 | 3.10 | [-236.848, 238.195, -1748.393] | street-b |
| `tianjie-fang` | 天阶坊 | 1861 | [1859.15, 1862.85] | 2.50 | 2.8 | [-242.405, 239.04, -1764.445] | street-b |
| `hongmen-arch` | 红门拱洞 | 1898 | [1892.5, 1897.5] | 2.95 | 2.6 | [-258.516, 243.063, -1778.187] | street-c |

**不要整段复制源 `openings`**：现在 3 个 street cell 的 colliders JSON 各自都抄了全部 4 个 openings；v1 规则是「**哪些 cell 与 `sRange` 相交就写进哪些 cell**」：`cell.s[0] < sRange[1] && cell.s[1] > sRange[0]`。按此读时：street-b 3 个（yitianmen、kongzi、tianjie），street-c 1 个（hongmen-arch），street-a 0 个。跨 cell 边界的 portal 在两个文档里放**同一份对象**。

不得复制源里语义不同的字段：`clearHalfM`（对牌坊是纵向半长 1.925；对 hongmen 是 5.5 = 11 m 深的一半，**不是横向**）、`clearanceM`（纵向 clearance 长度）、`depthM`。它们与新 `clearWidthM` 不是一回事。

### 7.4 门洞 / 牌坊 / 拱洞 / 桥面的其它约定

- 牌坊/门洞的门柱、门楣、门扇、拱壁用 `solid` 或 `door` proxy 表示；**`passable:true` 的净空包络（`sRange × clearWidthM × clearHeightM`）内不得有任何阻挡 proxy**，Q-06 会实测。
- `door` semantic 的 proxy 必须 `portalId` → 本文档某 portal；若某 portal `passable:true`，其包络内不得有 `door`/`solid`/`rail`。非 passable 的 portal 可用 door/solid 封住。
- **桥面**：不是 portal。桥面 = `ramp`（semantic `ground`，kind `bridge-deck`），桥侧栏杆 = `rail`，桥台/挡墙 = `solid`。桥面的「可走」由覆盖、净空、接缝、走测覆盖。
- **全路线其余 3 个 portal**（B1 称共 7 个）尚无源级净空数据 → 不得编造占位，须等 B1 审计后按同结构加入。当前只声明有审计依据的 4 个 street portal。

### 7.5 已知源数据不一致（必须显式记录，不得在 bake 里悄悄改）

1. `hongmen-arch`：`s=1898`，但 route `sMax=1897.5`、`clearanceS=[1892.5,1897.5]`；源 `depthM=11`（1892.5–1903.5）被 route 截断到 1897.5。`centerlineWorld` 与 guide 端点差约 0.4 m。**B2 必须裁决**：按 `sRange` 测量，把 `s`/`center` 不一致写进 `notes` 并在 QA 报告 WARN；或由 B1 修正源。
2. `openings[].clearWidthM` 在 street 源里 = `clearLengthM`（纵向，3.85/4.3/3.7/5.0），**不是净宽**；`portalWidthM` 才是净宽。不要误映射。
3. `street-layout.portals[].clearHalfM` 对红门拱洞 = 5.5（纵向半长），对牌坊 = clearance 长度的一半；没有统一横向语义，禁止当 `clearWidthM`。
4. `street.normalized.json`：`lane.toS = 1897.5`，但 `lane.points` 最后一行的 `s = 1896.6`（245 个点）→ 现有 ground strip 实际止于 1896.6，距 route `sMax` 0.9 m。Q-04 会报缺口；B1/数据 owner 必须补源（补点或改 sMax），**不得运行时补**。
5. `stairs` 读时由 B1/M13 重建为 11 cell / 8251.5–8890.1（本文早段读到 2 cell 的旧快照）；契约与 cell 数无关，按 manifest 走。

## 8. 从现有数据迁移（street OBB 与 full-profile 3 列 strip）

总原则：**bake 生成，运行时只读**。每个 cell 的 collision 文档由现有源数据一次性转换：旧格式保留在磁盘上无妨（不再被 manifest 引用），但新 world.v2 不得再出现旧 format。下面每个 `sourceRef` 都已按 §6 映射。

### 8.1 street OBB → `box`（457 个）

输入：`street/cells/<cell>.colliders.json` 的 `colliders[]`（读时 street-a 174、street-b 227、street-c 56，合计 457；与 raw `street-colliders.json` 的 457 一致）。

映射：

| 旧字段 | 新位置 | 说明 |
|---|---|---|
| `id` | 新 `id` 的后缀 | 推荐 `id = '<cellId>:box:<old id>'`（例 `street-b:box:post-L-40-awning-R`）；旧 id 全局唯一（读时 457 无重复） |
| `kind` | `kind` | 原样：`step|bay|post|stall|bollard` |
| `center` / `halfExtents` / `yawRad` | `shape` 同名字段 | **逐位原样**，不重算、不四舍五入 |
| `aabb` | —（丢弃） | 仅用于迁移断言：按 §4.3 公式重算后与源 aabb 比，最大偏差 ≤0.002 m（实测 0.0014 m） |
| `bayId`, `side`, `suffix`, `type`, `storeys` | —（丢弃） | 若想保留 bay 归属，可 `groupId = bayId`（可选） |
| — | `semantic: 'solid'`, `layer: 2`, `mask: 3840` | 源 `conventions.solidKinds = [bay,step,stall,post,bollard]` —— **全部是阻挡**；`step` 是店前台阶的阻挡盒，不得误标 ground |
| — | `sourceRef` | `sourceId: street-colliders`、`confidence: designed`、`license: MIT-project-original`、`pointer: /colliders/<i>`（**raw street-colliders.json 的下标**，按旧 id 查找；不要用 per-cell 文件下标） |

伪代码：

```text
rawIdx = Map(rawStreet.colliders[].id -> index)
for each street cell c in (street-a, street-b, street-c):
  for o in c.colliders:
    assert o.id in rawIdx
    emit proxy {
      id: `${c.id}:box:${o.id}`, kind: o.kind, semantic: 'solid', layer: 2, mask: 3840,
      shape: { type: 'box', center: o.center, halfExtents: o.halfExtents, yawRad: o.yawRad },
      sourceRef: { sourceId: 'street-colliders', confidence: 'designed',
                   license: 'MIT-project-original', pointer: `/colliders/${rawIdx[o.id]}` }
    }
```

验收：迁移后每 cell 的 box 数 = 旧 `colliders.length`（174/227/56）；全 route 457；所有 sourceRef.pointer 回源能取到同 id 的旧记录；aabb 复算断言 0 失败。

### 8.2 street ground → `ramp`（每 cell 1 条，`overlapM=1.2`）

输入：`route.guide.url = generated/street.normalized.json` 的 `lane.points`（每行 `[s,x,y,z,tx,tz]`，读时 245 行）。**不要用 raw lane**（发卡弯候选在 normalized 里）。

- 常量：`lats = [-2.7, 0, 2.7]`（= `lane.halfWidthM` 2.7）、`dys = [0, 0.035, 0]`（= 现 `crown=[0,0.035,0]`）。
- 每 cell：`sLo = max(route.sMin, cell.s[0] − overlapM)`，`sHi = min(route.sMax, cell.s[1] + overlapM)`；`rows` = 所有落在 `[sLo, sHi]` 的 guide 点 **加上** 在 `sLo`、`sHi` 处线性插值补的端点测站（若该 s 不是现有点）。**端点必须补**，否则接缝覆盖不足（现有 `buildStreetGround` 只是 filter 已有 points，会短最多 1 m）。
- 1 条 `ramp`：`id: '<cellId>:ramp:street-ground'`，`kind: 'street-ground'`，`semantic: 'ground'`, `layer: 1`, `mask: 3840`。
- `sourceRef`：`street-colliders` / `pointer: /lane/points` / `designed` / `MIT-project-original`；`decisionIds`: 与 `hairpin-chord-candidate` 的 fromS–toS（1874.6–1896.6，读时只在 street-c 的 ground 区间内）相交时加 `['hairpin-chord-candidate']`，否则 `[]`。
- `rows.tx/tz` 取自 guide（允许 ±0.01 归一化误差）；loader 归一化（§4.5）。
- 迁移后可删除 `streetWorld.buildStreetGround` 的运行时构造（B2 实现时）。
- **数据缺口（必须先裁决）**：`lane.toS=1897.5` 但 `points` 末行 `s=1896.6`；现有 ground 止于 1896.6。§9 Q-04 会直接报 `street` 尾部 0.9 m 无覆盖。处理：B1/源 owner 在 source-level 补到 1897.5，或把 route `sMax` 改为 1896.6 并同步 `cell.s`（重算 contentHash）；**不可以在运行时把 guide 端点外推补足**。

### 8.3 stairs 3 列 strip → `ramp`（读时 11 cells，8251.5–8890.1）

输入：可读当前 `generated/stairs-NN.collision.json`（`stairs-ramp-rows-v1` 形状：`sRange/lats/dys/rows/data{s,x,y,z,tx,tz}`），或直接从 `corridor-profile` 的非 riser 行重建（两种必须得到同一组 rows）。

- 过滤：`riser[i] === 1` 的 profile 行**全部剔除**；`s ∈ [cell.s[0] − 1.2, cell.s[1] + 1.2]` 的非 riser 行；当前旧数据已按此生成（如 stairs-00：8251–8313.02，覆盖 8251.5–8311.9 + 两端 overlap）。
- `lats = [-2.3, 0, 2.3]`、`dys = [0, 0.018, 0]`。
- 1 条 `ramp`：`id: '<cellId>:ramp:stair-ramp'`，`kind: 'stair-ramp'`，`semantic: 'ground'`, `layer: 1`, `mask: 3840`。
- `sourceRef`: `corridor-profile` / `pointer: /arrays` / `designed` / `MIT-project-original` / `decisionIds: ['stairs-riser-omit']`。
- 不要重新加入 riser 行；不要把视觉台阶 GLB 当碰撞。
- 十八盘 3 段共 1,633 阶（`stairSections`：慢十八盘 393、不紧不慢又十八盘 767、紧十八盘 473）；riser 行读时 1,634 个（边界重复 1 个，见 Q-07）。

### 8.4 full-profile 3 列 strip → `ramp`（66 cells，0–10412.2）

输入：`generated/full-profile.json` 的 `arrays`（非 riser 行；`s,x,y,z,tx,tz`）与 `crossSectionDy`。

- 每 cell：取非 riser 行且 `s ∈ [cell.s[0] − overlapM, cell.s[1] + overlapM]`。**现在 full 的旧 collision 只含边界共享一行（row at fromM / toM），没有 overlap；必须按新规则向两侧各多取 1.2 m 的行**（端点不足时按 profile 行插值，或取最近的原始行；保持 s 严格递增）。
- `lats = [-2.3, 0, 2.3]`；`dys` 不是硬编码，而是对每个 lat 从 `crossSectionDy` 取值（按 `profile.lats` 查同值列）：读时是 `[0, 0.035, 0]`。
- 1 条 `ramp`：`id: '<cellId>:ramp:route-ground'`，`kind: 'route-ground'`，`semantic: 'ground'`, `layer: 1`, `mask: 3840`。
- `sourceRef`: `corridor-profile` / `/arrays` / `designed` / `MIT-project-original`；`decisionIds` = 该 cell 行区间**实际应用**的候选决定：`hairpin-chord-candidate`（全路线 profile 含延弦/实验时）+ 与之相交的 `fullBypasses[].id` / `fullCurves[].id`（如 `b1-5660-zigzag-bypass` 等；按 `world-src/decisions/data-repairs.json` 当时生效项动态收集）。**如果某个 cell 的行落在候选区，却未列 decisionId → QA 失败。**
- 保留 `notes` 标明 `probe: B1/B2 candidate profile; not runtime-accepted`（或等价），避免被误当完成品。
- 读时 `full` route 无护栏、无 portal 数据：不要凑数造 rail/portal。若 B1 走测需要边界护栏，按 §8.5 同流程写新 decision（design-level），不要重新引入运行时代码。

### 8.5 stairs 的运行时 guard wall → `rail` box（必须搬到 bake）

现在 `stairsWorld.ts` 在 `loadCell` 里按 guide 生成护栏（每 cell：`for (s = cell.s0 + 1.6; s < cell.s1; s += 3.6)`，左右各 1 个 box；读时旧 2-cell 为 52 个）。B2 必须把它**逐字搬到 bake 输出为 `rail` proxies**，并从运行时删除循环。

精确公式（与现 `stairsWorld.ts` 125–143 行一致）：

```text
WALL_LEN = 3.6
for (let s = cell.s0 + 1.6; s < cell.s1; s += WALL_LEN):
  a = guide.atS(s);  b = guide.atS(min(cell.s1, s + WALL_LEN))
  cx = (a.x + b.x)/2;  cy = (a.y + b.y)/2 + 0.62;  cz = (a.z + b.z)/2
  yaw = atan2(b.x − a.x, b.z − a.z)
  nx = −a.tz;  nz = a.tx
  for side in [−1, +1]:
    center = [cx + nx*2.48*side, cy, cz + nz*2.48*side]
    emit box { center, halfExtents: [0.07, 0.7, WALL_LEN/2 + 0.2], yawRad: yaw }
        kind: 'guardrail', semantic: 'rail', layer: 4, mask: 3840
```

- `id`：`<cellId>:box:guardrail-L-<n>` / `...-R-<n>`（或等价稳定 id）；`groupId` 可记 `<cellId>:guardrail`。
- **必须登记新来源**：在 `world-src/sources.json` 加 source（建议 id `stairs-guardrail-design`，role `collision-design`，`confidence: designed`，`license: MIT-project-original`，path 指向新设计文件），并把新 decision（如 `b2-stairs-guardrail-candidate`）写进 `world-src/decisions/`，在 `sourceRef.decisionIds` 引用。**不得用 `corridor-profile` 冒充来源。**
- `notes` 写：`B2 QA guardrail candidate; replace with source-derived rail artwork/collision in C.` 这是设计级 QA 护栏，不是产品美术栏杆。
- 当前 `corridor-profile` 没有逐件栏杆碰撞；不要凭空给 street/full 加 rail（未设计）。

### 8.6 旧格式退场与预算

- 切换方式：按 route 原子切换（不要把同一个 route 的 cell 混用新旧 format）。B2 签收要求所有 route 的 collision 都是 `collider-proxy-v1`（见 §10）。
- 旧 `street-obbs-v1` / `stairs-ramp-rows-v1` / `corridor-ramp-strip-probe-v1` 的引用从 world.v2 消失；旧文件可保留在磁盘（不被引用即可）。随后删 `buildStreetGround`、`buildStairsGround`、guard wall 循环与旧类型（实现任务，不是本文件）。
- 预算（记录并报告，不是新增性能门）：读时 collision 字节 street 414,426 B、stairs 155,261 B、full 1,047,745 B；v1 目标 ≤ 当前 1.5×（structural 预算：street ≤0.62 MB、stairs ≤0.24 MB、full ≤1.57 MB），单 cell ≤ 250 KB。新格式允许因为 overlap 多出几行；超过就报告原因。
- 确定性：bake 的 proxy 排序固定（建议：`ground` 在前按 `ramp.rows.s[0]`，其余按 `id` 字典序；`portals` 按 `(s,id)`；`proxies` 的 UUID/时间戳一概不许出现）；两次 bake 的文档 sha 必须一致（`generatedAt` 不写进文档，或固定为 source 时间）。

## 9. 必须的 QA（净空 / 台阶高差 / 门洞 / 接缝）

建议：`scripts/validate-collider-proxy.mjs`（纯 Node，schema + 跨字段 + 几何/覆盖/净空/台阶解析，可用 Ajv 2020-12） + 物理走测（复用现有 Playwright/Havok e2e 或 NullEngine）。结果写 `test-results/b2-collider-qa.json`（复制到 `evidence/`）。**所有阈值以本节为准；报告必须带实际测量值，不能只写 pass。**

### 9.0 常量 / 测量原语（实现者照此写）

```ts
const PLAYER_RADIUS_M = 0.32, PLAYER_HEIGHT_M = 1.72, MAX_STEP_HEIGHT_M = 0.26
const CLEARANCE_MIN_M = 2.0       // 1.72 + 0.28（B1 阈值）
const WALK_BAND_HALF_M = 0.75     // 中心线两侧各 0.75 m → 1.5 m 连续带
const PORTAL_MIN_WIDTH_M = 1.5
const MAX_SLOPE_DEG = 50           // 设计上限；55° 只是现有 PlayerController 的 QA 容差，不是签收值
const STEP_RISE_MAX_M = 0.20       // 设计门；>0.26（maxStepHeight）硬失败
const STEP_RUN_MIN_M = 0.30
const SEAM_Y_TOL_M = 0.01
const CLEAR_TOL_M = 0.02           // 净空数值容差
const PORTAL_TOL_M = 0.05
const RAMP_VISUAL_MAX_M = 0.20     // |treadTopY − rampY|，当前最大 0.18
```

**`groundY(s, λ)`**：在 cell 的 `semantic:'ground'` ramp 里找覆盖 `(s,λ)` 的（`rows.s[0] ≤ s ≤ rows.s[-1]` 且 `lats[0] ≤ λ ≤ lats[-1]`）。对每个覆盖 ramp：找 `i: s_i ≤ s ≤ s_{i+1}`，`t=(s−s_i)/(s_{i+1}−s_i)`；`c = lerp((x_i,y_i,z_i),(x_{i+1},y_{i+1},z_{i+1}),t)`；`(tx,tz)=normalize(lerp((tx_i,tz_i),(tx_{i+1},tz_{i+1}),t))`；`n=(−tz,0,tx)`；按 `lats_j ≤ λ ≤ lats_{j+1}` 求 `u`，`y = c.y + lerp(dys_j,dys_{j+1},u)`；世界采样点 `P = (c.x + λ·n.x, y, c.z + λ·n.z)`。覆盖同一 `(s,λ)` 的多个 ramp 若 y 相差 >0.01 → Q-04 fail。**`groundY` 未定义 → Q-04 coverage fail，不再往下做 Q-05。**

**`clearance(s, λ, H)`**：从 `(P.x, y0+0.02, P.z)` 竖直向上发 physics ray 到 `y0+H`，用 **Havok 同一套 shape 展开**（不是另一套解析盒），`membership = CONTACT.probe (0x800)`、`collideWith = 0x000F`、`shouldHitTriggers = false`；取最近命中。`clearance = hitDistance + 0.02`，无命中 = ∞。`collideWith=0xF` 包含 ground/solid/rail/door（所以上层 ground 也挡），不含 water/trigger；射线从 floor+0.02 起，不会命中自身地板。若某实现使用解析求交，必须和 Havok 结果差 ≤0.01 m。

### 9.1 QA 总表

| ID | 名称 | 判据 |
|---|---|---|
| Q-01 | JSON Schema | 每份文档用 `collider-proxy-v1.schema.json`（2020-12）验证，0 error；schema 自身 `validateSchema` 通过 |
| Q-02 | world.v2 绑定/哈希 | `cellId/routeId/s` == manifest cell；`units==='m'`；`overlapM` == `route.streaming.groundOverlapM`；record 恰好 1 条、`format==schemaVersion=='collider-proxy-v1'`、bytes/sha 对；`layer.bytes` 一致；层汇总字段（若写）与文档一致；contentHash/世界 contentHash 通过 `validate-world.mjs` |
| Q-03 | 引用/来源/语义 | 文档内 id 唯一；`sourceRef` 可解析且 confidence/license 与账本一致；decisionIds 可解析；`portalId` 在该文档 portals 中；layer/mask 规范；route 内 portal id 唯一；每 portal 在所有相交 cell 中各出现恰好 1 次（同值） |
| Q-04 | 覆盖与接缝 | 见 9.2：route 全 s × λ 有 ground；每 cell 两端 overlap 区有 ground；接缝两侧 height 差 ≤0.01；route 两端覆盖 |
| Q-05 | 净空扫描 | 见 9.3：全 route 的 1.5 m 中央带 × 2.0 m 净空，0 命中；`minHeadroomM ≥ 2.0` |
| Q-06 | 门洞净空 | 见 9.4：每个 `passable` portal 的声明包络实测通过；4 个 street portal 与 B1 审计逐字段一致 |
| Q-07 | 台阶高差/坡度 | 见 9.5：rise ≤0.20（硬 0.26）、run ≥0.30、mean rise 对得上、ramp slope ≤50°、无 riser 行、ramp-vs-visual ≤0.20 |
| Q-08 | 过滤/阻挡/sensor 语义 | 见 9.6：mask 真值表 + 胶囊阻挡 + sensor 不阻挡 + 射线命中层 |
| Q-09 | 固定 tick 走测 | 见 9.7：每个接缝、每个门洞双向；每个台阶段上下；rail/solid 阻挡；0 stuck / 0 fall |
| Q-10 | 非视觉网格 / 预算 / 确定性 | 见 9.8：无 GLB/URL；trimesh 数量与理由；字节预算；两次 bake sha 一致 |

### 9.2 Q-04 · 覆盖与接缝（数值断言）

- 采样步长 `0.25 m`；`λ ∈ {−0.75, −0.5, −0.25, 0, 0.25, 0.5, 0.75}`（7 列，1.5 m 中央带）。
- **Route 覆盖**：对每条 route、每个 `s ∈ [route.sMin, route.sMax]`：`groundY(s,λ)` 对 7 列都有定义；否则 fail（报告最近缺口）。
- **cell overlap 覆盖**：对每个 cell，`s ∈ [max(route.sMin, s0−overlapM), min(route.sMax, s1+overlapM)]` 上，该 cell 自己的 ground 必须覆盖 7 列（这是「接缝重叠」存在的证据，不是靠相邻 cell 借的）。
- **接缝**：对每条相邻边界 `s_b = cell[i].s[1]`：`s ∈ {s_b−0.5, s_b−0.25, s_b, s_b+0.25, s_b+0.5}`（若 `overlapM<0.5` 直接 fail），两边 cell 的 `groundY` 都必须有定义，且 `|y_A − y_B| ≤ 0.01 m`；同一 cell 多个 ramp 重叠时也要求同高度。
- **端点**：`s=route.sMin` 与 `route.sMax` 必须被 ground 覆盖（`groundY` 有定义，7 列）。
- 只有 `semantic:'ground'` 才能作为 floor；不得把 solid 顶面当支撑。
- 报告：`coverageMissing`, `seamMaxDeltaY`, `seamSamples`。**当前已知缺口：street 尾部 s 1896.6→1897.5 未覆盖（§7.5-4），Q-04 会 fail，须先由 B1/owner 修。**

### 9.3 Q-05 · 净空扫描（全路线）

对每条 route：`s` 以 `0.25 m` 步长扫 `[route.sMin, route.sMax]`；每个 s 扫 7 列 `λ ∈ {−0.75,−0.5,−0.25,0,0.25,0.5,0.75}`：

1. `y0 = groundY(s,λ)`；2. `c = clearance(s, λ, 2.0)`；3. **要求 `c ≥ 2.0 − 0.02`**。

- 命中 = 在 `y0+0.02` 到 `y0+2.0` 内碰到任一 `ground|solid|rail|door` proxy（含上层 ground）。
- PASS：`0` 命中；报告 `minHeadroomM` 及其 `(s,λ,proxyId)`、命中数、Top-N 最差位置。
- **前置**：B1 的源几何 topmost 扫描必须已经没有 `<2.0 m` 的低净空行（读时 `world-src/route-audit/low-clearance-blocks.json` 还有 18 块 / 127 行；B1 未清完前 full 的 Q-05 预期 fail，不得带病签 B2）。
- collision 层 QA 与 B1 的视觉 topmost 是两个检查：都过才算「净空通过」。
- 允许只跑迁移完成的 route 作为 checkpoint；B2 签收时 3 条 route 都要跑。

### 9.4 Q-06 · 门洞净空（portal gauge）

对每个 `passable:true` 的 portal（`sRange=[a,b]`，`W=clearWidthM`，`H=clearHeightM`）：

1. **硬阈值**：`W ≥ 1.5` 且 `H ≥ 2.0`；不满足 → fail（要么改设计，要么 `passable:false` 但不得称「可走」）。
2. **声明包络无阻挡**：`s` 取 `[a,b]` 步长 ≤0.1 m；`λ` 在 `[−(W/2−0.02), +(W/2−0.02)]` 取 ≤0.05 m 步长（含两端）；`y0=groundY(s,λ)` 必须有定义；要求 `clearance(s,λ,H) ≥ H − 0.02`。→ 等价于「净空包络（向内缩 2 cm、5 cm 容差）内没有任何 blocking proxy」。
3. **实测净高**：`minClearHeightM = min_s clearance(s, 0, H)`（中心线），要求 `≥ H − 0.02`。
4. **实测净宽**：对每个 s，在 `λ ∈ [−(W/2+0.5), +(W/2+0.5)]`（0.05 m 步）上测 `clearance(s,λ,2.0) ≥ 2.0−0.02` 的「可用」标记；取包含 0 的连续区间宽度；`minUsableWidthM = min_s`，要求 `≥ W − 0.05`。
5. **与 B1 审计同源**：street 4 个 portals 的 `id/s/sRange/clearWidthM/clearHeightM` 必须与 `world-src/route-audit/portals-street.json`（`widthM/heightM`）一致（|Δ|≤0.01）；数量 == 4。**不许少、不许多。**
6. **归属**：每个 portal 出现在所有满足 `cell.s[0] < sRange[1] && cell.s[1] > sRange[0]` 的 cell 文档中，且恰好 1 次；跨 cell 的条目同 id 同值。
7. **软检查**：`s` 在 `[sRange0−1, sRange1+1]` 内；`center` 的 xz 距 guide 端点（clamp(s)）≤0.25 m，y 与 ground 差 ≤0.25 m；不满足 → WARN 并写明（hongmen-arch 现已知不一致，见 §7.5）。

报告：每个 portal 的 `{id, sRange, declaredW, declaredH, minClearHeightM, minUsableWidthM, pass}`。PASS：全部 passable portal 通过 1–4，且 street 4/4 与审计一致。

### 9.5 Q-07 · 台阶高差、坡度与 ramp 拟合

以 `public/data/corridor/profile.json`（`arrays.riser/s/y`、`stairSections`）为视觉台阶真源。**这是对 `q-07` 的强制断言**（B1 的 riser 省略是有意的 candidate；这里量化其后果）。

| 子项 | 测量 | PASS（读时实测） |
|---|---|---|
| Q-07a 单级升程 | 每个 `stairSections` 窗口内，`riser=1` 的行 i：`rise_i = y[i] − y[i−1]` | `max rise ≤ 0.20 m`；硬：≤0.26（`maxStepHeight`）。读时 **0.18 m**；全局 min 0.09 |
| Q-07b 踏面进深 | 同一 section 内相邻 `riser=0` 踏面行的 `Δs` | `min ≥ 0.30 m`。读时 0.32–0.56 m |
| Q-07c 与声明一致 | `mean(rise)` vs `stairSections[].stepRiseM` | `|Δ| ≤ 0.01`。读时 0.17459/0.17471、0.12983/0.12979、0.15541/0.15541 |
| Q-07d 台阶数 | riser 行数 vs `steps` | `|Δ| ≤ 1`（边界共享行允许重复 1）；读时 394/393、768/767、473/473 |
| Q-07e collision 无 riser 行 | 每个 stair ramp 相邻站：`Δs > 0.05`；且 `|Δy| ≤ 0.30` | 0 个 `Δs=0` 站对（读时 presence） |
| Q-07f ramp 坡度 | 所有 ground ramp 相邻站 `angle = atan2(Δy, Δs)·180/π` | `≤ 50°`。读时 stairs max **16.7°**；full max **47.5°**（s≈7564–7601）。55° 只是 `maxSlopeCosine` QA 容差，**不是签收线** |
| Q-07g ramp-vs-visual | 对每个 distinct profile `s`（stair 区间）：`treadTopY(s)=max(y at that s)`，`rampY(s)` 线性插值 | `|treadTopY − rampY| ≤ 0.20 m` 且 `rampY ≤ treadTopY+0.02`；读时 **max 0.18 m**（=最大 rise，ADR 0002 的预期，C 阶段脚 IK 对齐） |
| Q-07h 来源一致性 | 每个 stair ramp station 必须对应 `corridor-profile` 的某个 `riser=0` 行（|Δs|≤0.01、|Δy|≤0.01） | 0 失配 |

报告：`stepRiseMaxM`、`stepRunMinM`、`meanRisePerSection`、`stepCounts`、`rampSlopeMaxDeg`、`rampVsVisualMaxM`。任何 >0.20 的 rise、>50° 的 ramp、有 riser 行 → B2 fail（>50° 若有书面 waiver 并由 owner 接受才可记录为例外，不能静默通过）。

### 9.6 Q-08 · 过滤 / 阻挡 / sensor 语义（单元级）

用一个最小测试场景（1 条 ground ramp + 各 1 个 solid / rail / door / water / trigger），真实 Havok：

- `mask` 真值表：§5.3 的每一行断言（含 static-static 不碰撞、camera 不碰 water、probe 射线碰 ground/solid/rail/door 不碰 water/trigger）。
- 玩家胶囊站在 ground 上 supported；朝 solid、rail、door 推 2 s → 被挡住（前向位移 <0.3 m，不穿）；穿过 water、trigger → 无阻挡（胶囊位移正常）。
- sensor 用 `membership=0x100, collideWith=0x30` 的 overlap 查询能命中 water/trigger；用 `collideWith=0xF` 不命中。
- 用 `physicsEngine.raycast` 的 `IRaycastQuery`（Babylon 9.40 有 `membership/collideWith/shouldHitTriggers`）验证 Q-05 的射线行为。

### 9.7 Q-09 · 固定 tick 走测（B2 范围，不替代 B6）

用真实 Havok capsule（r=0.32, h=1.72；固定 60 Hz；现有 `PlayerController` 参数）从**仅 collision 文档**创建的世界里走：

- **接缝**：每条相邻 cell 边界，从 `s_b−2` 起正向走到 `s_b+2`、再反向走回；ASSERT 越过、`stuck=false`（5 s 无 >0.2 m 进展判 stuck）、`fallRespawn=0`、grounded 占比 ≥99%、跨缝相邻 tick 的 `|Δy| ≤ 0.05 m`。
- **门洞**：每个 passable portal 双向各走一次（`sRange` 外 2 m 起止），同上断言；不可被门柱/门楣卡住。
- **台阶**：3 个 `stairSections` 各上下走完（或至少首尾各 20 m 的区段），`stuck=false, fallRespawn=0`，向上时 y 单调不降（容差 0.05/tick），grounded 占比 ≥95%。
- **rail / solid**：在 1 个 stairs cell 对着 `rail` 侧向推 2 s（以及 1 个 street solid 推 2 s）→ 不能穿过（侧向位移 <0.5 m；capsule 中心 `|λ|` 不超过 rail 内侧）。
- **只从 collision 数据**实例化：测试场景不加载 visual GLB；无需 guide hint 也能从数据走（guide 可用于导航寻向，但碰撞不能依赖 guide 生成物）。
- PASS：全部 fixture 通过；报告每个 fixture 的 ticks、s 轨迹、stuck/fall、grounded 比例。**全线 0→10412.2→0 的双向长走测属于 B6/B 门，不是 B2 的替代或豁免**；B2 先把上述最小集做绿。

### 9.8 Q-10 · 非视觉网格、预算与确定性

- 遍历所有文档：任何层级不得出现 `url`/`glb`/`gltf` 键（schema 已是 additionalProperties:false，这里是显式报告）。
- 统计每个文档 `trimesh` 个数/三角形数：初版应为 **0**；>0 时列出 `notes` 与 cell 级三角形总数（≤4096）并需签字。
- 统计 bytes：per cell / per route / 总；对比 §8.6 预算；偏差 >1.5× 要报告原因。
- 确定性：同一 source 连跑两次 bake：`public/data/collision/*.json` 的 sha 必须一致；文档内不得有 `Date.now()`/随机 id。
- QA 报告建议形如（字段名可微调，但必须机器可读）：`{schemaVersion:'b2-collider-qa-1', generatedAt, worldContentHash, thresholds, pass, failures[], routes:[{id, cells, proxies, collisionBytes, minHeadroomM, seamMaxDeltaY, portals:[...], steps:{...}}]}`；退出码非 0 当 `pass=false`。

## 10. B2 签收标准

### 10.1 通过定义

B2 判「通过」当且仅当下列 **S1–S10 全部为真**、QA 报告 `pass=true` 且 `failures=[]`。任何一条需要 waiver 的，必须由 owner 在 `docs/gates/B.md` 以文字记录，不能静默。**B2 通过 ≠ B 门通过**（B 门还含全线走测、流式等）。

| # | 签收条件 | 证据 |
|---|---|---|
| **S1 全量结构** | `world.v2` 所有 route 的所有 cell 的 collision 都是 `collider-proxy-v1`（每 cell 恰 1 record、format/schemaVersion 一致、bytes/sha 对）；旧 format 记录为 0；JSON Schema 0 error；`npm run world:validate` 通过；contentHash 由 bake 重算 | Q-01/Q-02；validator 输出 |
| **S2 来源** | 100% proxy / portal 有可解析 `sourceRef`；licence 均不是 unreviewed；confidence 与账本一致；`decisionIds` 全部可解析；报告按 confidence 计数；**不得出现 measured 声称** | Q-03；QA 报告 provenance 段 |
| **S3 几何合法性** | §4.7 的全部跨字段校验通过（等长、strict s、lats、tangent、退化三角…）；`id` 全 doc 唯一 | Q-01/§4.7 |
| **S4 覆盖与接缝** | Q-04 全过：0 缺口；7 列 × 0.25 m 全覆盖；接缝 `|Δy|≤0.01 m`；两端覆盖；每 cell overlap 区自覆盖 | Q-04 报告；当前 street 尾缺口须先修 |
| **S5 净空** | Q-05 全过：全路线 1.5 m 带 × 2.0 m 净空 0 命中，`minHeadroomM ≥ 2.0`；**且 B1 的 18 个 low-clearance blocks 全部已解决**（`low-clearance-blocks.json` 不再有未处置 `<2.0 m` 行） | Q-05 报告 + B1 结论 |
| **S6 门洞** | Q-06 全过：所有 passable portal 声明包络实测无阻挡、实测净高/宽达标；street 4/4 与 B1 审计一致；W≥1.5、H≥2.0；归属 cell 正确 | Q-06 报告（逐 portal 数字） |
| **S7 台阶** | Q-07 全过：step rise ≤0.20（硬 0.26）、run ≥0.30、mean 对声明、ramp slope ≤50°、无 riser 行、ramp-vs-visual ≤0.20；报告实测 maxima | Q-07 报告 |
| **S8 过滤 + 走测** | Q-08 mask/阻挡/sensor 单元全过；Q-09 的全部接缝、门洞双向、3 段台阶、rail/solid 阻挡 fixture 全过（0 stuck、0 fall、grounded 比例达标、跨缝 Δy≤0.05/ticks） | Q-08/Q-09 报告 |
| **S9 非渲染网格 / 预算 / 确定性** | Q-10：collision 文档无 URL/GLB；`trimesh` 数量（应为 0）与理由；bytes 记录且 ≤1.5× 当前、单 cell ≤250 KB；同 source 两次 bake 文档 sha 一致 | Q-10 报告；两次 sha |
| **S10 报告可复现** | `test-results/b2-collider-qa.json`（或约定路径）已生成并复制到 `evidence/`；命令/阈值可重跑；`docs/gates/B.md` 由 lead 更新（含日期、读数、失败项、下一步） | 文件 + 复跑命令 |

### 10.2 明确不签收 / 不宣称（防夸大）

- **不**把「B2 通过」写成「10.4 km 可走」：全线 0→10412.2→0 双向走测是 **B6 / B 门** 的事；本契约只要求 Q-09 的最小 fixture 集。
- **不**宣称导航/寻路已可用（B4）、流式 v2 已可用（B3）、可开关的门已实现（v1 门是静态的）、water/trigger gameplay 已实现（可以留空）。
- **不**宣称其余 3 个未审计 portal 已通过（只有 4 个 street portal 有源数据）。
- **不**把 B1 的 topmost 修复记成 B2 的成果；B2 只把 collision 层与它的 QA 做完整。
- **不**把 candidate 数据（发卡弯弦、riser 省略、B1 bypass/curve、新 guardrail）称为实测；必须保持 `confidence: designed` 与 decisionIds。
- **不**在未跑 QA 时写「已通过」。任何未过的行逐个列 BLOCKER，并写清缺什么数据。

### 10.3 不通过时

输出逐项 BLOCKER 列表（Q id / cell / s / 期望 / 实测 / 所需决定）。典型：Q-04 street 尾 0.9 m；Q-05 的 18 个低净空块；Q-06 hongmen-arch 的 `s`/`sRange` 不一致；full `overlapM` 不够；`decisionIds` 无法解析。**不得通过改小阈值/改声明值来凑 pass**；只能改源数据或由 owner 书面 waiver。

## 11. 示例 JSON

### 11.1 一个（节选的）cell 文档：`collision/street-b.collider-proxy.json`

下面文档**通过 JSON Schema 2020-12 校验**（Ajv 8.20 实测），但它是**节选**：ramp 只有 4 个测站、box 只留 2 个，**不满足 §9 的覆盖/净空 QA，不能当完整 cell 文档直接用**；它只演示字段形状。完整文档的 ramp 必须覆盖 `[s0−overlapM, s1+overlapM]`。

```json
{
  "schemaVersion": "collider-proxy-v1",
  "cellId": "street-b",
  "routeId": "street",
  "s": [
    1733,
    1846.15
  ],
  "units": "m",
  "overlapM": 1.2,
  "generator": "example excerpt (not a full cell document)",
  "portals": [
    {
      "id": "yitianmen-fang",
      "name": "一天门坊",
      "s": 1827,
      "sRange": [
        1825.075,
        1828.925
      ],
      "clearWidthM": 2.65,
      "clearHeightM": 2.8,
      "center": [
        -230.519,
        237.321,
        -1732.631
      ],
      "yawRad": 1.953476,
      "passable": true,
      "sourceRef": {
        "sourceId": "street-layout",
        "confidence": "designed",
        "license": "MIT-project-original",
        "pointer": "/portals/0"
      }
    }
  ],
  "proxies": [
    {
      "id": "street-b:ramp:street-ground",
      "kind": "street-ground",
      "semantic": "ground",
      "layer": 1,
      "mask": 3840,
      "shape": {
        "type": "ramp",
        "rows": {
          "s": [
            1825.6,
            1826.6,
            1827.6,
            1828.6
          ],
          "x": [
            -230.035,
            -230.37,
            -230.743,
            -231.116
          ],
          "y": [
            237.247,
            237.3,
            237.351,
            237.403
          ],
          "z": [
            -1731.315,
            -1732.26,
            -1733.187,
            -1734.114
          ],
          "tx": [
            -0.334,
            -0.373,
            -0.373,
            -0.373
          ],
          "tz": [
            -0.943,
            -0.928,
            -0.928,
            -0.928
          ]
        },
        "lats": [
          -2.7,
          0,
          2.7
        ],
        "dys": [
          0,
          0.035,
          0
        ]
      },
      "sourceRef": {
        "sourceId": "street-colliders",
        "confidence": "designed",
        "license": "MIT-project-original",
        "pointer": "/lane/points"
      },
      "notes": "节选 4 站，仅演示结构；正式 bake 必须覆盖 [s0−overlapM, s1+overlapM]。"
    },
    {
      "id": "street-b:box:post-L-40-awning-R",
      "kind": "post",
      "semantic": "solid",
      "layer": 2,
      "mask": 3840,
      "shape": {
        "type": "box",
        "center": [
          -233.992,
          238.193,
          -1729.069
        ],
        "halfExtents": [
          0.06,
          1.08,
          0.06
        ],
        "yawRad": 1.911294
      },
      "sourceRef": {
        "sourceId": "street-colliders",
        "confidence": "designed",
        "license": "MIT-project-original",
        "pointer": "/colliders/184"
      }
    },
    {
      "id": "street-b:box:bollard-yitianmen-fang-near-R",
      "kind": "bollard",
      "semantic": "solid",
      "layer": 2,
      "mask": 3840,
      "shape": {
        "type": "box",
        "center": [
          -234.666,
          237.834,
          -1729.414
        ],
        "halfExtents": [
          0.22,
          0.6,
          0.22
        ],
        "yawRad": 1.911294
      },
      "sourceRef": {
        "sourceId": "street-colliders",
        "confidence": "designed",
        "license": "MIT-project-original",
        "pointer": "/colliders/446"
      }
    }
  ]
}
```

该示例序列化后（2-space + 结尾换行，与本文件内代码块相同）的字节数 / sha16，可直接写进对应的 world.v2 layer record（仅示例；真实值由 bake 算）：

```json
{
  "format": "collider-proxy-v1",
  "bytes": 3276,
  "records": [{
    "schemaVersion": "collider-proxy-v1",
    "url": "collision/street-b.collider-proxy.json",
    "bytes": 3276,
    "sha256": "7b06678d0e9b1656"
  }],
  "proxies": 3,
  "semanticCounts": {"ground": 1, "solid": 2, "rail": 0, "door": 0, "water": 0, "trigger": 0},
  "portals": 1,
  "overlapM": 1.2
}
```

注：`portals` 数组里的 `yitianmen-fang` 在 `street-b` 的真实完整文档里应有 3 个（yitianmen、kongzi、tianjie），这里只留 1 个演示。`sourceRef` 的 `pointer` 是对 source 的提示；`decisionIds` 省略 = 无。示例里的 `generator` 只是说明它是节选。

### 11.2 其他 shape / semantic 的 proxy 片段（同样经 JSON Schema 校验）

以下 8 个片段放进上面的 `proxies` 数组（并保留 `portals` 里的 `yitianmen-fang`）后，Ajv 2020-12 验证通过。它们是**字段用法示意**，数值虚构；`stairs-guardrail-design` 是 §8.5 要求新登记的 source。

```json
[
  {
    "id": "stairs-00:box:guardrail-L-00",
    "kind": "guardrail",
    "semantic": "rail",
    "layer": 4,
    "mask": 3840,
    "shape": {
      "type": "box",
      "center": [
        0,
        0,
        0
      ],
      "halfExtents": [
        0.07,
        0.7,
        2
      ],
      "yawRad": 0
    },
    "sourceRef": {
      "sourceId": "stairs-guardrail-design",
      "confidence": "designed",
      "license": "MIT-project-original",
      "decisionIds": [
        "b2-stairs-guardrail-candidate"
      ]
    }
  },
  {
    "id": "street-a:cylinder:post-demo",
    "kind": "post",
    "semantic": "solid",
    "layer": 2,
    "mask": 3840,
    "shape": {
      "type": "cylinder",
      "center": [
        0,
        1,
        0
      ],
      "radius": 0.15,
      "height": 2
    },
    "sourceRef": {
      "sourceId": "street-colliders",
      "confidence": "designed",
      "license": "MIT-project-original"
    }
  },
  {
    "id": "street-a:capsule:trunk-demo",
    "kind": "trunk",
    "semantic": "solid",
    "layer": 2,
    "mask": 3840,
    "shape": {
      "type": "capsule",
      "a": [
        0,
        0,
        0
      ],
      "b": [
        0,
        2.5,
        0
      ],
      "radius": 0.18
    },
    "sourceRef": {
      "sourceId": "street-colliders",
      "confidence": "designed",
      "license": "MIT-project-original"
    }
  },
  {
    "id": "street-a:convex:boulder-demo",
    "kind": "boulder",
    "semantic": "solid",
    "layer": 2,
    "mask": 3840,
    "shape": {
      "type": "convex",
      "points": [
        [
          0,
          0,
          0
        ],
        [
          1,
          0,
          0
        ],
        [
          0,
          1,
          0
        ],
        [
          0,
          0,
          1
        ]
      ]
    },
    "sourceRef": {
      "sourceId": "street-colliders",
      "confidence": "designed",
      "license": "MIT-project-original"
    }
  },
  {
    "id": "street-b:trimesh:arch-inner-demo",
    "kind": "arch-inner",
    "semantic": "solid",
    "layer": 2,
    "mask": 3840,
    "shape": {
      "type": "trimesh",
      "vertices": [
        [
          0,
          0,
          0
        ],
        [
          1,
          0,
          0
        ],
        [
          0,
          1,
          0
        ]
      ],
      "indices": [
        [
          0,
          1,
          2
        ]
      ]
    },
    "sourceRef": {
      "sourceId": "street-colliders",
      "confidence": "designed",
      "license": "MIT-project-original"
    },
    "notes": "demo: dedicated collision-only triangle; not copied from any visual GLB"
  },
  {
    "id": "street-b:door:yitianmen-fang-demo",
    "kind": "portal-post",
    "semantic": "door",
    "layer": 8,
    "mask": 3840,
    "shape": {
      "type": "box",
      "center": [
        0,
        1.5,
        0
      ],
      "halfExtents": [
        0.1,
        1.5,
        0.1
      ],
      "yawRad": 0
    },
    "portalId": "yitianmen-fang",
    "sourceRef": {
      "sourceId": "street-layout",
      "confidence": "designed",
      "license": "MIT-project-original",
      "pointer": "/portals/0"
    }
  },
  {
    "id": "street-b:box:water-demo",
    "kind": "stream",
    "semantic": "water",
    "layer": 16,
    "mask": 768,
    "shape": {
      "type": "box",
      "center": [
        0,
        0.3,
        0
      ],
      "halfExtents": [
        0.5,
        0.3,
        0.5
      ],
      "yawRad": 0
    },
    "sourceRef": {
      "sourceId": "street-colliders",
      "confidence": "designed",
      "license": "MIT-project-original"
    }
  },
  {
    "id": "street-b:box:trigger-demo",
    "kind": "stamp-zone",
    "semantic": "trigger",
    "layer": 32,
    "mask": 768,
    "shape": {
      "type": "box",
      "center": [
        0,
        1,
        0
      ],
      "halfExtents": [
        0.5,
        1,
        0.5
      ],
      "yawRad": 0
    },
    "sourceRef": {
      "sourceId": "street-layout",
      "confidence": "designed",
      "license": "MIT-project-original"
    }
  }
]
```

### 11.3 迁移对照：street-a 的一个 OBB → box（真实数值）

旧（`street/cells/street-a.colliders.json#/colliders/0`，同时是 raw `street-colliders.json#/colliders/0`）：

```json
{"id":"step-L-00-step-lo","kind":"step","bayId":"L-00","side":-1,"center":[-205.432,229.001,-1572.063],"halfExtents":[1.954,0.2,0.36],"yawRad":1.405105,"aabb":{"min":[-206.11,228.801,-1574.051],"max":[-204.755,229.201,-1570.076]},"suffix":"L-00-step-lo"}
```

新：

```json
{
  "id": "street-a:box:step-L-00-step-lo",
  "kind": "step",
  "semantic": "solid",
  "layer": 2,
  "mask": 3840,
  "shape": {"type": "box", "center": [-205.432, 229.001, -1572.063], "halfExtents": [1.954, 0.2, 0.36], "yawRad": 1.405105},
  "sourceRef": {"sourceId": "street-colliders", "confidence": "designed", "license": "MIT-project-original", "pointer": "/colliders/0"}
}
```

## 12. 实现工作单（下一个实现者按序照做）

依赖：**schema/validator → bake 文档 → world.v2 layer → runtime loader → Q-08/Q-09 物理 QA → 门禁报告**。前一步不绿，不进入下一步。

1. **校验器（纯 Node）**：在 `package.json` 加 devDependency `ajv@8`（Draft 2020-12 用 `ajv/dist/2020`）；新建 `scripts/validate-collider-proxy.mjs`，实现 Q-01、Q-02、Q-03、§4.7 与 Q-04–Q-07、Q-10 的静态部分（Q-04/05 的 `groundY`/`clearance` 可先用解析求交或 Havok 无头；同一套 code 之后接物理）；`npm run world:validate:colliders` 并串进 `world:validate`。现有 `validate-world.mjs` 不动其结构逻辑，可调用新校验器。
2. **bake 文档**：在 `tools/world-bake/` 新增 `collision-proxy.mjs`（或等价模块；B1 正在并行改 `build-world.mjs`，先对齐写 scope）：
   - §8.1 street 457 box；§8.2 street ground ramp（补端点 + overlap）；§8.3 stairs ramp；§8.4 full ramp（补 1.2 m overlap）；§8.5 stairs guardrail rail（先登记 source/decision）；§7 street portals（按 sRange 归属 cell）。
   - 每 cell 输出 `public/data/collision/<cellId>.collider-proxy.json`；按 §3.2 重写 `layers.collision` 层（format/bytes/records/proxies/semanticCounts/portals/overlapM）；重算 `cell.contentHash` 与 `world.contentHash`；删旧 layer 的 bodies/rows/ground。
   - 排序 / 数字格式确定（§8.6）；同 source 两次 bake sha 一致。
3. **runtime loader**：新建 `src/world/physicsWorld.ts`（或等价）：
   - `instantiateCollisionDocument(scene, doc)` 按 §3.3 把每个 shape 建成静态 Havok 形状；设 `filterMembershipMask = proxy.layer`、`filterCollideMask = proxy.mask`；消费者按 §5.3。
   - 删除 `streetWorld.buildStreetGround`、`stairsWorld.buildStairsGround`、guard-wall 循环、`PhysicsShapeMesh` 的 guide 生成，及旧 `street-obbs-v1`/`stairs-ramp-rows-v1` 读取分支；`dispose` 按文档计数清干净。
   - 跑 Q-08/Q-09 的 fixture（可先做独立 e2e 页/测试，不动生产入口；不改 production debug 全局）。
4. **QA 报告**：按 §9 的阈值写 `test-results/b2-collider-qa.json` 并复制到 `evidence/`；QA 用固定输入、可重复跑；报告必须含实测值（minHeadroom、seamMaxDeltaY、stepRiseMax、rampSlopeMax、per-portal measured、counts/bytes/sha、failures）。
5. **门禁**：由 lead 在 `docs/gates/B.md` 记 B2 行（数字 + 失败项 + 下一步）；README 若提 collision 状态也同步（不夸大）。

完成顺序上的提醒：**第 2 步的 Q-04/Q-05 预期会被两个既有数据问题挡住**（§7.5：street 尾 0.9 m；B1 的 18 低净空块）。先把 QA 跑出来、把 BLOCKER 写清；这两个属于 B1/数据 owner，不要用运行时补丁绕。

## 13. 未决问题和默认裁决（需 owner 确认）

| # | 问题 | 本契约的默认裁决 |
|---|---|---|
| O-1 | camera/probe 是否应该被 ground / rail 挡住 | 是：`ground/solid/rail/door` 的 mask 含 camera+probe（0xF00）；若不同意必须改表（v2），不能逐 proxy 私下 override |
| O-2 | 净空带的宽度 | 中心线 ±0.75 m（1.5 m 带）；来自 capsule 0.64 + 余量。比当前 B1 仅在中心线扫描更严；若某段源设计带更窄，须 owner waiver |
| O-3 | 最大坡度 | 签收线 50°；现 `PlayerController.maxSlopeCosine=cos55°` 只是 QA 容差，B5 应按 50° 重新核定；当前 full 最大 47.5°、stairs 16.7°（读时） |
| O-4 | street 尾 0.9 m 缺口 / hongmen-arch `s` 出界 | 由 B1/owner 在源级裁：补 guide 尾 or 降 sMax；portal 以 `sRange` 为测量窗，`s` 偏差写入 notes+QA WARN |
| O-5 | 其余 3 个 portal；7 个总数 | 等 B1 审计后按 §7 同结构补；不得占位 |
| O-6 | guardrail 的来源账本 | 必登记新 source（建议 `stairs-guardrail-design`）+ 新 decision；不得借 `corridor-profile` |
| O-7 | `world.v2.decisions` 只有 2 个 repairs id，full bypass id 不在其中 | 推荐把生效 full decisions 纳入 world.v2.decisions；否则 validator 扫 `world-src/decisions/*.json` 兜底（二选一，且 QA 要能解析） |
| O-8 | `trimesh` 在 B2 是否允许出现 | 初版迁移必须 0；如确需 >0，逐条 notes + QA 签注，并保持 cell 总量 ≤4096 tris |
| O-9 | `stats.colliderBodies` 旧语义 | 不纳入 v1 契约；建议 `= proxies.length` 并另记 `colliderProxies`；由实现者定，但不得谎报 |
| O-10 | `overlapM` 若未来 route 改 | 必须 == `route.streaming.groundOverlapM`；若该值 <0.5 则 Q-04 直接 fail（接缝重叠不足） |
| O-11 | 桥面/牌坊等尚未有数据的 hero 区 | 只按源数据加 portal/rail；不发明几何；留给 C/D 内容阶段按同结构补 |

---

_本文件是 B2 的契约设计与验收口径；实现（bake/runtime/validator 改动）是下一个任务。修改契约需同步 `world-src/schema/collider-proxy-v1.schema.json` 与版本号。_

