# B2 W1 — ColliderProxy v1 bake 实施状态（STAGE）

> 状态：**W1 完成（stage bake；canonical world 未切）** · 2026-12-19 · task-36 `b2-w1-bake`
> 依据：[B2-adoption-plan.md](B2-adoption-plan.md) §4 / §6，[B2-collision-contract.md](B2-collision-contract.md)。
> 结论摘要：`public/data/world.v2.b2.json`（contentHash **8e5fe3b51e28f9d9**）+ `public/data/collision/*.collider-proxy.json` ×80 已生成并通过 `validate-collider-proxy --qa`（0 error / 0 warning）；**`public/data/world.v2.json` 未动**（sha `4a950e86…`，contentHash `bc7b79a810fce2b7`）。S4 切 canonical 还差 D-02 street 尾缺口、v1-aware `validate-world`、B1 快照重冻。


> **2026-12-19 D-02 修复追加（task-42）**：§0–§7 是 W1 原快照（contentHash `8e5fe3b51e28f9d9`）。D-02 修后 **staged world contentHash `0ec51dc66d802414`**（street.normalized 246 行 / street-c doc `c5c3c936c8194080` / street bytes 213,050 / total 1,525,444；Q-04 street 缺口 closed → 3/3 PASS）。详见 **§8**；canonical world 仍 `bc7b79a8…`（未切，等 lead S4）。`--self-check` 现在 exit 0。

## 0. TL;DR

| 项 | 实测 |
|---|---|
| staged manifest | `public/data/world.v2.b2.json`，387,011 B，sha16 `87494b27ae1eb240`，contentHash `8e5fe3b51e28f9d9`，generatedAt `2026-12-19T12:15:17.121Z`（= canonical 的，见 §5.4） |
| collision docs | `public/data/collision/<cellId>.collider-proxy.json` × **80**（street 3 + stairs 11 + full 66） |
| proxies | **897** = ground 80 + solid 457 + rail 360 + door 0 + water 0 + trigger 0；trimesh 0；portals 4（street-b 2 / street-c 2） |
| bytes | **1,525,281 B**（street 212,887 / stairs 319,126 / full 993,268）；单 cell 最大 **103,961**（street-b）≤ 250,000 |
| street | 3 docs 与 candidate **byte-identical**：`6e7d97ed25a4882e` / `7d4de8777193c572` / `014999603f1b34b5`；460 proxies；4 portals |
| stairs | 11 ramp + **360 rail** = 371 proxies；**20** 个边界插值站（10 sLo + 10 sHi）；rail oracle 360 box max|Δ|=5.0e-10，0 mismatch |
| full | 66 ramp = 66 proxies；**130** 个边界插值站（65 sLo + 65 sHi；**不是 plan 的 129**，见 §3.3）；无 rail / 无 portal（D-01a）；decisionIds 覆盖 67/67 active window |
| validator | `validate-collider-proxy --world public/data/world.v2.b2.json --qa` → **PASS**：80/80 docs valid，0 err，0 warn（含 Q-01 Ajv 80/80；Q-07e 0 违规、Q-07f max 36.493° / 13,684 pairs 0 违规） |
| Q-04 静态复算 | **stairs PASS、full PASS**（0 缺，0 seam undefined，seam max|Δy| 1.1e-10）；**street FAIL 仅已知尾缺口**（route 21/6,860；endpoint 7；street-c overlap 35）→ 等 D-02 源级修 |
| 预算 | street 0.342× / full 0.632× 合同预算 **PASS**；**stairs 1.370×（319,126 > 232,891）OVER → 需 lead 记 D-04 waiver** |
| 确定性 | 连跑 2 次 stage build：80 docs sha 全等、contentHash 全等、staged 字节全等；canonical sha 不变 |
| B1 gate | 旧 `evidence/b1-gate-report.json`（29/29）原样保留；fresh after-stage = **28/29**，唯一 FAIL `evidence.snapshotChain`（3 个代码 hash 变；未重冻，lead 说 S4 时统一处理） |

## 1. 本轮改动（W1 scope）

| 文件 | 说明 |
|---|---|
| `scripts/collision-proxy-bake.mjs` | **新**。street builder 提升自 candidate；stairs/full builder；boundary 插值；layer 组装；`adoptColliderProxyV1()`；`--self-check` Q-04 审计。纯 Node、无时间戳、无随机。 |
| `scripts/build-world.mjs` | ① 读 `world-src/decisions/b2-collision.json` 并并入 `worldV2.decisions`；② `B2_COLLISION_ROUTES` / `B2_COLLISION_STAGE` 解析；③ 在 full-visual-source 之后、最终 contentHash/write 之前调 `adoptColliderProxyV1`；④ stage 写 `world.v2.b2.json`，否则写 `world.v2.json`；⑤ stage 模式把 `worldV2.generatedAt` 钉到 canonical 的 generatedAt（→ `full-visual-manifest` 的 sha 保持 B1 的 `03babb16…`，且 bake 可重复）；⑥ 写 `evidence/b2-adoption-build.json`。无 env 时 legacy 行为不变。 |
| `world-src/collision-design/stairs-guardrail.json` | **新**。stairs 护栏设计账本：公式（含 B1 clipped-span：`halfExtents[2]=spanLen/2+0.2`）+ 每 cell 的 pairs/rails/s 范围（keyed by cellId，pointer `/cells/<cellId>` 可解析）。11 cells，180 pairs，360 rails。 |
| `world-src/decisions/b2-collision.json` | **新**。`b2-stairs-guardrail-candidate`（status `candidate-pending-field-validation`，confidence `designed`，appliesTo stairs，sourceId stairs-guardrail-design）。 |
| `world-src/sources.json` | 追加 `stairs-guardrail-design`（role `collision-design`，license `MIT-project-original`，confidence `designed`，path 指上方 design 文件）。ledger 15 条 → world.sources 14→15。 |
| `public/data/collision/*.collider-proxy.json` | **新目录**，80 docs。 |
| `public/data/world.v2.b2.json` | **新**，staged manifest（80/80 v1，decisions 97→98，sources 14→15）。 |
| `baselines/world.v2.pre-b2.json` | pre-B2 canonical 快照副本（sha 与 canonical 一致，`4a950e86…`）。 |
| `evidence/b2-adoption-build.json` 等 | 见 §6。 |

**未改**：`public/data/world.v2.json`（sha 不变）、旧 collision 文件（`street/cells/*.colliders.json`、`generated/stairs-NN.collision.json`、`generated/full/*.collision.json` 仍在磁盘、不再被 staged 引用）、`public/data/collision-candidate/*`、`scripts/v4-overlay.mjs`、validator/runtime 文件（W2/W3 自己改的除外）、`evidence/b1-gate-report.json`。

## 2. Flag 与复跑

- `B2_COLLISION_ROUTES`：空 / 未设 = 完全 legacy；`street` / `stairs` / `full` / 逗号 list / `all`；非法 token throw。结果按 route 顺序 `[street, stairs, full]`。**整条 route 原子切换**（同 route 不允许混格式；对已混格式的 route 调 adopt 会 throw）。
- `B2_COLLISION_STAGE=1`：只写 `public/data/world.v2.b2.json`（+ `public/data/collision/*` + evidence）；**不写 canonical `world.v2.json`**；`worldV2.generatedAt` 钉到 canonical 的 `generatedAt`（确定性 + B1 manifest sha 稳定，见 §5.4）。
- 无 `B2_COLLISION_ROUTES` + 非 stage = 旧行为（除原 `generatedAt` 外）。

```powershell
# cwd = openworld
$env:B2_COLLISION_ROUTES='all'; $env:B2_COLLISION_STAGE='1'; node scripts/build-world.mjs
Remove-Item Env:B2_COLLISION_ROUTES; Remove-Item Env:B2_COLLISION_STAGE
node scripts/validate-collider-proxy.mjs --world public/data/world.v2.b2.json --qa --report test-results/b2-w1-bake-validation-stage.json
node scripts/collision-proxy-bake.mjs --self-check --world public/data/world.v2.b2.json --report evidence/b2-w1-q04-audit.json   # exit 1: street 已知尾缺口
```

### 2.1 导出 API（`scripts/collision-proxy-bake.mjs`；W2 单测可直接用）

`COLLIDER_PROXY_FORMAT`、`COLLIDER_PROXY_GENERATOR`、`STREET_CANDIDATE_GENERATOR`、`ROUTE_ORDER`、`COLLISION_DIR_REL`、`STAGED_WORLD_FILE`、`GUARDRAIL_SOURCE_ID`、`GUARDRAIL_DECISION_ID`、`GUARDRAIL_NOTE`、`STAIR_RISER_DECISION_ID`、
`sha16(buf)`、`round9(x)`、`serializeColliderDoc(doc)`、`buildCollisionLayer(docBuf, doc[, url])`、
`boundaryStation(rows, s)`、`addBoundaryStations(rows, sLo, sHi, eps=1e-9)` → `{rows, inserted:[{s,role}]}`、
`rampGroundY(shape, s, lambda)`、`computeQ04Audit(worldV2, docsByCell)`、
`legacyStairsGuardrailOracle(profile, route)`、`fullDecisionIdsForCell(fullRoute, sLo, sHi)`、
`loadBakeContext(root=ROOT, worldV2?)`、`buildStreetProxyDocs(ctx)` / `buildStairsProxyDocs(ctx)` / `buildFullProxyDocs(ctx)` → `{routeId, docs:[{cellId,routeId,doc,text,buf,bytes,sha16,buildInfo}], buildInfo, interpolatedStations, rails, railOracle?}`、
`resolveCollisionRoutes(value)`、`adoptColliderProxyV1(worldV2, ctx|undefined, {routes, stage})` → build summary（无时间戳）。

CLI 仅 `--self-check [--world <path>] [--report <path>]` 与 `--help`；真正的 bake 由 `build-world.mjs` 调。

## 3. 生成规则（落盘值）

### 3.1 street（3 cells → 460 proxies / 4 portals；与 candidate 逐字节同）

- 直接从 `public/data/collision-candidate/street-candidate-build.mjs` 提升，字段顺序/notes/dump 序列化都保持，**3 份 sha16 与原 candidate 完全相同**（见 §0）。
- 175 / 228 / 57 = 1 ramp + 174 / 227 / 56 box；portals street-b 2（yitianmen-fang, kongzi-denglinchu-fang）、street-c 2（tianjie-fang, hongmen-arch）。
- street-a/b/c 插值端点站 = 4 个（a: sHi 1734.2；b: sLo 1731.8、sHi 1847.35；c: sLo 1844.95）。**street-c 尾缺口照旧不外推**（coveredHi 1896.6，sHi 1897.5）→ Q-04 仍 FAIL，等 D-02 源级修。
- `generator:'b2-street-collider-candidate v1'`（为保 sha 相等，文档内 notes 仍写 candidate 的原文，按 plan §4.2 要求 byte-identical）。

### 3.2 stairs（11 cells → 371 proxies：11 ramp + 360 rail）

- ramp：raw `corridor/profile.json#/arrays` 的 `riser===0` 行，窗口 `[sLo,sHi]`（route clamp）+ 边界插值站；`lats [-2.3,0,2.3]`、`dys [0,0.018,0]`；`kind:'stair-ramp'`、`id <cell>:ramp:stair-ramp`、sourceRef `corridor-profile` `/arrays` + decisionIds `['stairs-riser-omit']`。
- rail：**逐字搬当前** `src/game/stairsWorld.ts:135-163` 的 guard-wall 循环（**含 B1 G2 clipped-span 修正**）：
  `s=cell.s0+1.6; s<cell.s1; s+=3.6`；`a=guide.atS(s)`、`b=guide.atS(min(cell.s1,s+3.6))`（**lower_bound、不是插值；clamp route sMin/sMax**）；`cx/cz` 中点、`cy=(a.y+b.y)/2+0.62`、`yaw=atan2(b.x−a.x,b.z−a.z)`；stairs 用起点切线法线 `nx=−a.tz, nz=a.tx`（非 chord-normal）；`spanLen=hypot(b.x−a.x,b.z−a.z)`；`halfExtents=[0.07,0.7,spanLen/2+0.2]`（**不是** plan 曾写的 `WALL_LEN/2+0.2`）；`center=[cx+nx*2.48*side, cy, cz+nz*2.48*side]`。
- 360 = stairs-00..09 各 34（17 对）+ stairs-10 20（10 对）。id `<cell>:box:guardrail-{L,R}-<kk>`（L/R 同 kk，两位 0 填充）；`groupId <cell>:guardrail`；semantic rail / layer 4 / mask 3840；sourceRef `stairs-guardrail-design` `/cells/<cellId>` + `b2-stairs-guardrail-candidate`；notes = `B2 QA guardrail candidate; replace with source-derived rail artwork/collision in C.`。
- **oracle**：独立按旧公式（unrounded，lower_bound）现算 360 box 与 bake 出 box 比：`max|Δ| = 4.996e-10`（只来自 round9），`mismatches 0`。
- 边界插值站 20 = 10 sLo + 10 sHi：stairs-00 only sHi 8313.1；stairs-01..09 sLo/sHi；stairs-10 only sLo 8853.3。

### 3.3 full（66 cells → 66 proxies）

- ramp：`generated/full-profile.json#/arrays`（arc-length s）的 `riser===0` 行 + 边界插值；`lats [-2.3,0,2.3]`；`dys` 由 `profile.crossSectionDy` 查同值列 = `[0, 0.035, 0]`（不硬编码）；`kind:'route-ground'`、`id <cell>:ramp:route-ground`；sourceRef `corridor-profile` `/arrays`。
- `decisionIds`：取 `route.decisionProvenance.windows`（67 个 active candidate window，B1 已按 `arcAtSourceS` 从 source-s 映到 arc-s），与 `[sLo, sHi]` 相交即收，按 id 排序去重；**D-14：[sLo,sHi] 含 overlap**。实测：67 个 distinct 全部被用上（0 missing / 0 extra），44 cells 有 id、22 cells 为 []，max 8；**64/66 与 B1 cell.decisionIds 集合一致**，`full-033` 多 1 个仅在 overlap 相交的 window（D-14 预期），0 个 cell 漏 B1 cell-level id。全可解析。
- 无 rail、无 portal（D-01a：旧运行时 full 5,836 个 guard wall 在 v1 后消失 → 0；按契约 full 不造 rail）。
- 边界插值站 **130 = 65 sLo + 65 sHi**：full-000 的 sLo=0 与 full-065 的 sHi=9869.632718558894 有现成行 → 其余 65/65 需插；与 plan 的 129 不同（B1 G2 arc-reparam 后 cell 边界/行对齐变了），**bake 不 hardcode 数字，按数据现算**。

### 3.4 边界插值与 Q-04 数值细节

- `addBoundaryStations(rows, sLo, sHi, eps=1e-9)`：rows = 已过滤 riser 的 `{s,x,y,z,tx,tz}`（严格递增）；`sLo/sHi=round9(max(route.sMin, cell.s0−1.2)) / round9(min(route.sMax, cell.s1+1.2))`；无现成行时用相邻两行（越界时首/末两行外推）线性插 x/y/z/tx/tz，tangent 归一化，全列 round9；返回 `{rows, inserted:[{s,role:'sLo'|'sHi'}]}`；每 cell ≤2 个新站；严格递增断言。
- 插值站**不进文档**（schema closed）；ramp notes 写明 s 值；flat 列表在 `evidence/b2-adoption-build.json`：`interpolatedStations`（stairs+full 150 个：`{routeId,cellId,s,role}`）与 `streetInterpolatedStations`（4 个）。
- 两侧 cell 在 seam 各自用同一组 rows 插值，但 round9 后 seam 差可到 **1.125e-10**（阈值 0.01，无碍）。
- **数值容差**：`full-065` 的 `sHi=round9(9869.632718558894)=9869.632718559`，比真实末行 `9869.632718558894` 大 **1.055e-10**（< eps，故不插新站）。Q-04 在 `±1e-9` 内视作覆盖（与 validator `sameValue` 1e-9 一致）；否则该点会被误报 7 个 λ 缺口（不是真缺口）。
- Q-07（ validator 实测）：stairRamps=11，pairsChecked=1685，boundaryPairsExempted=22，q07eViolations=0；q07f maxSlopeDeg=36.493，pairs=13684，violations=0。stairs 非边界 min Δs 0.32 / max |Δy| 0.18 / max slope 26.57°；boundary 站对（stairs）min Δs 0.07 > 0.05。
- full 的 boundary 站对有 **8** 个小 Δs（full-043 0.0353、full-045 0.0391、full-051 0.0048 & 0.0228、full-052 0.0236、full-054 0.0327、full-055 0.0325、full-057 0.0234）；因 Q-07e 只作用 stair-ramp（W2 已改），full 不报；Q-07h 的边界站豁免由 W2 处理。

### 3.5 排序 / 序列化 / 确定性

- proxies：ground 在前，其余按 id UTF-16 code-unit 排序（`<`，非 localeCompare）。portal 按 (s,id)。
- 序列化：candidate 同款 `dump()`（leaf 数组 inline、对象 2 空格、末尾换行）。stairs/full generator = `b2-collision-proxy-bake v1`。无 Date.now / 随机 / 时间戳。
- 连跑两次 `B2_COLLISION_ROUTES=all B2_COLLISION_STAGE=1 node scripts/build-world.mjs`：**80 docs sha 全等**、contentHash 全等（8e5f…）、staged 文件 sha 全等（87494b27…）、canonical sha 不变。见 `evidence/b2-w1-determinism.json`。

## 4. 验证结果

### 4.1 `validate-collider-proxy --world public/data/world.v2.b2.json --qa` → PASS

`evidence/b2-w1-bake-validation-stage.json`（= `test-results/b2-w1-bake-validation-stage.json`，sha16 a17408ce…）：
- 80 documents / 80 valid；897 proxies；4 portals；1,525,281 B；**0 errors / 0 warnings**（qa=true）。
- Q-01 Ajv 8.20.0：schemaValid=true，documentsValidated=80，ajvErrors=0，pass=true。
- Q-07：见 §3.4。
- 此前的问题（W2 修复后）：Q-07e 误报 / Q-07h 边界站已由 W2 改为 kind/stair + boundary 豁免；本轮用 W2 当时工作区版本跑通。

### 4.2 Q-04 静态复算（`node scripts/collision-proxy-bake.mjs --self-check … --report evidence/b2-w1-q04-audit.json`）

采样：step 0.25 m，7 列 λ∈{−0.75,−0.5,−0.25,0,0.25,0.5,0.75}；route 覆盖从 sMin 起 0.25 m 到 ≤sMax（sMax 不在格上时另由 endpoint 检查）；overlap 窗口两端都含；seam 取 s_b±{0.5,0.25,0}；端点 sMin/sMax。

| route | route 覆盖 | cell overlap 自覆盖 | seam（samples / undefined / maxΔy） | endpoints | pass |
|---|---|---|---|---|---|
| street | **21 / 6,860 缺**（s=1896.85, 1897.1, 1897.35） | 35 / 7,028（street-c） | 70 / 0 / 0 | sMin 0；**sMax 7 缺** | **FAIL**（已知） |
| stairs | 0 / 17,885 | 0 / 18,662 | 350 / 0 / 0 | 0 | **PASS** |
| full | 0 / 276,353 | 0 / 281,421 | 2,275 / 0 / 1.1255e-10 | 0 | **PASS** |

- street 的缺口全部来自 **D-02 未修**（`street.normalized.json` 末行 1896.6 < route.sMax 1897.5），**未在 bake 外推**（candidate 的 coveredHi=1896.6 notes 保留）。这使 `--self-check` exit 1、`q04.pass=false`（如实）。
- full overlap 的 0 缺是在上述 ±1e-9 容差下的结果（否则 full-065 的 round9 尾端 1.06e-10 会被误报 7 个 λ）。

### 4.3 逐 route 原子切换 / 守卫（`evidence/b2-w1-route-switch-check.json`，28/28 checks PASS）

- 从 pre-B2 canonical clone 出发：`street` → 3/3 v1，其余 72 cells 仍 legacy（collision layer byte-identical；contentHash 85a661e9671643cd）；`stairs` → 11/11 v1（f7586cf430ac0f53）；`full` → 66/66 v1（68865e4941479361）。
- `street,stairs` → 两者 v1、full 仍 legacy；`all`（staged clone 再 adopt）→ 80/80 v1，contentHash 稳定，897 proxies。
- 预置混格式 route 再 adopt → throw；`resolveCollisionRoutes` 非法 token throw、顺序 canonical。
- stats：`colliderBodies = colliderProxies = layer.proxies`（street 175/228/57；stairs 35…35/21；full 1），`collisionBytes = doc bytes`。旧 `bodies/rows/ground` 字段全删（validator 已查）。

### 4.4 B1 gate 存档说明（lead 指示：不改/不重冻 29/29 记录）

- **pre-B2 冻结记录原样保留**：`evidence/b1-gate-report.json` sha16 `ee8bce321edef4f0`，54,495 B，generatedAt `2026-12-19T12:29:06.832Z`，**29/29 PASS**（未动）。`docs/gates/B1.md` 亦未动。
- **fresh after-stage**：`node scripts/validate-b1-gate.mjs --report .tmp/b2-w1/b1-gate-after-stage.json` → **28 PASS / 1 FAIL / 0 NOT_DONE**，唯一 blocker = `evidence.snapshotChain`。存 `evidence/b2-w1-b1-gate-after-stage.json`（sha16 `b001339fb829c130`，55,564 B）。
  - mismatch 3 个（15/18 hash 仍 match，metaOk=true，assertionsOk=true）：`buildWorldSha256` expected `7ab5386a…` actual `af116cea…`（W1 改 build-world）；`stairsWorldSha256` expected `476e1730…` actual `f5b786d6…`（W3）；`appTsSha256` expected `4805877b…` actual `b6e3050d…`（W3）。
  - 这是 B2 改代码的预期结果；**未 re-freeze、未改 ledger**（`evidence/b1-arc-reparam.json` 原样）。S4/canonical 切换前按 lead 计划统一重跑/重冻。
- **canonical world 未动**：`public/data/world.v2.json` sha256 `4a950e86d247a7c87d183e55d5c6096670b898f8141cda585ef0e4727fb8bd84`（= `baselines/world.v2.pre-b2.json`，386,389 B，contentHash bc7b79a8…）；`validate-world.mjs` 仍 PASS（3 routes / 80 cells / 0 errors / 320 个 explicit-null warnings）。
- **第一次 stage 重跑曾刷新 `full-visual-manifest` 的 generatedAt（→ canonical world.sources sha 失配）**：已还原 `generatedAt=world.generatedAt`（sha 回 `03babb16b7ad3fae…`，49,722 B），并把 staged world 的 source 条目同步；随后把 stage 的 `worldV2.generatedAt` 钉到 canonical 的 generatedAt，**以后每次 stage 重跑 manifest sha 都保持 03babb16…**（见 §5.4）。
- 旧 collision 文件仍在磁盘（未删）→ rollback 可用。

## 5. 预检 / 待裁决（S4 cutover 前）

| # | 事项 | 状态 / 需要谁 |
|---|---|---|
| D-02 | street 尾 0.9 m | **仍 FAIL**（Q-04 21/6860 + endpoint 7 + street-c overlap 35）；bake 未外推。需 B1/owner 源级修（补 lane 到 1897.5 或降 sMax）后重 bake。 |
| — | `scripts/validate-world.mjs` 未 v1-aware | 它的 G2 arc-length 检查（约 150–162 行）读旧 full collision 的 `col.data.s`；canonical 切 v1 后 66 个 full cell 会报错 → S4 前需 W2/lead 改成 v1-aware（ground ramp `shape.rows.s`，`sRange=doc.s`）。已告知 W2。**本轮未改它**（不在 W1 scope）。 |
| — | B1 快照链 | 见 §4.4；S4 前统一重冻。 |
| D-04 | stairs 预算 | 319,126 B = 232,891 的 **1.370×**（旧 155,261 的 2.055×）→ OVER。原因：360 rail 从运行时搬进数据（契约 §8.5 要求）。**需 lead 在 B.md 记 waiver**；未改阈值、未删 sourceRef/notes。 |
| D-01a | full 无 rail | 已按默认执行：full rail = 0；旧运行时 full 5,836 个 guard wall 在 v1 后消失（必须写进 QA 报告/gate，不 quietly delete）。full 全线走测归 B6。 |
| D-06 | stairs guardrail 来源 | 已登记新 source `stairs-guardrail-design` + 新 decision `b2-stairs-guardrail-candidate`。 |
| D-14 | full decisionIds 用 [sLo,sHi] | 已做：67/67 window 都被覆盖；`full-033` 含 1 个 overlap-only window。 |
| — | W3 runtime / `?collision=b2` preview | 未完成（W3 在跑）；stage world 需要 loader 才能预览。 |
| — | W4 QA harness | 未跑（Q-05/Q-06/Q-08/Q-09 等）。 |

### 5.1 与 plan 数字的差异（数据已变，按现算）

- boundary 插值站：stairs 20 ✓；**full 130（65+65）不是 129**（B1 G2 arc-reparam 后边界变了）。bake 不 hardcode。
- 旧 collision bytes（baseline）：street 414,426 / stairs 155,261 / **full 1,407,134**（不是 plan 的 1,138,904）；预算仍按契约固定数 621,639 / 232,891 / 1,571,617。
- full sMax = 9869.632718558894（不是 10412.2）。
- 边界站小 Δs：8 个（不是 plan 的 3 个）——都只在 full、都有边界站参与，Q-07e 不适用于 route-ground。

### 5.2 尚未做的事（W1 之外）

S4 逐 route 切 canonical（未做）；e2e/smoke、Havok QA（Q-05/Q-06/Q-08/Q-09）；Q-07a-d/g/h 正式 QA；`validate-world` v1-aware；B1 重冻；docs/gates/B.md waiver。

### 5.3 存疑但记录（不宣称）

- 文档内 street 的 notes 仍含 candidate 原文（“CANDIDATE ONLY — not referenced by world.v2.json…”），是 plan §4.2 要求与 candidate byte-identical 的结果；正式切换时可另议。
- stage world 的 `generatedAt` = canonical 的 `2026-12-19T12:15:17.121Z`（为确定性钉住，不是构建时刻）。
- `cells.manifest.json`（旧 p1 manifest）的 generatedAt 每次 build-world 仍会刷新——它不在 B1 snapshot chain 里；本轮未管它。

### 5.4 为什么 stage 钉 generatedAt

`applyFullVisualSource` 用 `worldV2.generatedAt` 写 `full-visual-manifest.generatedAt`，该 manifest 的 sha 又进入 `world.sources` 与 full route 的 `visualSource.manifest.sha256`（因此也在 route contentHash 里）。若 stage 用 `new Date()`，每次重跑 manifest sha 变 → (a) canonical world 的 source sha 失配（validate-world FAIL）、(b) contentHash 变。故 stage 模式把 `worldV2.generatedAt` 钉到 canonical 的 `generatedAt`：manifest sha 恒为 `03babb16…`，两次 bake 字节全等。非 stage（canonical）行为不变（仍用 `new Date()`）。

## 6. 证据总表

| 文件 | 内容 | sha16 / size |
|---|---|---|
| `evidence/b2-adoption-build.json` | bake 产物摘要：80 docs（bytes/sha16/proxies/semantic/rampRows/insertedStations/decisionIds）、routeSummaries、interpolatedStations 150 + street 4、railOracle、budget、inputSha256 ×17、previousCanonical | `edf1fedc39b84c53` / 76,627 B |
| `evidence/b2-w1-q04-audit.json` | Q-04 静态复算（per-route route/overlap/seam/endpoints） | `9150d76a5fb4745e` / 2,554 B |
| `evidence/b2-w1-bake-validation-stage.json` | validator `--qa` 报告（= test-results 同名） | `a17408ce04629523` / 72,217 B |
| `evidence/b2-w1-b1-gate-after-stage.json` | fresh B1 gate after-stage（28/29） | `b001339fb829c130` / 55,564 B |
| `evidence/b2-w1-determinism.json` | 两次 stage bake 对比 | `a73be9780f5abe95` / 1,216 B |
| `evidence/b2-w1-route-switch-check.json` | 逐 route 原子切换 / 守卫 28 checks | `eb49747ca19c8d49` / 3,121 B |
| `evidence/b2-w1-final-check.json` | 终检汇总：20/20 项（canonical 未动、80 docs/897 proxies/1,525,281 B、validator ok、Q-04 状态、determinism、route-switch、input hash fresh、B1 旧报告未动） | `fd7b832c18343ee7` / 4056 B |
| `baselines/world.v2.pre-b2.json` | pre-B2 canonical 快照（= 现 canonical） | 386,389 B，sha256 `4a950e86…` |
| `evidence/b1-gate-report.json` | **pre-B2 冻结 29/29**（未动） | `ee8bce321edef4f0` / 54,495 B |

复算命令：见 §2；`--self-check` 会因 street D-02 返回 exit 1（预期）。

## 7. 不宣称

不说 B2 通过 / B 门通过 / 10.4 km 可走；不说 stage 已切 canonical；不说 QA Q-05/Q-06/Q-08/Q-09 已跑；不把 candidate decision/source（含新 guardrail）称为 measured；不声称重冻过 B1。

---

## 8. D-02 修复（task-42，2026-12-19）— 本节取代 §0–§6 的 street 行

> 状态：**D-02 CLOSED（stage）；canonical S4 + route-stations + B1 重冻由 lead 统一做（本节写成时未做）**。
> 依据：`docs/gates/B2-owner-decisions.md` §1/§3；decision `b2-street-tail-extension-candidate`；design `world-src/collision-design/street-tail-extension.json`。

### 8.1 改了什么

- `scripts/build-world.mjs`：hairpin chord 之后，把 normalized lane 的 245 行复制为 `streetLanePoints` 并**追加** 1 行：s=1897.5，从 1896.6 沿末 tangent `[-0.9975552360077301,-0.06988240918544443]` 线性延 0.9 m → `[1897.5,-259.190799712,242.952127273,-1777.878894168,-0.9975552360077301,-0.06988240918544443]`（y 用末段斜率 0.142363636/m → 8.102°）。`normalized.lane.points` = 246 行；`normalized.repairs` 追加同名条目；`rawColliders.normalizedLane` **保持 245 行** → `street/cells/*.colliders.json` 字节不变（149186/176665/88575，canonical 的 legacy collision 记录不破）。full-route chord 端点查找改为按 s 匹配。
- `scripts/collision-proxy-bake.mjs`：`lane.points` 245→246 断言；`lastGuideS===1897.5`；`ctx.streetTailDesign`；street ground `decisionIds` 追加尾决策（street-c = `['b2-street-tail-extension-candidate','hairpin-chord-candidate']`；street-a/b 不变）；street-c ground notes = D-02 tail extension；hongmen portal notes 更新（center xz 距新 guide 末端 0.74 m，原 0.43）；`buildInfo.tailExtension`；不再有 tailGap。
- `world-src/decisions/b2-collision.json`：+`b2-street-tail-extension-candidate`（candidate-pending-field-validation / designed / fromS 1896.6 / toS 1897.5）。
- `world-src/sources.json`：+`street-tail-extension-design`（collision-design / designed）；新文件 `world-src/collision-design/street-tail-extension.json`。
- `tests/unit/b2CollisionAdoption.test.mjs`：street golden（a/b 仍 candidate 逐字节；c `c5c3c936c8194080` 30,464B）；Q-04 全三 route PASS；routeBytes `{street:213050,stairs:319126,full:993268}`；totalBytes 1,525,444；q07f pairs 13,685；tailExtension 断言。
- **未改**：data-repairs.json、canonical `world.v2.json`、route-stations.json、B1 ledger、validate-world.mjs（b2-v1-validator 在改）。

### 8.2 新数字（D-02 前 → 后）

| 项 | D-02 前 | D-02 后 |
|---|---:|---:|
| staged contentHash | 8e5fe3b51e28f9d9 | **0ec51dc66d802414** |
| world.v2.b2.json | 387,011 B sha 87494b27… | **389,777 B sha 7cf03412c4054c16…** |
| street.normalized.json | 269,546 B sha 6eb58d20… / 245 行 | **270,148 B sha b17e72910e68eea4… / 246 行** |
| street-c collider doc | 30,301 B sha 01499960… | **30,464 B sha c5c3c936c8194080** |
| street collision bytes | 212,887 | **213,050** |
| total collision bytes | 1,525,281 | **1,525,444** |
| q07f pairsChecked | 13,684 | **13,685**（max 36.493° 不变） |
| Q-04 street | FAIL：route 21/6860、endpoint 7、overlap 35 | **PASS 0/0/0**（route 6860 samples、overlap 7028、endpoint sMax 1897.5） |
| Q-04 全 route | FAIL | **3/3 PASS**（seam street 0 / stairs 0 / full 1.1255e-10） |

- 不动项：proxies 897、portals 4、80 documents；street-a `6e7d97ed25a4882e` / street-b `7d4de8777193c572` 仍与 candidate 逐字节同；stairs 319,126B / full 993,268B 不变；budget 阈值不变；sMax 1897.5、cell.s、portal sRange 不变。
- validator `--qa`：**PASS 80/80 valid，0 err，0 warn**；Q-01 ajv 80/80；q07e 11/1685/22/0；q07f 13685/36.493°/0。
- 确定性：两连 stage bake 全等（80 docs sha、contentHash、staged sha、normalized sha、canonical sha 不变）→ `evidence/b2-d02-determinism.json`；W4 默认路径 `evidence/b2-w1-determinism.json` 已刷新成 D-02 记录（0ec5… / sha 7cf03412…）。
- 证据：`evidence/b2-d02-q04-audit.json`（pass=true）、`evidence/b2-d02-determinism.json`、`evidence/b2-d02-report.json`、`evidence/b2-adoption-build.json`（重建，D-02 后）。

### 8.3 待 lead 统一处理（本节写成时未做）

- canonical `world.v2.json` 未动（386,389 B sha 4a950e86… contentHash bc7b79a810fce2b7）：其 street.guide 仍记旧 269,546B / 6eb58d20… → 默认 `validate-world` 现报 2 条 guide 错。G2 arc-length 部分已 v1-aware 且 PASS。
- `world-src/route-stations.json`：`sources['street-normalized'].sha256` 仍旧 6eb58d20… → `update-route-stations --check` 1 diff（hard 14/14 仍全过）。
- `evidence/b1-arc-reparam.json` inputs.final（20:58 版）已不匹配 3 个：`buildWorldSha256` a5289332→23886842eeaa0371（task-42）；`validateWorldSha256` a23b17dc→e9869c9580132b99（b2-v1-validator）；`validationSha256` 3a0d5e9e→8c9f5b94（validate-world 重跑）。B1 gate 实测 **26/29**：world.validation / evidence.snapshotChain / stations.mapping 3 blocker。
- **S4 建议步骤（lead）**：`B2_COLLISION_ROUTES=all node scripts/build-world.mjs`（无 STAGE）→ canonical contentHash 应为 `0ec51dc66d802414`；`node scripts/update-route-stations.mjs`（world-v2 snapshot + street-normalized sha）；重跑 `validate-world`；重冻 `evidence/b1-arc-reparam.json` inputs.final；`node scripts/validate-b1-gate.mjs --report evidence/b1-gate-report.json` → 29/29。
- D-04：stairs 仍 OVER → `docs/gates/B2-owner-decisions.md` §1 waiver；W4 QA 当前从 `docs/gates/B.md` 找 waiver，需把 B2-owner-decisions.md 接上（或 lead 在 B.md 插 D-04 行）。

---

## 9. S4 canonical 切换完成（task-50，2026-12-19）— lead 决策 A

- 先按原步骤 `B2_COLLISION_ROUTES=all node scripts/build-world.mjs` 重建得 contentHash **c9dd2ac580143ef5**（≠ staged 9ee23）→ 按指示停下回滚；根因：`full-visual-manifest.generatedAt=worldV2.generatedAt` → manifest sha 进入 routes contentHash，非 STAGE build 用 `new Date()`。记录：`evidence/b2-s4-cutover-blocked.json`。
- lead 裁决 A：直接把 staged QA artifact 作为 canonical：`world.v2.b2.json → world.v2.json`（byte-identical；contentHash **9ee23d194051617a**，sha256 `0d5973f9…`，396,418 B；80/80 collider-proxy-v1，897 proxies，1,540,628 B；manifest `03babb16…` 不变）。
- 重冻：update-route-stations 14/14；validate-world 0 err/320 warn；after-bypass 0/0（脚本加 v1-aware 分支）；probe F 266623 / R 256158（重复一致）；walk extras 43/43；visual 10/10 + 20 shots；topology 10/10；corners 21/21；disposition 19/19；ledger S8 `a77956aa…`（21 assertions，18/18）；`validate-b1-gate` **29/29 PASS**。
- D-01a 之后 full 无护栏：lookAhead-2.0 在 s=5587.47 卡住 → `app.ts` autopilot `steerCorrection` 按 `lookAhead/1.5` 缩放（1.5 m baseline 不变），walk extras 恢复 43/43；probe ticks 可重复。`build-nav-graph.mjs`/`navGraph.test.mjs` 适配 v1 并重建 nav data。
- 最终：B2 QA 在 canonical 上 `pass=true`（waiver-aware），**literalPass=false**，waivers Q05-G1a / Q09-R1，D-04；failures=0，warnings=5。check:e2e PASS，unit 216/216，typecheck，`npm run check` exit 0。
- 签收：**docs/gates/B2.md**；机器摘要：`evidence/b2-s4-cutover.json`。
