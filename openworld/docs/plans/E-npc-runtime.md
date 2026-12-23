# E NPC 人口接 app · 街市可见 marker / 活动 / LOD / 避让（task-83）

> **task-83** · owner `e-npc-runtime` · 2026-12-20 · 状态：**已接线并实测通过（street 默认）**
> 范围：把 task-80 的 `e-npc-roster.json` / `npcPopulation.ts` 接进 app 的 street 模式；**轻量占位 marker，非美术终稿**；**不是 E gate signoff**（E-status 仍未 PASS）。未执行 git。

## 0. TL;DR

- **street 默认开**：`?zone=street` 启动后自动 mount `NpcPopulationRuntime`（30 人 roster：24 looks / 6 职业 / 5 named → 120 个轻量 mesh）。`?npcs=0|off` 关闭（`npcPopulation() === null`）；`?npcs=<n>` 限制 `maxVisible`（e2e 用 `?npcs=12` 验过）。
- **主街同时 ≥12 可见**：10:00 / s=1759.6（主街中心）→ **active 27 / visible 23**（full 3 / reduced 4 / billboard 16）；08:00 默认时间同点 → active 20 / visible 18；09:00–17:00 × 45 个相机 s 的 **1440 个样本全部 ≥12（最小 13 @ 09:00, s=1665）**。
  - 诚实边界：**出生点 s=1654.6 @ 08:00 只有 9 可见**（roster 设计 viewDistance 120 m 内只有 9 个在岗）；主街 1690–1887 在 08:00 恒 ≥12。默认直接看主街中心是 18。
- **随日程活动变色 + 移位**：`timeWeather.minuteOfDay` → `getNpcActivityAt` → 颜色用既有 C 标记色板；`stall` 原位、`meal` 沿 s +1.6 m 且向街心 0.65×、`closeStall` 沿 s +0.9 m 且向街边 +0.25 m；`mountain` / `rest` 为 off-shift（隐藏）。e2e 验了 10:00→11:00 煎饼摊主 stall→meal（s 1705→1706.6，lat −1.2→−0.78，色 [0.95,0.55,0.14]→[0.97,0.78,0.22]，世界 Δxz 1.65 m）与 18:30 香烛摊主 closeStall（s 1768→1768.9，lat −1.3→−1.55，紫 [0.68,0.48,0.9]）。
- **LOD**：完全按 roster `lod` —— full ≤14 m (budget 6, body+head=2 mesh) / reduced ≤34 m (budget 10, 1 cone) / billboard ≤120 m (budget 20, 1 面向相机平面) / culled；hysteresis 2.5 m；相机跳 >20 m 重置 LOD；`maxVisible` 24 上限（`?npcs=12` → 正好 12 可见、budget hidden 11）。
- **避让**：把 roster 的 `planNpcAvoidance` 用在**站定人口**（dir:0；玩家气泡 1.5 m / 同行 0.8 m / lookAhead 3.2 m / 最大横移 1.8 m）。玩家站到 1767.5 时 `npc.e.amb.vendor.01` yield-player：lateral −1.3→−1.6（−0.3），s 不变 1768；走开后回 −1.3。
- **测试新增**：`tests/e-npc-runtime-e2e.mjs` **72/72 PASS**；`tests/unit/npcPopulationRuntime.test.mjs` **10/10 PASS**（独立跑，未入 package.json `test:unit`）；`evidence/e-npc-runtime-*` 全套 + 2 张截图。
- **回归**：`npm run test:unit` **759/759**（基线 698 仍绿；759 = 698 + e-save-migration 并发加入的 61 条）；`check:e2e` **PASS**（smoke / probe-state / b6 camera 11/11 / b4 npc 34/34 / **c-slice 308/308**）；**d-mainline 450/450**；**B1 gate 29/29 PASS**（app.ts 改动按既有流程只重绑 `inputs.final.appTsSha256`，见 §7）；`tsc --noEmit` exit 0；`npm run build` exit 0。

## 1. 接入点（app.ts）+ 新模块

| 文件 | 角色 |
|---|---|
| `src/game/npcPopulationFrame.ts`（新，16,022 B） | **纯**帧规划：活动→pose→避让→可见池→LOD；不依赖 Babylon/DOM |
| `src/game/npcPopulationRuntime.ts`（新，21,381 B） | Babylon 轻量 marker：30×4=120 mesh、材质、LOD 开关、debug view、dispose |
| `src/game/app.ts`（改） | import roster JSON、`initNpcPopulation`、`syncNpcPopulation`、4 个 API、`?npcs` 配置、HUD 读数；唯一被 B1 snapshot-chain 覆盖的改动文件 |
| `tests/e-npc-runtime-e2e.mjs`（新） | 真浏览器 e2e：**72 checks**（分组见 §5） |
| `tests/unit/npcPopulationRuntime.test.mjs`（新） | 纯帧规划单测 **10 tests**（独立跑） |
| `docs/plans/E-npc-runtime.md`（本文件） | 设计 / 证据 / 边界 |
| `evidence/e-npc-runtime-*`（新） | e2e JSON + 日志 + 截图 + summary |

**没改**：`world-src/npc/e-npc-roster.json`、`src/game/npcPopulation.ts`（task-80 产物，逐字节未动）、`src/ui/*`、`src/core/*`、`package.json`、`gameplayController` 的 C 单摊主 `npcScheduleView`（保 c-slice 308）；未改 `src/game/npcRuntime.ts`（B4 单 walker 原样）。

### 1.1 app 生命周期

- `init()`：解析 `?npcs`；在 `this.initGameplay()` 之后调用 `this.initNpcPopulation()`（只有 `zone.id === 'street' && gameplay != null` 才 mount；`stairs` / `full` / dmainline 不 mount）。
- `initNpcPopulation()`：`?npcs` 为 `0|off|false|no|none|disabled` → return（不建 runtime，`npcPopulation()` → null）；`?npcs=<n≥0>` → `maxVisible=n`；其它/缺省 → roster 默认 24。new `NpcPopulationRuntime({scene, guide, roster: E_NPC_ROSTER,...})` → 首帧 sync → 建 `#hud-npc-pop`。异常记 `errors` 不抛（`npc-population-init: ...`）。
- `syncNpcPopulation(force=false)`：读 `gameplay.timeWeatherView().timeContext.minuteOfDay` + `this.lastS/lastLateral` 喂 `runtime.update()`；按 `minute|s(0.1m)|lat(0.1m)|maxVisible|viewDistance|enabled` 做 dirty key，未变直接 no-op（60 Hz 调用也很轻）。update 后刷新 HUD。
- 调用点：`syncNpcActivity()`（原有 C 日程 tick/setTime/setWeather/npcStart 钩子内 → 加一行 `syncNpcPopulation()`）；`fixedTick` 在 `lastS/lastLateral` 更新之后；`teleportAtS`、`resetPlayer`、`simulateTicks` 循环 + 末尾。→ 时间、传送、模拟行走都会立刻重算。
- 禁区：不写 save（位置/颜色由 `timeWeather.minuteOfDay` 派生，reload 恢复 timeWeather 后自动还原，无需新字段）。不碰 player 物理/相机/碰撞；mesh `isPickable=false`、无物理体、无 parent 修改。

### 1.2 新增 API（`window.__openworld`，仅 HAS_E2E_ADAPTER）

| API | 说明 |
|---|---|
| `npcPopulation()` | 返回 `NpcPopulationDebugView`（enabled 时）；非 street 或 `?npcs=0` 时 **null** |
| `npcPopulationSetEnabled(enabled)` | 运行时开关（false → 全部 mesh disable、view counts 归 0、HUD “关闭”；true → 重新 fresh LOD 分类） |
| `npcPopulationSetMaxVisible(n \| null)` | 改可见上限（null 恢复 roster 24）；会 resetLod 并立即返回 view |
| `npcPopulationResetLod()` | 清 previousTiers / hystCenter，下一帧按距离重新分类；返回 view |

`?npcs` query 与 API 并存；e2e 覆盖 `?npcs=12`（view 12 可见）与 `?npcs=0`（`npcPopulation()===null` 且 B4 `npc()` 仍 null）。

### 1.3 Debug view 字段（e2e 读取契约）

`npcPopulation()` 顶层：`enabled, source, query, rosterId, populationSeed, populationSize, minuteOfDay, clockText, centerS, centerLateralM, active, activeIds, visible, visibleIds, counts{full,reduced,billboard,visible,inView,streetVisible,hidden}, meetsStreetMinimum, byTier, byActivity, allByActivity, entries[], instances[], hidden[], lod, config, meshStats, avoidance, hysteresis, sync`。
- `entries[]`（仅 visible 池）：`instanceId, name, title, named, professionId, lookId, world{x,y,z}, activity, activityLabel, color[3], baseS, baseLateralM, s, lateralM, sOffsetM, lateralOffsetM, distanceM, tier, rank, avoidance{action,blockingId,gapM,speedScale,lateralOffsetM,targetLateralM}, lookLabel, heightM`。
- `instances[]`（全部 30）：`visible, tier|null, hiddenReason|null, streetVisible, activity, …`。
- `hidden[]`：`{instanceId, reason: off-shift|out-of-range|budget|culled, distanceM, activity}`。
- `counts.streetVisible === active`（在岗，全 30 人，与相机无关）；`counts.visible === entries.length === visible`（实际渲染，受 viewDistance/maxVisible/tier budget 约束）。
- `meshStats`：`total=120, enabled, byTier{full,reduced,billboard}, perEntry{full:2,reduced:1,billboard:1}`。**enabled 由真实 `mesh.isEnabled()` 数出来**，且 e2e 断言 `enabled === full*2 + reduced + billboard`、`byTier.full === counts.full*2`。
- `hysteresis`：`{applied, trackedTiers, hysteresisM, resetM}`；`avoidance`：`{actionCounts, engagedIds, player}`。
- HUD：`.perf-panel` 追加一行 `街市 NPC → #hud-npc-pop`，文本 `23 可见 · 27 在岗`（disabled 时 `关闭`）。

## 2. 活动 → 颜色 / 位置

颜色直接复用 `npcActivityMarkerColor()`（与 C-single 标记同一个调色板，未改）：

| activity | label | RGB (0..1) | 位置（相对 authored slot） | 是否显示 |
|---|---|---|---|---|
| `stall` | 摆摊 | [0.95, 0.55, 0.14] | base s, base lateralM | ✅ |
| `meal` | 用膳 | [0.97, 0.78, 0.22] | **s + 1.6 m**；lateral × 0.65（向街心） | ✅ |
| `closeStall` | 收摊 | [0.68, 0.48, 0.9] | **s + 0.9 m**；\|lateral\| + 0.25 m（向街边，clamp ≤1.8） | ✅ |
| `mountain` | 上山 | [0.4, 0.8, 0.42] | 保持位（不可见） | ❌ off-shift |
| `rest` | 休息 | [0.36, 0.58, 0.82] | 保持位（不可见） | ❌ off-shift |

- `npcPopulationActivityPose()`：纯函数，clamp 到 `roster.area` (s 1652.6–1897.5) 与 `roster.avoidance.maxLateralM` (1.8)。偏移只由 activity + authored slot 决定，**没有随机**。
- **可见 = `streetVisible`**（`stall|meal|closeStall`），由 roster `market.visibleActivities` / `isNpcStreetVisible` 同一口径；`mountain` 与 `rest` 隐藏。
- 位置还叠加“站定避让”的横向位移（见 §4）；`sOffsetM/lateralOffsetM` 只表示**活动位移**，避让位移在 `avoidance.lateralOffsetM`，两者区分。
- 颜色是**活动色**；full 的头部用 `look.palette.primary` 上色（24 look 各有 head 材质），身体是活动色；reduced 锥体与 billboard 平面是活动色。已把 24 looks → 30 cast 映射保持（lookId 出现在 view）。

### 2.1 时间轴实测（s=1759.6，10:00 后 fresh / 无 reset 时按涨落）

| 时刻 | active (streetVisible) | visible | full/reduced/billboard | byActivity (visible) | allByActivity |
|---|---:|---:|---|---|---|
| 08:00 | 20 | 18 | 3/1/14 | stall 18 | stall 20, mountain 2, rest 8 |
| 10:00 | 27 | 23 | 3/4/16 | stall 23 | stall 27, mountain 3 |
| 11:00 | 26 | 22 | 3/4/15 | stall 21, meal 1 | stall 24, mountain 4, meal 2 |
| 18:30 | 17 | 15 | 2/4/9 | stall 6, closeStall 9 | stall 6, closeStall 11, rest 13 |
| 03:00 | 0 | 0 | 0/0/0 | — | rest 30 |

## 3. LOD 池化

完全使用 roster `lod` 参数（`viewDistanceM 120, maxVisible 24, minStreetVisible 12, hysteresisM 2.5`，tiers: full ≤14 budget 6 / reduced ≤34 budget 10 / billboard ≤120 budget 20，culledTier culled）。

- **距离**：`npcStreetDistance({s,lateralM}, {s:centerS, lateralM:centerLateralM})`，用**显示位置**（活动位移 + 避让位移之后的 pose）建 posed population 再喂 `buildNpcVisiblePool`，所以 tier 描述的是真的画出来的位置。
- **排序**：named 优先（5 个 named 全在 shortlist），然后距离升序；`maxVisible` 截断 → hidden reason `budget`。tier 预算不足 → demote 到更低档；都不行 → `budget`。>120 m → culled；off-shift → `off-shift`；>viewDistance → `out-of-range`。
- **hysteresis**：`previousTiers`（上帧 entries 的 id→tier）传给下一帧；相机 s 相对上帧跳 **>20 m** 视为 cut → 重置为 null；`npcPopulationResetLod()` 也会清。e2e：`lod.hysteresisAppliedOnSmallStep`（1760→1761，applied true, tracked 24）；`lod.resetDropsHysteresis`（applied false）；`lod.1660DistanceRule` / `lod.1000FreshCounts` 在 reset/大跳后 `tier === classifyNpcLod(distanceM, lod)` 逐条成立。
- **三层真实 mesh**（30 人 × 4 mesh = **120**）：
  - `full`：`CreateCylinder` 身体（tess 8, 高度 `look.heightM*0.76`, 底径≈0.42）+ `CreateSphere` 头（直径 0.27, seg 6）→ **2 mesh**
  - `reduced`：单根低面锥柱（tess 6, 高=look.heightM）→ **1 mesh**
  - `billboard`：`CreatePlane`（0.62×fullHeight，`Mesh.DOUBLESIDE` + `Mesh.BILLBOARDMODE_ALL` 面向相机）→ **1 mesh**
  - 只有当前 tier 的 mesh `setEnabled(true)`，其余（包括被 cull / 超预算 / off-shift）全 disabled。
- **固定预算示例**：10:00 主街中心 fresh → full3/reduced4/billboard16=23 可见；`?npcs=12` → full3/reduced4/billboard5=12（hidden budget 11，inView 23）；1660@10:00 → visible 14 = 3/2/9，hidden out-of-range 13 + off-shift 3；03:00 → 0 visible、120 mesh 全关。
- 无 GPU instancing / 无贴图 / 无骨骼 —— 设计级 marker，不是美术终稿。

## 4. 避让（站定人口版）

- 复用 `planNpcAvoidance(self, others, roster.avoidance)`：对每个 on-shift 实例 `dir:0`（站定），`others` = 其余 on-shift 实例（pose 位置，`personalSpaceM 0.8`）+ 玩家 actor（`isPlayer:true`, `playerBubbleM 1.5`）；`lookAheadM 3.2` 内、横向净距小于 clearance 才触发。
- 结果只作用于**横向显示位置**：`displayLateral = clamp(poseLateral + plan.lateralOffsetM, ±1.8)`；**s 不变**（不改路线）。单步规划、不迭代。
- e2e：teleport s=1767.5（玩家在街心）→ `npc.e.amb.vendor.01`（s=1768, lateral −1.3）`action=yield-player, blockingId=player, gapM=0.4, lateralOffsetM=−0.3` → `lateralM=−1.6`、`s=1768`；走到 1700 → `engagedIds=[]`、该 NPC 回 `lateralM=−1.3` / `action=continue`。`actionCounts` 之和 = active（27）。
- room 里 note：`roster.avoidance.note` 设计是给 walker 的；站定人口用 dir:0 的“前后都算 ahead”口径，且只有横向让位，没有走路动画。

## 5. e2e（`tests/e-npc-runtime-e2e.mjs`，72/72 PASS）

命令：`node tests/e-npc-runtime-e2e.mjs`（默认 `OPENWORLD_URL=http://127.0.0.1:4180`；输出 `evidence/e-npc-runtime-e2e.json` + 2 png + log）。

| 组 | # | 关键断言 |
|---|---:|---|
| boot | 3 | ready / API 存在 / enabled default、source default、size 30、rosterId |
| counts | 18 | 08:00 boot 20 active / 9 visible；主街中心 18 visible ≥12、5 named 全可见；10:00 27 active/23 visible；11:00 26/22；18:30 17/15；03:00 0/0；hidden reasons（off-shift/out-of-range/budget）；API disable→0 / re-enable→16；回到 10:00→23 |
| active | 18 | stall→meal 颜色+pose（s 1705→1706.6, lat −1.2→−0.78, Δxz 1.65 m）；closeStall 颜色+pose（s 1768→1768.9, lat −1.3→−1.55）；avoidance yield/release；5 named 全可见 |
| lod | 15 | 08:00 3/1/14；10:00 fresh 3/4/16；1660→14 (3/2/9)；1760→23；tier set 随相机 s 改变；hysteresis applied true/false；maxVisible 12→12 visible/11 budget hidden；恢复 23 |
| mesh | 3 | total 120；boot 11 enabled；main 21；10:00 26；03:00 全 0；`enabled = full*2 + reduced + billboard` |
| avoid / hud / shot / errors | 7 | avoidance count 和 active 相等；HUD `23 可见 · 27 在岗`；2 张截图 >100 KB；console/page/api errors 0 |
| cfg12 | 5 | `?npcs=12`：source query、override 12、visible 12、inView 23、budget hidden 11、mesh 15 |
| cfg0 | 3 | `?npcs=0`：npcPopulation() null、B4 npc() 仍 null、errors 0 |

**截图证据**：
- `evidence/e-npc-runtime-market-10h.png`（10:00 主街中心：HUD “23 可见 · 27 在岗”，街上可见橙色 stall 柱/面）
- `evidence/e-npc-runtime-market-1830-closing.png`（同机位 18:30：HUD “15 可见 · 17 在岗”，closeStall 变紫色并挪位）

**真浏览器**：Playwright + Chrome headless（同 c-slice：`--use-angle=d3d11`）；主 page 默认页 + `?npcs=12` 新 context + `?npcs=0` 新 context。页面停在 title 时用 `gameplaySetTime`/`teleportAtS` 设置；截图前调用 `startForTest()`（等价点开始、无 pointer lock）露出真实 HUD。全程 consoleErrors=0 / pageErrors=0 / `__openworld.errors()`=[]。

## 6. 单测（`tests/unit/npcPopulationRuntime.test.mjs`，10/10 PASS）

命令：`node --experimental-strip-types --test tests/unit/npcPopulationRuntime.test.mjs`（**未**加入 package.json `test:unit`，避免与并发编辑 package.json 冲突；单独跑 + 日志在 evidence）。

10 条：activity pose（含 clamp）/ 10:00 frame / 03:00 frame / 活动切换色+位 / LOD fresh 分类+预算+maxVisible / hysteresis 粘性（1660 的 tea.03 15.55 m 从 reduced 被 prev full 粘住，full+1 reduced−1）/ 避让 / **09:00–17:00 1440 样本 sweep（min 13 @ 540,1665；全部 ≥12）** / 确定性 + 输入不变 / 与 `buildNpcVisiblePool` 计数一致。

## 7. 回归 + B1 gate 重绑（重要，透明披露）

| 检查 | 命令 | 结果 |
|---|---|---|
| 全量单测 | `npm run test:unit` | **759/759 pass**（698 基线全绿 + e-save-migration 并发加入的 saveMigration 61；我们的 10 条单测独立，不在 759 内） |
| 既有 e2e 链 | `node scripts/check-e2e.mjs` | **CHECK-E2E: PASS**：smoke / probe-state / b6 camera e2e 11/11 / b4 npc e2e 34/34 / **c-slice 308/308** |
| D mainline e2e | `node tests/d-mainline-e2e.mjs` | **450/450 PASS** |
| 新 e2e | `node tests/e-npc-runtime-e2e.mjs` | **72/72 PASS** |
| B1 gate | `npm run check:b1` | **29/29 PASS**（重绑后；18/18 hash、27/27 assertions） |
| typecheck / build | `npx tsc --noEmit` / `npm run build` | exit 0（typecheck 0 字节输出）；build ✓ 1.31 s |

### 7.1 B1 gate：`app.ts` 改动 → S13 `appTsSha256` 单 hash 重绑（照 task-60/62/65/66/67/70/73/78 既有流程）

`src/game/app.ts` 在 `evidence/b1-arc-reparam.json` 的 `inputs.final` 18 个 hash 链里。改 app 后首跑 `check:b1` → **28/29 FAIL**，唯一 blocker `evidence.snapshotChain`：17/18 hash 匹配，mismatch 仅 `appTsSha256: 4e5b218da13a2174 → b96b2f34cd478e99`（metaOk=true, assertionsOk=true）。

处理（**未重跑 546,544 tick 的 B1 walk；world / geometry / collision / nav / visual / probe 证据逐字节未动**）：
- 归档旧 ledger：`evidence/b1-arc-reparam.s13-enpcruntime-archive.json`（sha256 `0738ceb5…`；原 91,798 B）
- 归档改写前 gate report（28/29 pre-amend）：`evidence/b1-gate-report.s13-enpcruntime-preamend-archive.json`（sha256 `71f10aeb…`）
- `evidence/b1-arc-reparam.json` **只改** `inputs.final.appTsSha256` → `b96b2f34…ad86`；`generatedAt`/`lastAmendedAt`/`lastAmendedBy` 更新；追加 `eNpcRuntime` amendment 块（old/new sha、changed 文件、mismatchesBefore、preAmendGate、archive、evidence）与 `status` 尾注。新 ledger sha256 `6ef01dda…`，95,042 B。
- 重跑 `npm run check:b1` → **29/29 PASS**（`evidence/b1-gate-report.json` sha `55968a68…`；同步 `test-results/b1-gate-report.json`）。
- 这次重绑**不声称**新 B1 证据；只证明 app.ts hash 换绑后链自洽。C / D / B gate 的旧快照会因 app hash 变化而 stale，**本轮未重新审计 C/D/B gate**（不是本 task 范围；lead 如需请以各自 gate 脚本重审）。

### 7.2 并发说明

- e-save-migration（task-82）同时在改 `src/core/saveService.ts` 等；他们不碰 app.ts（已对齐）。本轮 `test:unit` 759 = 698 + saveMigration 61；c-slice / d-mainline 450 在其改动后均 PASS。
- 未修改 `package.json`；新增单测不在 `test:unit` 列表。若 lead 要把 `npcPopulationRuntime.test.mjs` 并入 `test:unit`，把路径加到 `scripts["test:unit"]` 末尾即可（预期 769/769）。

## 8. 边界 / 未声称

- **非美术终稿**：marker = 圆柱/球/面片（无贴图、无骨骼、无动画、无最终造型）；24 looks 只体现为身高/头部色，不是 24 套独立模型。
- **不是 E gate PASS**：E-status 的 E-EXIT-1 等仍未清；本任务只补「NPC 人口接 app 的街市可见/活动/LOD/避让」这一块可运行证据。
- 没有新增「起床」第 6 活动；roster 的 shiftTemplates 仍映射既有 5 activity（E-NPC-5 缺口仍在）。
- 没有把 30 人日程塞进 `GameplayController.npcScheduleView`（保留 C 单摊主 1 条 + 308 断言）；population 用 `getNpcActivityAt` 同源 schedule 模板。named 5 人的对白/交互仍未绑定到 marker（无 G 交互）。
- 只在 street（c-slice）生效；stairs / full / dmainline 不 mount（full 的 s 轴与 street 不同，不能直接混用）。
- 未新增存档字段；NPC 位置由 `timeWeather.minuteOfDay` 派生，读档恢复时间天气后自然回到同一活动/位置（本轮未单独做 population reload e2e；c-slice 的 reload 308 通过）。
- 没有多步避让收敛、没有 NPC 间行走/排队；mountain 时段的人直接隐藏，不画到上山段。

## 9. 复现

```powershell
cd D:/project/opensource/shuyou-taishan/openworld
# 需要 dev server: npm run dev  （127.0.0.1:4180）
node tests/e-npc-runtime-e2e.mjs                    # 72/72 → evidence/e-npc-runtime-e2e.json
node --experimental-strip-types --test tests/unit/npcPopulationRuntime.test.mjs   # 10/10
npm run test:unit                                  # 759/759
node scripts/check-e2e.mjs                         # CHECK-E2E PASS (c-slice 308 etc.)
node tests/d-mainline-e2e.mjs                      # 450/450
npm run check:b1                                   # 29/29 (after appTsSha rebind)
npx tsc --noEmit && npm run build
```

## 10. 文件 / hash 清单（本轮最终）

| 文件 | bytes | sha256 前 16 |
|---|---:|---|
| `src/game/app.ts` | 116,676 | `b96b2f34cd478e99` |
| `src/game/npcPopulationFrame.ts` | 16,022 | `294a38cf1a15fba2` |
| `src/game/npcPopulationRuntime.ts` | 21,381 | `bb7e6f0c3a2ade96` |
| `tests/e-npc-runtime-e2e.mjs` | 31,434 | `f9a204dae3bade34` |
| `tests/unit/npcPopulationRuntime.test.mjs` | 13,221 | `82a29f8d02f120a2` |
| `evidence/e-npc-runtime-e2e.json` | 35,711 | `90b8bd657d37a48b` |
| `evidence/e-npc-runtime-market-10h.png` | 1,017,657 | `c29034671ffbb9c8` |
| `evidence/e-npc-runtime-market-1830-closing.png` | 698,212 | `7e134914639fd2cd` |
| `evidence/b1-arc-reparam.json` | 95,042 | `6ef01dda6610c20d` |
| `evidence/b1-gate-report.json` | 54,620 | `55968a680c985769` |
| `world-src/npc/e-npc-roster.json`（未改） | 46,030 | `66daa6a1644a498e` |

完整 hashes / 全部 sample 在 `evidence/e-npc-runtime-summary.json`。

_生成：task-83 · e-npc-runtime · 2026-12-20 · 未执行 git。_
