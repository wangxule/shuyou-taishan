# 阶段 B2 · ColliderProxy v1 采纳计划

> 状态：**PLAN ONLY — 未执行；没有改任何代码、数据或 manifest** · 2026-12-19 · task-15（b2-adoption-planner）
> 依据：[B2-collision-contract.md](B2-collision-contract.md)（下称「契约」）、[B2-street-candidate.md](B2-street-candidate.md)、`world-src/schema/collider-proxy-v1.schema.json`、`src/world/colliderProxy.ts`、[B3-streamer-v2.md](B3-streamer-v2.md)。
> 读时快照（写作起点）：`public/data/world.v2.json` `generatedAt=2026-12-19T09:06:59.528Z`、`contentHash=13b2de90e1084d6c`、191,112 B。**写作期间 B1 仍在并行重建 full**（收尾时已变成 `contentHash=5b706ee0603be74f`、`generatedAt=09:22:02.803Z`、192,874 B、43 decisions、full collision 1,152,054）。**本文所有数字锁定 13b2 快照**；实施时一切以当时 manifest + 脚本现算为准，不要把本文数字硬编码进断言。
> 本文只新增 `docs/plans/B2-adoption-plan.md`。文中凡标「规划复算」的数字，都是本计划在只读数据上做的核对，**不是**正式 QA 报告，需由 §7 的 QA 脚本复现。

## 0. TL;DR（给 lead 的一页）

**目标**：把 `world.v2` 的 3 条 route / 80 个 cell 的 `layers.collision` 从三种旧格式（`street-obbs-v1`、`stairs-ramp-rows-v1`、`corridor-ramp-strip-probe-v1`）整体切成 `collider-proxy-v1`：每 cell 一份 `public/data/collision/<cellId>.collider-proxy.json`；运行时只实例化文档里的 `proxies[]`，删掉所有「用 guide 现造 ground / guard wall」的代码；补齐 Q-01..Q-10 QA、validator 与测试。

| 项 | 切换后 |
|---|---:|
| cells / 文档 | **80**（street 3 + stairs 11 + full 66） |
| proxies | **897** = ground ramp **80** + solid box **457** + rail box **360** + door/water/trigger **0** |
| portals | **4**（street-b 2：yitianmen-fang、kongzi-denglinchu-fang；street-c 2：tianjie-fang、hongmen-arch） |
| trimesh | 0 |
| 新文档目录 | `public/data/collision/`（旧文件留在磁盘，不再被 manifest 引用，用于 rollback） |
| 新运行时 | `src/world/physicsWorld.ts`（Havok 实例化）+ `src/world/collisionLoader.ts`（fetch / binding / 过渡期旧格式分发） |
| 主要删码 | `streetWorld.buildStreetGround`、`stairsWorld.buildStairsGround`、`stairsWorld` guard-wall 循环、旧格式读取分支 / `StairsCollision` 类型 / `PhysicsShapeMesh` 的 guide 生成 |
| flag | 临时 build flag `B2_COLLISION_ROUTES`、`B2_COLLISION_STAGE`；dev 预览 `?collision=b2`；**无 per-cell 回退**；签收后删 |
| rollback | stage 期：删 staged manifest；切换中：按 route 退回 build flag 或恢复 `baselines/world.v2.pre-b2.json`；签收后：`git revert` 单一切换 commit（manifest + loader 删除 + 清理一起） |

**做之前必须先过关 / 先裁决的事（详见 §2 与 §10）**：

1. **street 尾 0.9 m 缺口（Q-04，仍是现实）**：`street.normalized.json` 的 `lane.points` 末行 `s=1896.6`，route `sMax=1897.5` → candidate 已证 21 列样本缺失。必须 B1/owner 在源级修（补点或降 sMax），**不得 bake 外推**。
2. **Q-05 的 B1 前置**：`low-clearance-blocks.json` 的 18 块未在 gate 层签收（最新证据 `evidence/b1-clear06-fix.json`：clear-06 已清，clear-02 仍 open；以 lead 的 B1 gate 状态为准）。B2 签收要求 Q-05 全过，不能带病签。
3. **stairs 护栏来源账本（契约 O-6）**：必须新登记 `stairs-guardrail-design` source + `b2-stairs-guardrail-candidate` decision；不能借 `corridor-profile`。
4. **Q-07e 的 validator 过宽（会大面积误报）**：现 `validateColliderProxyQa`（`src/world/colliderProxy.ts:1271-1274`）把「Δs>0.05 且 |Δy|≤0.30」套在所有 ground ramp 上；full 的 1 m 站距有 **1,175 对 |Δy|>0.30**（19 cells，max 0.464）。契约 Q-07e 原文是「每个 **stair ramp** 相邻站」→ 必须按 `kind === 'stair-ramp'` 限定，并改单测。
5. **旧 stairs/full ramp 不覆盖 overlap 窗口（Q-04）**：规划复算 old docs：stairs 168/18,669、full 1,442/296,569 样本缺；full 有 5 个接缝共 42/2,275 样本无定义。v1 bake 必须给 stairs 补 **20** 个、full 补 **129** 个边界插值站（§4.5）。副作用：3 个小 Δs 站（Q-07e）与 Q-07h 边界站豁免（§2 第 4–5 条）。
6. **`PhysicsShapeBox.extents` 是「总尺寸」不是 half**：现行 `streetWorld.ts:121` / `stairsWorld.ts:149` 把 `halfExtents` 直接当 `extents` → 旧碰撞盒实际只有文档定义的一半。v1 loader 必须 `extents = 2×halfExtents` → **碰撞体变 2 倍，是行为变化**，必须重跑 Q-08/Q-09/e2e（§2 第 1 条）。

**最大的隐性风险**：契约 §8.4/§8.5 以「读时 full 无护栏」为前提，但现状 `app.ts:183-188` 把 `zone=full` 也交给 `loadStairsZone`，共享的 guard-wall 循环给 full 66 cells 生成了 **5,836** 个运行时护栏（按当前 cell 边界复算）。按契约 §8.4 不给 full 造 rail → 这些护栏会消失，现状 full 走测可能立刻变差。需 owner 裁决（§10 D-01）。

---

## 1. 读时现状（证据）

### 1.1 world.v2（2026-12-19 17:06 落盘）

| route | cells | s 范围 | 旧 collision format | 旧 collision bytes | 契约预算 1.5× |
|---|---:|---|---|---:|---:|
| street | 3 | 1652.6–1897.5 | `street-obbs-v1` | 414,426 | 621,639 |
| stairs | 11 | 8251.5–8890.1 | `stairs-ramp-rows-v1` | 155,261 | 232,891 |
| full | 66 | 0–10412.2 | `corridor-ramp-strip-probe-v1` | 1,138,904 | 1,571,617 |
| **合计** | **80** | | | **1,708,591** | |

- `contentHash=13b2de90e1084d6c`、`generatedAt=2026-12-19T09:06:59.528Z`、`world.v2.json` 191,112 B；`sources` 12 条、`decisions` 42 条（O-7 已满足：full 的 bypass/curve/stairSmooth id 已在 `world.v2.decisions[]` 中）。**B1 在 17:22 又写入了 5b706ee0（192,874 B、43 decisions、full collision 1,152,054）；本节数字只对 13b2 有效。**
- 三条 route 的 `streaming.groundOverlapM` 都是 **1.2**；lookahead/unload：street 85/40、stairs 70/20、full 300/100。
- 比契约读时晚了若干 B1 改动：full 旧 bytes 从 1,047,745 → **1,138,904**（13b2；B1 17:22 后为 1,152,054）；stairs 已由 v4 overlay 铸成 11 cell；full 实测 max slope **34.29°**（契约写的 47.5° 是旧快照）。**预算仍按契约的固定数字（1.57 MB）当门，比 1.5× 13b2 基线（1,708,356）更严。**
- `stairSections`（floor 边界，Q-07/Q-09 用）：man-shibapan 8251.5–8471.3（393 步）、bujinbuman-shibapan 8471.3–8735.6（767 步）、jin-shibapan 8735.6–8890.1（473 步）。
- 4 个 street portal：yitianmen-fang s=1827 / kongzi-denglinchu-fang s=1844 / tianjie-fang s=1861 / hongmen-arch s=1898（sRange [1892.5, 1897.5]）→ 归属按规范公式 `cell.s[0] < sRange[1] && cell.s[1] > sRange[0]`：street-b 2（yitianmen、kongzi）、street-c 2（tianjie、hongmen）、street-a 0。**与契约 §7.3 文字表的 street-b 3 / street-c 1 冲突，按公式（candidate 已裁决 W-01）**。

### 1.2 运行时旧路径（本轮要换掉的东西）

- `src/game/app.ts:166-170`：`HavokPhysics()` → `HavokPlugin` → `scene.enablePhysics`；`app.ts:183-188`：`stairs`/`full` → `loadStairsZone`，`street` → `loadStreetZone`；`app.ts:204-205` `new PlayerController`；`app.ts:472-475` `isCovered` 门（required collision 未就绪不 step）；`app.ts:409` 显示 `stats.colliderBodies`。
- `src/game/streetWorld.ts`：`89-92` fetch `records[0].url`；`111-114` `buildStreetGround(data, s0-overlap, s1+overlap)` → `PhysicsShapeMesh`；`115-124` 每 OBB 一个 `PhysicsShapeBox`（`halfExtents` 直接当 extents，见 §2）；`147-152` dispose（只 dispose body/node，不 dispose shape）；`242-248` LoadStats；`275-310` `buildStreetGround`（guide 3 列 strip，crown 0.035）。
- `src/game/stairsWorld.ts`：`88` fetch 并 parse 成 `StairsCollision`（`23-29`）；`124-127` `buildStairsGround`；`131-153` guard-wall 循环（`WALL_LEN=3.6`，`s=cell.s0+1.6`，左右 `±2.48`，halfExtents `[0.07,0.7,2.0]`，`cy+0.62`）；`269-300` `buildStairsGround`；**同一函数也被 `zone=full` 复用**。
- `src/game/zone.ts:4-18` LoadStats（`colliderBodies`、`colliderBytes`、`groundTriangles`）；`src/game/data.ts:3-25` `StreetCollider` / `StreetColliderData`；`src/world/worldDatabase.ts:37-46` 只要求 `collision.records.length`，不看 format。
- 统计不一致（顺带记一笔）：street 的 `colliderBytes` 含 collision，stairs 的 `colliderBytes` 是 0；stairs 的 `bytes` 不含 collision。采纳时统一为「`visualBytes + collisionDocBytes`」。

### 1.3 Bake / manifest 旧路径

- `scripts/build-world.mjs:363-381`：street 的 layer（`format:'street-obbs-v1'` + `bodies` + `ground`）。
- `scripts/build-world.mjs:382-401`：旧 stairs layer（v4 overlay 前，已被覆盖）；`562-592`：full layer（`corridor-ramp-strip-probe-v1` + `rows/bodies/ground`）。
- `scripts/v4-overlay.mjs:100-168`：重建 11 个 stairs cell（含 `generated/stairs-NN.collision.json`，从 **raw** `corridor/profile.json` 的 `profile.arrays` 取非 riser 行），写回 `stairs-ramp-rows-v1` layer；full 只换 visual。
- `scripts/build-world.mjs:606-610`：`applyV4Overlay(...)` → 重算 `world.contentHash` → 写 `world.v2.json`。**v1 采纳必须插在 607 与 608 之间**（overlay 之后、最终 hash 之前）。
- 旧文件：`public/data/street/cells/street-{a,b,c}.colliders.json`（149,186 / 176,665 / 88,575）；`public/data/generated/stairs-NN.collision.json` ×11；`public/data/generated/full/corridor-NNN.collision.json` ×66；另有不再引用的 `generated/stairs.collision.json`。

### 1.4 已有 B2 资产（复用，不重写）

| 资产 | 状态 / 可复用点 |
|---|---|
| `src/world/colliderProxy.ts`（60,469 B） | 🔒 只读；浏览器安全。`LAYER`/`CONTACT`/`RAY_MASK`/`SENSOR_MASK`/`SOLID_MASK`/`BLOCKING_MASK`/`SEMANTIC_LAYER`/`SEMANTIC_MASK`；类型 `ColliderProxyDocument`/`ColliderProxy`/`ColliderShape`；`expandRampGrid`（297-313）、`boxAabb`、`convexHullVolume`、`contactsMatch`、`validateColliderProxyDocument`、`validateColliderProxyQa`、`summarizeColliderProxyDocument`。**常量单一来源就用它，不要再造 `collisionConstants.ts`**。 |
| `scripts/validate-collider-proxy.mjs` | world/doc 两种模式；Q-01（schema-equivalent 结构 + §4.7）、Q-02、Q-03、Q-06 阈值、Q-07e/f、Q-10 静态、layer 汇总/旧字段、portal 全 route 一致性都已有。**不覆盖**采样 Q-04、Q-05、Q-06 实测、Q-07 a-d/g/h、Q-08/Q-09。 |
| `tests/unit/colliderProxy.test.mjs` | 覆盖核心；需按 §8 改 Q-07e 的 kind 相关用例。 |
| `world-src/schema/collider-proxy-v1.schema.json` | Q-01 的 schema 原文（当前 validator 是「schema-equivalent 手写」，未用 Ajv——见 §7 Q-01）。 |
| `public/data/collision-candidate/street-{a,b,c}.collider-proxy.json` | 3 份已验证 candidate（460 proxies / 4 portals / 212,887 B）；**对当前 world 的 `s` 仍逐一相等**（本计划复核）。sha16：a=`6e7d97ed25a4882e`、b=`7d4de8777193c572`、c=`014999603f1b34b5`；bytes 78,625 / 103,961 / 30,301。 |
| `world-src/route-audit/portals-street.json` | Q-06 审计对照（4 个）。 |
| Playwright / Playwright Chromium / Vite 4180 | 既有 e2e 基础（`tests/smoke.mjs`、`probe-*.mjs`、`PLAYWRIGHT_MODULE`、`PLAYWRIGHT_CHROMIUM` env）。 |
| `src/world/worldStreamer.ts` | B3 核心已有单测，**尚未接进 app**（全仓无 import）；本轮不改它。`physicsWorld.ts` 设计成可被 B3 collision loader 复用。 |

### 1.5 还没做的

- 采样 QA（§7）；Q-05/Q-06 实测、Q-08、Q-09 尚未跑过（candidate 只做了 box-only 解析预检，明确不是正式 QA）。
- 没有 `q-04` 采样脚本；没有 Havok QA fixture 页；没有 adoption bake；没有 runtime loader。
- `validate-collider-proxy.mjs` 的 `world:validate:colliders` 目前带 `--allow-non-v1` 且没带 `--qa`（见 §8.2）；`world:validate` 还没串上 collider 校验。

---

## 2. 核对发现：不改会「假迁移」的 8 个点（F-01..F-08）

这一节是本计划在只读代码 / 数据上核出来的，**必须写进实现验收**；照搬旧逻辑会一条条踩雷。

### F-01 · `PhysicsShapeBox` 的 `extents` 是总尺寸，旧代码却把 `halfExtents` 直接传了进去（bug，影响 817 个盒）

- 证据：`node_modules/@babylonjs/havok/HavokPhysics.d.ts:253-257` 写 "extents - **total size** of the box"；`@babylonjs/core/Physics/v2/physicsShape.js:317-321` 的 `PhysicsShapeBox.FromMesh` 用 `extendSize.scale(2)`。
- 旧代码：`streetWorld.ts:121` 传 `new Vector3(c.halfExtents[0], c.halfExtents[1], c.halfExtents[2])`；`stairsWorld.ts:149` 的 guard 盒传 `new Vector3(0.07, 0.7, WALL_LEN/2+0.2)`——都是把 half 当 extents。**旧碰撞盒实际只有文档定义的一半（每条边 ½）。**
- v1 对照（契约 §4.3：全尺寸 = 2·halfExtents）：
  ```ts
  // 旧（half） —— 只可用于解释旧行为，不要复用
  new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(hx, hy, hz), scene)
  // v1 必须（一半都不许少乘）
  new PhysicsShapeBox(new Vector3(cx, cy, cz), Quaternion.FromEulerAngles(0, yawRad, 0),
                      new Vector3(2 * hx, 2 * hy, 2 * hz), scene)
  ```
- **后果**：v1 会让 457 个 street box + 360 个 stairs rail 的真实碰撞体变 2 倍。这不是等价替换：贴墙间隙、门洞可用宽度、既有「卡点」都可能变。v1 QA（Q-08/Q-09）与 e2e（street/stairs）必须重跑并在报告里写「碰撞体尺寸变化前后对比」；若旧走测因变大而失败，不能回退成半尺寸，只能调设计/位置并留 decision。
- 验收手段：新增单测 `boxExtentsFromHalfExtents` → shape.getBoundingBox 与 `boxAabb` 一致；Havok fixture 里对某 street box 的边做射线（在 halfExtents×0.98 处命中、×0.5 处也命中）证明映射是 total-size。

### F-02 · 现状 full 也在吃运行时 guard wall（5,836 个），按契约要消失

- 证据：`app.ts:183-188` 把 `zone=full` 交给 `loadStairsZone`；`stairsWorld.ts:131-153` 的 guard-wall 循环对传入 route 的所有 cell 无差别执行。按当前 66 cell 边界复算：**full 5,836 个 box**（stairs 360 个，见 §4.3），不是 0。
- 契约 §8.4：full「无护栏、无 portal；不要凑数造 rail/portal」；§8.5 只说把 **stairs** 的 guard wall 搬进 bake。因此 v1 后 full 没有任何 rail，那 5,836 个会消失 → full 的现状走测（B1/B6 e2e）可能立刻变差。
- 处理选项：
  - **D-01a（契约默认，推荐）**：full 不加 rail；承认「full 的护栏只是旧共享 loader 的副产物」，B2 不把 full 走测当门（Q-09 只要求 stairs rail / street solid）。full 的全线走测归 B6，等 C 阶段有 source-backed 栏杆设计再补。
  - **D-01b**：如 B1 走测需要 full 护栏，按 §8.5 同流程登记 **新 source + 新 decision**（例如 `full-guardrail-design` / `b2-full-guardrail-candidate`），bake 出 full rails（预计 5,836 个 → 文档明显变大、另算 budget；且不是契约读时的假设）。**不要用旧运行时循环**。
  - 无论选哪个，都必须把「full 护栏 5,836 → 0（或保留数）」写进 QA 报告与 gate，**不能悄悄删**。

### F-03 · 旧 stairs/full ramp 行不覆盖 overlap 窗口 → Q-04 必挂；必须补边界插值站

- 契约 Q-04：每 cell 自己要在 `[sLo, sHi]`（`sLo=max(route.sMin, cell.s0−1.2)`、`sHi=min(route.sMax, cell.s1+1.2)`）上 7 列都有 ground。现旧 ramp 行只是「取 s∈[s0−1.2,s1+1.2] 的现成 profile 行」，不插值 → 端点不足。
- 规划复算（旧 docs，0.25 m 步长，7 列 λ，含端点）：
  - cell overlap 窗口缺：**stairs 168 / 18,669**（11/11 cell 都缺）、**full 1,442 / 296,569**（66/66 都缺）。
  - full 接缝 5 处（i=49,50,52,55,56）共 **42 / 2,275** 个（s, λ）无定义；例：seam 8637.0 的 `s=8637.5` 两侧 cell 的旧 row 只到 8637.449 / 从 8636.45 起。
  - route 级覆盖：stairs / full 0 缺；street 缺 21/6,860（尾缺口）。
- **修法**：对 stairs 与 full 也补边界站（street candidate 已在做，可直接复用其插值代码）：
  - 找 `sLo / sHi`；若该 s 没有现成行 → 用相邻两行 **线性插值/端点外推**（s 在首行之前→用第 1、2 行外推；在末行之后→用倒数 2 行外推；x/y/z/tx/tz 五列都做，tangent 再归一化），`round9` 后插入；保持 s 严格递增。
  - 实测：stairs 需 **20** 个（10 个 sLo + 10 个 sHi；首 cell 的 sLo 被 route.sMin=8251.5 覆盖、末 cell 的 sHi=8890.1 恰好有行）；full 需 **129** 个（64 个 sLo + 65 个 sHi）。
- 规划复算（用 old rows + 上述边界外推）：stairs/full overlap 缺 **0**、接缝无定义 **0**、接缝 max|Δy|=0。**旧数据经过这一步才第一次满足 Q-04（street 尾除外）。**
- 限制：**不得**「取最近的原始行」当端点（仍会缺 0.04–0.97 m，Q-04 fail；例如 full-043 hi 0.04、full-045 lo 0.05、full-001 hi 0.20、full-000 hi 0.20）。必须真的在 sLo/sHi 生成 station。

### F-04 · Q-07e 当前 validator 作用域过宽：full 会误报 1,175 条

- 现 `validateColliderProxyQa`（`src/world/colliderProxy.ts:1260-1275`）对**所有** `semantic==='ground' && shape.type==='ramp'` 的相邻站做：
  - `ds <= 0.05 → qa_ramp_station_spacing`
  - `|dy| > 0.30 → qa_ramp_step_dy_exceeded`
  - `atan2(|dy|,ds) > 50° → qa_ramp_slope_exceeded`
- 契约 Q-07e 原文是「每个 **stair ramp** 相邻站：Δs > 0.05；且 |Δy| ≤ 0.30」；Q-07f（≤50°）才是所有 ground ramp。full 的 1 m 站距下有 **1,175 对 |Δy|>0.30（19 cells，max 0.464；如 full-028 5773→5774 dy 0.350）**，斜率 19–25° 完全正常 → 全部会被误判。
- **必须改**：把 Q-07e 的两个检查限定为 stair ramp（`proxy.kind === 'stair-ramp'`；或传 stair 区间表）。Q-07f 保持所有 ground ramp。
- 必须同步改单测：`tests/unit/colliderProxy.test.mjs:576-584` 的 `smallStep` 与 `789-799` 的 `steep` 测试用的是 `makeDoc()`（ramp kind=`route-ground`）→ 改成 stair 语境（改 kind=`stair-ramp`）后才应触发 `qa_ramp_station_spacing`。否则改完就红。
- 说明：契约 §4.7 的「无 Δs<0.05 且 |Δy|>0.05 的竖直台阶」是**结构性**判定（现 `ramp_riser_row`，已实现）；Q-07e 是 QA 阈值，两者不同层，别混。

### F-05 · 边界插值站带来的 3 个小 Δs 站 / 20 个 Q-07h 失配，要显式豁免或源级修

- 加边界站后（规划复算）：
  - **full-043** hi：8405.86 → 8405.90，Δs **0.040**（新边界站）；
  - **full-045** lo：8459.50 → 8459.55，Δs **0.050**（新边界站）；
  - **full-050**：8658.40 → 8658.41，Δs **0.010**——**旧数据本来就有**，来自 `b1-8588-stairs-bypass` 到 8658.4 的终点与下一个 profile 行 8658.41 重叠（dy=0，同一 y）。这是 B1 数据 artifact，不是 bake 引入。
- 处理：
  - 对 043/045 的边界站：按契约 §4.7 的语义判 riser 应为「Δs<0.05 **且** |Δy|>0.05」；这两个站是插值得到的、|Δy|≈0.013/0.008（斜率 17.8°），不是 riser。**建议 QA 的 Q-07e 只对「非边界站」做 Δs>0.05 检查，并在报告里单独列 boundaryStations（含 043/045）以及全量 Δs 最小非边界站。**（若坚持「每个站 Δs>0.05」字面，则只能在 source 上删/并这两行，属于 B1 数据改动。）
  - **full-050 的 0.01 m 对**：不得在 bake 里悄悄删（N2/§8.4「不得在 bake 里悄悄改」）→ 交 B1/owner 在源级去重（或 lead 书面 waiver）。若 B1 不修，则 QA 的「full 0 个 riser 行」检查保持「非 stair 的 Δs<0.05 & |Δy|>0.05」=0（full-050 的 Δy=0，不构成 riser），并在报告 WARN。
- **Q-07h**（契约：每个 stair ramp station 必须对应 corridor-profile 的 riser=0 行，Δs≤0.01、Δy≤0.01）会和 20 个插值边界站冲突（它们不在 profile 里，Δs 0.08–0.23）。**必须把「边界站（s==sLo 或 sHi）」从 Q-07h 的 station 匹配中豁免**，并在 QA 报告记 `interpolatedStations: 20`；其余原 profile 行仍必须 0 失配。若不想豁免，就只能不加边界站 → Q-04 fail（不可接受）。

### F-06 · `PhysicsCharacterController` 的 character query 不带 filter mask；sensor 必须同时 `isTrigger`

- 代码核对：`@babylonjs/core/Physics/v2/characterController.js:1182-1208`（`_castWithCollectors`）构造 `HP_World_ShapeCastWithCollector` / `ShapeProximityWithCollector` 的 query 数组时**没有 membership/collideWith 字段**（只有 shouldHitTriggers=false、ignoreBody）。所以「给 player 的 controller.shape 设 filterCollideMask=0x000F」并不能保证它不撞 water/trigger。
- 相反，`physicsEngine.raycast(from,to,query)` 的 query 把 `[membership, collideWith]` 传给 Havok（`havokPlugin.js:2278-2301`），`pointProximity` 也有 `collisionFilter`（`2340-2358`）；shape proximity 没有 filter，只有 `shouldHitTriggers`。
- **设计**：
  - 所有 proxy 照契约设 `shape.filterMembershipMask = proxy.layer`、`shape.filterCollideMask = proxy.mask`（Q-08 要验 getter、raycast 要据此过滤）。
  - 对 `semantic ∈ {water, trigger}` 额外设 `shape.isTrigger = true`（`physicsShape.js:193-202 → HP_Shape_SetTrigger`）。character controller 的 query 是 `shouldHitTriggers:false` → 直接看不见 sensor；这弥补 mask 不被其读的问题。
  - 消费者 membership：player=`CONTACT.player=0x100`、npc 0x200、camera 0x400、probe 0x800；物理 collideMask=`RAY_MASK=0x000F`；sensor 查询用 `collideWith=SENSOR_MASK=0x0030` + `shouldHitTriggers:true`（membership 0x100/0x200）。
  - `PlayerController` 构造后调用 `applyConsumerFilter(player.controller.shape, 'player')`（新 helper）；**但真正让 water/trigger 不挡玩家的是 isTrigger**。Q-08 必须**实测**确认（不接受只看代码）。若实测发现 isTrigger 也无效：在 `instantiateCollisionDocument` 里把 sensor 单独存进不建 body 的 registry，用独立 overlap/几何查询；但这会偏离「每个 proxy 都实例化」，所以先做 isTrigger。
  - 契约 §3.3 的「为 proxies[] 每个建立静态 Havok 形状」对 water/trigger 仍是「建 shape + body，flag isTrigger」，QA 再证它不挡移动。

### F-07 · `PhysicsBody.dispose()` 不会释放 shape；旧代码每 cell 都在漏 shape

- `physicsBody.js:608-631`：`dispose(){... removeBody; disposeBody; ... this.shape = null }` — 只是解绑，不调 `shape.dispose()`。现 `streetWorld.ts:147-152`、`stairsWorld.ts:170-175` 只 `body.dispose()` + `node.dispose()`，**从未 `shape.dispose()`**；临时 ground mesh 会在 `disposeCellRecord` 里 dispose。
  - 新 loader 必须：保存 `bodies[] / shapes[] / nodes[] / tempMeshes[]`；dispose 顺序 `body → shape → tempMesh → node`；加 `disposed` 幂等位；用计数断言（创建 N 个 → dispose 后不残留：`_bodies`/`_shapes` 或物理 engine 的 body 数回到基线）。
  - 临时 `Mesh`（ramp/trimesh/convex）必须 `isVisible=false, isPickable=false`，不挂任何材质/相机；dispose 时 `mesh.dispose(false, true)`。**不要让这些临时 mesh 进 visual 统计**（`stats.glbTriangles` 只数 glTF）。
  - 旧 stairs 的 ground mesh dispose 保住了，但 body/shape 计数按 F-01 修正后要重新对账。

### F-08 · stairs 文档会超 0.24 MB 预算（360 个 rail 从 runtime 搬进数据）——预计 ~315 KB

- 契约 §8.6 预算：street ≤0.62 MB、stairs ≤0.24 MB（232,891 B）、full ≤1.57 MB；单 cell ≤250 KB。§8.6 同时说这是「记录并报告，不是新增性能门」「超过就报告原因」。但 S9 又写「bytes 记录且 ≤1.5× 当前」。按字面两者冲突，**需 owner 记录 waiver**。
- 估算（用 candidate 同款 `dump` 序列化，含 360 rail 的 sourceRef/notes/id；**未含**新端点站）：**stairs ≈ 312,901 B = 旧 155,261 的 2.02× / 预算的 1.34×**。加 20 个端点站后约 315 KB。原因：§8.5 要求 360 个 rail box 进文档，每个 ~400–500 B；旧 stairs 只有纯 ramp。
- 其它：street 212,887 B（0.51× 旧，✓）；full 估算 **689,963 B**（未含 129 端点站，约 0.70 MB，0.61× 旧 1,138,904，✓ ≤1.57 MB）；单 cell 最大仍远小于 250 KB（stairs 约 28–30 KB）。
- 建议：① QA 报告把 stairs 记为 `budget: pass-by-declared-waiver` 原因「§8.5 rails 从 runtime 搬进 data」；② 如不想 waiver：可考虑「rail 合并不改变碰撞形状」的合并（同侧相邻 3.6 m 盒并长盒——会改变护栏碰撞语义，需新 decision，不建议本轮做）；③ 不应压缩 `sourceRef`/删 notes 来凑数（来源要求必填）。
- 结论：**预算项在报告里如实报红 + 原因 + owner waiver；不要把 stair rail 挪回运行时**。

### 其它需要写进报告的当前状态数（不作门）

- 当前 stairs ramp max slope **26.57°**（stairs-10 起点 8853.52→8853.84，Δy 0.16/0.32），不是契约读时 16.7°；full 34.29°（不是 47.5°）。都 ≤50°，Q-07f 只是记录新值。
- 当前 stairs 实测：max rise **0.18**、min run **0.32**、mean rise 0.17459/0.12983/0.15541 vs 声明 0.17471/0.12979/0.15541（§9.5 PASS 线内）；riser 行计数 394/768/473 vs steps 393/767/473（Δ≤1）。
- full 旧 ramp 在 s 8658.4 有 0.01 m 站对（见 F-05）；旧 full 的 1,175 对 |Δy|>0.30 不是缺陷（Q-07e scope 问题）。
- Q-06 的 hongmen-arch 源不一致（s=1898 > sMax=1897.5；center xz 0.433 >0.25 软限）保留在 notes + WARN；不 quietly 改。
- 旧 `stats.colliderBodies` 语义混乱（street=OBB 数、full=1、stairs 无）→ §3.3 统一。

---

## 3. 目标模型（切换后）

### 3.1 layer / record

以 street-a 为例（数字是 candidate 的真实值）：

```json
"collision": {
  "format": "collider-proxy-v1",
  "bytes": 78625,
  "records": [{
    "schemaVersion": "collider-proxy-v1",
    "url": "collision/street-a.collider-proxy.json",
    "bytes": 78625,
    "sha256": "6e7d97ed25a4882e"
  }],
  "proxies": 175,
  "semanticCounts": {"ground": 1, "solid": 174, "rail": 0, "door": 0, "water": 0, "trigger": 0},
  "portals": 0,
  "overlapM": 1.2
}
```

规则（对全部 80 cell）：
- 每 cell **恰好 1 条 record**；`layer.format === record.schemaVersion === 'collider-proxy-v1'`；`record.url = "collision/<cellId>.collider-proxy.json"`（相对 `public/data`）；`record.bytes === layer.bytes === 文件真实字节数`；`record.sha256 === sha256(file).slice(0,16)`（小写 hex，与 `validate-world.mjs` 的 `sha()` 同）。
- 必写汇总：`proxies`、`semanticCounts`（6 个 key 都要，缺的填 0）、`portals`、`overlapM`。validator 逐项对文档核（`validate-collider-proxy.mjs:491-513`）。
- **删除**旧 `bodies` / `rows` / `ground`（validator `514-516` 会报 `legacy_layer_field`）。不得在 layer 上留任何旧格式字段或 `derivedFrom`。
- 不在 manifest 内联 proxies（契约 §3.1）。
- 文件写好后由 bake 重算 `cell.contentHash = sha16(JSON.stringify(cell.layers))` 与 `world.contentHash = sha16(JSON.stringify(routes))`；**不手改**（现有 `validate-world.mjs:26,90` 会验）。
- 旧文件（`street/cells/*.colliders.json`、`generated/stairs-*.collision.json`、`generated/full/*.collision.json`）留在磁盘不被引用；**B 门签收前不要删**（rollback 需要；旧文件还供 `world-src` audit 复核）。

### 3.2 文档不变式（沿用契约，不重复全文）

`schemaVersion/cellId/routeId/s/units/overlapM/proxies/portals` 按契约 §3.1、§3.2、§4–§7。具体生成值：

| route | cell 数 | proxies / cell | 合计 | semantic | portals |
|---|---:|---|---:|---|---:|
| street | 3 | a 175、b 228、c 57 | 460 | ground 3 / solid 457 | 4（b 2、c 2） |
| stairs | 11 | 00–09：35（1 ramp + 34 rail）；10：21（1 + 20） | 371 | ground 11 / rail 360 | 0 |
| full | 66 | 1（1 ramp） | 66 | ground 66 | 0 |
| **合计** | **80** | | **897** | **ground 80 / solid 457 / rail 360 / door 0 / water 0 / trigger 0** | **4** |

- trimesh = 0；所有 route 的 `overlapM=1.2`。
- `portals`：street-b = [yitianmen-fang, kongzi-denglinchu-fang]；street-c = [tianjie-fang, hongmen-arch]；其余 []。跨 cell 重复的 portal 对象必须**逐字段同值**（当前无跨 cell 重复）。
- `portals[].passable=true`（4/4）；`W≥1.5、H≥2.0` 成立（2.65/2.8、3.1/3.1、2.5/2.8、2.95/2.6）。
- 文档顶层元数据：`generator`（street 沿用 candidate 的 `"b2-street-collider-candidate v1"` 以保 sha 相等；stairs/full 用 `"b2-collision-proxy-bake v1"`）；**不写时间戳 / 不用数组下标当 id**；排序固定见 §4.6。

### 3.3 stats 与类型（`worldContract.ts`）

现在 `WorldLayer` 的索引签名已允许任意字段，但需显式类型（契约 §3.3 建议）：

```ts
export interface WorldLayer {
  format?: string
  bytes: number
  records: WorldLayerRecord[]
  triangles?: number
  // --- collision v1 optional summaries (must equal doc when present) ---
  proxies?: number
  semanticCounts?: Record<string, number>
  portals?: number
  overlapM?: number
  // legacy: bodies / rows / ground — removed after cutover
  [key: string]: unknown
}
```

- `stats.colliderBodies`（O-9）：**统一为 `proxies.length`**（street 175/228/57；stairs 35…35/21；full 1）。同时加 `stats.colliderProxies = proxies.length`（两个都写，防旧读者误读）；可选 `stats.collisionBytes = doc bytes`。**不得谎报**。
- 运行时 `LoadStats`（`zone.ts`）：`colliderBodies = instance.bodies.length`（= proxies）；`colliderBytes = instance.bytes`（顺带修 stairs 0 的 bug）；`groundTriangles` 取 ground ramp 三角数（Σ(n−1)(m−1)·2）；加可选 `colliderProxies?: number`、`collisionDocBytes?: number`（建议）。
- `worldDatabase.ts` 可保持现状（结构检查）；format 校验放 loader（运行时报 `collision_format_unsupported`）。

### 3.4 目标文件布局

```text
public/data/collision/street-a.collider-proxy.json      (78,625 B, sha16 6e7d97ed25a4882e — = candidate)
public/data/collision/street-b.collider-proxy.json      (103,961 B, sha16 7d4de8777193c572)
public/data/collision/street-c.collider-proxy.json      (30,301 B, sha16 014999603f1b34b5)
public/data/collision/stairs-00.collider-proxy.json ... stairs-10.collider-proxy.json   (11 份)
public/data/collision/full-000.collider-proxy.json ... full-065.collider-proxy.json    (66 份)
```

---

## 4. Bake 设计（新模块 + 调用点 + 每个 route 的生成规则）

### 4.1 新模块与接入点

**新文件 `scripts/collision-proxy-bake.mjs`**（纯 Node、只读已有 source；不碰 runtime；不写时间戳）。把 street candidate builder（`public/data/collision-candidate/street-candidate-build.mjs`）的核心函数**提升**进来，补齐 stairs/full。

```js
// scripts/collision-proxy-bake.mjs  —— 建议 API（导出给单测与 QA 复用）
export const COLLIDER_PROXY_FORMAT = 'collider-proxy-v1'

export function buildStreetProxyDocs(ctx)   // ctx: { worldV2, normalized, layout, rawColliders, cellColliders, overlapM }
export function buildStairsProxyDocs(ctx)   // ctx: { worldV2, profile, guardrailDesign, overlapM }
export function buildFullProxyDocs(ctx)     // ctx: { worldV2, fullProfile, profile, decisions, overlapM }
export function buildCollisionLayer(docBuf, doc)   // -> { format, bytes, records:[rec], proxies, semanticCounts, portals, overlapM }
export function serializeColliderDoc(doc)          // candidate 同款 dump(doc) + newline（保 street sha 相等）
export async function adoptColliderProxyV1(worldV2, ctx, options)
//   options: { routes: Set<'street'|'stairs'|'full'>, stage: boolean }   // 来自 env，见 §6
```

**调用点**：`scripts/build-world.mjs` 的 `applyV4Overlay(...)`（现 607 行）之后、`worldV2.contentHash = sha(JSON.stringify(worldV2.routes))`（现 608 行）之前：

```js
const v4Summary = await applyV4Overlay(worldV2, { data, io, sha, layerRecord, profile })
// B2 adoption (new): 仅当 env B2_COLLISION_ROUTES 非空时动作
await adoptColliderProxyV1(worldV2, { dataDir: data, root, sha16: sha, decisions, profile }, {
  routes: resolveCollisionRoutes(process.env.B2_COLLISION_ROUTES),     // [] = legacy / 全不切
  stage: process.env.B2_COLLISION_STAGE === '1',
})
worldV2.contentHash = sha(JSON.stringify(worldV2.routes))
// B2_COLLISION_STAGE=1 → 写 world.v2.b2.json，不写 world.v2.json；否则照旧写 world.v2.json
```

- 输入用**已落盘 / 本次已生成**的：`public/data/generated/street.normalized.json`（lane.points 245 行，末行 1896.6）、`public/data/street/street-layout.json`、`public/data/street/street-colliders.json`（raw index）、`public/data/street/cells/street-*.colliders.json`（候选的输入）、`public/data/corridor/profile.json`（arrays + lats + crossSectionDy + stairSections）、`public/data/generated/full-profile.json`（B1 候选全路线）、`world-src/decisions/data-repairs.json` + 新 decision 文件、`world-src/sources.json`。全部以「bake 时的 sha」记进 `evidence/b2-adoption-build.json`（无时间戳）。
- **只用 bake 一次生成**：不要在运行时 / 单独脚本里再算一遍顺序/坐标；QA 只读落盘文档。
- **顺序**：street → stairs → full（或按 routes 入参）；每个 route 要么整条切换、要么整条不动（§8.6「按 route 原子切换」）。不得出现同 route 混格式。
- **新 source/decision 注册（O-6）**（先改 ledger 再 bake）：
  - `world-src/sources.json` 追加 `stairs-guardrail-design`：`role:'collision-design'`、`confidence:'designed'`、`license:'MIT-project-original'`、`path:'world-src/collision-design/stairs-guardrail.json'`（新文件；写公式 + 每 cell rails 数，便于 pointer）。`worldSources` 会自动读 ledger 计算 bytes/sha256（`build-world.mjs:352-356`）。
  - 新文件 `world-src/decisions/b2-collision.json`：含 `{id:'b2-stairs-guardrail-candidate', status:'candidate-pending-field-validation', confidence:'designed', ...}`。`build-world.mjs` 现在只读 `data-repairs.json`（24 行），要新增读取并 spread 进 `worldV2.decisions`（`598` 行）；`validate-world.mjs:60-62` 要求每个 decision 有 id/status/confidence。`validate-collider-proxy.mjs` 的 decisionIds 解析会读 `world.decisions` + `world-src/decisions/*.json`，两处都看得到即可。
  - rail 的 `sourceRef`：`{sourceId:'stairs-guardrail-design', confidence:'designed', license:'MIT-project-original', pointer:'/cells/<cellId>', decisionIds:['b2-stairs-guardrail-candidate']}`；`notes`：`B2 QA guardrail candidate; replace with source-derived rail artwork/collision in C.`。
- **不要动**：`world-src/decisions/data-repairs.json` 里 B1 的既有 decision 内容；不要给 full 造 decision（除非 D-01b）。

### 4.2 street（3 cells → 460 proxies + 4 portals）

直接复用 candidate builder（已验证 sha/字段/来源/归属），不要重写一份「差不多」的：

- `public/data/collision/street-a.collider-proxy.json` 78,625 B / sha16 `6e7d97ed25a4882e` / 175 proxies（174 box + 1 ramp）；
  `street-b` 103,961 B / `7d4de8777193c572` / 228（227 + 1）+ 2 portals；
  `street-c` 30,301 B / `014999603f1b34b5` / 57（56 + 1）+ 2 portals。
- 保真：box 的 `center/halfExtents/yawRad` 逐位拷贝源 OBB（`street/cells/<cell>.colliders.json#/colliders[]`）；`semantic:'solid'`、`layer:2`、`mask:3840`；`kind` 原样；`id = <cellId>:box:<oldId>`；`groupId=bayId`；`sourceRef.pointer` 是 **raw** `street-colliders.json#/colliders/<i>`（按旧 id 查，不是 per-cell index）。
- ground ramp：`id <cell>:ramp:street-ground`、`kind street-ground`、`lats [-2.7,0,2.7]`、`dys [0,0.035,0]`；`sLo/sHi` 用 route clamp + 端点线性插值；`sourceRef pointer '/lane/points'`（指 raw `street-colliders`；rows 用 normalized 修复后 lane）；`decisionIds`：与 1874.6–1896.6 相交的 cell 加 `hairpin-chord-candidate`（= street-c）；其余 []。
- portals：由 `street-layout.json#/portals` 按 §7.3 映射（`clearWidthM ← portalWidthM`，**不要**读 `openings[].clearWidthM`）；`yawRad ← street-colliders.openings` 同 id；`passable ← open`；`sourceRef pointer '/portals/{i}'`；按公式归属、同对象跨 cell 同值；hongmen 的源不一致 notes + WARN 保留。
- **street-c 尾缺口**：candidate 的 `buildGround` 在 `sHi > lastGuideS` 时**不补端点、不外推**（coveredHi=1896.6；notes 记明）→ Q-04 现有 21 列缺。B1 修源后自动补上 1897.5（或降 sMax），重跑 bake 即可。**不要把 gap 吞掉。**
- 验收：bake 出的 street 3 份 doc 与 candidate **byte-identical**（sha 相等），才算「复用成功」。

### 4.3 stairs（11 cells → 371 proxies：11 ramp + 360 rail）

**ramp（每 cell 1 条）**：
- rows 来自 **raw** `corridor/profile.json#/arrays` 的 `riser===0` 行，取 `sLo=max(route.sMin, cell.s0−1.2)`..`sHi=min(route.sMax, cell.s1+1.2)` 内，**再补边界插值站（§4.5）**。
- `lats=[-2.3,0,2.3]`、`dys=[0,0.018,0]`。
- proxy：`id '<cell>:ramp:stair-ramp'`、`kind:'stair-ramp'`、`semantic:'ground'`、`layer:1`、`mask:3840`；`sourceRef:{sourceId:'corridor-profile',confidence:'designed',license:'MIT-project-original',pointer:'/arrays',decisionIds:['stairs-riser-omit']}`。
- 不得把 riser 行加回来；不得读 visual stairs GLB。
- 长度预算：每 cell rows = old rows + 0~2 个边界站。

**rail（从 `stairsWorld.ts:131-153` 逐字搬到 bake）**：

```text
WALL_LEN = 3.6
for (let s = cell.s0 + 1.6, k = 0; s < cell.s1; s += WALL_LEN, k++):
  a = guideAtS(s);  b = guideAtS(min(cell.s1, s + WALL_LEN))
  cx = (a.x + b.x) / 2;  cy = (a.y + b.y) / 2 + 0.62;  cz = (a.z + b.z) / 2
  yaw = atan2(b.x − a.x, b.z − a.z)
  nx = −a.tz;  nz = a.tx
  for side in [−1, +1]:
    center = [cx + nx*2.48*side, cy, cz + nz*2.48*side]
    shape  = { type:'box', center, halfExtents:[0.07, 0.7, WALL_LEN/2 + 0.2], yawRad: yaw }
    // semantic rail / layer 4 / mask 3840 / kind guardrail
```

- **`guideAtS(s)` 必须复刻旧 `createCorridorGuide(...).atS(s)` 的语义**：`corridorAtS → corridorRowAtS` = **lower_bound（第一个 `rows.s >= s` 的行）**，不是线性插值；且 `clamp(s, route.sMin, route.sMax)`。用插值会改 a/b 坐标 → 护栏位置/yaw 偏移，不是「逐字搬」。stairs 用 **raw** corridor profile 的 guide（`route.guide.url = corridor/profile.json`）。
- 数量（按当前 11 cell 边界算）：**360** = stairs-00..09 各 34 + stairs-10 20。旧契约里「2-cell 52 个」已过时。bake 断言：`for (s=cell.s0+1.6; s<cell.s1; s+=3.6)` 的迭代数 ×2 = 该 cell 的 rail 数。
- id（稳定、非下标）：`<cellId>:box:guardrail-L-<k>` / `<cellId>:box:guardrail-R-<k>`，`k` = 该 cell 内的步序号 00,01,…（L/R 用同一 k，或各自计；写死一种并在测试固化）；`groupId: '<cellId>:guardrail'`；`notes` 见 §4.1。
- **oracle 对照**：再用旧公式（`guide.atS` + 相同循环）在 Node 里现算 360 个 old box，与 bake 出的 `center/halfExtents/yawRad` 逐一比：max |Δ| 应为 0（或 ≤1e-9 舍入）；这就是「逐字搬」的证据。该 oracle 断言放 `scripts/collision-proxy-bake` 的 dry-run 或单测。
- 不给 full 造 rail（D-01）；不给 street 造 rail。

### 4.4 full（66 cells → 66 ramp；无 rail/portal）

- rows：`public/data/generated/full-profile.json#/arrays`（B1 候选 profile）的 `riser===0` 行，取 `sLo..sHi` + 边界插值站（§4.5）。
- `lats=[-2.3,0,2.3]`；`dys` 从 `profile.crossSectionDy` 按 `profile.lats` 查同值列 → 读时 `[0,0.035,0]`（不要硬编码 0.018）。
- proxy：`id '<cell>:ramp:route-ground'`、`kind:'route-ground'`、`semantic:'ground'`、`layer:1`、`mask:3840`；`sourceRef:{sourceId:'corridor-profile',pointer:'/arrays',confidence:'designed',license:'MIT-project-original',decisionIds:[…]}`。
- **decisionIds 规则**（必须可解析且「不冤不漏」）：
  - 候选决定只算**已生效**的：`status === 'candidate-pending-field-validation'`（`build-world.mjs:454,495,529` 就是这么筛的）；superseded/rejected 一律不写。
  - 取所有 `fullBypasses` / `fullCurves` / `fullStairSmooths` 的生效项（当前 23 条），若 `d.fromS <= sHi && d.toS >= sLo` 就加进该 cell 的 decisionIds（按 id 字典序去重）。
  - 再加 `hairpin-chord-candidate`：应用区间是 `[1874.6, fullExtensionToS=1914]`（不是 street 的 1896.6）；与 `[sLo,sHi]` 相交的 cell 写（现读只有 full-009）。
  - 归一化：同一 cell 的 decisionIds 按 id 排序去重；QA 用同规则独立复算，0 失配。
- `notes`：`B1/B2 candidate profile; not runtime-accepted`（或等价；不许省略候选身份）。
- 不给 full 造 portal（4 个 portal 全在 street，按 sRange 公式本来也不与 full 相交）。
- 端点：full 的 sLo/sHi 用 route clamp：full-000 sLo=0、full-065 sHi=10412.2（正好有行），其余 64+65 个边界站。

### 4.5 边界插值站（stairs 20 + full 129；street candidate 已有）

统一 helper（放进 bake 模块并被 QA / 单测复用；输入=`rows{s,x,y,z,tx,tz}`，输出新 rows）：

```text
function addBoundaryStations(rows, sLo, sHi, eps = 1e-9):
  out = []  // 按 s 升序
  if (sLo < rows.s[0] - eps) out.push(station(rows, sLo))       // 首两行线性外推
  for i in rows: if rows.s[i] >= sLo - eps && rows.s[i] <= sHi + eps: out.push(rows[i])
  if (sHi > rows.s[last] + eps) out.push(station(rows, sHi))      // 末两行线性外推
  assert strictly increasing (after round9)
  return out

function station(rows, s):
  i = 0 if s <= rows.s[0] else (n-2 if s >= rows.s[n-1] else 满足 rows.s[i]<=s<=rows.s[i+1] 的 i)
  t = (s - rows.s[i]) / (rows.s[i+1] - rows.s[i])
  for key in x,y,z,tx,tz: v = rows[i][key] + (rows[i+1][key] - rows[i][key]) * t
  (tx,tz) ← normalize ; round9(s,x,y,z,tx,tz)
```

- 触发条件用**严格比较**（s 与最近已有行差 ≤1e-9 视为已有，不重复插）；插完检查 `s` 严格递增、Δs≤5、无「Δs<0.05 且 |Δy|>0.05」的 riser（边界站不构成 riser）。
- 计数：stairs 20（10 lo + 10 hi），full 129（64 lo + 65 hi）。**每个 cell 最多 2 个新站；不要给 s 已在范围内的 cell 重复加。**
- QA 报告必须单列这些 station：`interpolatedStations: [{cellId, s, role:'sLo'|'sHi'}]`（共 149 个），并说明来自边界插值（不是 source row）。Q-07h 只检查非边界站。
- 若之后 B1 改 cell 边界或 profile 行，这两个数字会变：bake 不 hardcode，全部从 `cell.s`、`route.streaming.groundOverlapM` 现算。

### 4.6 排序 / 舍入 / 序列化 / 确定性

- **proxies 排序**：ground ramp 在前（按 `rows.s[0]`）；其余按 `id` 的 UTF-16 code-unit 字典序（用 `<`，不要 `localeCompare`）。**portal** 按 `(s, id)`。每个 cell 内 `id` 唯一。
- **id 稳定**：`<cell>:ramp:street-ground` / `<cell>:ramp:stair-ramp` / `<cell>:ramp:route-ground`；`<cell>:box:<oldId>`；`<cell>:box:guardrail-{L,R}-<k>`。禁止数组 index 当 id，禁止随机数、UUID、时间戳。
- **数字**：box 字段原样 copy（不四舍五入）；插值站与 guardrail 计算值 `round9`；写 JSON 的数值用 JS 默认序列化（无 NaN/Infinity 经过 validator 检查）。
- **序列化**：沿用 candidate 的 `dump()`（leaf 数组 inline、对象 2 空格、末尾换行）→ street candidate 的 sha 才能保持不变。stairs/full 同款（不要换 `JSON.stringify(x,null,2)`，否则 bytes 会变）。
- **确定性**：文档内不得有 `Date.now()`/随机；bake 连跑两次 → 80 个 `sha16` 全等；`world.contentHash` 也相等（`generatedAt` 不在 hash 内）。建议 bake 产物写 `evidence/b2-adoption-build.json`：输入 sha、每 doc bytes/sha、proxies/semantic 统计、interpolated station 数、rail 数、budget 判定；不含时间戳（或时间戳仅由外层信封写）。
- 注意 `build-world.mjs:596-610` 的 `generatedAt: new Date().toISOString()` 仍每次变化——这不在 Q-10 的「collision doc sha 相同」要求里；报告只比 doc sha 与 contentHash。

### 4.7 预算 / 数量对账（bake 后要自动进 QA 报告）

| route | 旧 bytes | v1 预计 bytes | 预算 | 结论 |
|---|---:|---:|---:|---|
| street | 414,426 | 212,887（candidate 真实） | 621,639 | PASS（0.51×） |
| stairs | 155,261 | **≈315,000**（估；360 rails） | 232,891 | **OVER**（≈1.35×）→ §10 D-04 waiver / 原因 |
| full | 1,138,904 | **≈700,000**（估；129 端点站） | 1,571,617 | PASS（≈0.61×） |
| 合计 | 1,708,591 | ≈1.23 MB | — | 单 cell ≤250 KB（估计最大 stairs ≈30 KB） |

- 估算方法：candidate 同款序列化 + 真实旧 rows（含 360 rail 的 sourceRef/notes/groupId），**未含**新端点站。QA 必须写**实测**，替换本表估算。
- 预算不是新增性能门但有 S9 字面；报告行应为：`budget: { pass:boolean, reason, waiver:'D-04'|null }`，由 lead 在 `docs/gates/B.md` 记 waiver 文本。

---

## 5. 运行时：loader 与 Havok proxy 实例化

### 5.1 新模块 / 函数 / 类型

**新文件 `src/world/physicsWorld.ts`**（纯实例化；不 fetch、不读 guide；可被 B3 的 collision layer loader 复用）：

```ts
import type { Scene } from '@babylonjs/core/scene.js'
import type { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody.js'
import type { PhysicsShape } from '@babylonjs/core/Physics/v2/physicsShape.js'
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js'
import type { ColliderProxyDocument, ColliderSemantic } from './colliderProxy'
import type { WorldCell, WorldRoute } from './worldContract'

export type CollisionErrorCode =
  | 'collision_layer_missing' | 'collision_format_unsupported' | 'collision_record_count'
  | 'collision_record_schema_mismatch' | 'collision_fetch_failed' | 'collision_json_invalid'
  | 'collision_binding_mismatch' | 'collision_unsupported_shape'

export class CollisionDocumentError extends Error {
  readonly code: CollisionErrorCode
  readonly cellId: string
  constructor(code: CollisionErrorCode, cellId: string, message: string) { super(message); ... }
}

export interface CollisionCellInstance {
  cellId: string
  document: ColliderProxyDocument
  bytes: number
  bodies: PhysicsBody[]
  shapes: PhysicsShape[]
  nodes: TransformNode[]
  tempMeshes: Mesh[]
  proxies: number
  semanticCounts: Record<ColliderSemantic, number>
  groundTriangles: number
  trimeshTriangles: number
  dispose(): void
}

export function assertCollisionDocumentBinding(doc: unknown, cell: WorldCell, route: WorldRoute): asserts doc is ColliderProxyDocument
export function instantiateCollisionDocument(scene: Scene, doc: ColliderProxyDocument, bytes?: number): CollisionCellInstance
export function disposeCollisionCellInstance(inst: CollisionCellInstance): void
export function rampMeshData(shape: RampShape): { positions: Float32Array; indices: Uint32Array }
export function applyConsumerFilter(shape: PhysicsShape, consumer: 'player' | 'npc' | 'camera' | 'probe'): void
```

**新文件 `src/world/collisionLoader.ts`**（fetch + binding + 过渡期按 format 分发；签收后只剩 v1）：

```ts
export async function loadCollisionCell(scene: Scene, cell: WorldCell, route: WorldRoute): Promise<CollisionCellInstance>
export async function loadCollisionDocument(cell: WorldCell, route: WorldRoute): Promise<{ doc: ColliderProxyDocument; text: string; bytes: number }>
```

**常量不要另造**：`LAYER / CONTACT / RAY_MASK / SENSOR_MASK / SOLID_MASK / BLOCKING_MASK / SEMANTIC_LAYER / SEMANTIC_MASK` 全部从 `src/world/colliderProxy.ts` 引。契约建议的 `src/world/collisionConstants.ts` **不要新建**（会形成第二份真源；已有等价导出）。

### 5.2 加载步骤（契约 §3.3.1–6 的落地）

```text
loadCollisionCell(scene, cell, route):
  1) layer = cell.layers.collision；null → CollisionDocumentError('collision_layer_missing')
  2) layer.format !== 'collider-proxy-v1' →
       过渡期: 若 format ∈ 3 个 legacy 且 legacy 分支还在 → 旧 builder（临时）
       否则   → CollisionDocumentError('collision_format_unsupported')        // 永不 fallback
  3) layer.records?.length !== 1 → 'collision_record_count'
     rec0.schemaVersion !== 'collider-proxy-v1' → 'collision_record_schema_mismatch'
  4) fetch('./data/' + rec0.url)：!res.ok → 'collision_fetch_failed'
     text = await res.text()；JSON.parse 失败 → 'collision_json_invalid'
     (可选便宜检查: text.length === rec0.bytes；sha 由 validator 验，运行时不算)
  5) assertCollisionDocumentBinding(doc, cell, route)：
       doc.cellId === cell.id
       doc.routeId === route.id
       doc.s 两元数组，|doc.s[0]-cell.s[0]| ≤ 1e-9 且 |doc.s[1]-cell.s[1]| ≤ 1e-9
       doc.units === 'm'
       doc.overlapM === route.streaming.groundOverlapM
       Array.isArray(doc.proxies) && doc.proxies.length >= 1
       （上面任一失败 → 'collision_binding_mismatch'；doc.portals 至少是数组）
  6) return instantiateCollisionDocument(scene, doc, text.length)
  // doc 的 schema / 语义 / sourceRef 等静态正确性由 validator 在 CI 验；运行时只做 top-level binding。
```

- **失败即 cell.failed，不 step、不 fallback**：`loadCell` 的 promise reject → 不写入 `loaded` ⇒ `isCovered(s)`===false ⇒ `app.fixedTick` 在 `472-475` 提前 return（不 step 玩家）⇒ `simulate()` 会抛 `CollisionDocumentError`（QA 断言 code）。**绝不** catch 后去用旧格式/GLB/guide 补。
- 建议 zone runtime 加 `failed: Map<cellId, CollisionDocumentError>`：`tickStreaming` 对 failed cell 不再每帧重试（现在 `pending` 一删每帧又 load、会日志刷屏）；`ensureCoverage` 直接抛已存错误。这是一个小状态，不引入完整 B3 state machine。
- 过渡期 legacy 分支：放 `src/world/legacyCollision.ts`（把 street/stairs 旧 builder + guard 循环整体搬过去，仅 `layer.format ∈ legacy` 时由 loader 调）；签收后**整文件删掉**。这样最终 loader 只有 v1；「单一路径」的契约目标不被过渡期妥协。

### 5.3 shape → Havok 的逐类型映射（必须照此，特别注意 F-01）

统一约定：**一个 proxy 一个 `TransformNode`（放在原点、不旋转）+ 一个 `PhysicsBody(STATIC)` + 一个 shape**；所有几何坐标都取文档里的**世界坐标**（= 相对 identity body 的局部坐标）。不要沿用旧代码「node 搬到 center + 再转 yaw + shape 给局部 half」那套（它把 extents 搞错了）。

| shape.type | Havok 类 | 构造（世界坐标） |
|---|---|---|
| `box` | `PhysicsShapeBox` | `new PhysicsShapeBox(new Vector3(cx,cy,cz), Quaternion.FromEulerAngles(0, yawRad, 0), new Vector3(2*hx, 2*hy, 2*hz), scene)` — **extents=总尺寸=2×halfExtents** |
| `cylinder` | `PhysicsShapeCylinder` | `new PhysicsShapeCylinder(new Vector3(cx, cy−h/2, cz), new Vector3(cx, cy+h/2, cz), radius, scene)`（轴固定 +Y） |
| `capsule` | `PhysicsShapeCapsule` | `new PhysicsShapeCapsule(new Vector3(...a), new Vector3(...b), radius, scene)` |
| `convex` | `PhysicsShapeConvexHull` | 临时 Mesh 的 POSITION = points（世界坐标，4–64 点）；不需要索引（MeshAccumulator `needIndices=false`） |
| `ramp` | `PhysicsShapeMesh` | `expandRampGrid(shape)` → strip mesh（§5.4） |
| `trimesh` | `PhysicsShapeMesh` | 临时 Mesh：vertices=世界坐标，indices 三角；初版 0 个（若出现按 schema/QA 规则） |

统一代码骨架：

```ts
const node = new TransformNode('col:' + doc.cellId + ':' + proxy.id, scene)   // identity: position 0, no rotation
const built = buildShapeForProxy(scene, proxy)        // { shape, mesh? }
const body = new PhysicsBody(node, PhysicsMotionType.STATIC, false, scene)
body.shape = built.shape
built.shape.filterMembershipMask = proxy.layer       // 校验过 == SEMANTIC_LAYER[proxy.semantic]
built.shape.filterCollideMask = proxy.mask            // 3840 (blocking) / 768 (sensor)
if (proxy.semantic === 'water' || proxy.semantic === 'trigger') built.shape.isTrigger = true
// 记录到 inst.bodies/shapes/nodes/tempMeshes
```

- **不要**在 node 上设 position/rotation（保持 identity）。可以共享一个 origin node？不：一 proxy 一 node 保证 dispose 一一对应（且避免共享 node.onDispose 连带释放）。
- `PhysicsMotionType.STATIC`，`new PhysicsBody(node, STATIC, false, scene)` 与旧代码一致；不需要 mass 属性。
- shape 的 `filterMembershipMask / filterCollideMask` 要在 `body.shape = shape` **之后**设（Havok `HP_Shape_SetFilterInfo(shape._pluginData)` 依赖已创建的 shape；getter 可回读断言）。
- `yawRad`：用 `Quaternion.FromEulerAngles(0, yawRad, 0)`（与旧代码一致、等价 `R_y`，契约 §2「不要翻符号」）。必须用 fixture 验：对真实 street box 复算 `boxAabb` 与 Havok 的 `shape.getBoundingBox()` 对得上（≤0.002 m；getBoundingBox 是局部盒，需按 yaw 自己算，见 §7 Q-08 的断言）。
- F-01 的 2× 一定要有独立单测（不要只靠「代码看起来对」）。

### 5.4 ramp / trimesh 的临时 mesh（展开公式用现成 `expandRampGrid`）

`src/world/colliderProxy.ts:297-313` 的 `expandRampGrid(shape)` 已经做了：tangent 归一化 → `nx=−tz, nz=tx` → `P(i,j)=(x_i+nx·lat_j, y_i+dys_j, z_i+nz·lat_j)`。复用它，**不要再写一份展开数学**。

```ts
export function rampMeshData(shape: RampShape) {
  const grid = expandRampGrid(shape)            // [n][m][x,y,z]
  const n = grid.length, m = grid[0].length
  const positions = new Float32Array(n * m * 3)
  for i,j: positions.set(grid[i][j], (i*m + j) * 3)
  const indices: number[] = []
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < m - 1; j++) {
    const a = i*m + j, b = a + 1, c = (i+1)*m + j, d = c + 1
    indices.push(a, b, c, b, d, c)                // 契约 §4.5：lats 升序 → 法线 +Y
  }
  return { positions, indices: Uint32Array.from(indices) }
}
```

- mesh 造法：`const mesh = new Mesh('colmesh:'+proxy.id, scene); const vd = new VertexData(); vd.positions = positions; vd.indices = indices; vd.applyToMesh(mesh, true); mesh.isVisible=false; mesh.isPickable=false; mesh.checkCollisions=false;`。**不设 material/不加入渲染统计**。trimesh 的 vertices/indices 同理；convex 只给 positions（无 index）。
- 场景手性：生产 `quality.ts:99` 设了 `scene.useRightHandedSystem = true`；Havok 的 `MeshAccumulator`（`havokPlugin.js:78-104`）在 RH 下**保持** index 顺序、在 LH 下会反转 → **QA 的 NullEngine 场景也必须设 `scene.useRightHandedSystem = true`**，否则法线/内部优化会翻转。fixture 断言：地面射线从 +Y 方向能命中（若背面不可命中会立刻暴露）。
- 三角数：`groundTriangles = Σ over ground ramps (n−1)(m−1)·2`（street-a ramp 83 站×3 列 → (83−1)(3−1)·2=328；以 bake 实际为准）。这个数字进 `LoadStats.groundTriangles`（旧值来自 mesh.getTotalIndices/3）。
- 性能：street-b 228 proxies / 一个 cell：Havok mesh 1 个（ramp）+ 227 个 box；stairs 35；全量 897 都是静态。实例化在 cell load 时一次完成（旧代码同样）。建议 `instantiate` 计时写入 `LoadStats.physicsMs`（现在是 0）。

### 5.5 过滤 / consumer / 接触

- 契约 §5.3 的 `contactsMatch` 已存在（`colliderProxy.ts:450` 区）：先用它写「纯真值表」单测；真实 Havok 用 Q-08。
- 消费者 membership：player=`CONTACT.player`（0x100）、npc 0x200、camera 0x400、probe 0x800；物理 collideMask=`RAY_MASK`（0x000F）；sensor 查询 `SENSOR_MASK`（0x0030）。
- **character controller 的 mask 局限（F-06）**：`app.ts` 的 `new PlayerController(...)` 之后（约 204-205 行）调 `applyConsumerFilter(player.controller.shape, 'player')`；并注释写明「CC 内部 shape query 不走 filter；sensor 靠 shape.isTrigger=true 隔离；PROBE/CAMERA 的 raycast 才由 mask 过滤」。
- **探头（probe）**：`physicsEngine.raycast(from, to, { membership: CONTACT.probe, collideWith: RAY_MASK, shouldHitTriggers: false })`（Havok raycast 用 `IRaycastQuery`，`havokPlugin.js:2278-2301`）。
- **sensor overlap**：`physicsEngine.pointProximity({ position, maxDistance: 0.01, collisionFilter: { membership: CONTACT.player, collideWith: SENSOR_MASK }, shouldHitTriggers: true })`（pointProximity 有 collisionFilter，`2340-2358`）；或 `raycast(..., shouldHitTriggers: true)` 近似——报告里写清方法。`shouldHitTriggers:false` + `collideWith:RAY_MASK` → 不命中 water/trigger。
- 相机 spring arm 目前不存在（app 用 FreeCamera），camera 通道只进表与 QA 真值，不新增玩法。

### 5.6 dispose（防泄漏，F-07）

```ts
function disposeCollisionCellInstance(inst) {
  if (inst.disposed) return
  for (const b of inst.bodies) b.dispose()
  for (const s of inst.shapes) s.dispose()
  for (const m of inst.tempMeshes) m.dispose(false, true)
  for (const n of inst.nodes) n.dispose()
  inst.disposed = true
}
```

- 调用点：`disposeCellRecord`（street/stairs）里替换原来的 `for (const b of rec.bodies) b.dispose() + rec.ground.dispose()`；unload 与 "disposed while loading" 分支都走它。**不要** double-dispose（`dispose` 的幂等位）。
- QA 断言：进入一个 zone 加载 N cell → 记 `bodies/shapes` 计数 → unload → 计数回到加载前（可用 `scene.getPhysicsEngine().getPhysicsPlugin()._bodies.size` / `_shapes.size` 或自己记）。旧代码从没 `shape.dispose`，这是**新增**的收益，报告里记一句。
- 若 visual 加载在 collision 之后失败：要在 catch 里 `collision.dispose()`（资源要嘛都成功要嘛全释放）。

### 5.7 zone runtime 的改动清单

**`src/game/streetWorld.ts`**：
- 删：碰撞用的 `PhysicsShapeBox/PhysicsShapeMesh/PhysicsBody/PhysicsMotionType/Quaternion` import、`buildStreetGround`（275-310）、`115-124` 的 OBB 循环、`111-114` 的 ground body；
- `LoadedCell`：`ground/bodies/nodes` → `collision: CollisionCellInstance`（保留 `meshes/spec/bytes/triangles`）；
- `loadCell`：`const collision = await loadCollisionCell(scene, spec, route)`（在 visual 之前或之后都行；失败即 reject，不进 loaded），随后照旧 ImportMeshAsync；
- `bytes = spec.layers.visual!.bytes + collision.bytes`；`stats.colliderBodies = collision.bodies.length`；`colliderBytes = collision.bytes`；`groundTriangles = collision.groundTriangles`；notes 里的 P1 描述换成 v1 事实。
- **guide 仍用于导航**（`spawn / lowestAllowedY / guide.nearest`）——契约只禁止用 guide 造碰撞，不禁止用它导航。

**`src/game/stairsWorld.ts`**：
- 删：`StairsCollision`（23-29）、`buildStairsGround`（269-300）、guard 循环（131-153）、`WALL_LEN`、`PhysicsShapeMesh/Box` 等；`88` 的 fetch 换成 `loadCollisionCell`（仍先 `fetchJson(guide)` + `createCorridorGuide` 供导航/出生）。
- `LoadedCell`/`disposeCellRecord`/`stats` 同 street；修 `colliderBytes`（原 0）与 `bytes` 含 collision。
- **full 也走这个函数**：改动同时作用于 full（它的 guide 是 `generated/full-profile.json`）；full 不生成 rail（§4.3/D-01）。e2e 看 full 的走测结果。
- `docs/plans/B3-streamer-v2.md` 的 future collisionLoader 在接 B3 时复用 `instantiateCollisionDocument`；本轮不动 streamer。

**`src/game/app.ts`**：
- 204-205 后 `applyConsumerFilter(this.player.controller.shape, 'player')`。
- `loadWorldDatabase()` 调用改成按 preview param：`const worldUrl = (HAS_E2E_ADAPTER && query.get('collision') === 'b2') ? './data/world.v2.b2.json' : './data/world.v2.json'`（仅 dev/E2E；production 不生效）。
- 409 的 `colliderBodies` 文案沿用；`stats.groundTriangles` 等已有；不新增 debug global（QA fixture 自建 window 自己的 hook，不碰 `__openworld`）。

**`src/game/zone.ts`**：加可选 `colliderProxies?: number`、`collisionDocBytes?: number`；注释 `colliderBodies = proxies.length`。
**`src/game/data.ts`**：`StreetCollider` 在旧 street 分支删除后不再被用（`StreetColliderData` 仍被 guide 用）→ 签名清理放 cutover 的同一 commit。`StairsCollision` 随旧 stairs 删。
**`src/world/worldDatabase.ts`**：不用改（结构校验足够）；如想早报，可只查 `layer.format === 'collider-proxy-v1'` 在 loadWorldDatabase 抛错——**不建议**（表现层会先炸；loader 的 cell.failed 更符合契约）。

---

## 6. Flag、分段切换、rollback

### 6.1 Flag 表（全部临时；B2 签收后删）

| 名称 | 位置 | 取值 | 作用 |
|---|---|---|---|
| `B2_COLLISION_ROUTES` | build env（`build-world.mjs`） | 空 / `street` / `stairs` / `full` / 逗号 list / `all` | 本轮 bake 把哪些 route 的 collision 层换成 v1。**空 = 完全 legacy 行为不变**（除 generatedAt）；未列入的 route 保持旧格式。非法值 throw。 |
| `B2_COLLISION_STAGE` | build env | `1` | 写 **staged** `public/data/world.v2.b2.json`（docs 仍写 `public/data/collision/`），**`world.v2.json` 不动**；用于 QA / preview。 |
| `?collision=b2` | dev/E2E URL（仅 `HAS_E2E_ADAPTER` 时生效） | `b2` | `loadWorldDatabase('./data/world.v2.b2.json')` 预览 staged world。production build 不认（`HAS_E2E_ADAPTER=false`）。 |
| `layer.format` | runtime（过渡） | `collider-proxy-v1` vs 3 个 legacy | loader 按 format 选择：v1 → 新；legacy → 旧 builder（过渡）；其他 → error。**不是 fallback**：声明 v1 后任何失败都 throw，不会试 legacy。 |
| —（无） | runtime per-cell | — | **不设** per-cell / per-proxy 灰度、不设「v1 失败回落旧格式」。契约 §3.3.1 明令禁止。 |

- 约束：`B2_COLLISION_ROUTES` **不允许**同一 route 只换一部分 cell（bake 内 assert：该 route 的 p 要么全换要么全不换）；也不允许 `all` + `STAGE=0` 却有任何 route 仍旧格式（bake 结束时 assert）。
- **没有常驻生产 kill switch**：签收后 v1 loader 只认 v1；出问题走 §6.3 的代码/artifact rollback，不是运行时切回旧格式。
- 说明：不需要额外的「开关字段」进 manifest——`layer.format` 本身就是每个 route 的唯一真值；不要发明 `world.collisionV1: true` 之类的字段（契约没定义，会成第二事实源）。

### 6.2 分阶段执行（S0–S6，每步有证据）

- **S0 baseline（不改行为）**：commit/tag `b2-adoption-pre`；`cp public/data/world.v2.json baselines/world.v2.pre-b2.json`（记全量 sha256 + contentHash `13b2de90e1084d6c`）；记 3 条 route 的旧 bytes、旧 record sha、旧 `colliderBodies`；跑 `npm run check` + smoke（street/stairs）并写 `evidence/b2-adoption-baseline.json`。**旧 collision 文件不删。**
- **S1 stage bake**：`B2_COLLISION_ROUTES=all B2_COLLISION_STAGE=1 node scripts/build-world.mjs` → 80 份 docs + `world.v2.b2.json`。断言：`world.v2.json` 的 sha 与 S0 相同；staged manifest 里 80/80 是 v1。
- **S2 静态校验（staged）**：`node scripts/validate-collider-proxy.mjs --world public/data/world.v2.b2.json --qa --report test-results/b2-collider-validation.json`；`node scripts/b2-collider-qa.mjs --world public/data/world.v2.b2.json --static-only`（§7）。必须 0 error 才前进（Q-04/Q-05 的 blocker 若还在，这里就是 STOP 点）。
- **S3 Havok QA + preview**：起 dev server；`node tests/b2-collider-qa.mjs`（打开 QA fixture；Q-05/Q-06/Q-08/Q-09，约 31.6 万条射线 + 90 个走测 fixture；见 §7）。预览 `/?zone=street&collision=b2` 等（street/stairs/full）用现有 `smoke`/`probe` 改 URL 跑一轮。汇总 `test-results/b2-collider-qa.json` → 复制到 `evidence/`。
- **S4 逐 route 切 canonical**（推荐；也可直接 S5 一次切）：
  - `B2_COLLISION_ROUTES=street node scripts/build-world.mjs` → smoke street → `validate-collider-proxy --qa --allow-non-v1`（此时 stairs/full 还是 legacy，validator 需要 `--allow-non-v1` 跳过）；
  - 再 `street,stairs` → smoke stairs → 再 `all`（full 最后）→ smoke full 的既有 probe（只作观察，full 走测非 B2 门）。
  - 每一步：world.contentHash 变（bake 重算）、record sha 变；diff 记进 `evidence/b2-adoption-steps.json`。
  - 判据：没换的 route 的 collision layer 与上一步 **byte-identical**；换了 route 的 80/80 v1 都在；没有同 route 混格式。
- **S5 签收 / 清理（S1–S10 全绿后一次性）**：
  - 跑最终 QA（无 `--allow-non-v1`、`--qa` 必带）；写 `test-results/b2-collider-qa.json` 并复制 `evidence/`；lead 更新 `docs/gates/B.md`。
  - 删 `src/world/legacyCollision.ts` 的调用与文件；删 `buildStreetGround/buildStairsGround/guard 循环/StairsCollision` 残留；删 `B2_COLLISION_STAGE` / `?collision=b2` 的 preview 代码；`B2_COLLISION_ROUTES` 保留「all-only 的正常 bake」或直接去掉；`package.json` 的 `world:validate:colliders` 去掉 `--allow-non-v1`、加 `--qa`；`world:validate` 串上 collider 校验（§8.2）。
  - **一个 commit** 做「manifest 全量 v1 + loader 删 legacy + scripts/package 更新」，方便 revert。旧数据文件仍留磁盘。
  - B 门（B6 全线走测等）没签之前**不删旧 collision 文件**（rollback 用）。
- **S6（B 门后，可选）**：旧文件归档/删除；README 状态更新；把 B2 QA 报告连到 gate。

### 6.3 Rollback（按阶段）

| 时点 | 触发 | 怎么做 | 验证 |
|---|---|---|---|
| S0–S3（staged，未动 canonical） | 任何 QA fail | 删 `public/data/world.v2.b2.json`；`world.v2.json` 从未变化；docs 可留可删 | `sha256(world.v2.json)` == S0；`npm run check` 通过 |
| S4（部分 route 已切，legacy 分支还在） | 某 route smoke/QA fail | ① 把 `B2_COLLISION_ROUTES` 设回**上一步**的集合重跑 bake（生成旧格式 layer）；或 ② `cp baselines/world.v2.pre-b2.json public/data/world.v2.json`（快照自洽；contentHash 仍对） | `node scripts/validate-world.mjs`；`node scripts/validate-collider-proxy.mjs --allow-non-v1`；smoke street/stairs；contentHash == 13b2de90e1084d6c（若回 S0） |
| S5 之后（legacy 分支已删，v1-only） | 上线后 S1–S10 失败 / boot 崩 / 走测回归 > 基线 | **`git revert <cutover commit>`**（该 commit 含 world.v2.json、docs、loader 删除、scripts 更新），或回到 tag `b2-adoption-pre`；必要时重跑 `node scripts/build-world.mjs`（旧输入 → 旧 manifest，contentHash 应回 13b2de90e1084d6c） | `npm run check`；smoke street/stairs；contentHash == 13b2de90e1084d6c；写 `evidence/b2-adoption-rollback.json`（时间、原因、who） |
| 只回滚数据不回滚 loader | — | **不允许**：v1-only loader 遇 legacy format 会 fail-closed（全 cell.failed）→ 必须像上一行那样 code+data 一起回滚 | — |

- **回滚触发判据**：`npm run check` 红；任一 S1–S10 失败且当轮修不了；页面 boot 失败 / `errors()` 非空；street/stairs 的既有 smoke 比 S0 明显回归；Q-09 新出现 stuck/fall。**触发后先回滚再修**，不在 v1 上叠补丁硬顶。
- **回滚不许做的事**：不许改小阈值凑 pass（契约 §10.3）；不许运行期外推/补 ground；不许只删 v1 文档而留 v1 manifest。
- **回滚验收** = 与 S0 相同的 `npm run check` + smoke + world contentHash；并在 `evidence/b2-adoption-rollback.json` 记：from contentHash / to contentHash / command / result。
- 为什么旧文件不能删：S4 回滚到 S0 时，旧 manifest 的 `record.url` 指回 `street/cells/*.colliders.json`、`generated/stairs-NN.collision.json`、`generated/full/*.collision.json`；删了回滚不成立。
- **回滚与 N2**：回滚是**整份 artifact** 的回滚，不是运行时 fallback；不违反「数据只读」。
- S4 若选择「一次全切」（no partial）→ 那张表简化为：S5 的 revert 是**唯一**上线后回滚路径；所以「cutover commit」必须原子（manifest + loader 删除 + package 一起）。

### 6.4 需要预置的 rollback 证据文件（实现步顺手产出）

- `baselines/world.v2.pre-b2.json`（S0 快照；不要手改）。
- `evidence/b2-adoption-baseline.json`：{ worldSha256Full, contentHash:'13b2de90e1084d6c', routes:[{id, cells, collisionBytes, oldFormats, recordSha16[]}], commands, smoke summary }。
- `evidence/b2-adoption-steps.json`：每个 S4 step 的 env、resulting contentHash、changed routes、unchanged route layer sha equal。
- `evidence/b2-adoption-rollback.json`：只有真的回滚时写；schema 建议 { at, trigger, fromContentHash, toContentHash, method:'flag'|'stage-delete'|'git-revert', commands, verification }。

---

## 7. QA 计划：Q-01..Q-10 怎么跑、阈值、当前状态

### 7.1 QA 工具结构（新）

| 文件 | 负责 | 备注 |
|---|---|---|
| `scripts/b2-collider-qa.mjs`（新） | 纯 Node 采样 QA：**Q-04**、**Q-07 a–d/g/h**、**Q-06 的审计字段/归属/阈值部分**、**Q-10**（trimesh、url、预算、确定性）；也做 Q-01 的 Ajv schema 复核（可选 flag） | 只读 `world.v2` + docs + `corridor/profile.json` + `portal audit`；输出 `test-results/b2-collider-qa.json` 的 static 段。CLI: `--world <path> [--data-dir] [--report] [--static-only]`。 |
| `tests/b2-collider-qa.mjs`（新，Playwright） | 起浏览器加载 **QA fixture 页**（不是 app）：Havok 真实物理 → **Q-05、Q-06 实测、Q-08、Q-09**；把结果合并进同一 JSON | 复用 `PLAYWRIGHT_MODULE`/`PLAYWRIGHT_CHROMIUM` 与 `OPENWORLD_URL`；需 dev server 在 4180。 |
| `tests/b2-collider-fixture.html` + `src/qa/b2ColliderFixture.ts`（新） | fixture 页（仅挂 `window.__b2qa`，**不碰** `__openworld`，不进 production entry）：`NullEngine` + `HavokPhysics()` + 导入 `src/world/physicsWorld.ts`；按请求的 world/docs 构 scene、发 raycast、跑胶囊走测 | **不加载 visual GLB**；`scene.useRightHandedSystem = true`（与生产一致，见 §5.4）；不依赖 guide 造碰撞（导航 yaw 可以由 guide 给，但场景里只有 docs 的 shapes）。 |
| `scripts/b2-collider-qa.mjs --merge` | 合并 static + physics 结果 → 最终 `test-results/b2-collider-qa.json`；exit code：`pass` !== true → 1 | 复制一份到 `evidence/b2-collider-qa.json`（S10）。 |

- 报告**必须带实测值**（不是只写 pass）：字段建议（契约 §9.8；可添不可缺）：`{schemaVersion:'b2-collider-qa-1', pass, failures[], thresholds, world:{path,contentHash}, routes:[{id,cells,proxies,collisionBytes,budget}], q04:{...}, q05:{samples,hits,minHeadroomM,worst[]}, q06:{portals[]}, q07:{...}, q08:{...}, q09:{fixtures[]}, q10:{...}, provenance:{confidenceCounts, unresolved[]}}`。
- 运行方式（建议 npm 脚本）：`b2:qa:static`、`b2:qa:physics`、`b2:qa`、`b2:schema`；`npm run check` 仍只做 typecheck+world validate+unit（不把 Havok QA 塞进每个 PR）；门禁由 `world:validate:colliders`（--qa）+ 手工跑 QA。

### 7.2 QA 总表（阈值 = 契约 §9，不能改）

| QA | 工具 | 阈值 / PASS 判据 | 当前状态（规划复算 / candidate） |
|---|---|---|---|
| Q-01 JSON Schema | validator（+ Ajv 2020-12） | 每 doc 0 error；schema 自验通过 | 现 validator 是 **schema-equivalent 手写**（没有用 `collider-proxy-v1.schema.json`）→ 契约 §12.1 要的 Ajv 未加（package 无 ajv）→ **需加**（见下） |
| Q-02 world 绑定/哈希 | validator world 模式 | record 恰 1、format/schemaVersion、bytes/sha、layer 汇总、contentHash、跨 cell portal | candidate 只做了 doc 侧；接 world 后才可跑 |
| Q-03 引用/来源/语义 | validator | id 唯一、sourceRef / decisionIds 可解析、license/confidence 与账本一致、portalId、layer/mask、route portal 一致 | candidate PASS（464 provenance，0 unresolved）；guardrail 新 source/decision 未登记 |
| Q-04 覆盖与接缝 | `b2-collider-qa.mjs`（纯数学） | 7 列 ×0.25 m 全带覆盖；cell overlap 自覆盖；接缝 ≤0.01；两端覆盖 | **现在会 FAIL**：street 21 列缺；stairs/full overlap 缺（bake 补边界站后预计全过）；详见 §7.3 |
| Q-05 净空 | Havok fixture | 全路线 7 列 × 2.0 m，0 命中，min ≥ 2.0−0.02 | **未跑**；B1 18 blocks 未清 → 预期 FAIL，不能签 |
| Q-06 门洞 | 静态（阈值/审计）+ Havok gauge | 4/4 passable；W≥1.5/H≥2.0；包络无阻挡；实测 ≥H−0.02；usable width ≥W−0.05；审计±0.01；归属 | 静态部分 PASS（candidate）；**实测未跑**；hongmen 尾部被 Q-04 阻塞 |
| Q-07 台阶/坡度 | `b2-collider-qa.mjs` + profile | a–h（表见 §7.5） | a–d 已核（rise 0.18 / run 0.32 / mean 对）；e/f 静态过（e 需改 scope）；g/h 未跑（h 需边界豁免） |
| Q-08 过滤/阻挡 | Havok fixture | §5.3 全真值表 + 胶囊推 2 s 被 blocking 挡、sensor 不挡；sensor overlap；ray 命中层 | **未跑** |
| Q-09 固定 tick 走测 | Havok fixture | 77 接缝 ×双向、4 门洞 ×双向、3 段台阶、rail/solid push；0 stuck / 0 fall / 接地率 / Δy≤0.05/tick | **未跑** |
| Q-10 非视觉网格/预算/确定性 | static | 无 url/glb/gltf；trimesh=0；bytes ≤1.5×；单 cell ≤250 KB；两次 bake sha 相同 | candidate PASS；**stairs 预算预计 OVER**（F-08）→ owner waiver |

### 7.3 Q-04 细节（纯数学；先跑这个）

- 采样：步长 **0.25 m**；`λ ∈ {−0.75, −0.5, −0.25, 0, 0.25, 0.5, 0.75}`（7 列，1.5 m 中央带）。
- `groundY(s,λ)`：按契约 §9.0。**实现要照契约**：在 `semantic==='ground'` 的 ramp 里找 `rows.s[0]≤s≤rows.s[-1] 且 lats[0]≤λ≤lats[-1]` 的；找 i、t；`c=lerp(x,y,z)`；`(tx,tz)=normalize(lerp(tx,tz))`；`n=(−tz,0,tx)`；按 lats 区间求 u；`y=c.y+lerp(dys_j,dys_{j+1},u)`；世界点 `P=(c.x+λ·n.x, y, c.z+λ·n.z)`。多个 ramp 覆盖同一 (s,λ) 若 |Δy|>0.01 → fail。**undefined → Q-04 fail，不再往下做 Q-05。**
- 四组断言：
  1. **route 覆盖**：每条 route，`s` 从 sMin 起 0.25 m 到 sMax（含 sMax）：7 列都有 groundY；否则 fail（报最近缺口）。
  2. **cell overlap 自覆盖**：每 cell，`s∈[max(route.sMin,s0−1.2), min(route.sMax,s1+1.2)]`（含两端，0.25 m 步）上，**该 cell 自己的** ground 覆盖 7 列。
  3. **接缝**：每条相邻边界 `s_b=cell[i].s[1]`，`s∈{s_b−0.5,s_b−0.25,s_b,s_b+0.25,s_b+0.5}`（`overlapM<0.5 → fail`）：两边 cell 的 groundY 都有定义，且 `|y_A−y_B|≤0.01`。
  4. **端点**：`s=route.sMin` 与 `s=route.sMax` 7 列都有定义。
- 采样总数（约）：route samples street ~6.9k / stairs ~17.9k / full ~291.5k；overlap 自覆盖 18,669（stairs）+296,569（full）。
- **规划复算（读时旧 docs）**：street 缺 21/6,860（3 个 s：1896.85, 1897.1, 1897.35）→ Q-04 BLOCKER（B1 修源）；stairs 缺 168/18,669；full 缺 1,442/296,569；full 接缝 42/2,275 无定义（5 个）；接缝有定义处 max|Δy|=0。
- **加边界站后（§4.5）的预期**：stairs/full 0 缺、接缝 0 无定义、max|Δy|=0（规划复算）；street 修尾后 0 缺。QA 必须**实测**填报告并保留旧数作 before/after。
- 报告字段：`coverageMissing`、`overlapMissing`、`seamMaxDeltaY`、`seamSamples`、`seamUndefined`、`endpointPass`、`interpolatedStations:149`、`boundaryStations:[...]`（含 Q-07e 豁免的 043/045）。

### 7.4 Q-05 / Q-06（Havok）

**Q-05 净空扫描（全路线）**：对每条 route，s 0.25 m 步长扫 `[sMin,sMax]`，7 列 λ：
1. `y0=groundY(s,λ)`（未定义 → 记 Q-04 fail，不补）。2. 射线：`physicsEngine.raycast(from=(P.x, y0+0.02, P.z), to=(P.x, y0+2.0, P.z), { membership: CONTACT.probe (0x800), collideWith: RAY_MASK (0x000F), shouldHitTriggers: false })`。3. 命中则 `clearance = hitDistance + 0.02`；未命中 = ∞。4. **要求 c ≥ 2.0 − 0.02**，0 命中。
- 必须用与 runtime 同一套 Havok shape 展开（不能另写解析盒）；若做解析，须与 Havok 差 ≤0.01 m（报告注明）。射线从 floor+0.02 起 → 不会命中脚下的 ground；`collideWith=0xF` 含上层 ground / solid / rail / door，不含 water/trigger。
- 约 31.6 万个 (s,λ) 样本；报告 `minHeadroomM`（含 s,λ,proxyId）、hits、Top-N 最差。
- **前置**：B1 topmost 的低净空必须已清（`low-clearance-blocks.json` 18 块 → gate 状态）；读时仍有 → 预期 fail，**不得带病签 B2**。若 B1 的 topmost 是视觉、而 Havok 没命中，也要把两边结论都写清（契约：两个检查都过才算）。

**Q-06 门洞 gauge**（只对 `passable:true`；4/4）：
1. 硬阈值 W≥1.5 且 H≥2.0（都过）。
2. **声明包络无阻挡**：`s` 在 `sRange` 内步长 ≤0.1；`λ ∈ [−(W/2−0.02), +(W/2−0.02)]` 步长 ≤0.05（含两端）；`y0=groundY(s,λ)` 必须有定义；`clearance(s,λ,H) ≥ H−0.02`。
3. **实测净高**：`minClearHeightM = min_s clearance(s,0,H) ≥ H−0.02`。
4. **实测净宽**：每个 s 在 `λ∈[−(W/2+0.5), +(W/2+0.5)]`（0.05 步）上取 `clearance(s,λ,2.0)≥2.0−0.02` 的可用标记；取包含 0 的连续段宽度；`minUsableWidthM = min_s ≥ W−0.05`。
5. **来源**：4 个 portal 的 id/s/sRange/clearWidthM/clearHeightM 与 `world-src/route-audit/portals-street.json` 一致（|Δ|≤0.01），数量 == 4（不多不少）。
6. **归属**：`cell.s[0] < sRange[1] && cell.s[1] > sRange[0]` 的 cell 文档中恰好 1 次；跨 cell 同 id 同值。
7. **软检查**：s 在 sRange±1 内；center xz 距 guide clamp(s) ≤0.25；y 与 ground 差 ≤0.25 → 否则 WARN（hongmen 现知不符）。
- 报告每个 portal：`{id,sRange,declaredW,declaredH,minClearHeightM,minUsableWidthM,pass}`。PASS=全部 passable 1–4 通过 + street 4/4 审计一致。
- 读时：硬阈值/字段/审计 4/4 PASS；解析预检 3/4 全过、hongmen 缺地面无法完整（Q-04 阻塞）；**Havok 实测未跑**。

### 7.5 Q-07 台阶 / 坡度 / ramp 拟合（以 `public/data/corridor/profile.json` 为视觉真源）

| 子项 | 测量 | PASS / 读时 |
|---|---|---|
| Q-07a 单级升程 | `stairSections` 窗口内 riser=1 行：`rise=y[i]−y[i−1]` | max ≤0.20；硬 ≤0.26；读时 **0.18**（已复算） |
| Q-07b 踏面进深 | 同 section 内相邻 riser=0 踏面行 Δs | min ≥0.30；读时 **0.32**（已复算） |
| Q-07c 与声明一致 | mean(rise) vs `stairSections[].stepRiseM` | \|Δ\|≤0.01；读时 0.17459 vs 0.17471、0.12983 vs 0.12979、0.15541 vs 0.15541（已复算） |
| Q-07d 台阶数 | riser 行数 vs steps | \|Δ\|≤1；读时 394/768/473 vs 393/767/473（已复算） |
| Q-07e collision 无 riser 行 | **stair ramp** 相邻站：`Δs>0.05` 且 `\|Δy\|≤0.30` | 0 违规；**scope 改成 stair-ramp**（F-04）；边界站豁免（043/045）；full-050 的 0.01 对必须源级修或 WARN |
| Q-07f ramp 坡度 | 所有 ground ramp：`atan2(\|Δy\|,Δs)·180/π ≤50°` | 读时 stairs max **26.57°**、full **34.29°**（已复算；非契约旧值） |
| Q-07g ramp-vs-visual | 每个 distinct profile s（stair 区间）：treadTopY(s)=max(y at s)，rampY(s) 线性插值 | `\|treadTopY−rampY\|≤0.20` 且 `rampY≤treadTopY+0.02`；**未跑**（读时声称 max 0.18） |
| Q-07h 来源一致性 | 每个 **stair ramp 非边界** station ↔ corridor-profile 的 `riser=0` 行（\|Δs\|≤0.01、\|Δy\|≤0.01） | 0 失配（**边界 20 站豁免**，见 F-05） |

- 报告：`stepRiseMaxM`、`stepRunMinM`、`meanRisePerSection`、`stepCounts`、`rampSlopeMaxDeg`、`rampVsVisualMaxM`。>0.20 rise / >50° / 有 riser 行 → B2 fail（>50° 需 owner 书面 waiver，不能静默）。
- 实现 Q-07g 时：用 `corridor/profile.json` 的 raw 视觉行（含 riser 的 y）与 v1 stairs ramp 的插值 y 比；注意边界站在 sLo/sHi 可能落在 stairSections 外，取区间内有定义的点；把异常写清。

### 7.6 Q-08 过滤 / 阻挡 / sensor（Havok 最小场景）

**场景**（用 `instantiateCollisionDocument` 从一份合成 doc 建；不加载 GLB）：
- 1 条 flat ground ramp（足够长直道，lats 覆盖 ±1.5），1 个 `solid`、1 个 `rail`、1 个 `door`（带 portal）、1 个 `water`、1 个 `trigger`（用满足 schema 的 box 即可）。
- 用同一套 `physicsWorld` 代码（不是另写几何）。

**断言**：
1. **mask 真值表**：§5.3 的每一行用 `contactsMatch` 断言（含 static-static 不碰、player×water 假、camera×water 假、probe×ground 真）。
2. **实际 filter**：对每个实例 shape，`filterMembershipMask===proxy.layer`、`filterCollideMask===proxy.mask`；water/trigger 的 `isTrigger===true`，其余 false。
3. **射线**：`raycast(membership:CONTACT.probe, collideWith:RAY_MASK, shouldHitTriggers:false)` 命中 ground/solid/rail/door；不命中 water/trigger（且 `collideWith:RAY_MASK` 不含 sensor）；`shouldHitTriggers:false` 的默认也看不到 water/trigger；sensor 查询（`collideWith:SENSOR_MASK, shouldHitTriggers:true`，membership 0x100）命中 water/trigger 而不命中 blocking（验证层位）。
4. **胶囊**：玩家胶囊站在 ground 上 supported；朝 solid、rail、door 各推 2 s → 被挡（前向位移 **<0.3 m**，不穿）；自由通过 water、trigger → 无阻挡（位移正常）。**这一条是 F-06 isTrigger 的实测证据。**
5. **上/下层 ground**：上层 ground 的 box/ramp 也挡净空（probe ray 命中 ground 层，不只是 solid）。
6. 可以加：`player.controller.shape.filterMembershipMask===CONTACT.player`；记录它不参与 CC 内部 query 的事实（报告注记）。

### 7.7 Q-09 固定 tick 走测（B2 最小集，**不替代 B6 全线走测**）

用真实 Havok 胶囊（r=0.32, h=1.72；60 Hz；现有 `PlayerController` 参数/实现）从**仅 collision 文档**建的世界走；**不加载 visual GLB**；guide 只可用于寻向（允许）；**没有任何 step 前的 guide 造 ground**。

| fixture | 数量 | 起点→终点 | 断言 |
|---|---:|---|---|
| 接缝 seam | **77** = street 2 + stairs 10 + full 65 | `s_b−2 → s_b+2` 正向，再反向走回 | 越过；stuck=false（5 s 无 >0.2 m 进展为 stuck）；fallRespawn=0；grounded ≥99%；跨缝相邻 tick `\|Δy\|≤0.05` |
| 门洞 portal | **4 × 2 = 8** | 每个 passable portal：sRange 外 2 m 起止，双向各一次 | 同上（口径：过门不被柱/楣卡住） |
| 台阶 stairSection | **3**（man-shibapan / bujinbuman / jin-shibapan） | 各上下走完（或至少首尾各 20 m） | stuck=false；fallRespawn=0；向上 y 单调不降（容差 0.05/tick）；grounded ≥95% |
| rail / solid push | **2** | 1 个 stairs cell 侧向推 rail 2 s；1 个 street solid 推 2 s | 侧向位移 <0.5 m；capsule 中心 \|λ\| 不超过 rail 内侧 |

- 每个 fixture 报告：`ticks`、`s 轨迹`、`stuck`、`fall`、`grounded 比例`、`maxCrossSeamDeltaY`。
- **B6 的 0→10412.2→0 双向长走测仍归 B6**；本表只是 B2 的最小集。full 的 seam fixtures 去掉 rail 后是否还能走，是 D-01 的观测输入；**不**把它当 B2 门的替代。
- 需要的辅助：从 `guide`（或 s→(x,z) 由 docs 展开）确定起点/朝向；建议 fixture 的“路线点”从 ground ramp 的 s 的 c 点取（只用于摆位，不参与碰撞）。s 的起点用 `groundY` 取 y 再 +0.08 放脚。
- 走测时间预估：77 seams ×4 m×2 / 2.3 m/s ≈ 268 s 物理（60 Hz 并行/无渲染可在分钟级）；可只对每 fixture 用 step 循环（不用实时帧）。

### 7.8 Q-10 非视觉网格 / 预算 / 确定性

- 遍历所有 80 docs（以及 layer 层）：任何层级不得出现 `url`/`glb`/`gltf` 键 → 0；schema `additionalProperties:false` 已挡，报告要显式写。
- trimesh：count=0、triangles=0；>0 必须列 notes 与 cell 级 ≤4096 并签字。
- bytes：per-cell / per-route / 总；对比 §4.7 表；超 1.5× 要原因（stairs F-08）。
- 确定性：同 source 连跑两次 bake → 80 个 `collision/*.json` 的 sha16 全等；文档内无 Date/random；报告列 `determinism:{run1Hash,run2Hash,pass}`。
- QA 报告建议把 `trimesh:{count:0, notes:[]}`、`urlKeys:[]`、`budgets:[...]` 放顶层。

### 7.9 Q-01 → Ajv / Q-02 / Q-03 的补充

- **Q-01**：现 validator 的「schema-equivalent 手写」已覆盖大部分，但不是 JSON Schema 引擎。契约 §12.1 明确要加 `ajv@8`（Draft 2020-12）。**必须更新**：加 devDependency + 在 `scripts/b2-collider-qa.mjs`（或 validator）用 `Ajv2020` 编译 `world-src/schema/collider-proxy-v1.schema.json` 并逐 doc `validate` → report `q01:{ajvErrors:0, schemaValid:true}`。如果最终不加依赖，就只能写「schema-equivalent」，**不能声称 JSON Schema 0 error**。
- **Q-02**：world 模式 validator 已覆盖（record count/format/bytes/sha、layer 汇总、binding、contentHash）；adoption 后在 staged world 上跑。
- **Q-03**：候选 PASS；adoption 需确认新 guardrail source/decision、以及 full 的 decisionIds 全部解析（validator 的 `--world` 上下文会查 `world.decisions` + `world-src/decisions/*.json`）。另：`sourceRef.pointer` 对 full 的 `/arrays` 指 raw `corridor-profile`，数据用 candidate full-profile → 由 decisionIds 说明，报告里要写「pointer 是源账本锚点，不是逐值相等」。

---

## 8. 必须更新的 validator / 测试（逐文件）

### 8.1 必须改的现有代码 / 测试

| 文件 | 改什么 | 为什么 |
|---|---|---|
| `src/world/colliderProxy.ts` | `validateColliderProxyQa` 的 Q-07e 两个检查（`qa_ramp_station_spacing`、`qa_ramp_step_dy_exceeded`）**只对 `kind==='stair-ramp'`** 的 ground ramp；Q-07f 仍对所有 ground ramp。可加可选 `stairProxyKind` 或 `stairKindOpts`。**不要改阈值数值**。 | F-04：full 有 1,175 对 \|Δy\|>0.30，会被误报；契约 Q-07e 只写 stair ramp |
| `tests/unit/colliderProxy.test.mjs` | `576-584`（`smallStep`）、`789-799`（`steep`）：`makeDoc()` 的 ramp kind 改 `stair-ramp` 或专设 stair fixture 才期望报 `qa_ramp_*`；新增 1 条：`route-ground` 的 Δy 0.35/1 m **不**报 Q-07e（但仍可报 slope）；再加边界站豁免/scope 的单测 | 否则 scope 改完就红；固化两种 kind 的差 |
| `src/world/worldContract.ts` | `WorldLayer` 加 `proxies?`、`semanticCounts?`、`portals?`、`overlapM?`（§3.3） | 类型化 summary；运行时/工具共享 |
| `scripts/build-world.mjs` | ① 调 `adoptColliderProxyV1`（607/608 之间）；② 读 `world-src/decisions/b2-collision.json` 并并入 `worldV2.decisions`；③ 解析 `B2_COLLISION_ROUTES` / `B2_COLLISION_STAGE`；④ 按 stage 写 world.v2.b2.json 或 world.v2.json | bake 接入；O-6 ledger |
| `scripts/v4-overlay.mjs` | 维持现在（旧 stairs collision 生成）到 S5；S5 之后可删旧的 stairs-ramp-rows-v1 生成块（若删，则 `stairs-NN.collision.json` 不再写） | 旧格式退场；不要留双写 |
| `scripts/validate-collider-proxy.mjs` | ① 现有 world 模式 + `--qa` 就能用；② 加 Q-01 的 Ajv 或由 QA 脚本另跑（§7.9）；③ S4 用 `--allow-non-v1`、S5 起不带；④ 报告路径分开：`--report test-results/b2-collider-validation.json`（不要与 QA 报告重名） | 既有 `world:validate:colliders` 现在写的就是 `b2-collider-qa.json`（会撞名）→ 改掉 |
| `package.json` | `world:validate:colliders` 去掉 `--allow-non-v1`、加 `--qa`、report 改名；`world:validate` = world 校验 + collider 校验；新增 `b2:qa:static`/`b2:qa:physics`/`b2:qa`/`b2:schema`；加 devDependency `ajv@^8`（Q-01）；`test:unit` 加入新单测文件 | 门禁串联；Q-01 真 schema；新 QA 可跑 |
| `scripts/validate-world.mjs` | **不需改结构逻辑**（新层仍满足 records/bytes/sha/contentHash）。可选：`layer.bytes===Σrecords` 已查；不新增 v1 语义（由 collider validator 负责） | 保持旧校验器不动 |
| `src/game/zone.ts` | `LoadStats` 加 `colliderProxies?: number`、`collisionDocBytes?: number`，更新注释 | 新计数口径 |
| `tests/smoke.mjs` / `tests/probe-*.mjs` | 不改测试逻辑；S0/S3/S4 重跑作回归；输出里的 `colliderBodies` 会变（新语义），保留作为证据 | 回归；不把 full 走测当 B2 门 |

### 8.2 新增测试（建议文件名 + 必含用例）

**`tests/unit/b2CollisionAdoption.test.mjs`**（node:test；不进 Playwright）：

1. **bake street golden**：调 bake 的 street builder → 3 份序列化字节的 sha16 必须等于 candidate 的 3 个值（6e7d97… / 7d4de8… / 014999…）、proxies 460、portals 4。
2. **stairs rail oracle**：按旧公式独立算 360 个 guard box（`corridorRowAtS` 的 lower_bound）；与 bake 出的 rail proxies 逐项比 center（1e-9）/yaw（1e-9）/halfExtents；数量=360，cell 分布 34×10+20；id 唯一。
3. **边界站**：stairs 20、full 129（按读时 cell 边界）；每条 ramp 严格 s 递增；新增 station 的 x/y/z 等于独立插值；没有 station 落在已有行上；对 stairs 的 Δs≤0.05 站数 == 0（边界豁免后）。
4. **Q-04 helper**：合成简单 ramp（lats [-1,0,1], dys [0,.03,0]）的 groundY 与手算一致；两个 ramp 重叠高度差>0.01 → fail；undefined → null。
5. **Q-07e scope**：`stair-ramp` 的 Δs 0.04 站被报，`route-ground` 同等站不报；`|Δy|` 同。
6. **layer 采用**：合成 2-cell world（legacy 层 + 临时 docs）跑 `adopt…` → layer 字段集合正确、旧 `bodies/rows/ground` 消失、`contentHash`/`world.contentHash` 重算、汇总字段与 doc 一致；**部分 route 的 cell 不完整 → throw**；混合格式 → throw。
7. **decisionIds**：合成 active/superseded/rejected；只收 active 且与 [sLo,sHi] 相交的；full 的 hairpin 用 1914；一条 superseded 绝不出现在任何 cell。
8. **绑定断言**：对 `cellId/routeId/s/units/overlapM/proxies.length` 每个 mismatch 都抛对应 code；`records.length!==1`、format 错都抛。
9. **shape 几何**：`rampMeshData` 的 indices 数=(n−1)(m−1)·2；对直坡 +Z 法线 +Y（叉积）；`boxExtents = 2*half`；cylinder 端点；capsule 透传。
10. **determinism**：同输入两次 serialize 全等；不出现 `Date.now` 型字段（可对 JSON 里 grep 年份 / 字段）。
11. **budget**：street 212,887；stairs 超预算的记录 flag；单 cell 全部 ≤250KB。

**`tests/b2-collider-qa.mjs`（Playwright；结构见 §7）** 至少验证：
- 一个 fixture 的 physical 数与文档 `proxies.length` 相同（Q-08 小场景 6 个）；
- 一个 street/stairs cell 从 doc 实例化后 body 数 == proxies.length，dispose 后归零（F-07）；
- Q-08 全部断言、Q-09 全部 fixture 的结果进报告。

### 8.3 必须重跑的既有测试（不一定要改）

- `npm run typecheck`（worldContract/zone 类型改动）。
- `npm run world:validate`（连带新 collider 校验）。
- `npm run test:unit`（含新单测）。
- `tests/smoke.mjs`（4 个 street/stairs×quality case；S0 基线 vs S3/S4 后对比），`tests/probe-v4-walk.mjs`、`tests/probe-reset-stream.mjs`、`tests/probe-full-route.mjs`（只作观察；full 护栏变化见 D-01）。
- `npm run build` / `build:e2e`（确保 `?collision=b2` 不在 production 生效、build 通过）。

---

## 9. 实施工作包与顺序（建议由 lead 拆 task）

| WP | 内容 | 产出 | 依赖 / 完成判据 |
|---|---|---|---|
| **W0 · 前置与裁决** | D-01..D-15 定案；B1 修 street 尾（D-02）；B1 Q-05 低净空签收；new source/decision ledger 文件 | 决策记录（B.md / 本 plan 更新）；`world-src/…` 两文件 | 没有 W0，W1 的 Q-04/Q-05 仍红——**先跑 QA 把 blocker 写清，不是停等** |
| **W1 · bake** | `scripts/collision-proxy-bake.mjs`；street 提升 candidate；stairs 11 ramp + 360 rail + 20 边界站；full 66 ramp + 129 边界站 + decisionIds；挂到 build-world 607/608 之间；B2 flag | docs（stage）、build 报告 | street sha=candidate；stairs/full 计数对；Q-04 静态复算 0 缺 |
| **W2 · validator/单测修正** | Q-07e scope、边界豁免、Ajv、report 改名、package scripts、单测改+新 | 改后的 validator + 绿的单测 | W1 的 docs 能过 validate --qa（排除已知 Q-05） |
| **W3 · runtime** | `physicsWorld.ts`、`collisionLoader.ts`、legacy 过渡分支；street/stairs 改用；app consumer mask；zone stats | build + smoke（street/stairs） | 新 loader 下 Q-08 小场景绿；dispose 计数回 0；old 代码删 |
| **W4 · QA harness** | `scripts/b2-collider-qa.mjs`、`tests/b2-collider-qa.mjs`、fixture 页、报告合并 | `test-results/b2-collider-qa.json`、evidence | Q-04/07 静态先绿；Q-08 绿；Q-05/Q-06/Q-09 出数字（有 blocker 照写） |
| **W5 · 切换/证据** | S0 baseline；S1–S3 stage + preview；S4 逐 route；rollback 演练（至少一次 dry-run） | baseline/steps/rollback 证据 | S1–S10 全绿；contentHash 记录；QA 报告 evidence |
| **W6 · 签收/清理** | 删 legacy 分支 + preview flag；package 定稿；docs/gates/B.md；README 状态 | 单 cutover commit；gate 行 | lead 签 gate；不留旧格式引用 |

**并行性**：W1 的「接口/字段命名」（§3–§4）先冻结，之后 W2、W3、W4 可并行（写不同文件）。W4 的 fixture 依赖 W3 的 `physicsWorld.ts`，但静态 Q-04 脚本只依赖 W1 的 doc 形状。**W0 的 D-01/D-02/D-03/D-04 不定，W1 不要 full 收尾（会被返工）**。

**建议写 scope（防冲突）**：
- W1：`scripts/collision-proxy-bake.mjs`、`scripts/build-world.mjs`、`scripts/v4-overlay.mjs`、`world-src/sources.json`、`world-src/decisions/b2-collision.json`、`world-src/collision-design/*`、`public/data/collision/*`。
- W2：`src/world/colliderProxy.ts`、`scripts/validate-collider-proxy.mjs`、`package.json`、`tests/unit/colliderProxy.test.mjs`、`tests/unit/b2CollisionAdoption.test.mjs`。
- W3：`src/world/physicsWorld.ts`、`src/world/collisionLoader.ts`、`src/world/legacyCollision.ts`、`src/game/{streetWorld,stairsWorld,app,zone,data}.ts`、`src/world/worldContract.ts`。
- W4：`scripts/b2-collider-qa.mjs`、`tests/b2-collider-qa.mjs`、`tests/b2-collider-fixture.html`、`src/qa/b2ColliderFixture.ts`。
- 证据：`test-results/b2-collider-*.json`、`evidence/b2-*`、`baselines/*`；gate 由 lead 写 `docs/gates/B.md`。

---

## 10. 未决项 / owner 裁决（默认建议，需 lead 拍板）

| ID | 问题 | 默认建议 | 影响 / 需要谁 |
|---|---|---|---|
| **D-01** | full 旧运行时 5,836 个 guard walls 的去留（契约说 full 无 rail，但共享 loader 一直在造） | **a**：按契约 full 不造 rail，QA 记「5,836 → 0」并说明；B6 再补。若 B1 走测需要 → **b**：新登记 full-guardrail-design + decision 后 bake | lead + B1；选 b 则 full 也出 rail（文档变大、cost） |
| **D-02** | street 尾 0.9 m 怎么修 | 推荐源级**补 lane 到 1897.5**（保持 sMax/cell 与 portal 不变）；备选「降 route.sMax=1896.6 + cell.s 同步」需重算 contentHash 与 portal 区间检查 | B1/owner；不修 → Q-04/S4 fail |
| **D-03** | Q-07e 作用域 + 边界站豁免 | 按契约文字：Q-07e 只对 `stair-ramp`；Q-07h 豁免 sLo/sHi 边界站（20 个 stairs station）；QA 报告单列 | validator owner；需同步改 2 条单测 |
| **D-04** | stairs 预算 ≈315 KB > 0.24 MB | 记「§8.5 把 360 rails 搬进数据导致」原因，owner 书面 waiver（S9 文案冲突）；**不**挪回运行时、不删 sourceRef | lead 在 B.md 记 waiver；或批准 rail 合并（要新 decision） |
| **D-05** | full-050 的 0.01 m 站对（B1 bypass 端点） | B1 源级去重（删/并 8658.41 一行或让 bypass 终点避开），改 `decisions`/profile 后重 bake；暂不修 → 报告 WARN（非 riser） | B1 |
| **D-06** | stairs guardrail 来源 | 新 source `stairs-guardrail-design` + 新 decision `b2-stairs-guardrail-candidate`（§4.1），不得借 corridor-profile | lead 点头后 W1 |
| **D-07** | `stats.colliderBodies` 新语义（O-9） | 统一 = `proxies.length`，另加 `colliderProxies`；旧值作废 | 实现者 |
| **D-08** | 接受 F-01（box extents ×2）带来的行为变化 | 接受（契约 §4.3 的全尺寸定义）；必须重跑 Q-08/Q-09/e2e；不保留半尺寸兼容 | lead/B1 |
| **D-09** | 契约 §7.3 文字表 vs 公式（portal 归属） | 按公式：street-b 2、street-c 2；改契约文字（W-01），不要按文字违约 | 契约 owner（lead） |
| **D-10** | water/trigger 的 `isTrigger` 方案（CC 不读 mask） | 默认：mask 照设 + sensor 加 `isTrigger=true`；Q-08 实测确认；若无效再考虑 sensor 独立 registry（会偏离「每个 proxy 实例化」） | 实现者 + QA |
| **D-11** | 是否加 Ajv 做 Q-01 | 加 `ajv@^8` devDependency，在 QA 里真跑 2020-12 schema；否则报告只能写 schema-equivalent，不写 JSON Schema 0 error | lead |
| **D-12** | 是否在 S4 逐步切（street → stairs → full）还是一次切 all | 推荐逐步（可先证 street）；但 cutover commit 仍需一个（S5 删 legacy 时） | lead |
| **D-13** | 是否把旧文件/旧代码在 B2 签收时一并删除 | **不**：旧数据文件 B 门后再删；旧代码（legacyCollision/旧 builders）S5 删（它们不参与回滚——回滚靠 git） | lead |
| **D-14** | full decisionIds 的「应用」边界：用 [sLo,sHi] 还是 cell.s | 用 **[sLo,sHi]**（连 overlap 区的决定也算；不漏）；QA 独立同规则复算 | 实现者 + QA |
| **D-15** | hongmen s/center 源不一致（§7.5-1） | 不改源；按 sRange 测 Q-06，notes + QA WARN；别把 s 拉到 sRange 内 | lead/B1 |

> B1 的 Q-05 不是「未决项」而是**前置**：低净空块/顶棚未清，B2 的 S5 不成立。W1–W4 可以先做、报告照实标 FAIL；不可将 Q-05 记 pass。

---

## 11. Scope：做什么、不做什么、不宣称什么

**本次（实施时）在 scope**：
- 80 个 cell 的 `collider-proxy-v1` 文档（80 ramp + 457 box + 360 rail + 4 portal，897 proxies）；
- `world.v2` 的 `layers.collision` 切换 + contentHash 重算；stats 口径；
- 新 bake 模块 + flag/stage；新 runtime loader / physicsWorld；删旧 builder 路径；
- validator 修正（Q-07e scope 等）+ QA harness（Q-01..Q-10 静态 + Havok）；单测/e2e 回归；
- rollback 证据链；docs 更新（本 plan、gate 行）。

**明确不在 scope（不做的）**：
- 不改 B1 的 geometry/decision 内容（只登记必要的 new source/decision；B1 修数据在 W0 由 owner 做）；
- 不改 B3 `worldStreamer`（未接入 app）；不接 navigation/gameplay/audio/hlod；
- 不做 full 全线走测（B6）、不做可开关门（v1 door 静态）、不做 water/trigger gameplay（v1 里 0 个）；
- 不改 visual GLB/材质/灯光/质量；不改 PlayerController 参数/物理频率（除 consumer mask 与 F-01 的 extents 修正）；
- 不发明 full 的 rail/portal（D-01 另裁）；不改阈值/不降容差；
- 不新建第三份 constants/第二套展开数学（复用 colliderProxy.ts）。

**不宣称**：B2 通过 ≠ B 门通过；不宣称 10.4 km 可走；不宣称导航/流式 v2/门状态机完成；不把 candidate 数据（hairpin、riser omit、B1 bypass/curve、新 guardrail）说成 measured（全部 designed）；不在 QA 未跑时写通过。

---

## 附录 A · 复跑命令（实施后按此顺序）

```bash
# cwd = shuyou-taishan/openworld

# 0) 基线（S0）
npm run check
node scripts/validate-world.mjs --report test-results/world-v2-validation.json
cp public/data/world.v2.json baselines/world.v2.pre-b2.json

# 1) 静态校验（staged world）
node scripts/validate-collider-proxy.mjs --world public/data/world.v2.b2.json --qa --report test-results/b2-collider-validation.json
node scripts/b2-collider-qa.mjs --world public/data/world.v2.b2.json --static-only --report test-results/b2-collider-qa.json

# 2) Havok QA（需 dev server: npm run dev @ 127.0.0.1:4180）
node tests/b2-collider-qa.mjs --world public/data/world.v2.b2.json --report test-results/b2-collider-qa.json

# 3) stage bake（不碰 canonical）
$env:B2_COLLISION_ROUTES='all'; $env:B2_COLLISION_STAGE='1'; node scripts/build-world.mjs

# 4) 逐 route 切 canonical（示例）
$env:B2_COLLISION_ROUTES='street'; Remove-Item Env:B2_COLLISION_STAGE; node scripts/build-world.mjs
$env:B2_COLLISION_ROUTES='street,stairs'; node scripts/build-world.mjs
$env:B2_COLLISION_ROUTES='all'; node scripts/build-world.mjs

# 5) 终验
npm run check
node scripts/validate-collider-proxy.mjs --qa --report test-results/b2-collider-validation.json
node tests/b2-collider-qa.mjs --report test-results/b2-collider-qa.json
copy test-results/b2-collider-qa.json evidence/b2-collider-qa.json
```

## 附录 B · 读时数字小抄（本 plan 所有数字的来源）

- world（13b2 快照）：`contentHash 13b2de90e1084d6c`、`generatedAt 2026-12-19T09:06:59.528Z`、191,112 B；80 cells；sources 12；decisions 42。（B1 之后更新到 5b706ee0 / 09:22:02Z / 192,874 B / 43 decisions / full 1,152,054 — 见 §1.1。）
- 旧 collision bytes：street 414,426 / stairs 155,261 / full 1,138,904（总 1,708,591）；预算 621,639 / 232,891 / 1,571,617。
- street candidate：docs 78,625 / 103,961 / 30,301 B；sha16 6e7d97… / 7d4de8… / 014999…；proxies 175 / 228 / 57；portals [2 / 2]。
- 目标：proxies 897 = 80 ground + 457 solid + 360 rail；portals 4；trimesh 0。
- stair 边界：20 插值站；full：129；总数 149。
- rail 数：stairs 360（34×10 + 20）；full 旧运行时 5,836（D-01）。
- Q-04 旧 docs 缺：street 21/6,860；stairs 168/18,669；full 1,442/296,569；full 接缝 42/2,275（5 seams）；全加站后 0/0/0、seam Δy 0（规划复算）。
- Q-07e：full 1,175 对 |Δy|>0.30 / 19 cells / max 0.464；加边界站后小 Δs：full-043 0.04、full-045 0.05、full-050 0.01（旧有）。
- Q-07：rise max 0.18、run min 0.32；stairs slope max 26.57°、full 34.29°；semantic 计数见 §3.2。
- 预算估算（candidate 同款 dump，未含端点站）：stairs ≈312,901 B（+20 站 ≈315k）；full ≈689,963 B（+129 站 ≈0.70 MB）。
- 代码锚点：`streetWorld.ts:89-124, 147-152, 245-247, 275-310`；`stairsWorld.ts:88, 124-127, 131-153, 170-175, 269-300`；`app.ts:183-188, 204-205, 409, 472-475`；`build-world.mjs:363-401, 562-592, 606-610`；`v4-overlay.mjs:100-168`；`colliderProxy.ts:297-313, 1260-1275`；`validate-collider-proxy.mjs:491-516, 528-560`；`validate-world.mjs:26,90,93,103`；`characterController.js:1182-1208`；`havokPlugin.js:1551-1564, 1755, 2278-2301`；`physicsBody.js:608-631`；`HavokPhysics.d.ts:253-257`。

---

_本文 = 采纳计划（plan only）。实施按 §9 的 W0–W6 顺序；每个 QA 阈值以契约 §9 为准，本文字面数字若与契约冲突以契约优先并回写本文。_
