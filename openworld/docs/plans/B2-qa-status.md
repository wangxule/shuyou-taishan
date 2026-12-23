# B2 W4 — Collider QA harness 状态（static + Havok）

> 日期：2026-12-19 · owner：b2-w4-qa（task-44）· 状态：**harness 完成并跑完；总体 pass=false（2 个 blocker：Q-05 / Q-09）**
> 依据：[B2-adoption-plan.md](B2-adoption-plan.md) §7、[B2-collision-contract.md](B2-collision-contract.md) §9。
> 被测快照：`public/data/world.v2.b2.json` contentHash **0ec51dc66d802414**（D-02 后、80 cells / 897 proxies / 4 portals / 1,525,444 B，sha256 7cf03412…）。
> **Q05-R1 后（task-45，2026-12-19）**：当前 staged contentHash **9459335dd5ce9a7b**（1,525,988 B / sha256 e80bc907…）。§0–§7 的实测数字是 R1 前基线（0ec51…）；**当前结果见 §8**：Q-05 rail hits 6→0（仅剩 ground 762，仍 FAIL）；Q-09 仍 FAIL 9/90（bujinbuman down 已解开，up stuck 经控制实验是 ground fold 不是 rail）。
> **Q09-F1 后（task-48，2026-12-19）**：controller `keepContactTolerance` 0.08→0.12（`src/game/playerController.ts:65`）——**Q-09 9/90→13/90**，`forward_grounded_below_0.99` 2→0（77/77 forward seam），reverse 78→74；world 仍 9459…（未 rebake）。**当前结果见 §9**；Q-09 仍 FAIL（13/90）、Q-05 仍 FAIL 762。
> **Q05-G1b 后（task-47，2026-12-19；v3）**：staged contentHash **3671fb4bea54fc51**（1,539,899 B / sha256 36a11d66…）。§8–§9 的 9459… 是改前快照；**当前结果见 §10**：Q-05 fold 154→0、hits 762→484（仍 FAIL，只剩 G1a）；Q-09 13/90（bujinbuman up 解开；jin up 走到 8890.0，卡 QA reach 阈值 8890.05，见 §10.4）。
> 不宣称：B2 签收 / B 门通过 / 10.4 km 可走 / Q-05/Q-09 通过。本文所有数字来自 `test-results/b2-collider-qa.json` 的实测，不是规划复算。
> **task-49 QA closure（2026-12-19）**：staged contentHash **9ee23d194051617a**（street fold 59 源级修 + QA reach 边界修 + Q05-G1a / Q09-R1 owner-delegated waivers）→ **waiver-aware pass=true、literalPass=false**。§10 及之前为改前快照；**当前结果见 §11**。

## 0. TL;DR

| QA | 结果 | 实测摘要 |
|---|---|---|
| Q-01 JSON Schema | **PASS** | Ajv 2020-12 8.20.0，schemaValid=true，80/80 docs，0 ajvErrors |
| Q-02/Q-03 | validator 负责 | `test-results/b2-collider-validation.json`（0ec51…，ok=true，0 err/0 warn）——本报告只引用，不重做 |
| Q-04 覆盖/接缝 | **PASS** | 301,098 route + 307,111 overlap + 2,695 seam 样本，0 缺；seam max\|Δy\|=1.13e-10；端点 0 缺；interpolated 154（street 4 / stairs 20 / full 130）|
| Q-05 净空（Havok） | **FAIL** | 301,098 rays → **768 hits**，minHeadroom **0.0201 m**；其中 ground 762（switchback 自重叠）+ **rail 6**（4 个护栏 proxy 侵入 1.5 m 带，min blocking 0.3927 m）|
| Q-06 门洞（Havok） | **PASS** | 4/4；envelope blocked 0；minClearHeight = 2.8 / 3.1 / 2.8 / 2.6（=声明 H）；minUsableWidth = 3.65 / 4.10 / 3.50 / 3.95 |
| Q-07 台阶/坡度 | **PASS** | riseMax 0.18、runMin 0.32、mean Δ≤1.14e-4、steps Δ≤1、slopeMax 36.493°、rampVsVisual 0.18 m、7e 0（1685 检查 / 22 边界豁免）、7h 0 mismatch |
| Q-08 过滤/阻挡/sensor | **PASS** | 18 真值表、6 filter masks、12 ray、5 胶囊推（solid/rail/door 0.185 m 被挡；water/trigger 4.517 m 穿过）、upper-ground 1.8008 m 命中、F-07 counts 0 |
| Q-09 固定 tick 走测 | **FAIL** | **9 / 90 fixtures pass**：接缝 3/77、门洞 4/8（forward 4/4）、台阶 0/3、push 2/2。主因：reverse 下坡 grounded 低（78 处）+ 2 个 full 正向 seam 88%、stairs rail 卡死 2 段 |
| Q-10 非视觉/预算/确定性 | **PASS**（D-04 waived）| urlKeys 0、trimesh 0、date/random 0；street 0.343× / full 0.632×；stairs **1.370× over → D-04 waiver**；max cell 103,961 ≤ 250,000；determinism 80/80 sha equal（0ec51…）|

**总体 pass=false，staticPass=true，physicsPass=false；failures=[Q-05, Q-09]；warnings=3**（hongmen 中心离 guide 0.7418 m、D-04 已豁免、full seam 7234.78 window Δy 0.0545）。**Q-05 / Q-09 的 blocker 见 §5**。

## 1. 交付物

| 文件 | 说明 |
|---|---|
| `scripts/b2-collider-qa.mjs` | 纯 Node 静态 QA：Q-01（Ajv）、Q-04、Q-06 static、Q-07 a–d/g/h、Q-10；`--static-only` / `--merge`；导出 `buildStaticReport` / `mergePhysicsReport` |
| `tests/b2-collider-qa.mjs` | Playwright driver：重建 static → 打开 fixture 页 → Q-05/Q-06 measured/Q-08/Q-09/F-07 → 写 `b2-collider-physics.json` → merge 进 `b2-collider-qa.json` |
| `tests/b2-collider-fixture.html` | fixture 页（只加载 `src/qa/b2ColliderFixture.ts`；不碰 `window.__openworld`，不进 production entry） |
| `src/qa/b2ColliderFixture.ts` | NullEngine + Havok fixture：`window.__b2qa`（bootstrap / runQ05 / runQ06 / runQ08 / runF07 / runQ09Seams / runQ09Portals / runQ09Stairs / runQ09Push） |
| `src/qa/b2QaMath.ts` | QA 共用纯数学：contract §9.0 groundY、Q-04 grid、阈值常量（Node 静态脚本与浏览器 fixture 共用） |
| `test-results/b2-collider-qa.json` | 合并后的 QA 报告（schemaVersion `b2-collider-qa-1`） |
| `test-results/b2-collider-physics.json` | Playwright/Havok 原始结果（q05/q06/q08/q09/f07Dispose）|
| `evidence/b2-collider-qa.json`、`evidence/b2-collider-physics.json` | 同上副本（S10）|
| `package.json` | 新增 `b2:qa:static` / `b2:qa:physics` / `b2:qa` |
| 本文件 | W4 状态 + blocker + 方法/偏离说明 |

未改：canonical `public/data/world.v2.json`、`public/data/collision/*`、world/build 脚本、validator、runtime。

## 2. 怎么跑

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
# dev server :4180（已起）；先 static（可选，physics driver 会自行重建 static）
npm run b2:qa:static
# Havok QA（Playwright → fixture 页）
npm run b2:qa:physics
# = npm run b2:qa
```

- `node scripts/b2-collider-qa.mjs --world public/data/world.v2.b2.json --static-only --report test-results/b2-collider-qa.json`
- `node tests/b2-collider-qa.mjs --world public/data/world.v2.b2.json --report test-results/b2-collider-qa.json`
- `node scripts/b2-collider-qa.mjs --merge [--physics test-results/b2-collider-physics.json]`（独立 merge）
- 退出码：static-only → staticPass ? 0 : 1；完整 merge 后 → report.pass ? 0 : 1（当前 **1**）。
- Playwright 路径复用 `PLAYWRIGHT_MODULE` / `PLAYWRIGHT_CHROMIUM` / `OPENWORLD_URL`（默认值同 tests/smoke.mjs）。
- 本次跑：约 5 s（static 0.6 s + browser 4 s）；未改 dev server / production bundle。

## 3. 静态 QA（Q-01 / Q-04 / Q-06 static / Q-07 / Q-10）

### Q-01 Ajv（复核）
engine ajv 8.20.0，schema `world-src/schema/collider-proxy-v1.schema.json`（sha16 eca9b0f52c02937c），schemaValid=true，documentsValidated=80，documentsFailed=0，ajvErrors=0。

### Q-04 覆盖与接缝（独立复算，不使用 bake 的 self-check 结果）
阈值：0.25 m × 7 λ ∈ {−0.75,−0.5,−0.25,0,0.25,0.5,0.75}；seam ±0.5/±0.25/0；端点 sMin/sMax。

| route | route 覆盖 | overlap 自覆盖 | seam samples / undefined / maxΔy | endpoints | pass |
|---|---|---|---|---|---:|
| street | 0/6,860 缺 | 0/7,028 | 70 / 0 / 0 | 0 | PASS |
| stairs | 0/17,885 缺 | 0/18,662 | 350 / 0 / 0 | 0 | PASS |
| full | 0/276,353 缺 | 0/281,421 | 2,275 / 0 / 1.1255e-10 | 0 | PASS |

- 合计 route 301,098 / overlap 307,111 / seam 2,695 样本；multi-ramp disagreement 0。
- 边界插值站：**154** = street 4 + stairs 20 + full 130（来自 `evidence/b2-adoption-build.json`，逐条核对确在该 cell ramp 的 sLo/sHi 端点，verified=154；与 W1 报告一致）。
- 边界站（stair ramp 首/末站）22；`interpolatedStations` 与 `boundaryStations` 分开记（不要混）。
- 复算与 W1 bake self-check 一致：street 0 缺（D-02 已修 street 尾 0.9 m）；stairs/full 0 缺；seam max 1.1255e-10 同一值。

### Q-06 静态（阈值 / 审计 / 归属 / 跨 cell 同值 / 软检查）
- 4 portals；W≥1.5、H≥2.0 全过；与 `world-src/route-audit/portals-street.json` **4/4 逐字段一致**（|Δ|≤0.01；s / clearanceS / widthM / heightM）。
- 归属（contract 公式，**按 portal 自己的 route 内**）：street-b 2（yitianmen-fang、kongzi-denglinchu-fang）、street-c 2（tianjie-fang、hongmen-arch）；每 portal 在各 cell 恰好 1 次、无 extra/duplicate。cross-cell 深相等检查 ran 4（这 4 个 portal 各只出现在 1 个 cell，故无跨 cell 值可 diff；无 mismatch）。
  - 注：full-009 的 numeric s 也覆盖 street 的 sRange，但 full 是另一条 route（自己的 s 坐标域）→ 不应期望着 street portal；已在 `ownership.scope` 记明。
- 软检查（WARN）：`hongmen-arch` center xz 距 guide 0.7418 m > 0.25（D-15 已知）；其余 3 个 0 警告。
- `q06.staticPass=true`；最终 `q06.pass` 还要 merge measured（见 §4）。

### Q-07 台阶 / 坡度 / ramp-vs-visual
阈值取自 contract §9.5（未改）：rise ≤0.20（硬 0.26）、run ≥0.30、mean |Δ|≤0.01、steps |Δ|≤1、stair step |Δy|≤0.30、slope ≤50°、ramp-vs-visual ≤0.20、station→profile |Δs|,|Δy|≤0.01。

| section | riserRows / steps | mean rise vs 声明（Δ）| riseMax | runMin |
|---|---:|---|---:|---:|
| man-shibapan | 394 / 393（Δ1）| 0.174594 vs 0.174707（1.13e-4）| 0.18 | 0.55 |
| bujinbuman-shibapan | 768 / 767（Δ1）| 0.129831 vs 0.129791（3.93e-5）| 0.16 | 0.34 |
| jin-shibapan | 473 / 473（Δ0）| 0.155412 vs 0.155412（0）| 0.16 | 0.32 |

- Q-07e（仅 `kind==='stair-ramp'`；边界站豁免）：pairsChecked **1,685**，boundaryPairsExempted **22**，violations **0**；字面全对（含边界）pairs 1,707 → 0 违规（`literalViolations=0`）。
- Q-07f（所有 ground ramp）：pairs **13,685**，maxSlope **36.493°** @ full-029 s=5596.89（ds 0.4495, dy 0.3325）；stairs max 26.565°；street max 8.102°；violations 0。
- structural riser rows（ds<0.05 && |dy|>0.05）：0；full Δs<0.05 的边界站对仍在（非 riser；D-05 WARN 范畴，无 riser 行）。
- Q-07g ramp-vs-visual：distinct s 1,634；undefined 0；**maxAbsDelta 0.18 m**（at s=8252.06: treadTop 1174.63, rampY 1174.45）；violations 0。方法：treadTopY = max(y) at distinct s；rampY = stair-ramp rows.y 线性插值（centreline，**未加 crown dys**；加 dys 会把差值减小 0.018，文档已注明）。
- Q-07h：interior stations 1,696 → matched 1,696，mismatch 0；边界站 22 豁免。
- **pass=true**。

### Q-10 非视觉网格 / 预算 / 确定性
- url/glb/gltf 键：0；trimesh：0 proxies / 0 triangles；doc 内日期/随机 token：0。
- 字节（实际文件，与 layer/record bytes、sha16 全部一致）：street 213,050（0.3427×，预算 621,639）；stairs **319,126（1.3703×，预算 232,891 → OVER）**；full 993,268（0.6320×，预算 1,571,617）；合计 1,525,444；单 cell max 103,961 ≤ 250,000。
- **D-04**：`docs/gates/B.md` + `docs/gates/B2-owner-decisions.md` 有 owner waiver（accepted，优化 deferred）；QA 记 `budgets.status='over-budget-waived'`、`withinBudget=false`、`waiver.recordedIn`，并出 WARN —— **不是 budget PASS，不隐藏超预算**。若 waiver 被撤，`collectStaticFailures` 会重新报 Q-10 failure。
- 确定性：`evidence/b2-w1-determinism.json`（D-02 后重跑：contentHashRun1=Run2=0ec51…，docsCompared 80，docsEqualRun1VsRun2=true，stagedByteEqualRun1VsRun2=true）；当前 80 docs 的 sha16+bytes 与 `evidence/b2-adoption-build.json` 逐一相等（0 mismatch）；world.contentHash 一致。**本次 QA 未重跑 bake**（会重写 stage 产物）——报告 method 里写明是 evidence 绑定，不是新两次 bake。
- `q10.pass=true`（含 D-04 waived）。**warnings**：D-04 over-budget waived。

### provenance（QA 自算）
901 条 sourceRef（897 proxies + 4 portals）：**designed 901 / measured 0 / estimated 0 / unknown 0**。source 计数：street-colliders 460、street-layout 4、corridor-profile 77、stairs-guardrail-design 360。来源解析/decisionIds 可解析性由 validator Q-03 报告负责（本块只计数，`unresolved=[]`）。
validator 交叉引用：`test-results/b2-collider-validation.json` 存在、ok=true、worldContentHash=0ec51…（与当前一致）、q07e 1685/22/0、q07f 13685/36.493°/0。

## 4. Havok QA（Q-05 / Q-06 measured / Q-08 / Q-09 / F-07）

方法：NullEngine + 随包 Havok wasm（`HavokPhysics()`），`scene.useRightHandedSystem=true`；通过 `src/world/physicsWorld.ts` 的 `instantiateCollisionDocument` 实例化（与 runtime 同一套 shape 展开）；不加载 visual GLB；不依赖 guide 造碰撞（导航/走测的 steering 仅用 collision ramp 中心线）。每个 op 新建 scene，完事 dispose 并核对 counts。

### Q-05 净空扫描 — FAIL
301,098 样本（= Q-04 route grid，7 列 ×0.25 m），ray `from=(P.x, y0+0.02, P.z) → to=(P.x, y0+2.0, P.z)`，`membership=CONTACT.probe (0x800)`，`collideWith=RAY_MASK (0x000F)`，`shouldHitTriggers=false`；clearance = hitDistance+0.02，无命中按 2.0 封顶。

| route | samples | hits | minHeadroomM | bySemantic | groundHitClasses（hit.triangleIndex 行跨度）|
|---|---:|---:|---:|---|---|
| street | 6,860 | 109 | 0.0202 | ground 109 | sameStation 6, localFold 103 |
| stairs | 17,885 | 337 | 0.0201 | ground 331, **rail 6** | sameStation 3, localFold 328 |
| full | 276,353 | 322 | 0.0201 | ground 322 | localFold 322 |
| **合计** | **301,098** | **768** | **0.0201** | ground 762, rail 6 | sameStation 9, localFold 753, farGround 0, unknown 0 |

- **Blocking（非 ground）共 6 样本 / 4 个 rail proxy（全部 stairs，clearance 0.3927–1.4345 m）**：
  - `stairs-10:box:guardrail-L-01` @ s=8860.5, λ=−0.25/−0.5 → clearance **0.3927 / 0.3946**
  - `stairs-05:box:guardrail-L-11` @ s=8594.75, λ=0.25 → **0.5155**
  - `stairs-05:box:guardrail-R-10` @ s=8590.25, λ=0.75 → **0.9218**
  - `stairs-01:box:guardrail-L-12` @ s=8354, λ=−0.5/−0.75 → **1.4326 / 1.4345**
- 其余 **762 hits 全在 ground ramp**：用 `hit.triangleIndex` 还原命中三角形所在 row 的 s：753 个是 nearby fold（命中三角形 row 距样本 s 的 |Δs|<20 m，多在 5 m 内），9 个是 same-station（同一站 quad 内 groundY 参数式 vs 三角面差），**farGround=0**（没有 ≥20 m 的“真上层 ground”）。这是 switchback 处 ramp ribbon 自重叠（street 1798–1808 C05 尖角；stairs 8354–8356 / 8588–8595 / 8858–8886；full 的若干 candidate 折返）——按 contract 字面「含上层 ground」「命中任一 ground」它们都算 hit。
- “去掉 ground 后”的 diagnostic：仍有 **6 rail hits → 仍 FAIL**（不是 waiver）。minBlockingHeadroomM=0.3927。
- 净空最差 top：0.0201 @ stairs-01 s=8343.75 λ=−0.25（ground，row 差 0.03）；0.0201 @ full-040 s=7755.75；0.0202 @ street-b s=1799.85 等。
- **前置 B1**：`world-src/route-audit/low-clearance-blocks.json` 仍是旧快照（18 blocks）；B1 gate 声称 after-bypass 视觉 topmost=0。QA 不拿它当净空证据，只用 Havok 实测。B1 视觉/几何层结论由 B1 owner 定。
- counts：每 route bodies==shapes==proxies（460/371/66）；dispose 后 bodies/shapes/meshes/transformNodes 全 0。

### Q-06 门洞实测 — PASS

| portal | sRange | declared W / H | envelope samples / blocked / undefined | minClearHeightM | minUsableWidthM | pass |
|---|---|---:|---:|---:|---:|---|
| yitianmen-fang | [1825.075, 1828.925] | 2.65 / 2.8 | 2,200 / 0 / 0 | 2.8 | 3.65 | PASS |
| kongzi-denglinchu-fang | [1841.85, 1846.15] | 3.1 / 3.1 | 2,772 / 0 / 0 | 3.1 | 4.10 | PASS |
| tianjie-fang | [1859.15, 1862.85] | 2.5 / 2.8 | 1,938 / 0 / 0 | 2.8 | 3.50 | PASS |
| hongmen-arch | [1892.5, 1897.5] | 2.95 / 2.6 | 3,111 / 0 / 0 | 2.6 | 3.95 | PASS |

- envelope: s 步 ≤0.1（两端含），λ ∈ ±(W/2−0.02) 步 ≤0.05；命中 0，ground 未定义 0（D-02 后 hongmen 尾部有 ground）。
- 实测净高 = 声明 H（全段无 hit）；实测净宽 = W+1.0（扫描范围全可用）。阈值 H−0.02 / W−0.05 均过。
- 4/4 combine static+measured pass（ownership/audit 也 pass）。

### Q-08 过滤 / 阻挡 / sensor — PASS
合成 doc：1 ramp（lats [−7,−5,−2.5,0,2.5,5,7]）+ solid + rail + door（带 portal）+ water + trigger；6 proxies。全部断言 pass：
- **truth table** 18 行（player×ground/solid/rail/door 真；player×water/trigger 假；camera×water 假；probe×ground 真；sensor×water/trigger 真、×solid/ground 假；static-static 假；water×trigger 假）via `contactsMatch`。
- **filter**：6/6 shape `filterMembershipMask===proxy.layer`、`filterCollideMask===proxy.mask`；water/trigger `isTrigger===true`，其余 false。
- **ray** 12 项：probe 命中 ground/solid/rail/door；**不**命中 water/trigger（含 shouldHitTriggers=true，RAY_MASK 无 sensor bits）；sensor query（membership player, collideWith SENSOR_MASK, shouldHitTriggers=true）命中 water/trigger 不命中 solid/ground；shouldHitTriggers=false 时 sensor 也看不到。water/trigger 的 probe miss 用水平射线（向下会先命中 ground）。
- **胶囊 push**（真实 PlayerController，60 Hz × 120 tick，起点在障碍面外 0.55 m）：
  - solid / rail / door：位移 **0.185 m**，被挡，grounded 120/120。
  - water / trigger：位移 **4.517 m**，穿过，grounded 120/120。
  - **F-06 isTrigger 实测证据**：water/trigger 不挡胶囊；CC 的 filter 不参与内部 query（报告注记），靠 isTrigger。
- **upper ground 也挡净空**：独立 2-ramp 场景，ray 从 y=0.02 上射 2.0 命中 y=1.8 的上层 ground（clearance 1.8008 < 1.98，semantic ground）；1.7 m 短射线不命中。
- **player consumer filter**：`applyConsumerFilter(player.controller.shape,'player')` 后 membership=0x100、collide=0x000F。
- body count 6、dispose 后 0/0/0/0。

### Q-09 固定 tick 走测 — FAIL（9/90 fixtures）
真实 `PlayerController`（r=0.32,h=1.72，60 Hz，2.3 m/s）；collision docs only；只从 collision ramp 中心线取 steering 点（lookahead 1.5 m），不加载 visual，不用 guide 造碰撞。每个 fixture 前有 12 tick 静默 settle。grounded = `snapshot.grounded`（= checkSupport() != UNSUPPORTED）。

| 家族 | 数 | pass | forward/up | reverse/down | 说明 |
|---|---:|---:|---:|---:|---|
| seam street | 2 | 0 | 2/2 | 0/2 | forward grounded 1.0；reverse grounded 0.564（min 0.544）|
| seam stairs | 10 | 0 | 10/10 | 0/10 | forward grounded 1.0；reverse grounded 0.227（0.198–0.252）；max cross Δy 0.0409 |
| seam full | 65 | 3 | 63/65 | 3/65 | forward grounded 0.9967（min 0.8824）；reverse 0.4283（0.175–1）；max cross Δy 0.049 |
| portal（4×2）| 8 | 4 | 4/4 | 0/4 | forward 全过；reverse grounded 0.27–0.51|
| stairs sections（3）| 3 | 0 | up 1/3 | down 0/3 | man up 过；bujinbuman up/down、jin up stuck；见下 |
| push（rail / solid）| 2 | 2 | — | — | rail lateral disp 0.172 <0.5、end|λ| 2.037 ≤ 2.415 inner；solid disp 0.185 |
| **合计** | **90** | **9** | | | |

**失败原因直方图**（fixture 次）：`reverse_grounded_below_0.99` 78、`forward_grounded_below_0.99` 2、`down_grounded_below_0.95` 3、`up_not_reached` 2、`up_stuck` 2、`up_grounded_below_0.95` 1、`down_not_reached` 1、`down_stuck` 1。

主要事实：
1. **反向走回 grounded 系统性偏低**：street 0.564、stairs 0.227、full 0.428、portal 0.27–0.51。这是既有 PlayerController 在**下坡**时 `checkSupport` 频繁返回 UNSUPPORTED 的行为（B1 roundtrip 证据 `evidence/b-full-route-walk-extras.json` 也显示 366,431 grounded / 156,343 ungrounded ≈70%）。不是 B2 碰撞几何新问题，但 contract §9.7 的 grounded≥99% 就文字而言 FAIL。→ **需 owner 裁决**：waiver/改判据（如只对 forward/上坡），或改 controller（out of B2 scope）。
2. **2 个 full 正向 seam grounded 88%**：`full-031→full-032` s=6117.79（90/102，0.8824）、`full-032→full-033` s=6304.03（91/103，0.8835）；两处 y 起伏 ≤0.01 m、maxΔy 0.0027，均在 boundary 插值小站（ds 0.19–0.21）附近。这两处 reverse 反而 0.9815/0.9818。待查（可能是 checkSupport 与短 station 的接触闪断）。
3. **stairs rail 挡路（与 Q-05 的 6 rail hits 一致）**：
   - bujinbuman up 在 **s=8589, λ=1.17** stuck（4,061 ticks，grounded 0.9409，未到终点）；down 在 **s=8595.25** stuck（未到）。
   - jin up 在 **s=8860.25, λ=−0.04** stuck（4,337 ticks，grounded 0.9537，未到）。
   - man up 过（6,295 ticks，grounded 0.9936，maxNegativeΔy 0.0027，reached 8471.25）；man down reached 但 grounded 0.1758。
4. **portal**：4/4 forward 全过（含 hongmen 到 1897.35）。hongmen sRange 到头 = sMax，无法「sRange 外 2 m」→ target clamp 到 sMax−0.15（`targetClamped=true`，2 条 fixture 各 1 方向）；它 forward 104 ticks 到 1897.35 后停（不再 300 tick 卡死）。反向 4 个全部因 grounded 低 fail。
5. **full seam 7234.78**：crossing tick |Δy|=0.049 ≤0.05 过；但 seam ±0.5 m 窗口内最大 |Δy|=0.0545 > 0.05 → **WARN**（若按窗口严格读，算 1 个失败）。
6. **push**：stairs rail push（`stairs-00:box:guardrail-L-00`，s=8255.25，railLat −2.485）从 λ=−1.865 侧推：lateral displacement **0.172 m**，end λ=−2.037 ≤ rail inner face 2.415 → PASS（total disp 0.796 含沿向滑动；contract 说的是侧向位移）。street solid push：**synthetic scene**（见 §6 偏离）— 用真实 street solid `street-a:box:stall-R-02` 的 halfExtents，face-on 放置；disp 0.185 m、grounded → PASS。
7. 所有 77 seam × 2 腿：stuck 0 / fall 0 / notReached 0（除 stairs section 的上述 2 个 up + 1 个 down）；cross-seam Δy max 0.049 ≤0.05（stairs 0.0409）。
8. fall 判据：y < groundY − 0.75 m；stuck 判据：5 s（300 tick）内 |Δs| ≤0.2 m。

### F-07 dispose 计数 — PASS
- 单 cell `street-b`：228 proxies → afterInstantiate bodies 228 / shapes 228 / meshes 1 / transformNodes 228 → dispose 后 0/0/0/0。
- route street 3 cells：460 proxies → bodies 460 / shapes 460 / meshes 3 → dispose 后 0/0/0/0。
- 每个 Q-05 route 同样核对：bodies==shapes==proxies；dispose 后清零。

## 5. Blockers（不绿，按优先级）

| ID | 类别 | 事实（实测）| 影响 | 需要谁 / 建议 |
|---|---|---|---|---|
| **Q05-R1** | Q-05 / Q-09 | 4 个 stairs rail proxy 侵入 1.5 m walk band：clearance 0.393–1.435 m；导致 bujinbuman up (8589)、jin up (8860.25)、bujinbuman down (8595.25) 走测 stuck | Q-05 FAIL、Q-09 stairs FAIL | 需要 owner：护栏是 candidate 设计（`b2-stairs-guardrail-candidate`）——修 rail 位置（用 chord 法线/裁剪，或不在急弯放 rail）/ 重新 bake / 或 owner waiver；**不能改阈值**。与 W1 的 rail 公式（起点切线法线 ±2.48）在急弯处失效有关。 |
| **Q05-G1** | Q-05 | 762 ground hits（localFold 753 + sameStation 9；farGround 0）来自 switchback 处 ramp ribbon 自重叠（street 1798–1808、stairs 多段、full 折返） | 按 contract 字面「命中任一 ground（含上层 ground）」即 FAIL；minHeadroom 0.0201 | 需 owner 裁决：源级修（平滑 ramp/转角）、或在 contract 层面定义「同 ramp 的 nearby fold 不算 overhead」的判据并留 waiver。**不可静默过滤**。 |
| **Q09-R1** | Q-09 | reverse 下坡 grounded 低：78 个 fixture（street 0.564 / stairs 0.227 / full 0.428 / portal 0.27–0.51）不达 99% | 若按 contract 字面 → Q-09 FAIL | owner 裁决：这是既有 PlayerController（B1 roundtrip 也 ~70%）行为 → waiver / 判据只对 forward/上坡 / 或 controller 修复（B2 外）。 |
| **Q09-F1** | Q-09 | 2 个 full 正向 seam grounded 88%：full-031→032 (6117.79)、full-032→033 (6304.03) | 2 fixtures fail | 待查（boundary 短站 ds 0.19–0.21 附近 checkSupport 闪断）；不是 stuck/fall。 |
| **Q09-S1** | Q-09 | stairs down grounded 0.146–0.233；bujinbuman up grounded 0.9409；jin up 0.9537（后两者亦 stuck） | 3 sections 全 fail | 同 Q09-R1（down 下坡）+ Q05-R1（rail 卡死）。 |
| W1 | Q-09 | full seam 7234.78 seam-window max Δy 0.0545 > 0.05（crossing tick 0.049 通过）| WARN（未算 fail）| 若 owner 按窗口严格读，则算 1 个失败；先记录。 |
| W2 | Q-06 | hongmen-arch center xz 0.7418 m from guide（D-15 已知）| WARN | 不改源；保留。 |
| W3 | Q-10 | stairs 319,126 B > 232,891 B（1.3703×）| D-04 waived（B.md + B2-owner-decisions.md）| 不是 budget PASS；不隐藏。 |
| — | Q-09 | hongmen portal 目标 clamp 到 sMax−0.15（sRange 到 sMax，没有「sRange 外 2 m」）| 报告注记 | 已按此实测（forward 通过）。 |

**当前不宣称**：B2 不通过，S1–S10 不成立（S4/Q-04 静态过；S5/Q-05 红；S8/Q-09 红）。B6 全线 0→sMax→0 走测仍归 B6，本 harness 不替代。

> **Q05-R1 已由 task-45 修复（§8）**：rail hits 6→0；bujinbuman down 的 8595.25 stuck 已解。但 Q-09 stairs up 仍 stuck 在 8589 / 8860.5 —— 控制实验（删掉全部 360 rails 后仍同点 stuck）证明那是 ramp 自折叠 ground（Q05-G1）而非 rail。Q-05 数字变为 762 ground only（仍 FAIL）。其余 blocker 行未变。

## 6. 方法偏离 / 解释（务必读）

1. **Q-05 分类是诊断，不是 pass 条件**：`pass = hits===0`（contract 字面）。`groundHitClasses` 仅用 `hit.triangleIndex` 还原命中三角形所在 row 的 s 做归因；`farGround=0` 说明没有 20 m 外的上层 ground 命中。分类不删 hit、不改阈值。
2. **groundY 的 second implementation**：QA 按 contract §9.0 独立实现 `src/qa/b2QaMath.ts`（`groundYAt` / `rampCenterlineY` / `gridS`），没有调用 bake 的 `rampGroundY`/`computeQ04Audit`；Q-04 计数与 W1 audit 完全一致（301,098 / …）。groundY 的 x,z 在急弯处与三角面会有 ~mm–cm 级差：这就是 sameStation/localFold ground hits 的来源之一。
3. **Q-09 grounded 定义** = `PlayerController.snapshot.grounded`（= `checkSupport() != UNSUPPORTED`，与 app `simulate()` 的 groundedTicks 一致）。每 fixture settle 12 个 idle tick 后才开始计数。stuck = 300 tick 无 >0.2 m 进展；fall = y < local groundY − 0.75；upward 单调阈值 = 单 tick 下降 ≤0.05。
4. **Q-09 forward 与 reverse 都按 contract 阈值判** → 很多 fixture 因 reverse grounded 失败；报告同时给了 `forwardPassCount` / `reversePassCount` / forward/reverse grounded 聚合，方便 owner 判断是否 waive。
5. **seam 的 |Δy| 判据**：`crossSeamDeltaY`（跨缝那一对 tick）为 contract 判据；`seamWindowMaxDeltaY`（`|s−sb|≤0.5` 的所有相邻 tick）只作为 WARN 监视。
6. **street solid push 是 synthetic scene**：staged street 的 ground ramp lats 是 ±2.7，而最近的 solid 面到中心线 `|λ|≈3.17`（step）→ 从 ramp 上够不到 street solid；因此用 `street-a:box:stall-R-02` 的真实 halfExtents 在一条 flat ramp 上 face-on 复现（`syntheticScene:true`，note 里写明）。stairs rail push 是真实 docs 的 `stairs-00:box:guardrail-L-00`。
7. **Q-06 归属**：contract 公式在 portal 自己的 route 内应用（street）。full-009 的 s 数值碰巧覆盖 street portal 的 sRange，但它是另一 route——不期望。已在 `ownership.scope` 注明。
8. **Q-07g**：rampY 用 stair-ramp **rows.y** 线性插值（centreline，不加 crown dys）；treadTopY = 同 s 的 max(y)。
9. **确定性** 是引用 `evidence/b2-w1-determinism.json`（W1 重跑后 0ec51…）+ 当前 doc sha16/bytes 与 bake evidence 逐一对比；**未在 W4 内重跑 bake**（会重写 staged 产物）。`world.v2.b2.json` / docs 由 b2-d02-fix 于 21:05 重建。
10. **Q-10 D-04**：有 waiver 时 `q10.pass=true`，但 `budgets.status='over-budget-waived'`、`withinBudget=false`、出 WARN；不写 budget PASS。D-04 来自 `docs/gates/B.md` + `docs/gates/B2-owner-decisions.md` 的 D-04 waiver 行。
11. 本 harness 依赖 W2 validator 报告做 `validator` 引用块（Q-02/Q-03 不重做）；如果 validator report 与 world contentHash 不匹配，会 WARN 但不用于 pass。

## 7. 复跑 / 证据

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
node scripts/validate-collider-proxy.mjs --world public/data/world.v2.b2.json --qa --report test-results/b2-collider-validation.json
npm run b2:qa:static
npm run b2:qa:physics
Copy-Item test-results/b2-collider-qa.json evidence/b2-collider-qa.json -Force
Copy-Item test-results/b2-collider-physics.json evidence/b2-collider-physics.json -Force
```

- 报告：`test-results/b2-collider-qa.json`（含 static + physics 合并；`schemaVersion='b2-collider-qa-1'`；`pass=false`；`failures=[Q-05, Q-09]`；`warnings=3`）。
- 物理原始：`test-results/b2-collider-physics.json`（q05/q06/q08/q09/f07Dispose）。
- 相关：`test-results/b2-collider-validation.json`（W2 validator，0ec51…）、`evidence/b2-adoption-build.json`、`evidence/b2-w1-determinism.json`。
- 复跑时间：约 5 s（本机，dev server :4180）。

## 8. Q05-R1 修复后状态（task-45，2026-12-19）

> 本节是**当前状态**（`test-results/b2-collider-qa.json`，contentHash **9459335dd5ce9a7b**）。§0–§7 的 W4 数字 = R1 前基线（0ec51…），保留作对照。
> 当前 staged：`world.v2.b2.json` sha256 e80bc907…，391,265 B；80 cells / 897 proxies / 4 portals / collision 1,525,988 B。canonical `world.v2.json` 未动（sha256 4a950e86…；没有切 canonical）。

### 8.1 Q05-R1 做了什么（rail band clip）

- `scripts/collision-proxy-bake.mjs`：每个 legacy 候选 guardrail box 的 **candidate geometry 不变**（id、s/k、center、yaw、halfExtents、formula 常量都不变）。新增 Q-05 walk-band 检查：用 contract §9.3 的 Q-05 采样网格（0.25 m × λ∈{−0.75…0.75}，17,885 样本）在 stairs ramp 上算 groundY，检查每个候选 box 是否会被 Q-05 竖直净空射线（y0+0.02→y0+2.0，probe/RAY_MASK）命中；命中则 **沿 box 的 local z 裁剪**到最长的不命中子区间（0.05 m 余量，最小 span 0.25 m）；无可用子区间才丢弃（本次 0 个）。没有 lateral 位移。
- `world-src/collision-design/stairs-guardrail.json` 新增 `bandClip`（criterion / clearanceM 0.05 / minSpanM 0.25 / 结果 / 10 条记录）；`world-src/decisions/b2-collision.json` 的 `b2-stairs-guardrail-candidate` 记录 Q05-R1。
- **360 → 360 rails（180 pairs 不变；每 cell 34×10 + stairs-10 20 不变）**。10 个 box 被 trim，记录在 `railClip.records`：
  - stairs-01: `guardrail-L-12`
  - stairs-05: `guardrail-L-10`, `guardrail-L-11`, `guardrail-R-10`, `guardrail-R-11`
  - stairs-10: `guardrail-L-01`, `guardrail-L-08`, `guardrail-R-01`, `guardrail-R-03`, `guardrail-R-04`
  - 其余 350 个 rail 的 `shape` 与 R1 前逐 JSON 相等；11 个 stairs doc 的 sha 都变，因为 doc `notes` 里 rail 行改了文案。
- 没有改阈值、没有动 ramp/ground geometry、没有动 street/full、没有改 canonical、没动 B1；没有过滤 ground hits。
- 裁剪后 bake 内对 17,885 样本断言无 rail 命中（`guardrailHitsWalkBand`），单测用独立复算再验一次（`bandHits === 0`）。

### 8.2 Q-05 结果：rail 6 → 0，剩 ground 762（仍 FAIL）

| | 前 (0ec51…) | 后 (94593…) |
|---|---:|---:|
| samples | 301,098 | 301,098 |
| hits | 768 | **762** |
| bySemantic | ground 762, rail 6 | **ground 762, rail 0** |
| groundHitClasses | sameStation 9, localFold 753, farGround 0 | 同（未变） |
| minHeadroomM | 0.0201 | 0.0201 |
| minBlockingHeadroomM | 0.3927 | **2.0（无 blocking hit）** |
| nonGroundHits | 6 | **0** |
| Q-05 pass | false | false（literal：hits≠0，仅剩 Q05-G1 ground） |

- 4 个曾命中的 proxy（6 样本）都不再命中：`stairs-10:box:guardrail-L-01` @8860.5 λ−0.25/−0.5、`stairs-05:box:guardrail-L-11` @8594.75 λ0.25、`stairs-05:box:guardrail-R-10` @8590.25 λ0.75、`stairs-01:box:guardrail-L-12` @8354 λ−0.5/−0.75。
- **Q05-G1 未解决**：762 ground hits 仍是 ramp ribbon 自折叠（localFold 753 + sameStation 9，farGround 0）；不在本 task 范围（见 §5）。所以 **Q-05 仍 FAIL**；准确说法是「Q-05 rail hits 6→0，只剩 ground 762」。

### 8.3 Q-09 结果：仍 9/90；bujinbuman down 解开，但 up 仍 stuck（是 ground fold，不是 rail）

- 总体：**9/90 fixtures pass**（与 R1 前相同）；failures 仍 Q-05、Q-09；reasons = `reverse_grounded_below_0.99` 78、`forward_grounded_below_0.99` 2、`down_grounded_below_0.95` 3、`up_not_reached` 2、`up_stuck` 2、`up_grounded_below_0.95` 1（R1 前还有的 `down_not_reached` 1、`down_stuck` 1 已清零）。
- stairs 3 sections（after）：man up reached (6295 ticks, grounded .9936) / down reached (.1758)；**bujinbuman up 仍 stuck@8589**（4061 ticks, .9409）；**bujinbuman down 现在 reached 8471.25**（6718 ticks, .1618；R1 前 stuck@8595.25）；**jin up 仍 stuck@8860.5**（4350 ticks, .9857；R1 前 4337 ticks, .9537）；jin down reached (.1477)。
- **控制实验（Node + Havok，同 PlayerController/60 Hz/同 steering）**：把 360 个 rail proxy 全删掉后再走 bujinbuman up —— **仍在同一点 stuck**（s=8589, λ=1.17, feet (−2208.503, 1287.407, −6533.521)，与有 rail 时完全相同）→ 剩余 up-stuck **不是 rail**。同一控制：jin up 去 rail 后仍 stuck@8860.75（s=8860.5 附近也有 Q05 ground hit，λ0.5 clearance 0.379 / hitY 1402.31）。
- 成因是 Q-05 已记录的 ground fold：8588.75–8592 的 Q-05 ground hit（hitY 1288.88–1289.09）在 s=8588.75 λ=0.25 距地面仅 ~1.68 m；capsule top = 1287.41+1.72 = **1289.13** → 撞到上方 ground fold。属 Q05-G1 的 switchback ramp 自重叠；修它要改 ground ramp（本 task 不做，属 Q05-G1 owner 裁决）。
- Q-09 push 仍 PASS：stairsRail=true、streetSolid=true（`stairs-00:box:guardrail-L-00` 未裁剪）。
- 因此 **Q-09 仍 FAIL 9/90**，不能宣称修好。

### 8.4 其余 QA（保持不变）

- Q-01 PASS（80/80，ajv 8.20.0）；Q-04 PASS（301,098 route / 307,111 overlap / 2,695 seam；max|Δy|=1.13e-10；interpolated 154）；Q-06 PASS（4/4）；Q-07 PASS（riseMax .18、runMin .32、slopeMax 36.493°、7e 1685/22/0、7h 0）；Q-08 PASS；Q-10 PASS（D-04 waived；stairs 319,670 B = 1.3726× budget，total 1,525,988 B，max cell 103,961）。
- validator `--qa`：PASS，80 valid，897 proxies，4 portals，1,525,988 B，0 error / 0 warning；Q-07e 1685/22/0；`test-results/b2-collider-validation.json` 与当前 hash 匹配。
- determinism：两次 stage bake → 80/80 doc sha 相等；contentHash 9459335dd5ce9a7b；staged sha e80bc907…；canonical 4a950e86… 不变。`evidence/b2-w1-determinism.json` 已重绑（source → `evidence/b2-q05-r1-determinism.json`）。
- 单测：`npm run test:unit` **216/216 pass**（`tests/unit/b2CollisionAdoption.test.mjs` 两处按新事实更新：oracle 改为 legacy candidate → band clip 并断言 10 trimmed / 0 band hits；bytes 319,670 / 1,525,988）；`npm run typecheck` pass。
- provenance：901 designed（street 460 / street-layout 4 / corridor-profile 77 / stairs-guardrail-design 360）不变。

### 8.5 证据 / 复跑

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
$env:B2_COLLISION_ROUTES='all'; $env:B2_COLLISION_STAGE='1'; node scripts/build-world.mjs   # 两次 → 9459335dd5ce9a7b
node scripts/validate-collider-proxy.mjs --world public/data/world.v2.b2.json --qa --report test-results/b2-collider-validation.json
npm run b2:qa:static
npm run b2:qa:physics
```

- 新增证据：`evidence/b2-q05-r1-fix.json`（before/after/control）、`evidence/b2-q05-r1-determinism.json`、`evidence/b2-q05-r1-validation.json`。
- 刷新：`test-results/b2-collider-qa.json`、`test-results/b2-collider-physics.json`、`test-results/b2-collider-validation.json`、`evidence/b2-collider-qa.json`、`evidence/b2-collider-physics.json`、`evidence/b2-adoption-build.json`、`evidence/b2-w1-determinism.json`。
- 已改：`scripts/collision-proxy-bake.mjs`、`world-src/collision-design/stairs-guardrail.json`、`world-src/decisions/b2-collision.json`、`public/data/collision/stairs-*.collider-proxy.json`、`public/data/world.v2.b2.json`、`tests/unit/b2CollisionAdoption.test.mjs`、本文档。
- 未动：`public/data/world.v2.json`（canonical）、B1 相关数据/gate、street/full 的 collision docs。

## 9. Q09-F1 修复后状态（task-48，2026-12-19）— keepContactTolerance 0.08→0.12

> 本节针对 **world 9459335dd5ce9a7b**（与 §8 同一快照，未 rebake）。**§8 的 9/90 是改前基线；本节 13/90 是改后实测**。
> 结果：**Q-09 9/90 → 13/90**；`forward_grounded_below_0.99` **2 → 0**（77/77 forward seam 全过）；`reverse_grounded_below_0.99` 78 → 74；**Q-08 仍 PASS**；**Q-09 仍 FAIL、Q-05 仍 FAIL（762 ground），B2 仍不通过**。task-47 fold 修复待做，之后需 joint final QA 覆盖 canonical report。

### 9.1 改动（一行值 + 注释）

- `src/game/playerController.ts:65`：`keepContactTolerance` **0.08 → 0.12**（`keepDistance` 0.03 不变 → manifold keep ceiling 0.11 → 0.15）。
- 注释加在 :61–64，说明 Q09-F1 根因（contact distance 漂到 0.11 上限 → manifold 清空 2 tick，每 ~8 tick 一次）。
- 未改：QA 阈值 / QA 代码、world / collision 数据（contentHash 仍 9459…）、测试、B1 数据。
- 依据：B2-residual-disposition §3.2（0.12 是「最小够用」；0.10 时 seam32 reverse 仍有 4 ungrounded；0.15 亦可但离默认更远）。

### 9.2 结果（before 0.08 → after 0.12，同 world 9459…）

| 项 | 0.08 baseline（§8）| 0.12 after |
|---|---:|---:|
| Q-09 passCount | 9/90 | **13/90** |
| `forward_grounded_below_0.99` | 2 | **0** |
| `reverse_grounded_below_0.99` | 78 | **74** |
| `down_grounded_below_0.95` / `up_not_reached` / `up_stuck` / `up_grounded_below_0.95` | 3 / 2 / 2 / 1 | 3 / 2 / 2 / 1（未变）|
| seam forward pass | 75/77 | **77/77** |
| seam reverse pass | 3/77 | **7/77** |
| full seam pass | 3/65 | **7/65** |
| full forwardGroundedMin | 0.8824 | **1** |
| Q-08 | PASS | **PASS**（仅 ms 不同）|
| Q-05 hits | 762 | 762（未动几何）|
| warnings | 3 | 3 |

**新通过的 4 个 seam fixture**（都是 full）：

| fixture | s | fwd grounded | rev grounded |
|---|---:|---|---|
| full-000 | 197.610 | 1→1 | .9304→1 |
| full-001 | 397.593 | 1→1 | .887→1 |
| full-031 | 6117.795 | .8824→**1** | .9815→1 |
| full-032 | 6304.032 | .8835→**1** | .9818→1 |

- Q09-F1 的两个目标 seam 均过：`full-031` grounded 102/102 ticks、`full-032` grounded 103/103 ticks。
- 77 seam × 2 腿：**没有任何一条 groundedRatio 变差**（最低 delta = 0）；stuck/fall/notReached 仍全 0。
- `maxCrossSeamDeltaY` 0.049→0.0436；`maxSeamWindowDeltaY` 0.0545 不变（1 个 WARN 不变）；该 window 的 crossing tick 0.049→0.0436。
- portal：forward 4/4、reverse 0/4 不变；reverse grounded 略升（.468→.522 / .474→.526 / .508→.567 / .270→.320）。stairs：0/3 不变，原因未变（bujinbuman up stuck@8589、jin up stuck@8860.75；仍是 fold，见 §8.3）；grounded 略变（bujinbuman up .9409→.9239、jin up .9857→.9863）。
- **副作用（记录，不改判据）**：push.stairsRail `groundedTicks` 96→102、`groundedFinal` true→false（lateralDisplacement 0.172 与 centerWithinRailInner 不变 → pass=true）；`groundedFinal` 不是 §9.7 的 push 判据。streetSolid push 不变。
- Q-08：只 `ms` 不同；truth table / filter / ray / capsule / dispose 全等。

### 9.3 回归

- `npm run typecheck` → exit 0。
- `npm run test:unit` → 216/216 pass。
- `npm run check:e2e` → `CHECK-E2E: PASS`（smoke 4/4 cases：street/stairs × standard/high；probe-state PASS）。
- `npm run check:b1` → FAIL（3 个既有 blocker：world.validation / evidence.snapshotChain / stations.mapping，与本改动无关，未触碰 B1 任何文件）。
- `npm run world:validate` → FAIL（既有：canonical `street.guide` bytes 269546 != 270148，见 `docs/gates/B2-owner-decisions.md` §3「留待 lead 统一处理」；staged world hash 未变）。
- QA 两次同参数重跑（`...-kct12-after` vs `...-kct12-after-repeat`）：去时间字段后 q05/q06/q08/q09 深度相等 → 确定性 OK。

### 9.4 证据 / 复跑

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
node tests/b2-collider-qa.mjs --world public/data/world.v2.b2.json --report test-results/b2-collider-qa-kct12.json --physics-report test-results/b2-collider-physics-kct12.json
```

- 结构证据：`evidence/b2-q09-f1-controller.json`（before/after、新通过、副作用、回归）。
- QA 报告快照：`evidence/b2-collider-qa-kct08-before.json`、`evidence/b2-collider-qa-kct12-after.json`、`evidence/b2-collider-physics-kct12-after.json`、`evidence/b2-collider-qa-kct12-after-repeat.json`；对应 `test-results/...-kct12*.json`。
- **已更新（task-47 v3 后）**：canonical `test-results/b2-collider-qa.json` / `evidence/b2-collider-qa.json` 已被 joint final QA（controller 0.12 + fold fix v3，world 3671fb4bea54fc51）覆盖为 §10 的读数（sha256 f0bfe1d5…，Q-09 13/90、Q-05 484）；v1 的 686f… 已撤回（§10.1）。本节 9459… 的 before/after 快照保留在 `evidence/b2-collider-qa-kct08-before.json` / `...-kct12-after.json`。
- 未做/未宣称：Q09-R1（reverse 74、down 3）仍 FAIL，按 disposition §3.1 需 owner waiver 或后续 controller 任务；Q-05 仍 FAIL 等 fold 修复。B2 仍不通过。


---

## 10. Q05-G1b 修复后状态（task-47，2026-12-19）— stairs ramp fold mitigation（v3：中心线 windows + 切线场平滑）

> 本节是**当前状态**（`test-results/b2-collider-qa.json`，contentHash **3671fb4bea54fc51** / sha256 `36a11d66…` / 393,853 B；collision 1,539,899 B）。§8（9459… + controller 0.08）、§9（9459… + controller 0.12）是改前快照；本节 = controller 0.12 + fold fix v3 的 **joint final QA**。来源：`evidence/b2-q05-g1b-fold-fix.json`。
> 结果：**Q-05 仍 FAIL**（hits 762→484；**fold 154→0**，只剩 ground self-local）；**Q-09 仍 FAIL 13/90**（bujinbuman up 解开；jin up 走完整段到 0.25 m 网格末端 8890.0，但 QA 的 reach 阈值 8890.05 不可达，见 §10.4）。其余 Q-01/04/06/07/08/10 全 PASS。

### 10.1 改了什么（v3 最终形态）

- 设计/裁决账本：`world-src/collision-design/stairs-fold-mitigation.json`（`decisionId: b2-stairs-fold-mitigation-candidate`，`revision: Q05-G1b`）；`world-src/decisions/b2-collision.json` 新增该 decision；`scripts/collision-proxy-bake.mjs` 的 `applyStairsFoldMitigation()`（`buildStairsProxyDocs` 在 boundary 插值前调用）。11 个 stairs ramp 的 `sourceRef.decisionIds` 增加该 id。
- **part 1 — 5 个局部中心线 Laplacian 窗口（x,z）**：Jacobi `x_i ← x_i + 0.5·(mean_{j∈[i−k,i+k]} x_j − x_i)`（z 同理，`iterations` 次），邻域 clamp 在 stairs span `[8251.5, 8890.1]`，x,z 6 位；窗口后 `[i0−1, i1+1]` 中心差分重算 tx,tz。
- **part 2 — 全局切线场平滑（tx,tz，k=10）**：对所有 stairs 行 `tx,tz = normalize(x[i+10]−x[i−10], z[i+10]−z[i−10])`（端点单边，6 位）。x,z 不动。
- **只改 x,z,tx,tz**：`s`、`y`、行数、`lats [-2.3,0,2.3]`、`dys [0,0.018,0]` 全未动（bake 内 assert）→ Q-04 groundY/接缝、Q-07g/h 不受影响。没有收窄、没有分段、没有改任何阈值。

| window（part 1）| fromS–toS | rows | k | it | max中心线位移 @s | 覆盖的 fold 簇 |
|---|---:|---:|---:|---:|---|---|
| stairs-01 | 8351.61–8361.68 | 19 | 5 | 4 | 1.1762 @8356.65 | 8354.25–8356.25 |
| stairs-05 | 8586.39–8598.8 | 37 | 9 | 4 | 1.6209 @8591.56 | 8588.5–8595 + **bujinbuman up @8589** |
| stairs-05 | 8602.24–8612.93 | 32 | 7 | 4 | 0.9378 @8607.76 | 8606–8607.5 |
| stairs-07 | 8678.05–8687.7 | 29 | 9 | 4 | 1.1511 @8682.53 | 8681.75–8682.5 |
| stairs-10 | 8855.15–8874.75 | 61 | 7 | 5 | 1.3364 @8861.03 | 8858.75–8872 + **jin up @8860.5** |

- **stairs-10 tail（s≥8882.59）的中心线不动**（不再有 8882.59–8889.77 窗口）：x,z 与 corridor-profile 逐行相同（93..113 段长 6.466 m 两边一致），只有切线被 part 2 平滑（yaw −55°→−145° 平滑转）。8884.75–8886.5 的 fold 由切线场平滑清掉。
- 影响：**全部 1634 行**的 tx,tz 改变（part 2 全局）；x,z 只在 5 窗口内变；受影响 cell = 全部 11 个 stairs cell。`maxTangentTurnDeg` 40.32°；`maxCenterlineShiftM` 1.6209 @8591.56。**corridor/profile.json 未改**；canonical `world.v2.json` sha 4a950e86… 未动。
- 连带：walk band 随切线/中心线移动 → 同一 bandClip 算法重跑：360 rails 中 **7 trimmed**（0 dropped；conflicts 34；Q05-R1 是 10 / 38）。ids = stairs-05 L-10/L-11/R-10/R-11；stairs-07 L-01；stairs-10 L-08/R-01（per-cell 05:4, 07:1, 10:2）。`stairs-guardrail.json` bandClip + per-cell bandClipped 已同步。stairs bytes 319,670→**333,581**，total **1,539,899 B**。

**为什么是 v3（前两次尝试被撤回）**：
- v1（只做 6 个中心线窗口，含 8882.59–8889.77 尾窗）→ contentHash 686f80f5…：fold 也归零、bujinbuman up 解开，但 **stairs-10 tail 被压短**（runs 0.32→0.14–0.16 m、row112→113 gap 1.36 m、actual slope 46–48°、steep 三角 35/tail 7；b2-contact-fixer 复核指出），jin up 停在 8889。**已撤回**。
- v2（只做全局 tangent k=10，无窗口）→ fold 0，但 Q09 仍 stuck@8590.75 / 8860.25 → **不够**。
- v3 = 5 窗口（去掉尾窗）+ 全局 tangent k=10 → fold 0；tail 中心线恢复 profile 原样；jin up 到 8890.0（见 §10.3/§10.4）。

### 10.2 Q-05：fold 154→0（stairs），总 hits 762→484

| | before（9459… + kct 0.12） | after（3671… + kct 0.12） |
|---|---:|---:|
| Q-05 hits | 762 | **484** |
| bySemantic | ground 762 / rail 0 | **ground 484 / rail 0** |
| QA classes | sameStation 9, localFold 753, farGround 0 | sameStation 9, localFold 475, farGround 0 |
| stairs hits | 331 | **53** |
| street / full | 109 / 322 | 109 / 322（未动） |
| minHeadroomM | 0.0201 | 0.0201（同点 stairs-01 s=8343.75 λ−0.25） |
| minBlockingHeadroomM | 2.0 | 2.0 |
| clearance buckets | lt005 475, lt01 94, lt02 35, lt03 20, lt05 35, lt10 65, ge10 38 | lt005 411, lt01 65, lt02 8, 其余 0 |

- **G1b fold 归零**（`quadDist = hitQuadI − ownQuadI ≥ 2`，B2-residual-disposition §2.1 的独立复算口径）：
  - 解析复算（同 `analyze-q05.mjs` triangle scan）：stairs 328→52 hits，local 174→52，**fold 154→0**（6 簇 80+44+9+6+4+11 全清）。
  - Node Havok 复跑 Q-05 stairs：hits **53**（与 QA 的 53 一致）→ local 53，**fold 0**；byCell: stairs-10 53（stairs-05 0）。
- **Q-05 仍 FAIL（literal：hits=484）**：484 全是 `ground` 的**自接触**（quadDist≤1；QA `sameStation 9 + localFold 475`；`farGround 0`、`nonGround 0`）。即 B2-residual-disposition §2.3 的 **Q05-G1a**（建议 owner waiver，报告保留 hits 原样）。**只修 fold 不会让 Q-05 字面变绿** —— 还需要 owner 对 G1a 的裁决。

### 10.3 Q-09：13/90（与 §9 同）；bujinbuman up 解开，jin up 到 8890.0

| stairs section | before §9 (0.12, 9459…) | after（0.12, 3671…） |
|---|---|---|
| man up / down | .9940 reached / .1763 reached | **.9918 reached / .1750 reached** |
| bujinbuman up | .9239 **stuck@8589**（reached=false） | **.9924 reached**（7714 ticks） |
| bujinbuman down | .1627 reached | .1462 reached |
| jin up | .9863 **stuck@8860.75** | **.9571，stuck@8890，endS 8890**（走到 0.25 m 采样网格末端） |
| jin down | .1473 reached | .1277 reached |

- reasons：`reverse_grounded_below_0.99` 74（同 §9）、`down_grounded_below_0.95` 3（同）、`up_not_reached` 2→**1**、`up_stuck` 2→**1**、`up_grounded_below_0.95` 1→**0**。**passCount 13/90 不变**（bujinbuman up 新 pass；jin up 仍不过，见 §10.4）。
- stairs aggregate: passCount 0 / upPassCount 2 / downPassCount 0 / ticks 35104；reasons = down_grounded 3, up_not_reached 1, up_stuck 1。
- seams：stairs forward 10/10 pass（fwd grounded 1），reverse min .2136（before .2252），maxCrossSeamDeltaY .03（before .0327），window max .0409 不变；street / full seam 与 §9 相同（full 7/65，cross .0436，window .0545 WARN）。portals 4/8 不变；push stairsRail + streetSolid **pass**（stairsRail groundedFinal=false 的 §9 副作用仍在，非判据）。
- 其余 Q-01/04/06/07/08/10 **PASS**；warnings 3 条（同 §9：Q06 hongmen-arch 软检查、Q10 D-04 预算 333,581 B = 1.4323×、Q09 seam full 7234.78 window WARN）。
- 几何诊断（非 QA gate）：actual centreline slope max **39.7°**（before 36.49；Q07f 的 `atan2(Δy,Δs)` 仍是 36.493°——actual 用物理 run）；steep 三角（ny<0.2）13→23，tail (s≥8886.5) 3→1；tail runs 与 profile 相同（min 0.262 @i=103，其余 0.32–0.33；v1 的 0.14–0.16 / 1.36 m gap 已消失）。

### 10.4 剩余 blocker（QA fixture 边界条件，不是几何）：Q09 jin-shibapan up 的 reached 阈值不可达

- 实测：fold 修完后 jin up 一路走到 **s=8890.0（0.25 m 采样网格最后一个点）**，grounded .9571（≥ .95 门槛），然后卡在终点被判 `up_stuck`；`reached` 永远不 true。
- 算术：`buildPath` 采样 `s = route.sMin + k·0.25 = 8251.5 + k·0.25` → 最大采样 **8890.0**；`leg()` 的 reach 判据是 `now.s >= toS − 0.05`，而 `toS = stairSections[2].toM = 8890.1` → 阈值 **8890.05**。`8890.0 < 8890.05` → **在 0.25 m 网格上不可能 reach**。对照：man toM 8471.3 → 8471.25 ≥ 8471.25 ok；bujinbuman toM 8735.6 → 采样继续到 8735.75 ≥ 8735.55 ok（现已 pass）。
- 证据：`src/qa/b2ColliderFixture.ts:141–150`（buildPath）、`:969`（reach 判据）、`:1148–1150`（runQ09Stairs 用 sec.toM）；`corridor/profile.json` stairSections[2].toM=8890.1；`route.sMax=8890.1`。
- 建议（**owner 决定，未擅自改 QA**）：`buildPath` 末尾补 `route.sMax` 采样，或 stair reach 容差按网格对齐（如 `now.s >= toS − 0.25 − 1e-9`），或明确判据。**不改阈值就永远 cannot reach**；不能靠改几何解决。

### 10.5 回归 / 确定性 / 证据

- `node scripts/validate-collider-proxy.mjs --world public/data/world.v2.b2.json --qa` → **PASS**：80/80 valid，897 proxies，4 portals，1,539,899 B，0 error / 0 warning；Q-07e 1685 / 22 / 0；Q-07f slope 36.493° / 0 viol。
- `npm run typecheck` → 0；`npm run test:unit` → **216/216**（`b2CollisionAdoption.test.mjs` 更新：railClip 7 trimmed / conflicts 34 / 7 ids / clippedCount 7；routeBytes stairs 333,581；total 1,539,899）；`npm run check:e2e` → PASS（v1 状态跑过；collision-only 改动）；`npm run check:b1` → FAIL（同样 3 个既有 blocker：world.validation / evidence.snapshotChain / stations.mapping，与 task43 log 相同，B1 文件未动）；`npm run world:validate` → FAIL（既有 canonical street.guide bytes/sha，未变）；`node scripts/audit-stairs-qa.mjs --check` → **PASS 7/7**，1633/1633 steps。
- 确定性：两次 stage bake → 80/80 doc sha 相等，contentHash 3671…×2，staged sha256 `36a11d663dd115fd…` ×2；canonical 4a950e86… 不变；street/full docs 与 R1 逐字节相同；改变的是 11 份 stairs doc（tangent 全局）+ world.v2.b2.json。
- 复跑：

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
$env:B2_COLLISION_ROUTES='all'; $env:B2_COLLISION_STAGE='1'; node scripts/build-world.mjs   # ×2 → 3671fb4bea54fc51
node scripts/validate-collider-proxy.mjs --world public/data/world.v2.b2.json --qa --report test-results/b2-collider-validation.json
npm run b2:qa:physics
```

- 新证据：`evidence/b2-q05-g1b-fold-fix.json`（before/after/分类/几何检查/新 blocker/caveats）、`b2-q05-g1b-q05-classify.json`、`b2-q05-g1b-determinism.json`、`b2-q05-g1b-validation.json`、`b2-q05-g1b-selfcheck.json`；刷新：`evidence/b2-collider-qa.json`、`b2-collider-physics.json`、`b2-collider-validation.json`、`b2-adoption-build.json`、`b2-w1-determinism.json`。R1 快照保留：`b2-collider-qa-r1-baseline-9459.json`、`b2-adoption-build-r1-baseline-9459.json`、`b2-w1-determinism-r1-baseline-9459.json`。
- 已改：`scripts/collision-proxy-bake.mjs`、`scripts/build-world.mjs`（b2InputRels + design）、`world-src/collision-design/stairs-fold-mitigation.json`（新）、`world-src/collision-design/stairs-guardrail.json`（bandClip 重算）、`world-src/decisions/b2-collision.json`（+decision）、`public/data/collision/stairs-*.json`（11 份）、`public/data/world.v2.b2.json`、`tests/unit/b2CollisionAdoption.test.mjs`、`evidence/*`、本文档。
- 未动：canonical `world.v2.json`、`corridor/profile.json`、B1 数据/gate、QA 代码/阈值。
- 未宣称：B2 通过；Q-05 仍需 G1a owner 裁决；Q-09 仍需 Q09-R1 方向化 waiver + §10.4 的 QA reach 边界裁决；Q09-F1（controller 0.12）已就位。碰撞候选中心线相对 profile 最多偏 1.621 m —— visual/collision 对账是 C 阶段的事（candidate 仍 designed，未称 measured）。

### 10.6 b2-contact-fixer 独立复核（task-48 follow-up，2026-12-19）

> 复核对象：**v3 FINAL**（world 3671…，controller 0.12）。独立重跑 + 哈希比对 → 以上 v3 数字成立。v1（686f…）数字当时也对，但 §10.4 的「只是 reach 阈值」判断被数据反驳（walker 停在 8889）；v1 撤回后此复核针对 v3。

- 独立重跑 QA（alt report）：`node tests/b2-collider-qa.mjs --world public/data/world.v2.b2.json --report test-results/b2-collider-qa-joint-confirm-v3.json --physics-report test-results/b2-collider-physics-joint-confirm-v3.json` → 去时间字段后与 canonical 深度相等（normalized 277,072 字符一致；q05/q08/q09/warnings 全等）。canonical 与 evidence 副本 sha 一致：qa `f0bfe1d5…`、physics `5bc95711…`、validation `5fe8d712…`；world sha `36a11d66…`、contentHash 3671…、collision 1,539,899 B。
- 独立 Havok Q-05 复跑：stairs **53 hits → local 53 / fold 0**（byCell 仅 stairs-10 53）；与 QA 的 53 一致。QA classes sameStation 9 + localFold 475；buckets lt005 411 / lt01 65 / lt02 8。
- tail 复核：x,z rows 93..113 与 pre-fold 逐行相等且 21/21 匹配 corridor profile（tangent 改 21 行、max turn 40.316°）；steep 三角（ny<0.2）13→23、tail（s≥8886.5）3→1（仅 i=102）；stairs-10 actual slope max 39.72°（before 31.57）；无 v1 的 1.36 m gap。
- jin up 复核：Node walker replay 最大 s=**8890.0**（tick 4848），之后 300 tick 无进展 → stuck@8890；`buildPath` 2555 样本末位 8890.0、reach 阈值 8890.05 不可达 → §10.4 成立。
- 回归复跑（v3 状态）：`npm run typecheck` 0；`npm run test:unit` **216/216**；`npm run check:e2e` **CHECK-E2E: PASS**（smoke 4/4 + probe-state）。validator：ok、0 err / 0 warn；determinism `equal=true`（80/80 docs）。
- 小勘误（不影响结论，已在上文就地改）：D-04 ratio `1.4321×`→`1.4323×`（QA warning 原文）；93..113 段长 `6.79`→`6.466` m；tail runs min 0.262（i=103）不是 0.32–0.35，其余 0.32–0.33。
- 复核证据：`evidence/b2-q09-f1-joint-confirm.json`、`evidence/b2-collider-qa-joint-confirm.json`、`evidence/b2-collider-physics-joint-confirm.json`、`evidence/b2-q05-g1b-havok-confirm.json`。



## 11. B2 QA closure（task-49，2026-12-19）— street fold 源级修 + Q05-G1a / Q09-R1 owner-delegated waivers → waiver-aware pass=true

> 当前状态。快照：`public/data/world.v2.b2.json` contentHash **9ee23d194051617a**（sha256 0d5973f9…，396,418 B；collision 1,540,628 B / 897 proxies / 4 portals；80 cells）。§10 的 3671… 是改前快照（保留作 before 对照：`evidence/b2-collider-qa-pre-closure-3671.json`）。
> 结果：**pass=true，staticPass=true，physicsPass=true，literalPass=false，waived=true，failures=0，warnings=5**；applied waivers = [Q05-G1a, Q09-R1]（D-04 static waiver 仍在）。
> 口径：**waiver-aware pass，不是字面通过**。Q-05 `hits=375` 原样保留；Q-09 literal `passCount=13/90` 原样保留。不得写成 0 命中 / 字面 PASS。

### 11.1 本次做了什么（3 项）

1. **Q05-G1b street fold 源级修（lead 选 C，不 waive）** — 3671 的 484 并非全 self-local：独立 quadDist 复算得 street 109 = local 50 + **fold 59**（Q05-G1b；residual §2.4 要求必须修）。task-47 只改了 11 个 stairs doc（street 未动），其 caveat「484 全 quadDist≤1」只验了 stairs。修法：`collision-proxy-bake.mjs` 新增 `applyStreetFoldMitigation()` —— 对 street lane points 2 窗口做**局部切线场平滑**（仅 tx,tz）：street-b 1790.6–1820.6（31 点, k=10）、street-c 1864.6–1884.6（21 点, k=10）；x,y,z,s,lats,dys 未动。design `world-src/collision-design/street-fold-mitigation.json` → decision `b2-street-fold-mitigation-candidate`（b2-collision.json；street-b/c ramp sourceRef.decisionIds）；`build-world.mjs` b2InputRels 加该 design。**解析 street 109→0（fold 59→0），Havok street hits 109→0**；只 street-b/street-c 两个 doc 变；contentHash **9ee23d194051617a**（×2 次 bake 相等，staged sha 0d5973f9…；canonical 4a950e86… 未动）。
2. **QA reach 边界修（§10.4）** — `buildPath` 末尾追加 route.sMax 端点样本（仅 1 个；0.05 m reach 容差、0.25 m 网格、阈值未改）。stairs `upPassCount` 2→3；jin-shibapan up：reached@8890.1，4854 ticks，grounded .9845，无 stuck/fall；`up_not_reached`/`up_stuck` 1→0。literal Q-09 reasons 只剩 `reverse_grounded_below_0.99:74` + `down_grounded_below_0.95:3`（=77 = Q09-R1）。
3. **waiver-aware 判定 + owner-delegated waivers** — `scripts/b2-collider-qa.mjs` 新增 `loadQaWaivers()`（从 `docs/gates/B2-owner-decisions.md` / `B.md` 读 waiver 行）、`evaluateQ05Waiver()` / `evaluateQ09Waiver()`；`mergePhysicsReport` 产出 `literalPass`（旧字面口径）+ `waived`/`waiver` + 原数字保留。`--no-waivers` 是负对照（照旧红）。q05 新增 quadDist 分类字段：`groundQuadClasses`、`groundQuadDistHistogram`、`groundSelfLocalHits`、`groundFoldHits`、`groundFarRampHits`、`groundUnknownHits`、`groundCrossCellOverlapHits`（8 条 full overlap covering-ramp 归 same ribbon = selfLocal）、`groundSelfLocalWorst`；`groundFoldHits` 语义改为 quadDist≥2（旧字段 = legacy sameStation+localFold 只保留在 `groundHitClasses`）。fixture version → `b2-collider-qa-fixture-2`。docs: B2-owner-decisions §5、B.md、本节。

### 11.2 最终读数（world 9ee23d194051617a）

| QA | 结果 | 读数 |
|---|---|---|
| Q-01 | PASS | Ajv 80/80, 0 errors |
| Q-04 | PASS | route 0 missing；overlap 0 missing；seam maxΔy = 0 / 0.03 / 1.13e-10；endpoints 0 |
| Q-05 | **PASS (waived Q05-G1a)** | **hits=375**（bySemantic ground 375, nonGround 0），minHeadroom 0.0201（stairs-10 s=8867.75 λ=0.75），minBlocking 2.0；groundQuadClasses selfLocal 375 / fold 0 / farRamp 0 / unknown 0；quadDistHist {0:344,1:30,−1:1}；crossCellOverlap 8；by route street 0 / stairs 53 / full 322；literalPass=false, waived=true |
| Q-06 | PASS | measured 4/4 同 §10（H 2.8/3.1/2.8/2.6，W 3.65/4.10/3.50/3.95） |
| Q-07 | PASS | riseMax .18 runMin .32 slopeMax 36.493° rampVsVisual .18; 7e 0/1685；7h 0 |
| Q-08 | PASS | 0 failed assertions |
| Q-09 | **PASS (waived Q09-R1)** | literal 13/90（保留）；reasons 74 reverse + 3 down；waiver-aware passCount **90/90**；waivedFixtureCount 77（74+3）；upPassCount 3；downPassCount 0 literal；portals 4/8 literal（reverse 4 waived）；push 2/2 |
| Q-10 | PASS（D-04 waived） | total 1,540,628 B（street 213,779 / stairs 333,581 / full 993,268）；overRoutes ["stairs"] 1.4323×；determinism ok |

- `pass=true, staticPass=true, physicsPass=true, literalPass=false, waiverAwarePass=true, waived=true, failures=0, warnings=5`。
- warnings 5 = hongmen center xz 0.7418 m（旧）、D-04 budget waived（旧）、full seam 7234.78 window Δy 0.0545（旧）+ `q05_ground_self_local_waived` + `q09_directional_grounded_waived`。
- `waivedFailures` 2 条保留原字面失败摘要（Q-05 hits=375 selfLocal；Q-09 literal 13/90）。

### 11.3 before → after

| 项 | 3671（before） | 9ee23（after） |
|---|---:|---:|
| Q-05 hits | 484 | **375** |
| street / stairs / full hits | 109 / 53 / 322 | **0** / 53 / 322 |
| Q05 street quadDist（selfLocal / fold） | 50 / **59** | 0 / 0 |
| Q05 all selfLocal / fold | 425 / 59（8 full overlap 归 selfLocal 后） | 375 / 0 |
| Q-09 literal passCount | 13/90 | 13/90 |
| Q-09 literal reasons | 74 reverse + 3 down + 1 up_not_reached + 1 up_stuck | **74 reverse + 3 down** |
| stairs upPassCount | 2 | **3** |
| jin-shibapan up | stuck@8890.0，5149 ticks，.9571 | **reached@8890.1，4854 ticks，.9845** |
| QA pass / literalPass | false / — | **true / false (waiver-aware)** |

### 11.4 复跑 / 证据

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
$env:B2_COLLISION_ROUTES='all'; $env:B2_COLLISION_STAGE='1'; node scripts/build-world.mjs   # ×2 → 9ee23d194051617a
node scripts/validate-collider-proxy.mjs --world public/data/world.v2.b2.json --qa --report test-results/b2-collider-validation.json
npm run b2:qa:static
npm run b2:qa:physics
node scripts/b2-collider-qa.mjs --merge --no-waivers --report test-results/b2-collider-qa-nowaiver-control.json --physics test-results/b2-collider-physics.json   # 负对照应为 pass=false
```

- 主报告：`test-results/b2-collider-qa.json` = `evidence/b2-collider-qa.json`（`pass=true`）；`evidence/b2-collider-physics.json`；`evidence/b2-collider-validation.json`（80/80 valid，0 err/warn）。
- 前态：`evidence/b2-collider-qa-pre-closure-3671.json`、`evidence/b2-collider-physics-pre-closure-3671.json`。
- 新证据：`evidence/b2-qa-closure.json`（waivers/reach/street-fix/before-after/hashes）、`evidence/b2-street-fold-fix.json`、`evidence/b2-street-fold-determinism.json`、`evidence/b2-w1-determinism.json`（更新）、`evidence/b2-qa-closure-nowaiver-control.json`、`evidence/b2-qa-closure-selfcheck.json`。
- 未动：canonical `world.v2.json`（4a950e86…）、corridor profile、B1 数据、QA 阈值、预算；只 street-b/street-c 两个 collider doc + world.v2.b2 + decision/design/scripts/docs。
- 未宣称：B 门通过 / 10.4 km 可走 / Q-05 字面零命中 / Q-09 字面 90/90。
