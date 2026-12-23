# B4 NPC runtime — NpcWalker 接入 app 并实际沿 NavWorld 路径跨 cell 行走

> 任务：**task-60 / b4-npc-runtime**｜日期：2026-12-20
> 依赖：`src/game/npcWalker.ts`（task-57）、`src/nav/navWorld.ts`（S12 all-routes）、`src/game/app.ts`（60 Hz FixedStepClock）。
> 状态：**已接入 app + 浏览器 e2e 34/34 PASS**；B1 gate 29/29、`check:e2e` PASS 保持；**B4 整体仍不宣称通过**（剩余：动态障碍/净空、NavMesh、增量加载等）。

## 0. TL;DR

| 项 | 结果 |
|---|---|
| 新模块 | `src/game/npcRuntime.ts`：`NpcRuntime`（`NPC_RUNTIME_SCHEMA = 'npc-runtime-v1'`）— NavWorld path → NpcWalker 的 app 侧宿主 + JSON snapshot |
| app 接线 | `src/game/app.ts`：`fixedTick` 与 `simulate()` 每 fixed tick 调 `stepNpcFromLoop()`；`?npc=street|stairs|full|1` + `?npcSpeed=` opt-in；`window.__openworld.npc()/npcStart/npcStep/npcPause/npcResume/npcStop` |
| marker | 极简非碰撞 sphere `npc-route-marker`（`[x, y+0.9, z]`，与 walker 同步）；默认不创建 |
| 新 e2e | `tests/b4-npc-e2e.mjs` → **34/34 PASS**，`evidence/b4-npc-e2e.json`；已接入 `scripts/check-e2e.mjs`；`npm run b4:npc:e2e` 可单跑 |
| 新单测 | `tests/unit/npcRuntime.test.mjs` 4 tests；`test:unit` 282 → **286/286** |
| 真实 loop 走测 | `?npc=street&npcSpeed=30`：244 wp / 232.049 m / **465 ticks** / 3 cells / 2 portals，`loopTicks=465 apiTicks=0`，~7.7 s 到达 |
| 2 m/s 确定性边界 | tick **2404**（street-a→b）、**5783**（b→c）、**6962** arrived；telemetry 0 fall / 0 stuck / grounded 6962 |
| 跨 route seam | street(1660)→full(1750)：95 wp / 93.442 m / **2804 ticks**；portal tick 2223、route seam tick 2804（street-b→full-008） |
| 回归 | typecheck exit 0；unit 286/286；`check:e2e` exit 0（+B4 NPC E2E）；B1 gate **29/29**（app.ts hash 重绑）；B6 gate **32 checks: 23 PASS / 5 NOT_DONE / 4 ADVISORY, blockers 5, aggregate 14/14, verdict NOT_PASS** |

## 1. 范围与文件

| 文件 | 变化 |
|---|---|
| `src/game/npcRuntime.ts` | 新增：`NpcRuntime`、`NpcRuntimeStartOptions`、`NpcRuntimeSnapshot`、`NpcRuntimePlanSummary`、`createNpcRuntime` |
| `src/game/app.ts` | 接入 NpcRuntime / marker / query / debug API（见 §2） |
| `tests/b4-npc-e2e.mjs` | 新增：真实浏览器 query + debug API e2e（34 checks） |
| `tests/unit/npcRuntime.test.mjs` | 新增：4 个单测（default spans、loop+API 边界、seam、stop/restart） |
| `package.json` | `b4:npc:e2e` 脚本；`test:unit` 加 `npcRuntime.test.mjs` |
| `scripts/check-e2e.mjs` | b6 camera e2e 之后追加 `tests/b4-npc-e2e.mjs` |
| `scripts/validate-b-gate.mjs` | 新增 `agg.b4.npcE2e`；`agg.checkE2e` 要求 log 含 `B4 NPC E2E: PASS`；`scope.b4` title/detail 更新（仍 NOT_DONE） |
| `docs/gates/B6.md` | §0/§1.1/§4/§5/§6 数字更新 + 新增 §10 task-60 addendum |
| `docs/gates/B4.md` | §11.9 加 task-60 更新注（历史原文保留） |
| `docs/plans/B4-npc-walker.md` | 顶部加 task-60 更新注 |
| `evidence/` | `b4-npc-e2e.json`、B6 report/budget、`b6-check-e2e.log`、S13 archives、B1 ledger/gate report 重绑等 |

未改：`public/data/**`（world contentHash `7dc11b8179f2715b`、sha256 `ecd8561a…` 不变）、`src/nav/navWorld.ts`、`src/game/npcWalker.ts`（task-57 实现原样复用）、player/simulate 逻辑、B1 walk trace/probe/walk-extras。**未执行 git**。

## 2. 接入设计

### 2.1 NpcRuntime（纯，无 Babylon/DOM）

```ts
const rt = new NpcRuntime(navWorld)
const snap = rt.start({ routeId: 'street' })              // findPathBetweenS(defaultSpan) -> NpcWalker
rt.stepFromLoop(1)                                       // 固定 tick（app 调）
rt.step(2404)                                            // 确定性 debug 步进
rt.snapshot()                                            // JSON 可序列化状态
rt.stop()
```

- `defaultSpan(routeId)`：street `sMin+1.3 → sMax-1.2`（=244 wp / 232.049 m / 6962 ticks）、stairs `+0.3/-0.3`（3263 wp / 26345 ticks）、full `+1.3/-1.2`（13039 wp / 305043 ticks）。
- `start()` 支持 `kind:'route'`（`findPathBetweenS`）与 `kind:'across'`（`findPathAcrossRoutes`，`from`/`to` endpoints）；先建新 walker、验证 path 成功后才替换当前 walker（失败返回 `null` 且旧 walker 不变）。
- snapshot 字段：`active,state,tick,position,routeId,cellId,s,waypointIndex,targetWaypointIndex,traveledM,remainingM,distanceToTargetM,plan,telemetry,events,lastTickEvents,lastTick,loopTicks,apiTicks,source,speedMps,dtSeconds`。`loopTicks + apiTicks === tick`。
- 运行时不改 `NavWorld.activeRouteId` / 不写 nav/world 数据 / 不碰 physics。

### 2.2 app.ts

- `fixedTick()` 顶部 + `simulateTicks()` 的每个模拟 tick 调 `stepNpcFromLoop()`：仅当 runtime 存在、`npcAutoStep`、`state==='walking'` 时 `stepFromLoop(1)`，然后同步 marker。
- `?npc=`（`street|stairs|full|1|true|auto|zone`）在 ready/installApi 之后异步 `startNpcFromQuery()`：先 `ensureNavWorld()`（懒加载）→ `NpcRuntime.start({routeId, source:'query', speedMps:?npcSpeed})` → 同步 marker；失败进 `errors` 不阻塞 boot。`?npcSpeed=` 只接受有限正数（默认 2.0 m/s）。
- 默认 off：没有 `?npc` 也没有 API 调用 → 不创建 runtime、不加载 nav、不创建 marker、不 step。
- `window.__openworld.npc()` → `NpcDebugInfo`（snapshot + `enabled,autoStep,marker`）；`npcStart(opts)` async；`npcStep(n)` 同步确定性；`npcPause()/npcResume()` 控制 loop 是否继续推进（e2e 边界断言用）；`npcStop()` 清 walker + `marker.enabled=false`。仅 dev / `VITE_E2E=1` 构建有（同 HAS_E2E_ADAPTER）。
- marker：`CreateSphere('npc-route-marker', {diameter:0.55, segments:8})` + `StandardMaterial`（emissive 橙，disableLighting，isPickable=false）；`marker.position = [walker.x, walker.y + 0.9, walker.z]`；`npc.marker={name,enabled,x,y,z,yOffsetM}`。无碰撞体。

## 3. e2e：`tests/b4-npc-e2e.mjs`（34/34 PASS）

`node tests/b4-npc-e2e.mjs`（需 dev server 4180 或 `OPENWORLD_URL`）→ 写 `evidence/b4-npc-e2e.json`；已包含在 `npm run check:e2e`（`RESULT_LABEL=b6-gate`）。Playwright headless Chrome（同 b5/b6 e2e 的启动参数）。

### A. query opt-in：`?zone=street&quality=standard&npc=street&npcSpeed=30`

- ready 后轮询 `npc()`：enabled/source=query/autoStep=true；plan = 244 wp / 232.049408 m / 465 ticks / cells street-a→b→c / portals 2。
- **没有 debug 快进**：`loopTicks 465 === tick 465`、`apiTicks 0`；72 个采样 trace 观察到 cell 顺序 `street-a → street-b → street-c`（tick/s 单调）。
- 事件：tick 161（wp80, 241→244）与 tick 386（wp193, 580→583）的 cell+portal；`cell,portal,cell,portal,arrived`。
- telemetry：portalsCrossed 2 / cellTransitions 2 / routeTransitions 0 / fallEvents 0 / stuck false / grounded 465/465 / maxOffPathM 0 / maxVerticalErrorM 0 / arrivedAtTick 465。
- 终点 `[-258.293, 242.859, -1777.816]` = plan.endPoint；每个样本 marker 与 position 同步（x/z 相等，y = y+0.9）；console/page/api errors 0。

### B. debug API 确定性（无 query；`npc()` 初始为 null）

- `npcPause()` → `npcStart({routeId:'street'})`（tick 0，244 wp，6962 ticks @2 m/s）→ `npcStep(2403)`（street-a wp79）→ `npcStep(1)`（**2404**, street-b, `cell,portal`, 241→244）→ `npcStep(3379)`（**5783**, street-c, `cell,portal`, 580→583）→ `npcStep(1179)`（**6962**, arrived, wp243）。
- telemetry：portals 2 / cellTransitions 2 / fallEvents 0 / stuck false / grounded 6962 / maxOffPathM 0 / averageSpeed 1.99985 / arrivedAtTick 6962；`npcStop()` active false/state null/marker.enabled false。
- 跨 route seam：`npcStart({kind:'across', from:{routeId:'street',s:1660}, to:{routeId:'full',s:1750}})` → 95 wp / 93.4417 m / pathCost 93.6917 / 2804 ticks / routeIds street,full / cells street-a,street-b,full-008；portal tick 2223；**route event tick 2804**（wp94, 301→5260, street-b→full-008, distance 0.40229 m）；routeTransitions 1 / cellTransitions 2。
- `npcResume()` + `npcStart()` → loop 恢复（500ms 后 tick 31, loopTicks 31, apiTicks 0）。

### C. 单测 `tests/unit/npcRuntime.test.mjs`（4 pass）

默认 span（street/stairs/full 的 waypoint/ticks/cells）、loop+API ticks 可加性与边界 tick、跨 route seam 事件、失败 start 不改当前 walker / stop / restart / 非法 step 参数。

## 4. 回归 / 重绑 / B6 blocker 状态

- `npm run test:unit` → **286/286**；`tsc --noEmit` → exit 0。
- `npm run check:e2e` → exit 0，`CHECK-E2E: PASS`；log `evidence/b6-check-e2e.log`（smoke 4/4 + probe-state + b6 camera e2e + B4 NPC E2E 34/34）。
- 附加回归：`tests/probe-nav-allroutes.mjs` 30/30 PASS；`tests/b5-wire-e2e.mjs` 40/40 PASS（输出到 `.tmp/b4-npc/b5-wire-e2e.json`，不覆盖冻结 evidence）。
- B1 gate：改 app.ts → S13 ledger 仅重绑 `inputs.final.appTsSha256`（`7e682473…` → `799d4a6a…`），加 `b4NpcRuntime` amendment；旧 S13 件存档 `evidence/b1-arc-reparam.s13-archive.json` / `evidence/b1-gate-report.s13-archive.json`；重生成 `evidence/b1-gate-report.json` → **29/29 PASS**；ledger sha `091afc5a…`、gate report sha `3d83337e…`。
- B6 gate 重跑：**32 checks = 23 PASS / 0 FAIL / 5 NOT_DONE / 4 ADVISORY，blocking 28，blockers 5，aggregate 14/14，exit 9/12，scope 0/2，verdict NOT_PASS / exit 1**。新增 `agg.b4.npcE2e`（aggregate PASS，绑定 `evidence/b4-npc-e2e.json` 的 `worldContentHash` / `worldV2Sha256` 与 `checks.every(ok)`）；`agg.checkE2e` 要求 log 含 B4 NPC E2E PASS。
- **scope.b4 仍 NOT_DONE**（title/detail 已更新）：in-game NPC nav walking delivered；仍缺：动态障碍/净空过滤、Recast NavMesh（3-lane 路点图 49,665 nodes 不是 NavMesh）、seam 只是 query-level、NavWorld 全量 ~9.85 MB 无增量加载。B 门其他 4 blockers（exit.portals / exit.bridges / exit.midrange / scope.b3）未动。**B 门仍 NOT_PASS。**
- 未重跑 `npm run check`（`world:validate` 会重写 `test-results/world-v2-validation.json` → 动 ledger `validationSha256`）；等价项逐项直接跑。未改 world/geometry/nav。

## 5. 复现

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
# 前提：dev server 127.0.0.1:4180（npm run dev）或设置 OPENWORLD_URL
node tests/b4-npc-e2e.mjs                      # 34/34 -> evidence/b4-npc-e2e.json
npm run b4:npc:e2e                             # 同上（package script）
node --experimental-strip-types --test tests/unit/npcRuntime.test.mjs   # 4 pass
npm run test:unit                              # 286/286
$env:RESULT_LABEL='b6-gate'; npm run check:e2e # smoke + probe + camera + b4 npc -> CHECK-E2E: PASS
node scripts/validate-b1-gate.mjs --json       # 29/29 PASS
node scripts/validate-b-gate.mjs --report evidence/b6-b-gate-report.json --budget evidence/b6-budget-report.json   # exit 1 NOT_PASS (5 blockers)
```

浏览器里手工看：`http://127.0.0.1:4180/?zone=street&quality=standard&npc=street`（默认 2 m/s，约 116 s 走完 232 m；`&npcSpeed=30` 约 8 s），或 devtools 用 `__openworld.npc()` / `npcStart()` / `npcStep()`。

## 6. 明确不宣称 / 边界

- NPC 是**运动学** NpcWalker（3-lane 路点图），无重力/碰撞/Havok、不检查 ColliderProxy、不与玩家/动态障碍碰撞；“0 fall” 是 NpcWalker 的 off-path/drop watchdog，不是物理接地证明。
- 单 NPC / 单 runtime；无多 NPC 调度/避让/朝向动画/LOD；marker 只是 sphere 占位。
- NavWorld 仍是整包加载（~9.85 MB）；NPC 不按 cell gate 流式/卸载。
- 不宣称 B4 整体通过，不宣称 B 门通过（仍 5 blockers）。

## 7. 下一步（不属于 task-60）

1. 动态障碍 / 净空过滤（ColliderProxy 边过滤）→ Recast/更细 NavMesh。
2. 按 cell 的 nav 增量加载 / 卸载；NPC 与 streaming gate 对齐。
3. 多 NPC 调度、避让、朝向/步态、与玩家碰撞体（CONTACT.npc）。
