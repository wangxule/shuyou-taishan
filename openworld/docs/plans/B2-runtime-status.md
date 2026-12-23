# B2 W3 · Runtime collider-proxy loader / Havok 实例化 — 状态

> 2026-12-19 · b2-w3-runtime · task-37 · 状态：**W3 实现完成（staged 预览走测过）**。canonical `world.v2.json` 仍为 legacy（未切）；W4 QA harness / W5 切换 / W6 清理不在本文范围。
> 依据：[B2-adoption-plan.md](B2-adoption-plan.md) §5、[B2-collision-contract.md](B2-collision-contract.md) §3.3/§5。

## 0. TL;DR

- 新增 `src/world/physicsWorld.ts`（纯实例化：doc → 静态 Havok shapes）与 `src/world/collisionLoader.ts`（fetch + binding + 错误码）。
- `streetWorld` / `stairsWorld` 按 `layer.format` 分派：`collider-proxy-v1` → 新 loader；3 个 legacy format → 原代码路径（逐字保留，默认值）。**legacy 代码没有删**（留给 W6 cutover）。
- `app.ts`：dev/e2e 下 `?collision=b2` 读 `public/data/world.v2.b2.json`（staged）；`PlayerController` 构造后 `applyConsumerFilter(player.controller.shape, 'player')`。
- 新增 `tests/unit/b2Runtime.test.mjs`：16 项全绿（**真 Havok**，NullEngine + wasmBinary，Node 直接跑）。
- 关闭 F-01（extents=2×half）、F-06（water/trigger → `isTrigger` + mask）、F-07（body→shape→tempMesh→node dispose 幂等 + 计数归零）。
- staged world 实测：80/80 docs 经新 loader 实例化 897 proxies → 897 bodies；浏览器 `?collision=b2` street/stairs 走测到目标点（fall 0 / stuck false）；默认 legacy 走测不变。

## 1. 文件与接口

### 1.1 `src/world/physicsWorld.ts`（新）

| 导出 | 说明 |
|---|---|
| `CollisionDocumentError` / `CollisionErrorCode` | 8 个 code（`collision_layer_missing` / `collision_format_unsupported` / `collision_record_count` / `collision_record_schema_mismatch` / `collision_fetch_failed` / `collision_json_invalid` / `collision_binding_mismatch` / `collision_unsupported_shape`）+ `cellId` |
| `assertCollisionDocumentBinding(doc, cell, route)` | top-level binding：schemaVersion、cellId、routeId、s（±1e-9）、units、overlapM、proxies 非空、portals 数组；任一失败 → `collision_binding_mismatch` |
| `instantiateCollisionDocument(scene, doc, bytes?)` → `CollisionCellInstance` | 每 proxy 一个 identity `TransformNode` + 一个 `PhysicsBody(STATIC)` + 一个 shape；`bodies/shapes/nodes/tempMeshes/proxies/semanticCounts/groundTriangles/trimeshTriangles/disposed/dispose()` |
| `disposeCollisionCellInstance(inst)` | 幂等；顺序 body → shape → tempMesh → node |
| `rampMeshData(shape)` | `expandRampGrid` → positions/indices（Uint32Array）；winding 法线 +Y |
| `boxExtentsFromHalfExtents(half)` | `[2hx, 2hy, 2hz]`（F-01） |
| `applyConsumerFilter(shape, consumer)` | player/npc/camera/probe → membership `CONTACT.*`，collideMask `RAY_MASK` |
| `buildProxyShape(scene, proxy, cellId?)` | 单 proxy shape 构造（供测试/调试） |
| `CONSUMER_FILTER` | consumer 配置单一来源 |

shape 映射（全部世界坐标；node 为 identity，不设 position/rotation）：

- `box` → `PhysicsShapeBox(center, Quaternion.FromEulerAngles(0, yawRad, 0), Vector3(2hx,2hy,2hz), scene)`
- `cylinder` → `PhysicsShapeCylinder((cx,cy−h/2,cz), (cx,cy+h/2,cz), radius)`
- `capsule` → `PhysicsShapeCapsule(a, b, radius)`
- `convex` → 临时 Mesh（世界点）+ `PhysicsShapeConvexHull(mesh)`
- `ramp` → `rampMeshData` 临时 Mesh + `PhysicsShapeMesh`（winding: `a,b,c, b,d,c`）
- `trimesh` → 临时 Mesh（world vertices + 三角 indices）+ `PhysicsShapeMesh`
- 未知 type → `CollisionDocumentError('collision_unsupported_shape')`，并回滚本条及此前已建 proxy。

mask / trigger：`body.shape = shape` **之后**设 `shape.filterMembershipMask = proxy.layer`、`shape.filterCollideMask = proxy.mask`；`semantic ∈ {water,trigger}` → `shape.isTrigger = true`。

### 1.2 `src/world/collisionLoader.ts`（新）

| 导出 | 说明 |
|---|---|
| `collisionLayerMode(layer)` | `'v1' | 'legacy' | 'missing' | 'unsupported'`（按 `layer.format`） |
| `LEGACY_COLLISION_FORMATS` | `street-obbs-v1`、`stairs-ramp-rows-v1`、`corridor-ramp-strip-probe-v1` |
| `loadCollisionDocument(cell, route, opts?)` | 校验 layer/记录数/record schema → fetch `./data/<record.url>` → JSON.parse → binding → `{doc,text,bytes,record}`；`opts.fetchImpl` / `opts.baseUrl` 可注入（测试/fixture） |
| `loadCollisionCell(scene, cell, route, opts?)` | load + `instantiateCollisionDocument` |
| `collisionRecordUrl(record, baseUrl?)` | `baseUrl + record.url` |

错误码覆盖：`collision_layer_missing`、`collision_format_unsupported`、`collision_record_count`、`collision_record_schema_mismatch`、`collision_fetch_failed`（throw / !res.ok / 读 body 失败）、`collision_json_invalid`、`collision_binding_mismatch`；未知 shape → `collision_unsupported_shape`。**声明 v1 后不 fallback** 到 legacy/guide/GLB。

### 1.3 接入（transitional）

- `src/game/streetWorld.ts` / `src/game/stairsWorld.ts`：`collisionLayerMode()` 分派。
  - **v1**：`loadCollisionCell` → 之后才加载 visual（失败则 `disposeCollisionCellInstance` 回滚，避免泄漏）。
  - **legacy**：原 `loadCell` 逻辑逐字搬入 `loadCellLegacy` / `loadStreetVisual` / `loadStairsVisual`（含 stairs guard 循环与 street `buildStreetGround`），默认行为不变。
  - `CollisionDocumentError` 记入 `failed: Map<cellId, error>`：`tickStreaming` 不再重试，`ensureCoverage` 直接抛（cell 未 loaded → `isCovered(s)===false` → `fixedTick` 不 step）。
  - `LoadedCell.collision: CollisionCellInstance | null`；`disposeCellRecord` 优先 `disposeCollisionCellInstance` 且仍清 legacy 资源。
  - v1 stats：`colliderBodies = collision.bodies.length`（= proxies）、`colliderBytes = collision.bytes`、`collisionDocBytes`、`colliderProxies`、`groundTriangles`、`physicsMs = 首 cell 的 collision fetch+instantiate 用时`。
- `src/game/app.ts`：`HAS_E2E_ADAPTER && query.get('collision')==='b2'` → `loadWorldDatabase('./data/world.v2.b2.json')`（production 不生效）。PlayerController 后 `applyConsumerFilter(this.player.controller.shape, 'player')` + 注释（CC 内部 query 不走 filter，F-06 靠 isTrigger）。
- `src/game/zone.ts`：`LoadStats` 增可选 `colliderProxies?` / `collisionDocBytes?`（注释新的 colliderBodies 语义）。
- `src/world/worldContract.ts`：`WorldLayer` 增可选 `proxies? / semanticCounts? / portals? / overlapM?`。
- `src/game/playerController.ts`：仅把 `import { FIXED_DT } from './fixedStep'` 改成 `'./fixedStep.ts'`，使 node 单测可以直接 import 真实 `PlayerController` 做 F-06 胶囊测试（Vite/tsc 均接受；无逻辑改动）。

## 2. 验证（本机实测）

### 2.1 单测：`node --experimental-strip-types --test tests/unit/b2Runtime.test.mjs`

**16/16 pass（~0.43 s）**。使用真 Havok：`HavokPhysics({ wasmBinary: readFileSync(node_modules/@babylonjs/havok/.../HavokPhysics.wasm) })` + `NullEngine` + `scene.useRightHandedSystem=true`（与 production 一致）。覆盖：

1. `boxExtentsFromHalfExtents` 全轴 ×2。
2. `rampMeshData`：indices = 3×(n−1)(m−1)×2，所有三角形叉积 +Y。
3. `contactsMatch` 真值表（player/camera/probe × ground/solid/water/trigger；static-static 假；sensor query 命中 water/trigger 不中 solid/ground）。
4. `assertCollisionDocumentBinding`：合法 doc 通过（s 边界 1e-9 含）；10 个字段/字段缺失 mismatch 均为 `collision_binding_mismatch`。
5. `collisionLayerMode`：v1 / 3 legacy / missing / unsupported。
6. `loadCollisionDocument`：成功返回 doc/text/bytes/record + URL 拼接 + baseUrl 覆盖。
7. loader 全部 8 个 error code 映射（缺层、legacy format、未知 format、records=0/2、record schema、fetch throw、404、bad JSON、binding）。
8. `loadCollisionCell` 走 fetch→bind→instantiate（2 proxies → 2 bodies）。
9. 六 semantic：6 bodies/shapes/nodes、1 temp mesh（ramp）、semanticCounts 全 1、groundTriangles=4、filter mask/trigger/STATIC/identity 逐一断言。
10. **F-01**：yaw=0 bbox 与 `boxAabb` 差 ≤1e-4；y 跨度=1.0=2×half（不是 0.5）；射线 y=2 命中 x=0.5（不是 0.25）；y=2.49（0.98×half 上方）命中，y=2.51 miss。
11. 射线 + pointProximity 过滤：probe+RAY_MASK 命中 solid，不命中 water/trigger（即使 shouldHitTriggers=true）；sensor query(player+SENSOR_MASK+shouldHitTriggers) 命中 water/trigger 不中 solid；shouldHitTriggers=false 不中。
12. **F-06**：真实 `PlayerController` 胶囊（r .32 / h 1.72 / 60 Hz）朝 solid/rail/door 推 120 tick → 挡在 z≈1.64（<1.9）；water/trigger → 穿过（>3.5）；均 grounded。
13. **F-07**：6 bodies/6 shapes → `inst.dispose()` → `_bodies=0, _shapes=0, meshes=0, transformNodes=0`；`isDisposed`；二次 dispose 无异常。
14. 第 2 个 proxy 未知 shape → `collision_unsupported_shape` 且此前 body/shape/mesh/node 全回滚为 0。
15. cylinder/capsule/convex/trimesh：bbox 精确验证 + 每种形状 raycast 命中（cylinder y=2.75、capsule 2.2、convex 2.0、trimesh 1.0）；trimeshTriangles=2。
16. `applyConsumerFilter`：4 consumer membership 与 collideMask=RAY_MASK。

### 2.2 staged world 全量（`public/data/world.v2.b2.json`，由 b2-w1-bake 于 20:49 落盘）

Node + 真 Havok，依次 `loadCollisionCell` 全部 80 cell 再 dispose：

| route | cells | proxies | groundTriangles |
|---|---:|---:|---:|
| street | 3 | 460 | 1,000 |
| stairs | 11 | 371 | 6,828 |
| full | 66 | 66 | 46,908 |
| **合计** | **80** | **897** | **54,736** |

- 每 cell `bodies.length === proxies.length === plugin._bodies.size`；dispose 后 `_bodies/_shapes/scene.meshes/scene.transformNodes` 全 0。
- 没有 binding 失败；没有 semanticCounts 对不上。

### 2.3 浏览器（dev server :4180，真实 Chrome + GPU 参数同 tests/smoke.mjs）

`?zone=street&quality=standard&collision=b2`：

- ready；`stats.colliderBodies=175, colliderProxies=175, colliderBytes=78625, collisionDocBytes=78625, groundTriangles=328, physicsMs=33.1`；errors=[] / consoleErrors=[] / pageErrors=[]。
- `simulate(140, {stopAt: routeMaxS−1})` → `ok=true, reachedStopAt=true, endS=1896.6, ticks=5941, grounded 5933 / ungrounded 8, fallRespawns=0, stuck=false`；streaming 经过 street-a/b/c，旧 cell unload（events 有 unload）。

`?zone=stairs&quality=standard&collision=b2`：

- ready；stats：`colliderBodies=35, colliderProxies=35, colliderBytes=27732, groundTriangles=444, physicsMs=24.5`；errors=[]。
- `simulate(65, {stopAt: 8340})` → `ok=true, reachedStopAt=true, endS=8340.43, ticks=2496, grounded 2480 / ungrounded 16, fallRespawns=0, stuck=false`。

`?zone=full&quality=standard&collision=b2`：ready；`simulate(3)` 180 ticks 全 grounded（3 s 未到 stopAt 属正常，不是 full 全线走测；D-01 full 无 rail 的 B6 结论不在此）。

默认（**不带** `?collision=b2`，canonical legacy）：street stats `colliderBodies=175, colliderBytes=149186, groundTriangles=324`；stairs `35 / 0 / 444`；simulate(3) ok、grounded 180/180 —— 与改前一致。

legacy 长走（验证 `applyConsumerFilter` 等接入没破坏默认路径）：street `simulate(140, stopAt 1896.6)` → ok / reachedStopAt / 5941 ticks / grounded 5935 / ungrounded 6 / fall 0 / stuck false；stairs `simulate(65, stopAt 8340)` → ok / reachedStopAt / 2497 ticks / grounded 2477 / ungrounded 20 / fall 0 / stuck false。

### 2.4 其它

- `npx tsc --noEmit`：本 W3 触碰的文件无 error（当前仅 `src/gameplay/*` 的 WIP 报错，属 c-gameplay 任务，与本任务无关）。
- `npx vite build --mode e2e --outDir .tmp/b2-w3-runtime/dist-check` → `built in 949ms`（W3 的 `.ts` 显式 import 与新增模块可正常打包）。`dist/` 未动（临时 outDir）。
- 既有 `tests/unit/core.test.mjs`、`worldStreamer.test.mjs` 通过；`colliderProxy.test.mjs` 此刻正被 W2 改写（语法未完成），非 W3 改动导致。
- **最终**：W2 把 `tests/unit/b2Runtime.test.mjs` 加入 `package.json` `test:unit` 后，`npm run test:unit` → **149 tests / 149 pass / 0 fail**（含我的 16 + W2 b2CollisionAdoption）。`npx tsc --noEmit` 0 error。`node scripts/validate-world.mjs` canonical world 通过。
- 未跑：完整 `tests/smoke.mjs` 4 case（已用等价 Playwright 长走替代：street 140 s / stairs 65 s 到 target、legacy 与 staged 各一轮）、`npm run build`（改为 `vite build --mode e2e` 到临时 outDir 已过）、W4 Havok QA harness（Q-04..Q-10）。

## 3. ⚠ Havok `getBoundingBox()` 的旋转盒 AABB 是近似值（给 Q-08 实现者）

`PhysicsShapeBox` 的几何（raycast 命中）是精确的旋转盒；但 `HP_Shape_GetBoundingBox` 对带 yaw 的 box 返回的 AABB 比解析 `boxAabb` **略小**：

```text
误差 ≈ 0.015 * (|cos yaw| + |sin yaw| − 1)
yaw = 0 / 90° → 0（精确）
yaw = 0.3 rad → 0.00376 m ; 45° → 0.00621 m ; 1.0 rad → 0.00573 m
```

- 对 street 457 个 box 用该模型估算：约 300 个差 > 0.002，最大 ≈0.0059（6 个 near-45°）。
- 因此 **adoption-plan §5.3 里「`getBoundingBox` 与 `boxAabb` 对得上（≤0.002 m）」的全局断言不能直接用**：会误报 ~300 个盒。
- 建议 Q-08：① yaw=0 的 fixture 做精确等值断言（本单测：≤1e-4，且跨度=2×half）；② 旋转盒容差 ≥0.01（或只断 `≤ boxAabb`）；③ F-01 的证据用 raycast：在 `halfExtents×0.98` 命中、`0.51` miss（本单测已做）。

## 4. 未做 / 留给后续

- **legacy 代码未删**：`streetWorld`/`stairsWorld` 的 legacy builder 与 `WALL_LEN` guard 循环仍在文件内（`loadCellLegacy`），当前 canonical 还是 legacy，必须保留；W6 cutover 时删。未新建 `legacyCollision.ts`（避免为过渡多一层不可测的重构）。
- **未切 canonical**：`world.v2.json` 未动；`?collision=b2` 只是 dev/e2e 的 staged 预览。
- **W4 QA harness** 未写（`scripts/b2-collider-qa.mjs` / `tests/b2-collider-qa.mjs` / fixture 页）；本文件只提供 `physicsWorld`/`collisionLoader` 可复用的 API。
- `package.json` 的 `test:unit` 需加 `tests/unit/b2Runtime.test.mjs`（已请 W2 加；若未加，需在 cutover 前补）。
- `streetWorld` 的 `physicsStartupMs` 等既有未用变量原本就存在，未清。
- 未做 full 全线走测 / Q-05 / Q-06 / Q-09；不宣称 B2 签收。

## 5. 复现命令

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
node --experimental-strip-types --test tests/unit/b2Runtime.test.mjs
# staged 预览（dev server 已起 :4180）：
#   http://127.0.0.1:4180/?zone=street&quality=standard&collision=b2
#   http://127.0.0.1:4180/?zone=stairs&quality=standard&collision=b2
```
