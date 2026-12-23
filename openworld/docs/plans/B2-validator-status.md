# B2 W2 · ColliderProxy validator / QA 修正状态（task-38）

> 状态：**DONE**（W2 交付） · 2026-12-19 · owner: b2-w2-validator
> 依据：[B2-adoption-plan.md](B2-adoption-plan.md) §7–§8（F-04 / F-05 / D-03 / D-11）、[B2-collision-contract.md](B2-collision-contract.md) §9（Q-01 / Q-07）。
> 本文件是 W2 的交付说明 + 给 W4 / S5 的接口与开放事项；不改 world/build/decisions。

## 0. TL;DR

- **Q-07e 作用域已按契约收紧**：`qa_ramp_station_spacing` / `qa_ramp_step_dy_exceeded` 只对 `kind === 'stair-ramp'` 的 ground ramp；`qa_ramp_slope_exceeded`（Q-07f）仍对**所有** ground ramp，阈值未改（0.05 / 0.30 / 50°）。
- **边界站豁免（Q-07e / Q-07h 同源 helper）**：stair ramp 的**首/末站 = sLo/sHi 边界站**默认豁免 Q-07e 的 Δs / |Δy| 检查（`exemptStairBoundaryStations:true` 默认；`--no-boundary-exemption` 或 option=false 关闭）。结构 `ramp_riser_row` 与 Q-07f slope 仍覆盖边界对。
- **Q-01 真 JSON Schema 校验已接入**：`ajv@^8.20.0`（devDependency，package-lock 同步）；`validate-collider-proxy.mjs` 用 `Ajv2020` 编译 `world-src/schema/collider-proxy-v1.schema.json`（validateSchema → compile → 逐 doc validate），失败报 `q01_schema_violation`；report 带 `q01: {engine:'ajv', ajvVersion, schemaPath, schemaLoaded, schemaValid, schemaSha16, documentsValidated, documentsFailed, ajvErrors, pass}`。Ajv 缺失时降级为 `engine:'schema-equivalent'`、`pass:null`，不谎称 0 error。`--schema <path>` 可换 schema，`--no-schema` 跳过。
- **报告与 QA 报告分家**：validator 报告 → `test-results/b2-collider-validation.json`（不再写 `b2-collider-qa.json`）。`world:validate:colliders` 现在 `--qa` + 新 report 路径（过渡期仍带 `--allow-non-v1`）；新增 `b2:validate:colliders`（staged world 严格 `--world public/data/world.v2.b2.json --qa`）。`world:validate` 已串上 collider 校验（同样过渡期带 `--allow-non-v1`，S5 去掉）。
- **`--qa` report 增加 `qaSummary`**：`q07e`（scope / stairRamps / pairsChecked / boundaryPairsExempted / violations）、`q07f`（pairsChecked / maxSlopeDeg / maxSlopeAt / violations）、`boundaryStations`（stair ramp 首/末站，role sLo/sHi）。
- 单测：`colliderProxy.test.mjs` 49 条（含 Q-07e scope、边界豁免、Ajv、qaSummary）、新增 `b2CollisionAdoption.test.mjs` 11 条（bake golden / rail oracle / boundary / Q-04 audit / staged world / determinism / CLI / adoption）。`npm run test:unit` 160 条全绿；`npm run typecheck` 绿。
- 真实 staged world 实测：**80 docs / 897 proxies / 4 portals / 1,525,281 B，0 errors，0 warnings**；Q-01 ajv 8.20.0，80/80 doc 0 error；Q-07e stairRamps=11、pairsChecked=1685、boundaryPairsExempted=22、violations=0；Q-07f 13684 对 maxSlopeDeg **36.493°**、0 违规。

## 1. 改动文件

| 文件 | 改动 |
|---|---|
| `src/world/colliderProxy.ts` | 新增 `STAIR_RAMP_KIND='stair-ramp'`、`rampBoundaryStations(rows)` / `rampBoundaryStationIndices(rows)`；`ColliderProxyQaOptions` 增 `stairRampKind?` / `exemptStairBoundaryStations?`；`validateColliderProxyQa` 按 F-04 收紧 Q-07e + F-05 边界豁免。新增 type `RampBoundaryStation {index,s,role:'sLo'|'sHi'}`。**不改结构 §4.7 规则/阈值**。 |
| `scripts/validate-collider-proxy.mjs` | Q-01 Ajv；`--schema` / `--no-schema` / `--no-boundary-exemption`；report `q01` + `qaSummary`；documents 增 `ajvErrors`；human 摘要打印 Q-01/Q-07 行。 |
| `tests/unit/colliderProxy.test.mjs` | 改 `smallStep` / `steep` 为 stair-ramp 语境；新增 Q-07e scope / 边界豁免 / helper / Ajv 报告 / `--no-boundary-exemption` / `qaSummary` 测试（43 → 49 条）。 |
| `tests/unit/b2CollisionAdoption.test.mjs` | **新**（11 条）：street golden/candidate bytes、stairs 371=11+360 & oracle、full 66+130 & decisionIds、boundary helper、Q-04 audit、staged world 绑定/预算、determinism、validator CLI、resolveCollisionRoutes、adopt collider layer、package scripts。 |
| `package.json` | `test:unit` 增 `audioBus` / `navGraph` / `b2Runtime` / `b2CollisionAdoption`；`world:validate` 串 collider 校验；`world:validate:colliders` → `--qa` + `b2-collider-validation.json`；新增 `b2:validate:colliders`；`ajv ^8.20.0` devDependency。 |
| `package-lock.json` | 仅 `npm install --save-dev ajv@^8` 的 lock 变更（+5 packages） |
| `docs/plans/B2-validator-status.md` | 本文件 |

**未改**：world.v2.json / world.v2.b2.json / public/data/collision / build-world.mjs / collision-proxy-bake.mjs / world-src（sources/decisions/schema）/ 其他 W3 源码。

## 2. Q-07e 作用域 + 边界豁免（精确语义）

```ts
export const STAIR_RAMP_KIND = 'stair-ramp'
export interface ColliderProxyQaOptions … {
  stairRampKind?: string                    // default 'stair-ramp'（QA harness 可改名）
  exemptStairBoundaryStations?: boolean      // default true；false = 字面 Q-07e（含边界对）
}
export function rampBoundaryStations(rows: Pick<RampRows,'s'>): RampBoundaryStation[]
export function rampBoundaryStationIndices(rows: Pick<RampRows,'s'>): number[]   // [0, n-1]
```

`validateColliderProxyQa` 的循环（proxies 中 `semantic === 'ground' && shape.type === 'ramp'`）：

- `isStairRamp = proxy.kind === (options.stairRampKind ?? 'stair-ramp')`
- **Q-07e**（仅 `isStairRamp` 且 pair 非边界）：`ds <= 0.05 → qa_ramp_station_spacing`；`|dy| > 0.30 → qa_ramp_step_dy_exceeded`。
- **边界对** = `k-1` 或 `k` 是边界站（`rampBoundaryStationIndices(rows)` 恒为 `[0, n-1]`：bake 后首站=sLo、末站=sHi）。默认（`exemptStairBoundaryStations !== false`）**跳过** Q-07e 的两个检查；不跳过 Q-07f。
- **Q-07f**（所有 ground ramp，含 boundary/route-ground）：`atan2(|dy|,ds)*180/π > 50° → qa_ramp_slope_exceeded`（阈值 `options.maxSlopeDeg ?? 50` 不变）。
- 结构校验（`ramp_riser_row` = `ds<0.05 && |dy|>0.05`）仍在 `validateColliderProxyDocument` 里对**所有** ground ramp 生效（边界站也不例外）→ 边界豁免不会漏掉真 riser。

**为何边界站 = 首/末站**：bake 的 stair/full ramp rows 覆盖整个 cell overlap window：`rows[0].s = sLo = max(route.sMin, cell.s0−overlapM)`，`rows[last].s = sHi = min(route.sMax, cell.s1+overlapM)`（W1 断言）。所以「s == sLo 或 sHi」equiv 首/末站。**这就是 Q-07h 要用的边界豁免**：

```js
// Q-07h（W4 QA，纯数学）：逐 stair ramp station 与 corridor-profile riser=0 行匹配时
const boundaryIdx = new Set(rampBoundaryStationIndices(rows))       // {0, n-1}
// 对 index ∈ boundaryIdx：跳过（记为 boundary station；其中 20 个是插值站 → interpolatedStations）
// 其它 interior station：必须匹配到 profile riser=0 行（|Δs|≤0.01 且 |Δy|≤0.01）
```

- stairs 实测：`interpolatedStations` 20（10 sLo + 10 sHi，**20 个是新增插值**）；`boundaryStations`（qaSummary，首/末站）**22** = 11 ramp × 2 → 多出的 2 个是原有端点行（stairs-00 首 s=8251.5=sMin、stairs-10 末 s=8890.1=sMax，非插值）。两者不要混为一谈。
- 全量 stair 站对 1707 = 1685 checked + 22 boundary exempt；`pairsChecked=1685`。
- full 有 **8 个边界小 Δs 对**（Δs 0.0048–0.0391，full-043/045/051×2/052/054/055/057）——全部触及首/末站；因为 `kind='route-ground'`，Q-07e 不再看它们（不再 fail）；也不要被 Q-07h（只 stair）误伤。
- **默认豁免的代价**：若某 staircase 的**首对/末对**真的 Δs≤0.05 但 dy≤0.05（不是 riser），QA 不会报 Q-07e。当前实测 stairs 边界对 min Δs=0.07（W1），所以无论如何都过；要字面严格可传 `--no-boundary-exemption`。

## 3. Q-01 Ajv（可选依赖 → 真装了）

- `devDependencies.ajv = ^8.20.0`（实际 8.20.0）；`npm install --save-dev ajv@^8` 已改 package-lock（+5 packages）。
- CLI 默认用 `world-src/schema/collider-proxy-v1.schema.json`（`DEFAULT_SCHEMA`，相对 REPO_ROOT）：`new Ajv2020({strict:false, allErrors:true, allowUnionTypes:true})` → `validateSchema(schema)` → `compile(schema)` → 每个解析成功的 doc 都 `validate`。
- 失败 → `code:'q01_schema_violation'`，`path=instancePath`，message 含 keyword；documents[].ok 会变 false（`ok = 结构/QA ok && ajvErrors===0`）、`documents[].ajvErrors` 计数；`report.ok` false。
- `report.q01`: `{ engine, ajvVersion, schemaPath, schemaLoaded, schemaValid, schemaSha16, documentsValidated, documentsFailed, ajvErrors, pass }`。`pass` 仅当 engine='ajv' 且 documentsValidated>0 且 schemaValid 且 ajvErrors=0；**0 文档（legacy --allow-non-v1 跳过）时 pass=null**。
- 可选依赖降级：`import('ajv/dist/2020.js')` 失败 → `engine:'schema-equivalent'`、`pass:null`、warning `q01_ajv_unavailable`（不声称 JSON Schema 0 error）。`--no-schema` → `engine:'disabled'`, `pass:null`, warning `q01_schema_check_disabled`。
- `--schema <path>` 可换；schema 读/编译失败 → fatal error `q01_schema_load_failed` / `q01_schema_invalid` / `q01_schema_compile_failed`。
- 现有手写结构校验保留（错误更细/路径更准）；Ajv 是额外的 Q-01 真 schema 层，不是替代。

## 4. 报告 / 脚本

`report`（`collider-proxy-validation-1`）新增字段：

```jsonc
{
  "q01": { "engine": "ajv", "ajvVersion": "8.20.0", "schemaPath": "world-src/schema/collider-proxy-v1.schema.json",
           "schemaLoaded": true, "schemaValid": true, "schemaSha16": "…",
           "documentsValidated": 80, "documentsFailed": 0, "ajvErrors": 0, "pass": true },
  "qaSummary": {
    "q07e": { "scope": "ground ramps with kind === 'stair-ramp'", "exemptStairBoundaryStations": true,
              "stairRamps": 11, "pairsChecked": 1685, "boundaryPairsExempted": 22, "violations": 0 },
    "q07f": { "scope": "all ground ramps", "pairsChecked": 13684, "maxSlopeDeg": 36.493,
              "maxSlopeAt": { "cellId": "…", "proxyId": "…", "station": 0, "ds": …, "dy": … }, "violations": 0 },
    "boundaryStations": [ { "cellId": "stairs-00", "proxyId": "stairs-00:ramp:stair-ramp", "index": 0, "s": …, "role": "sLo" } ]
  }
}
```

- `qaSummary` 只在 `--qa` 时出现；`boundaryStations` 只列 stair ramp 的首/末站（22 条 for staged）。
- documents[] 增 `ajvErrors`；human 输出多 2 行（`Q-01 schema: ajv 8.20.0 · …` 和 `Q-07: …`）。

### package.json scripts（现态）

| script | 现在 |
|---|---|
| `test:unit` | `… core, colliderProxy, worldStreamer, audioBus, navGraph, b2Runtime, b2CollisionAdoption`（160 tests） |
| `world:validate` | `validate-world … && validate-collider-proxy --allow-non-v1 --qa`（**过渡期**：canonical world 仍 legacy；不写 report，避免覆盖 staged 的 `b2-collider-validation.json`） |
| `world:validate:colliders` | `--allow-non-v1 --qa --report test-results/b2-collider-validation.json`（过渡期） |
| `b2:validate:colliders` | **新**：`--world public/data/world.v2.b2.json --qa --report test-results/b2-collider-validation.json`（staged 严格，无 allow-non-v1） |

**S5 要做**：canonical 切 v1 后把 `world:validate` 与 `world:validate:colliders` 的 `--allow-non-v1` 去掉（其余已就位）。**W4 脚本落盘后再加**：`b2:qa:static` / `b2:qa:physics` / `b2:qa` / `b2:schema`（本次未创建不存在脚本的 npm entry，避免 `npm run` 指向缺失文件）。

## 5. 实测（staged world，current）

命令：`node scripts/validate-collider-proxy.mjs --world public/data/world.v2.b2.json --qa --report test-results/b2-collider-validation.json`

- `PASS: 80 document(s), 80 valid; 897 proxies, 4 portals, 1525281 bytes; 0 error(s), 0 warning(s) [--qa]`
- `q01`: engine ajv 8.20.0, schemaValid true, documentsValidated 80, ajvErrors 0, pass true
- `q07e`: stairRamps 11, pairsChecked 1685, boundaryPairsExempted 22, violations 0（scope = stair-ramp only）
- `q07f`: pairs 13684, maxSlopeDeg **36.493**, violations 0
- `boundaryStations` 22（stairs 11×2）；`interpolatedStationCounts` = {street:4, stairs:20, full:130}（W1 evidence）
- `b2:validate:colliders` exit 0；`world:validate` exit 0（legacy canonical 下 80 条 `collision_not_v1_skipped` warning 正常）
- 单测：colliderProxy 49 pass；b2CollisionAdoption 11 pass；`npm run test:unit` **160 pass / 0 fail**；`npm run typecheck` 0

## 6. 给 W4 的接口 / 注意

1. **Q-07h 边界豁免**：用 `rampBoundaryStationIndices(rows)`（或 `rampBoundaryStations`）跳过首/末站，再做与 `corridor/profile.json` 的 riser=0 行匹配（|Δs|≤0.01、|Δy|≤0.01）；预期 0 mismatch。`interpolatedStations` 20 站（不是 boundary 22）。
2. **Q-07e 报告数字**：`report.qaSummary.q07e` 可直接引用；W4 自己的 QA 报告若复算 Q-07e 也须只算 `kind==='stair-ramp'`，并采用同一 boundary 豁免（或把 0 violation 记为 based on exemption）。
3. **Q-08 容差（W3 实测，来自 Havok）**：`HP_Shape_GetBoundingBox` 对带 yaw 的 PhysicsShapeBox 返回 AABB 比解析 `boxAabb` 略小（≈0.015·(|cos|+|sin|−1)，yaw 0/90° 精确、45° ~0.0062，street 457 盒里约 300 个差 >0.002，max ~0.0059）。**不要**用「getBoundingBox == boxAabb ≤0.002」做全量断言；用 yaw=0 fixture 的精确等值，或容差 ≥0.01；另用射线在 halfExtents×0.98 命中证 F-01 的 ×2 映射（W3 已证 box 本身是精确旋转盒）。
4. **Q-01**：W4 的 static QA 报告可直接引 `q01` 字段（engine=ajv / ajvErrors=0 / schemaValid=true），或自己再 Ajv 复跑（schema 同一份）。不要写 schema-equivalent 的 0 error。
5. **边界站/插值站区别**：`qaSummary.boundaryStations` 是 22 个首/末站；bake evidence 的 `interpolatedStations` 是 20 个「新增插值站」。报告字段各自命名，别互相顶替。
6. **Q-04**：bake 的 `computeQ04Audit(stagedWorld, docsByCell)` 在 `b2CollisionAdoption.test.mjs` 里已跑：stairs/full pass，street 仍为已知尾缺口（D-02，21 route + 35 overlap + 7 endpoint）。W4 的 QA 报告照实写。

## 7. 未做 / 风险（lead 裁决）

- **`scripts/validate-world.mjs` G2 arc-length 检查**（W1 提出）：约 150–162 行读旧 full collision 的 `col.data.s`；canonical 切 v1 后 66 个 full cell 会报缺 `data.s`（v1 doc 无 data.s，应读 ground ramp rows.s / doc.s）。**task-43 已修（v1-aware + legacy 兼容 + S4 混合），见 §9。**
- `npm run check` 里的 `check:b1` 可能因 W1/W3 改代码 hash 而未 re-freeze（W1 报 B1 gate 28/29，snapshotChain）；本次未动 B1 证据。
- `docs/gates/B.md`、QA report（W4）、`b2:qa*` scripts、`?collision=b2` preview 都不在 W2。
- 未跑 `npm run build`（W3/W5 负责）；未跑 Havok/e2e。
- 单 cell 预算、stairs over-budget（D-04）只在 `qaSummary`/evidence 记录；waiver 文由 lead 在 gate 写。

## 8. 复跑

```powershell
# cwd = shuyou-taishan/openworld
node scripts/validate-collider-proxy.mjs --world public/data/world.v2.b2.json --qa --report test-results/b2-collider-validation.json
npm run b2:validate:colliders
npm run test:unit
npm run typecheck
node --experimental-strip-types --test tests/unit/colliderProxy.test.mjs tests/unit/b2CollisionAdoption.test.mjs
```

---

## 9. task-43 · validate-world v1-aware（S4/S5 切换兼容）

> 状态：**代码 + 测试 DONE**（2026-12-19）· owner: b2-v1-validator
> 范围：`scripts/validate-world.mjs`、`tests/unit/b2CollisionAdoption.test.mjs`、本文件。
> **未改**：`public/data/world.v2.json`、`world.v2.b2.json`、collision docs、build / bake、route-stations、evidence。

### 9.1 问题 → 修法

canonical 切 v1 后 full 的 66 个 collision 不再是 legacy `col.data.s`（v1 doc 无 `data.s`），旧 G2 检查会报
`G2 arc-length: full-NNN collision has no s` ×66。G2 现在**按每个 cell 的 `layers.collision.format` 分支**（不是全局开关，S4 混合 route 也能过）：

| format | 读 s 的来源 | 检查 |
|---|---|---|
| `collider-proxy-v1` | `proxies[]` 中 `semantic==='ground' && shape.type==='ramp'` 的 **`shape.rows.s`**（full 每 cell 1 条 `route-ground`） | `doc.s == cell.s`（±1e-9，legacy `sRange` 的 v1 对应物）；每个 ground ramp 的 `rows.s` 非空、单调（`<` → `collision s is not monotonic`）、位于 `cell.s ± 1.25`；`rows.s` 的 min..max == `[max(full.sMin, c.s0−overlapM), min(full.sMax, c.s1+overlapM)]`（±1e-6；`overlapM` = `layer.overlapM`，回退 `route.streaming.groundOverlapM`）；无 ground ramp → `has no ground ramp rows.s` |
| legacy（如 `corridor-ramp-strip-probe-v1`） | 原 `col.data.s`（**未改**） | `sRange == cell.s`（±1e-9）；`cs[0] >= c.s0−1.25 && cs[last] <= c.s1+1.25`；单调 |

- 不改 `contract: 'g2-arc-length-1'`，既有字段名/语义不变（`cellsChecked`、`collisionRowsChecked`、`collisionViolations` 等）。
  `validate-b1-gate` 的 `g2.arcLength` 判据 `cellsChecked===66 && collisionViolations===0` 两种格式都成立。
- **report.arcLength 新增 `collisionFormats`**：`{"collider-proxy-v1":66}` / `{"corridor-ramp-strip-probe-v1":66}`；console 的 G2 PASS 行也带 formats + s rows 数。
- `collisionRowsChecked` = full 66 cell 的 s 行数合计：legacy **11663** / v1 **11793**（guide rows 13042 不变）。
- 代码锚点：`scripts/validate-world.mjs` 16–38（CLI），142–237（G2），194–217（v1 分支）。

### 9.2 CLI（默认行为不变）

新增 `--world <path>` / `--data-dir <dir>` / `--stations <path>` / `--help`：

- 默认 world = `public/data/world.v2.json`，`dataDir = dirname(world)`，stations = `world-src/route-stations.json`（与旧一致）。
- staged/S4 预演：`--world public/data/world.v2.b2.json --stations <副本：snapshot.worldV2.contentHash=staged hash>`，**不切 canonical** 即可验。
- 临时目录里的 S4 混合 manifest 用 `--data-dir public/data` 指回 record 资产。
- G5 仍严格比对 `snapshot.worldV2.contentHash === world.contentHash`（**未放宽**）；`--stations` 只是换文件，错误文案带实际路径。
- `--report` 语义不变（相对 root 或绝对路径）。

### 9.3 tests（`tests/unit/b2CollisionAdoption.test.mjs` 11 → 16）

新增 5 条（均 `spawnSync(node scripts/validate-world.mjs ...)` + `--report` 读回）：

1. **default invocation**：无 `--world` 读 canonical；G2 PASS、`cellsChecked 66`、`collisionViolations 0`、`collisionFormats` 与 canonical full cell 的格式一致（不写死 legacy，cutover 后仍适用）。当前 canonical 因 D-02 `street.guide` 待 lead 重冻可带无关 errors → 断言**不得有 G2 error**。
2. **legacy `col.data.s`**：S4 态 `[staged street v1, staged stairs v1, baseline legacy full]` → exit 0、0 errors、formats `corridor-ramp-strip-probe-v1:66`、rows **11663**。
3. **staged all-v1**：`--world public/data/world.v2.b2.json` + staged-hash stations 副本 → exit 0、0 errors、`collider-proxy-v1:66`、rows **11793**；stdout 含 `collider-proxy-v1=66; 11793 s rows`。
4. **S4 mixed** 3 个混合 world（全 exit 0 / 0 errors）：`street-v1` = `[staged street, baseline stairs, baseline full]` → legacy 66 / 11663；`street-stairs-v1` = `[staged street, staged stairs, baseline full]` → legacy 66 / 11663；`full-v1-mixed` = `[staged street, baseline stairs, staged full]` → v1 66 / 11793。
   （D-02 重烘了 baseline street 资产后，legacy fixture 只用未变的 baseline **stairs/full**；street 用 staged v1。）
5. **v1 `rows.s` 负例**：在 temp 里改 `full-000` doc 并重绑 record sha/bytes、layer.bytes、cell.contentHash、world.contentHash、stations：`rows.s[1] < rows.s[0]` → exit 1，1 error `is not monotonic`，violations 1；`rows.s` 全体 +1000 → exit 1，2 errors（`out of cell range ±1.25`、`boundary-overlap domain`），violations 2；`proxies=[]` → exit 1，`has no ground ramp rows.s`，cellsChecked 65，violations 0。

### 9.4 实测（2026-12-19，post-D-02；staged contentHash `0ec51dc66d802414`）

| 场景 | 结果 |
|---|---|
| canonical 默认 `node scripts/validate-world.mjs` | G2 PASS（legacy 66 / 11663）；当前 **2 条 error = `route street.guide` bytes/sha mismatch**（D-02 把 `generated/street.normalized.json` 245→246 行；canonical world 仍 `bc7b79a810fce2b7`，待 lead 重冻），非本改动引入 |
| staged all-v1 `--world public/data/world.v2.b2.json --stations <staged-hash>` | exit 0 · 0 errors · 320 warnings · v1 66 · **11793** rows · violations 0 |
| S4 混合 ×3 | 全 exit 0 / 0 errors（见 9.3；legacy 11663 / v1 11793） |
| `npm run test:unit` | **216 pass / 0 fail**（b2CollisionAdoption 16/16） |
| `npm run typecheck` | exit 0 |
| `npm run world:validate` | G2 PASS；整体 exit 1 仅因上面的 street.guide（D-02 待重冻） |

staged v1 的 `report.arcLength` 关键字段：`{ contract:'g2-arc-length-1', cellsChecked:66, collisionRowsChecked:11793, collisionViolations:0, collisionFormats:{'collider-proxy-v1':66} }`。
canonical legacy 现在：`collisionFormats:{'corridor-ramp-strip-probe-v1':66}`、`collisionRowsChecked:11663`（其它字段数值不变）。

未改：`public/data/world.v2.json` sha256 `4a950e86…`（contentHash bc7b79a8…）；`public/data/world.v2.b2.json` sha256 `7cf03412…`（contentHash 0ec51dc6…）；`world-src/route-stations.json` sha256 `9f73a3e4…`。

### 9.5 需 lead 重冻的 hash / cutover 注意

- **B1 gate `evidence.snapshotChain` 现在会 FAIL**（只差 hash 链；当前 gate 另有 D-02 待重冻引起的 `world.validation` / `stations.mapping` blocker，见 B2-adoption-status §8.3；本 task 未改 evidence）。`evidence/b1-arc-reparam.json` 的 `inputs.final` 需要更新：
  - `validateWorldSha256`: `a23b17dc…` → **`e9869c9580132b99e742005061cbe4814527e6a9ad438e5d7db4329e0cca5745`**（scripts/validate-world.mjs 当前 sha256）；
  - `validationSha256`: `3a0d5e9e…` → 重生成后 `test-results/world-v2-validation.json` 的 sha256（当前 post-D-02 2-error 版为 **`75ec2de742f8252243a430ab2de31030703bcc634742c654c0eadd20bbb443b8`**；lead 重冻后请以最终报告算）；
  - `buildWorldSha256`: `a5289332…` → `23886842…`（b2-d02-fix 改的 scripts/build-world.mjs，也在 ledger）。
  - 其余 15 个 hash 仍匹配；`metaOk` / `assertionsOk` 不变。逐项 diff 可用 `.tmp/check-ledger-hashes.mjs` 复算（纯 sha256 对比）。
- **S4/S5 cutover 后 `world.contentHash` = `0ec51dc66d802414`**（contentHash 仅由 routes 算，= 当前 staged）。`route-stations.json` 的 `snapshot.worldV2.contentHash` 仍需用 `update-route-stations.mjs` 重生成，否则 G5 `route-stations snapshot contentHash mismatch` 会是首个 FAIL。staged 预演用 `--stations` 副本即可过 G5（G5 未放宽）。
- 切换后 `world:validate` 默认路径不需要改：混合/全 v1 均被 G2 支持；S5 仍按 §4 去掉 `--allow-non-v1`（package.json 不在本 task scope）。
- 本 task 跑过 `npm run world:validate` 后，`test-results/world-v2-validation.json` 已是带 D-02 2-error 的新报告（含 `collisionFormats`），不再是旧 `3a0d5e9e…` 报告。

### 9.6 复跑

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
node --experimental-strip-types --test tests/unit/b2CollisionAdoption.test.mjs
npm run test:unit
npm run typecheck
# canonical（D-02 重冻后应 0 error）
node scripts/validate-world.mjs --report test-results/world-v2-validation.json
# staged v1（不切 canonical；stations 副本 snapshot.worldV2.contentHash=staged hash）
node scripts/validate-world.mjs --world public/data/world.v2.b2.json --stations <staged.stations.json> --report <tmp.json>
```
