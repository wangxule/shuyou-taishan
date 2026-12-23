# 阶段 B3 · WorldStreamer v2 设计与迁移方案

日期：2026-12-19 · 状态：**M1+M2 已实现；M3 接入已实现；M4 默认切换 + canonical streaming 已完成（task-52）；M5 停用未删除；B3 整体未验收** · 阶段：B3

> **实现状态（2026-12-19，task-51 / b3-integration）**：下文 §1 的审计与 §2–§11 的设计原文保留不改，只作设计依据。实际落地：`WorldStreamer` core（216 unit）+ `worldContract` / `worldDatabase` 增量 + `scripts/stage-b3-streaming.mjs` → `public/data/world.v2.b3.json`（canonical `world.v2.json` 的 contentHash `9ee23d194051617a` 未动，B1 证据链不被破坏）；`src/game/routeRuntime.ts` + `src/world/streamerLoaders.ts` 把 streamer 接进 street/stairs/full 的加载路径（flag，dev/e2e only）；`validate-world.mjs` 加 B3 V1–V3；app 加 `tickFrame` 与 e2e-only `streamer()/retryStreaming()`。**未做**：M4 默认切换、M5 删除旧流式、UI 重试、2D/室内/HLOD、完整三元组真实数据、基准锁参。**状态、数字、证据、残余项只以 [docs/gates/B3.md](../gates/B3.md) 为准**；本文件其余“验收标准”不是已达成结论。

> **M4 更新（2026-12-19，task-52 / b3-m4-cutover）**：已执行 M4 — canonical `world.v2.json` 现含 `route.streaming`（contentHash 14fc8245e0574982，与原 staged world.v2.b3.json 逐字节相同），`src/game/app.ts` 所有 route 默认走 WorldStreamer v2；B1 证据链 S10 re-freeze **29/29 PASS**。M5：旧 streetWorld/stairsWorld 已停用（app 不引用，dist 无 chunk）但**未删除**（snapshotChain 仍 hash `src/game/stairsWorld.ts`）。未做：完整三元组、UI 重试、2D/室内/HLOD、基准。以 [docs/gates/B3.md](../gates/B3.md) 为准。

范围：审计 `streetWorld.ts` / `stairsWorld.ts` 的 ad hoc streaming 与 `WorldDatabase` / `world.v2` 契约；给出通用 WorldStreamer v2 的模块边界、公共 API、调度 / 租约 / 预算 / 重试设计，以及从现有代码迁移的步骤、测试矩阵与验收标准。

依据：`docs/development-plan.md`（§2.2–2.4、§3 B3、§4、§5.2）、`docs/adr/0001-world-v2-contract.md`、`docs/gates/A.md`、`docs/baseline.md`、`docs/budget-baseline-a.md`、`docs/plans/B1-route-cleanup.md`，以及 2026-12-19 对 `src/world/*`、`src/game/{streetWorld,stairsWorld,app,zone}.ts` 的直接静态审计。

本轮约束：**只新增本文件**；不改既有代码，不运行 build/probe，不做任何 git 写操作。以下"现状"均来自已有文档、已有 `test-results` 证据与静态阅读；"目标 / 验收"是待实现后验证的契约，不是本次工作中已经达成的结果。

---

## 0. 结论摘要

- 现状不是"一个 streamer 两套参数"，而是同一套调度逻辑在两个 zone 文件里各写了一遍且已经漂移（`streetWorld.ts:161-185` / `stairsWorld.ts:184-200`，见 S-01）。`src/world/` 里只有 76 行类型与 48 行数据库，没有 `WorldStreamer` 的实现或接口。
- 关键缺口不是单点 bug，而是**没有层模型、没有分层门禁、没有队列 / 预算 / 租约、没有取消 / 超时 / 重试**：门禁等的是"整 cell 含 visual 加载完"（S-07）；预取只 loop 到 `ci+1`（S-05）；传送后远处旧 cell 在 stairs/full 不卸载（S-06）；失败每 tick 重试（S-10）；无 AbortController（S-12）；卸载只清 tracked meshes（S-14）。
- 目标：新增唯一、引擎无关的 `src/world/worldStreamer.ts`（配 `streamerContract.ts`、`worldFetch.ts` 与 6 个 `LayerLoader` 适配器）。调度、层顺序、去重、租约、预算、重试、事件、快照全部集中在这里；Babylon / Havok / 导航只出现在适配器。App 不再知道 cell 如何加载。
- 核心规则（§2.3 I1–I10、§5.4、§6.1）：`isCovered(s)` 只在所在 cell 的 `requiredLayers`（目标 = gameplay + collision + navigation）全部 committed 时为 true；**任意 required 未就绪不得 step、不得记 fallRespawn**；`visual` 不得先于 required 调度；窗口按 s 距离而非 cell 下标；并发、attempts、timeout、字节预算与 LRU 全部硬计量。
- 迁移：M1 契约 / DB 查询 → M2 纯 core + fake-loader 单测 → M3 适配器 + `ZoneRuntime` façade + `?streamer=v2` 影子开关 → M4 app 收敛 → M5 删除两套 ad hoc streamer → M6 基准锁参 → M7 2D / 室内 / HLOD / switchRoute。任一步不过，关 flag 回旧路径（M5 前不删旧代码）。
- `world.v2` 的最小增量见 §4：`route.streaming.requiredLayers / maxConcurrent / keepBehindM / retry / budgets`，`cell.kind / bounds / deps / prefetch / budgets`。审计快照里 80 个 cell 的 gameplay、navigation、audio、hlod **全为 null**：street / stairs 过渡期只能显式声明 `requiredLayers: ["collision"]`；**B3 门禁验收使用完整三元组的 fixture route**，不把 legacy 降级当作 B3 达标。
- 本文件**不代表 B3 通过**。B1（topmost / 全路线可行走）、B2（ColliderProxy）、B4（navigation）仍是前置；B3 的实现与基准数字尚未产生。

---

## 1. 现状与缺陷

### 1.1 审计快照（2026-12-19 15:16–15:22，Asia/Shanghai）

| 项 | 读到的状态 |
|---|---|
| `public/data/world.v2.json` | 3 routes / 80 cells。`street` 3 cells（1652.6–1897.5；lookahead 85 / unloadBehind 40 / overlap 1.2）；`stairs` 11 cells（8251.5–8890.1；70 / 20 / 1.2；每 cell ≈60.4 m）；`full` 66 cells（0–10412.2；300 / 100 / 1.2；200 m/cell）。**审计窗口内 B1 在并行重建 stairs：15:16 前为 2 cells（8250–8342，55 / 15），随后变为 11 cells**；数值以文件为准，本文件的缺陷与设计不依赖 cell 数。 |
| 层覆盖 | 80 cells × 6 layer 槽 = 480：`visual` 80 个非空、`collision` 80 个非空；`gameplay`、`navigation`、`audio`、`hlod` **全部为 null**（320 个空槽；validator 按 "explicitly null" 警告）。 |
| manifest 缺字段 | 搜索不到 `prefetch`、`budgets`、`bounds`、`deps`、`maxConcurrent`、`timeout`；`kind` 只在 route 级，cell 无 `kind`。`WorldRoute.streaming` 实际只有 `lookaheadM / unloadBehindM / groundOverlapM` 三个数（`worldContract.ts:47`）。 |
| 代码 | `src/world/worldContract.ts` 76 行、`worldDatabase.ts` 48 行；**没有** `WorldStreamer` / streamer 模块。流式状态在 `streetWorld.ts:50-61` 与 `stairsWorld.ts:54-64`；app 接入点 `app.ts:173-189, 216-218, 472-481, 627-632, 687-698`；`zone.ts` 的流式 hooks 全是 optional（30–38）。 |
| 已有基线 | `docs/gates/A.md`：A 门 PASS、四象限 4/4；`docs/baseline.md`："下一 cell 预热、旧 cell 滞后卸载、每 tick 覆盖保护"；`docs/budget-baseline-a.md`：街段首 cell 4.83 MB、十八盘 0.29 MB（A 时两 cell）。 |
| 直接证据 | `test-results/p0-matrix-a-check.json`（street standard）：结束 loaded=`[street-c]`；`load-start street-c @ s=1761.6 (t=10038)` → `ensure-wait street-c @ s=1846.6 (t=10093.6)` → `load-end street-c (t=10146.9)`；`unload street-a @ s=1773.6`（=1733+40）；`unload street-b @ s=1886.6`（=1846.15+40）。即 85 m 提前量在 s≥1761.15 时触发预取、过 cell 尾 +40 m 后卸载；同时暴露出 **该轮 `simulate` 中预取到边界才完成**（见 S-23）。 |
| 测试 | 现有 smoke（四象限 + 限速）、`probe-state`、`probe-reset-stream`、`probe-prod-surface`、unit 5 个；没有 streamer 层单测、故障注入、并发 / 租约 / 预算测试。 |

> 说明：B1 在审计期间并发修改了 `world.v2.json`、`build-world.mjs`、`stairsWorld.ts`、`app.ts`（15:18、15:22 确实发生变化）。上表是本次读到的快照，引用行号以该快照为准。功能结论来自代码结构，不依赖 stairs 是 2 还是 11 个 cell。

### 1.2 现状调用链（AS-IS）

```text
init():
  loadWorldDatabase() → worldDb.route(requestedZone)                         app.ts:173-174
  → requestedZone 为 stairs/full 时 loadStairsZone，否则 loadStreetZone      app.ts:183-189
      → fetch guide → 找 spawn cell → await loadCell(collision+visual)
  → 完成首 cell 后 title；tickStreaming(spawnS) 预热下一个                   app.ts:212-223
每帧 fixedTick:
  isCovered(lastS)? 否 → tickStreaming(lastS); return（不 step）                app.ts:472-475
  player.step(...) → guide.nearest → lastS → tickStreaming(lastS)              app.ts:476-481
simulate(): for each of N×60 ticks: await ensureCoverage(lastS)               app.ts:627-632
resetPlayer(): player.teleport(spawn) → lastS → tickStreaming(lastS)          app.ts:491-502
teleportAtS(): player.teleport → lastS；**不调用任何流式 API**               app.ts:687-698
zone 切换: <a href="?zone=…"> 整页 reload；loader 内没有切换逻辑               app.ts:254-259
```

每个 loader 是一个大闭包：`loaded: Map` / `pending: Map<Promise>` / `events[]` / `currentS` / `disposed`（`streetWorld.ts:50-61`；`stairsWorld.ts:54-64`）。`tickStreaming` / `ensureCoverage` / `isCovered` / `streamingInfo` 只是 `ZoneRuntime` 上的 optional 函数（`zone.ts:30-38`），app 全部用 `?.` 调用。`WorldDatabase` 只做到 `route(id)` / `cell(id)` 的查找（`worldDatabase.ts:11-26`）。

### 1.3 缺陷清单

| ID | 级别 | 观察与证据 | 后果 |
|---|---|---|---|
| S-01 | 高 | **两套实现复制且已漂移**：`street 161–185` vs `stairs 184–200`。street 有 `farAhead`（183），stairs 没有（196–199）；street 只取 `visual.records[0]`（95–97），stairs 遍历全部 records（92–120）；street `bytes` 含 collision 文本（127），stairs 不含（157）；street 有两个查找函数（74–81），stairs 一个（76–79）。 | 修一处漏一处；`full` 用 stairs loader 继承其缺失；`loadedBytes` 跨 route 不可比。 |
| S-02 | 中 | **`src/world` 无 WorldStreamer**，只有类型 + 48 行 DB；`WorldDatabase` 无 `cellAtS` / 区间查询 / URL 解析 / required 层（16–25）；`ZoneRuntime` 流式方法全 optional（zone.ts:30–38）。 | 没有可迁移的公共接口；每个 zone 自定义状态，无法共用测试。 |
| S-03 | 中 | **URL 解析散落且硬编码** `'./data/'`：street 46、89–96；stairs 50、88、93–94；worldDatabase 3。manifest 的 url 语义是"相对 public/data"，但没有 `resolveUrl`。 | 换 base/CDN/子路径就挂；guide 也由各 loader 自己 fetch。 |
| S-04 | 高 | **`isCovered` 把越界 s 夹到端点 cell**（street 74–81、210–212；stairs 76–79、212–214）：`s < sMin` 或 `s > sMax` 仍可能返回 true；`cellAtS` 同样夹取，靠 `guide.atS` clamp 掩盖。 | 越界 / 传送错误时门禁失效；"可走空 cell" 盲区。 |
| S-05 | 高 | **预取最多看下一个 cell**：`for (i = ci; i <= ci+1; i++)`（street 169–175；stairs 188–192），且 `spec.s[0] - s <= lookaheadM` 才启动。`full` lookahead=300 > cell=200 仍只预取下 1 个；目标 100–200 m cell + 150 m 提前量在 s 位于 cell 前段时需要 2 个 ahead。 | 提前量被 cell 长度封顶；跨边界前缓冲不足。 |
| S-06 | 高 | **远距卸载只在 street**：`farAhead` 条件见 street 177–184；stairs/full 只有 `!wanted && s > s[1] + unloadBehindM`（stairs 196–199）。`teleportAtS` / reset 后（app 687–698、491–502）旧 cell 不在 wanted，但 `behindEnough` 也为 false（s 变小）→ 不卸载；要等玩家再次走过其身后。 | 反复传送可无限累积 loaded 的旧 cell（渲染 + 物理）；内存泄漏。 |
| S-07 | 高 | **门禁 = 整 cell 加载完（含 visual）**：`loaded.set` 在 glb 完成之后（street 132–140；stairs 161–166），`isCovered` 只看 `loaded`（210–212 / 212–214），`ensureCoverage` 直接 await 整个 `loadCell`（187–195 / 202–210）。 | 与"gameplay + collision + nav 先于 visual、ensure 只在 required 就绪 resolve"相反；首可玩被大 visual 主导。 |
| S-08 | 高 | **无层模型**：只对 `collision!` / `visual!` 做非空断言（street 89、95；stairs 88、92）；gameplay / nav / audio / hlod 从不读取；顺序固定 collision → visual → 运行时 ground/walls（street 89–124；stairs 88–153）；无 per-layer 状态、进度、失败。 | 无法分层门禁、按层重试，也接不上 B2 / B4 的代理层；缺层直接 TypeError。 |
| S-09 | 高 | **无全局并发上限 / 优先级 / 队列**：tick 的 for 循环直接 `void loadCell`（street 169–176；stairs 188–195）；current 与 next 可同 tick 启动；传送时可叠加。无 `maxConcurrent` 字段或代码。 | 带宽和主线程被非关键层占用；首屏与边界卡顿不可控。 |
| S-10 | 高 | **失败无状态、无退避、无重试 API 或事件**：fire-and-forget catch 只 `console.warn`（street 174；stairs 193）；`pending.delete` 后下一 tick 再次满足条件 → 每帧重试；`ensureCoverage` 直接把 rejection 抛给 simulate（app 627、632）；无 `cell.failed`、无 attempt 计数、UI 无重试入口。 | 失败 = 60Hz 重试风暴或走测直接 reject；用户看到卡死。 |
| S-11 | 高 | **无超时 / stall 检测**：fetch 与 SceneLoader 都可能挂起（street 89–97；stairs 88–109）；pending promise 永不清、`ensureCoverage` 永久 await；无 `stream.stalled`、无 abort signal。 | 弱网下走测挂死，无法提示 / 重试。 |
| S-12 | 高 | **无取消机制**：只有 `disposed` 布尔在 await 后检查（street 135–138；stairs 163）；无 `AbortController`；传送时旧请求继续完成并可能写回 `loaded`（street 139）；`dispose()` 不等 in-flight（266–271 / 261–266）。 | 旧响应回写（stale commit）、重复占用、切场景 / 传送后加载变慢。 |
| S-13 | 中 | **加载非事务**：stairs 顺序 import 多个 visual record（92–120），第二个失败时第一个的 meshes 已留在 scene，无清理；street 在 glb 之后建 bodies，若那里抛错也无回滚；没有 staging / rollback 路径。 | 失败后重试叠加残留对象，泄漏累计。 |
| S-14 | 高 | **卸载不完整**：`LoadedCell` 只收 meshes / ground / bodies / nodes（street 25–33；stairs 31–39）；`gltf.meshes` 之外的 transformNodes、animationGroups、skeletons、particleSystems 等未记录；`mesh.dispose(false, true)` 还会顺带释放材质 / 贴图，若未来共享就伤到别的 cell。没有 AssetContainer，没有清后断言。 | "卸载后清干净"没有保证；B3 按容器 / 资源所有权重做。 |
| S-15 | 中 | **首可玩被首 cell 全量 visual 阻塞**：zone loader 返回前 `await loadCell(first)`（street 216–220；stairs 227–230），app 拿到 zone 后才 title / ready（app 183–223）；进度只来自 SceneLoader 的 visual bytes（street 93–97；app 175–182）。 | 不能先 required 开门再补 visual；不能按层展示进度。 |
| S-16 | 高 | **数据契约缺 B3 字段**：`WorldCell` 没有 `kind / bounds / deps / prefetch / budgets`（worldContract 22–37）；`WorldRoute.streaming` 只有 3 个数（47）；无 `requiredLayers / maxConcurrent / timeout / retry`。manifest 实际也没有这些键（见 1.1）。 | 2D tile、室内 cell、HLOD、required 层、预算都无处表达。 |
| S-17 | 中 | **运行时不做层完整性校验**：validator 离线验 bytes / sha（33–40）与 contentHash（26）；运行时 `loadWorldDatabase` 只核对 routes 的 16 hex contentHash（35–36）和 visual/collision 存在（41–45）；读取 layer 时不等长、不验 sha、不验 schema / format。 | 截断 / 坏包 / 版本错配会被装进场景；B3 要 fetch 校验 + 明确错误码。 |
| S-18 | 中 | **可观测性碎片且不一致**：事件只有 `load-start / load-end / unload / ensure-wait`（street 58–61、140、157、174、192），上限 200 条、t 相对 zone 创建；无 attempt / 失败 / 取消 / stall；`loadedBytes` 口径不一致（S-01）；`glbLoadMs` / `physicsMs` 永远 0（street 238–239；stairs 249）；`stats` 只看首个 cell（street 234–248）；无 peak / budget。 | 不能用于 B3 验收或定位问题。 |
| S-19 | 高 | **teleport / reset / 切换没有 first-class 流程**：`teleportAtS` 只改 player / lastS，不设 anchor、不 ensure、不 abort 旧任务（app 687–698）；reset 仅 `tickStreaming(spawn)`（491–502）；`?zone=` 切换整页 reload（254–259），无 atomic handoff、无失败回退。 | 传送 / 回退安全只能靠下一 tick 门禁兜底，而门禁又夹取（S-04）、旧 cell 不卸（S-06）。 |
| S-20 | 中 | **街段 ground 在运行期由 guide 生成并带 overlap 重建**（street 111–114、275–309）：相邻 cell 各建 `[s0-overlap, s1+overlap]` → seam 有重复碰撞三角；`groundOverlapM` 只在 street 用。B2 将给统一 ColliderProxy；B3 要把 overlap 交给烘焙数据。 | 过渡期 seam 双碰撞 / 抖动；层职责不清。 |
| S-21 | 高 | **无字节预算 / 缓存**：loaded 只增不减（S-06），无 byte cap、LRU、quality 档限制、peak 记录、淘汰优先级；`loadedBytes` 只是统计；没有重下载去重 / JSON 缓存。 | 10.4 km、30+ cells 下不可控；内存只涨不落。 |
| S-22 | 中 | **`ensureCoverage` 每 tick 被 `simulate` 调用**（app 627、632）；已 loaded 时也重新进 `tickStreaming`；`loadCell` 成功后 `loaded.set` 在 loadCell 与 ensureCoverage 两处都写（street 139、190；stairs 164、207）。 | 冗余、状态多写点；B3 需要唯一状态机与幂等 ensure。 |
| S-23 | 中 | **QA 走测不真实驱动流式**：`simulate` 在已加载时每次 `await ensureCoverage` 只消耗微任务；a-check 事件中 `street-c` 的 `load-start` 在 s=1761.6（t=10038），直到边界 s=1846.6 的 `ensure-wait`（t=10093.6）才继续，`load-end` 在 t=10146.9。→ 证据显示该轮 `simulate` 的提前 85 m 预取没有在到达前完成（**机制推断**：同步 tick 循环压住 macrotask，fetch 回调要等边界 await 才执行），边界补等约 53 ms。 | 现有走测既不能证明预取收益，也不能测真实帧驱动的流式延迟；B3 必须有独立的 real-frame / 定时驱动测试。 |

**判读**：S-04、S-05、S-06、S-07、S-10、S-12、S-14、S-19、S-21 是 B3 的红线；S-01~S-03、S-18 在迁移中随新模块消失；S-16 / S-17 由契约增量 + 验证补齐。只修 `tickStreaming` 的索引或 `isCovered` 的 clamp 不能解决门禁、取消、卸载与预算问题。

---

## 2. 目标、范围与不变量

### 2.1 设计范围（B3 实现时的工作面）

**做**：一个引擎无关的 `WorldStreamer` 核心（anchor 计划、优先级队列、层状态机、并发与预算、租约、重试、事件、快照）；`WorldDatabase` 的空间查询；`LayerLoader` 协议与六个适配器（gameplay / collision / navigation / visual / audio / hlod）；`ZoneRuntime` 的临时 façade 与 `app.ts` 接线；2D tile、室内 cell、HLOD、`switchRoute` 的 anchor/lease 语义；迁移步骤与可执行测试矩阵。

**不做（本轮/本设计）**：不改 B1 的源数据 / topmost 决策；不写 ColliderProxy 合同（B2 负责，B3 只定义怎样消费 `layer.format` 与 `record`）；不实现真实导航求解（B4）；不重做玩家 / 相机 / 输入（B5）；不实现 LOD 美术资产或 HLOD 生成器；不引入 PWA 离线缓存（F）；不做 Web Worker / 多线程解码（保留为 loader 内部自由）；不宣称全路线可走或 B 门通过。

### 2.2 设计目标

- **G1 单一所有权**：流式状态只有一份，在 `WorldStreamer` 的 cell registry 里；loader 不维护 loaded map；app 只读快照。
- **G2 分层门禁**：`gameplay`、`collision`、`navigation` 是门禁层（required）；`visual` 是呈现层，后于门禁；任意缺失都可被单独观测、重试、替换。
- **G3 按距离流式**：desired set 由 anchor 的 s 区间 / 2D bounds 算出，不用 cell 下标；支持 100–200 m 御道 cell、2D 宽场地 tile、室内 cell、远景 HLOD。
- **G4 有界与可取消**：并发、attempts、timeout、字节、队列长度都有上限；每次尝试都有 token 与 AbortSignal；迟到结果永不提交。
- **G5 可解释、可测试**：每个状态迁移有事件；核心不 import Babylon / Havok / DOM，Node 单测可用 fake loader + 手动时钟完全驱动。

### 2.3 不变量（实现与验收的红线）

| # | 不变量 |
|---|---|
| I1 | **唯一状态**：`cells` / `layers` / `leases` / `epoch` / `counters` 只存在 `WorldStreamer`；loader 只拥有资源句柄；app 不写 `loaded`。 |
| I2 | **不步进未覆盖**：对当前 `s`，所在 cell 的 `requiredLayers` 未全部 committed，或 `s` 越出 route 范围 → `isCovered(s) === false`；`fixedTick` 必须冻结（不调 `player.step`、不记 `fallRespawn`、不推进模拟时间）。 |
| I3 | **先门禁后视觉**：cell 的 `visual` 不得在其 required 全部 committed 前被派发；活跃窗口内还有任何 required 未完成时，不派发任何 visual；`visual` 永不参与门禁。 |
| I4 | **窗口按 anchor 计算**：desired set = 与 `[s-keepBehind, s+ahead]`（方向感知）相交的 route cell；由 `cell.prefetch` / route.streaming 取数；不是 `ci..ci+1`。 |
| I5 | **有界**：in-flight attempts ≤ `maxConcurrent`；失败 attempts ≤ `maxAttempts`；每 attempt 有 `layerTimeoutMs`；已提交 + 预留字节受预算约束（required 可在告警下超软预算，但必须可见）；LRU 淘汰。 |
| I6 | **可取消且防回写**：每次 attempt 有 AbortController + 自增 token / epoch；状态写入前先验 token 与 epoch；取消 / 超时后的迟到结果立即走 dispose，绝不 commit。 |
| I7 | **租约保护**：`acquire` 的 lease 优先于 anchor 喜好；`lease > 0`、有 ensure 等待者、当前门禁 cell、依赖被需要、transition hold 中的 cell 绝不被淘汰；`release` 只减自己那一份。 |
| I8 | **卸载彻底**：evict 前逐项满足前提；按固定顺序对每个已提交层调一次 `dispose`；dispose 抛错只记账不中断；清后计数归零；重复 evict 幂等。 |
| I9 | **可观测**：所有状态迁移有 typed event（单调 `seq`）；`cell.loaded` 的语义是 required committed（门开），`cell.visualReady` 单独；`stream.stalled` 每段等待只发一次。 |
| I10 | **可测 / 确定**：core 的时钟只由 `tick(dtMs)` 推进，随机只来自可注入的 `random()`；不依赖 `setTimeout`、`requestAnimationFrame`、`performance.now` 做逻辑决策。 |

---

## 3. 目标模块与边界

```text
┌──────────────────────────── App / GameRoot ─────────────────────────────┐
│  guide → anchor(s, dirSign)   ensure / acquire   tick(dt)   events     │
└──────────────────────────────────┬──────────────────────────────────────┘
                                   ▼
                   WorldStreamer  (src/world/worldStreamer.ts)   [pure]
        plan(anchor) → desired set → priority queue → attempts → commit/evict
          leases · retry/backoff · timeout/stall · budgets · events · snapshot
            │                      │                          │
            ▼                      ▼                          ▼
   WorldDatabase          LayerLoader 协议 (6 adapters)   worldFetch
   cellAtS / cellsInS     gameplay | collision | navigation  fetch + sha256
   bounds / deps / URL    visual | audio | hlod              + size + JSON LRU
            │                      │
            │                      ├─ collision → PhysicsWorld (Havok) / B2
            │                      ├─ navigation → NavWorld (B4)
            │                      ├─ gameplay → gameplay services
            │                      └─ visual → Babylon scene (AssetContainer)
```

### 3.1 文件与职责

| 文件 | 性质 | 职责 |
|---|---|---|
| `src/world/streamerContract.ts` | 新 | `StreamLayer`、`Anchor`、`StreamerConfig`、事件、快照、`StreamError`、`LayerLoader` 类型；无运行时依赖。 |
| `src/world/worldStreamer.ts` | 新（核心） | 唯一的调度器：anchor 计划、queued / loading、commit、租约、重试 / 超时、预算 / 淘汰、事件、快照。**不 import @babylonjs/* 或 @babylonjs/havok**。 |
| `src/world/worldFetch.ts` | 新 | `fetchRecordBytes(record, signal)`：AbortSignal、byte 长度 + sha256 校验；可选 JSON 层 LRU；`resolveLayerUrl(baseUrl, record)`；供各 loader 复用。 |
| `src/world/worldDatabase.ts` | 改 | 增加 `baseUrl`、`cellAtS(routeId, s)`、`cellsInS(routeId, s0, s1)`、`cellsInBounds(...)`、`requiredLayers(route, cell)`、`resolveLayerUrl(record)`；保留 `route()` / `cell()`。 |
| `src/world/loaders/{gameplay,collision,navigation,visual,audio,hlod}Loader.ts` | 新 | 各层专属：fetch / decode / 实例化 / 向所属 system 注册 / dispose。只实现 `LayerLoader`，不决定何时加载。 |
| `src/world/routeRuntime.ts` | 新（临时） | `ZoneRuntime` 兼容 façade：`ensureCoverage / tickStreaming / isCovered / streamingInfo` 投影到 streamer；M4 后删。 |
| `src/game/app.ts` | 改 | 从 guide 组 anchor、每帧 `tick(dt)`、`fixedTick` 用 `isCovered` 冻结、两阶段 teleport、订阅事件 / 重试 UI。不再直接抓 cell。 |
| `src/game/routeGuide.ts` | 留 | 只做 s→xyz / nearest（guide 是 boot 期 route 级数据，不是 cell 层，不进 WorldStreamer）。 |
| `src/game/streetWorld.ts`、`stairsWorld.ts` | 缩 → 删 | 搬走 collision builder / guide 等 loader 逻辑后删除；不再持有任何 loaded / pending / events 状态。 |
| `src/game/zone.ts` | 缩 → 删 | `ZoneRuntime` 的 optional 流式 hooks 随 façade 一起退场；guide / spawn / lowestAllowedY 由 route bootstrap 提供。 |
| `scripts/build-world.mjs`、`scripts/validate-world.mjs` | 改（B3 实现步） | 输出并校验 §4 的 additive 字段；legacy `requiredLayers` 过渡声明。 |
| `tests/unit/worldStreamer.test.mjs` 等 | 新 | §10 的 U / I / P 用例。 |

### 3.2 边界规则

- **Engine-free core**：`worldStreamer.ts` 只 import `worldContract.ts`、`worldDatabase.ts` 的类型与 `core/eventBus.ts`。它不知道 Babylon 的 mesh、Havok 的 body、NavMesh；这些都在 loader closure 里。Node 用 `--experimental-strip-types --test` 即可跑（与现有 `core.test.mjs` 同门）。
- **Loader 职责**：`load(input)` 完成 fetch + decode + 实例化，并在成功 resolve 前把资源交到所属 system；失败必须自清 partial；必须传播 `input.signal`（fetch signal；Babylon 导入不能中断也要在 resolve 前检查 `signal.aborted` 并 reject `AbortError`）。`dispose` 幂等、不得抛错拖垮调度（可抛但 seam 捕获记账）。
- **Loader 不得**：自己决定窗口 / 重试 / 并发；自己保存 loaded 表；在 resolve 之后异步改状态；跨 cell 复用未 refcount 的材质 / 贴图（若必须共享，另设带自己引用计数的资源池，不在 B3 默认路径）。
- **System 只接已加载层**：PhysicsWorld 只在 collision 层 `ready` 之后拿到 proxies；NavWorld 同理；Presentation 只在 `visual` commit 后把该 cell 作为当前展示（`cell.visualReady`）；Gameplay 只在 gameplay commit 后注册互动。
- **层格式路由**：`LayerLoader` 注册表按 `layer.format` 选适配器（例：`glb` / `glb-set` → visual；`street-obbs-v1` / `stairs-ramp-rows-v1` / `corridor-ramp-strip-probe-v1` → 过渡 collision；`collider-proxy-v1` → B2 正式 collision）。未知 format 是 `schema` 终态错误，不猜。
- **与 B2 §3.3 对齐**：正式 collision 层 `records.length === 1`，`format` 与 `record.schemaVersion` 都是 `collider-proxy-v1`；loader 校验 `cellId/routeId/s/units/overlapM` 与 manifest 一致后，才为 `proxies[]` 建带 layer/mask 的静态 body；没有任何 fallback 到旧格式或 GLB 的路径。

---

## 4. 数据契约增量（B3 消费，additive）

> 不改 `schemaVersion: "world.v2"`，不要求 B3 这一轮写 `worldContract.ts`。以下字段是**实现 B3 时必须让 build-world 输出、validator 校验、WorldDatabase 读取**的最小集合；未提供时按默认值 / legacy 过渡处理（4.3）。

### 4.1 建议的 JSON 形状（节选）

```jsonc
// route.streaming — 现有 3 个字段保留，其余 additive（数值为起始建议，§8.3）
"streaming": {
  "lookaheadM": 150,
  "keepBehindM": 75,                 // 新名；旧 unloadBehindM 仍读，作别名
  "maxConcurrent": 2,                // 1..3
  "requiredLayers": ["gameplay", "collision", "navigation"],
  "visualLookaheadM": 150,           // 可选；只控制 visual 的最远预取
  "layerTimeoutMs": 15000,
  "stallAfterMs": 3000,
  "evictGraceMs": 2000,
  "teleportHoldMs": 5000,
  "retry": { "maxAttempts": 3, "baseMs": 400, "maxMs": 8000, "jitter": 0.2 },
  "budgets": { "maxVisualBytes": 33554432, "maxTotalBytes": 50331648 }
}

// cell — 在现有 id/title/routeId/s/contentHash/layers/stats 之外：
{
  "id": "route.1700_1800",
  "kind": "route",                   // route | plaza | interior | hlod；缺省 route（过渡）
  "s": [1700, 1800],                 // kind=route 必填；plaza/interior/hlod 可空
  "bounds": { "min": [0, 0, 0], "max": [10, 4, 20] },  // plaza/interior/hlod 必填；route 可选
  "deps": [],                         // 先决 cell id（required 层必须已 committed）；缺省 []
  "prefetch": { "aheadM": 150, "keepBehindM": 75 },  // 当 anchor 位于本 cell 时覆盖 route.streaming
  "budgets": { "maxVisualBytes": 10000000, "maxTotalBytes": 12000000 }, // 可选：单 cell 上限/报告
  "layers": { "visual": { "...": "同现有 WorldLayer" } }
}
```

### 4.2 字段语义

| 字段 | 语义 | 默认 / 过渡 |
|---|---|---|
| `route.streaming.requiredLayers` | 门禁与 `ensure(cellId)` 默认要等的层；必须含 `collision`，必须是 `StreamLayer` 子集；要成为完整门禁时 = gameplay + collision + navigation。 | 缺省视为完整三元组；legacy route 必须**显式**给 `["collision"]`（见 4.3）。 |
| `route.streaming.lookaheadM` | 沿行进方向的前方预取距离（沿 s 的米数）。 | 150（B3 起始）；当前 85 / 70 / 300 继续读。 |
| `route.streaming.keepBehindM` | 行进反方向的身后保留距离；决定 hysteresis 与回退命中。 | 75（50–100 中间）；没有它时读旧 `unloadBehindM`；两者同时且不等 → validation error。 |
| `route.streaming.maxConcurrent` | 全局 in-flight attempt 数（slot = cell×layer）。 | 2；clamp 1..3；0 / >3 → validation error。 |
| `route.streaming.visualLookaheadM` | 只限制 visual 层能提前多远预取（required 仍按 lookaheadM）。 | 缺省 = lookaheadM。 |
| `route.streaming.retry` / timeouts / grace / hold | 见 §7、§8.3 的起始默认。 | 缺省取 `StreamerConfig`；构造参数可覆盖（测试 / 质量档）。 |
| `route.streaming.budgets` | 全局字节预算（已提交 + 预留）。 | 见 §8.3；质量档可覆盖。 |
| `cell.kind` | anchor 选择与门禁范围：`route` 按 s；`plaza` 按 bounds；`interior` 仅显式 anchor；`hlod` 只做展示。 | 缺省 `route`（兼容当前 80 cell）。 |
| `cell.bounds` | XZ 用于 point anchor；Y 只做调试 / 视锥，不参与覆盖判定；半开约定见 §6.2。 | 非 route kind 必填（validation）。 |
| `cell.deps` | 本 cell 的 required 要等这些 cell 的 required committed 后才调度；这些 dep 在依赖者存活期间受保护。同 route 内引用；循环 → validation error。 | `[]`。 |
| `cell.prefetch` | 仅在 anchor 的当前 cell 就是本 cell 时，覆盖 route 的 ahead / keepBehind（按 s 的窗口）。 | 用 route.streaming。 |
| `cell.budgets` | 单 cell 字节上限 / 报告用；不削弱门禁。若 `record.bytes` 之和超过则 validator 警告。 | 可选。 |
| `layers.*.records[]` | 语义不变：url 相对 manifest 数据目录、bytes、sha256、schemaVersion；`format` 在 layer 上。**B3 把一层的全部 records 当一个原子 attempt**：全成功才 commit。 | 多 record 的 navigation tile / visual set 适用。 |

### 4.3 legacy 过渡：`requiredLayers` 与当前全 null 的层

- 审计快照：80 / 80 cell 的 `gameplay`、`navigation`、`audio`、`hlod` 都是 null。若把"三元组"当唯一合法默认，当前 street / stairs 一步也走不了；若悄悄忽略缺失层，又会把降级伪装成已实现。
- 处理：**显式数据声明**。B3 实现时 `build-world.mjs` 给当前 street / stairs / full 输出 `streaming.requiredLayers: ["collision"]`（可另加 `"legacyRequired": true` 供 validator 告警），validator 对这些 route 发 `legacy-steps-missing` 警告；`WorldDatabase` 对 `requiredLayers` 中声明了但层为 null 的 cell → 直接 validation error（`missing-required-layer`）。
- 因此，过渡期 `ensure(cell)` 只等 collision；`isCovered` 只按 collision 判定。**这不是 B3 的门禁验收状态**：B3 的验收用例必须用一份含完整 gameplay + collision + navigation 层的 fixture route，证明"三者缺一不 resolve、不 isCovered"。B4 交付 nav 层、gameplay 层落位后，street / stairs 必须切回完整三元组，否则 B 门不通过。
- `requiredLayers` 是集合，与列表顺序无关；同 band 的层排序使用固定 `layerRank`（gameplay → collision → navigation）。`ensure(cell)` 默认 = 该集合；`ensure(cell, ["collision","visual"])` 会按 §5.3 层闭包再带上 required 先决（三元组时 = gameplay + collision + navigation + visual）。

### 4.4 validator 增量（B3 实现步；现在不改脚本）

| 规则 | 内容 |
|---|---|
| V1 | `route.streaming` 的数值域：lookaheadM ≥ 0；keepBehindM ≥ 0；maxConcurrent ∈ [1,3]；maxAttempts ∈ [1,5]；timeout / stall / grace / hold ≥ 0；`keepBehindM` 与旧 `unloadBehindM` 同在且不等 → error。 |
| V2 | `requiredLayers` ⊆ 6 层；必须含 collision；其中每层在 route 的每个 cell 都非 null；缺 → error。legacy 例外只允许 `["collision"]`，并记 warning。 |
| V3 | `cell.kind` ∈ {route, plaza, interior, hlod}；route 必须有合法 `s`；plaza/interior/hlod 必须有合法 `bounds`（min < max）。 |
| V4 | `deps` 引用的 cell 存在、同 route、非自身、无环（DFS 检环）。 |
| V5 | `prefetch` 数值合法；`budgets` ≥ 0；`cell.budgets` 小于 `layers.*.bytes` 总和时 warning。 |
| V6 | 现有规则保留：s 连续且有序、cell id 全局唯一、contentHash、record bytes / sha / schemaVersion、layer.bytes = Σ records.bytes。 |
| V7 | 新 kind 的 anchor 参照完整性：`hlod` 的覆盖范围（s 或 bounds）不与其 kind 矛盾；`interior` 不走 route anchor。 |

---

## 5. 公共 API

### 5.1 核心类型（示意，签名以最终实现为准）

```ts
export type StreamLayer = "gameplay" | "collision" | "navigation" | "visual" | "audio" | "hlod"
export const GATE_LAYERS: readonly StreamLayer[] = ["gameplay", "collision", "navigation"]

export type Anchor =
  | { kind: "route"; routeId: string; s: number; dirSign?: 1 | -1 }   // dirSign 缺省 +1
  | { kind: "point"; routeId?: string; x: number; z: number; radiusM?: number }
  | { kind: "cells"; routeId?: string; cellIds: string[] }

export type DemandPriority = "critical" | "high" | "normal" | "low"
export type LoadBand = "gate" | "ahead-gate" | "current-visual" | "ahead-visual" | "preload" | "idle"

export interface StreamerConfig {
  lookaheadM: number; keepBehindM: number; visualLookaheadM: number; maxConcurrent: number
  maxAttempts: number; retryBaseMs: number; retryMaxMs: number; retryJitter: number
  layerTimeoutMs: number; stallAfterMs: number; evictGraceMs: number; teleportHoldMs: number
  anchorEpsilonM: number; tickBudgetMs: number; maxVisualBytes: number; maxTotalBytes: number; jsonCacheBytes: number
}

export interface LayerLoadInput {
  cell: WorldCell
  layer: StreamLayer
  format: string
  records: ReadonlyArray<WorldLayerRecord & { resolvedUrl: string }>
  attempt: number                                      // 1-based
  signal: AbortSignal
  onProgress(loadedBytes: number, totalBytes: number): void
}
export interface LayerLoader<R = unknown> {
  load(input: LayerLoadInput): Promise<R>
  dispose(resource: R, info: { cellId: string; layer: StreamLayer }): void | Promise<void>
  validate?(resource: R, input: LayerLoadInput): void
}
export type LayerLoaderMap = Partial<Record<StreamLayer, LayerLoader>>

export interface CellReady { cellId: string; layers: readonly StreamLayer[]; bytes: number; ms: number }
export interface CellLease {
  readonly id: number; readonly cellId: string; readonly owner: string
  readonly layers: readonly StreamLayer[]; readonly ready: Promise<CellReady>
  readonly released: boolean; release(): void
}
export interface StreamRequest {
  readonly id: number; readonly cellId: string; readonly layers: readonly StreamLayer[]
  readonly promise: Promise<CellReady>; cancel(reason?: string): void
}
export interface PreloadTicket { readonly cells: readonly string[]; readonly settled: Promise<void>; cancel(): void }
export type PreloadItem = string | { cellId: string; layers?: StreamLayer[] }
export type AbortTarget = "all" | string | StreamRequest

export type StreamErrorCode = "http" | "network" | "timeout" | "aborted" | "cancelled" | "superseded"
  | "hash-mismatch" | "schema" | "loader" | "missing-layer" | "route-changed" | "disposed"
export class StreamError extends Error {
  readonly code: StreamErrorCode; readonly cellId?: string; readonly layer?: StreamLayer
  readonly attempt?: number; readonly retryable: boolean
}
```

`StreamerOptions`：`{ db: WorldDatabase; loaders: LayerLoaderMap; config?: Partial<StreamerConfig>; random?: () => number }`。`random` 只用于 jitter；`clock` 由 `tick(dtMs)` 累加，不暴露 `now` 依赖。

### 5.2 事件（`streamer.on(type, fn): () => void`；内部复用 `core/eventBus.ts`）

所有事件带 `seq`（单调递增）与 `at`（内部时钟 ms）。事件只发一次、不会被监听器异常打断；异常进 `stream.error` 并计数。

| 事件 | 触发点 | 关键字段 |
|---|---|---|
| `cell.requested` | 某 cell 首次因 demand 进入 queued | `cellId, layers, cause` |
| `layer.start` | attempt 被派发 | `cellId, layer, attempt, band, bytes` |
| `layer.ready` | 层 commit（资源已注册） | `cellId, layer, attempt, ms, bytes` |
| `layer.failed` | attempt 失败（含将要重试） | `cellId, layer, attempt, code, terminal, retryInMs?` |
| `cell.loaded` | **required 全部 committed → 门开**（不等于 visual 到了） | `cellId, requiredLayers, bytes, ms` |
| `cell.visualReady` | visual 层 commit | `cellId, ms` |
| `cell.failed` | 某个 required 层达到终态 | `cellId, layer, code, attempts, message` |
| `cell.cancelled` | queued / loading 被 abort 或 anchor 撤掉 | `cellId, layer?, reason` |
| `cell.evicted` | 卸载完成 | `cellId, bytes, reason` |
| `stream.stalled` | 当前 anchor 门禁缺层等待 ≥ `stallAfterMs`（每段等待一次） | `anchor, waitingFor: {cellId, layer}[], waitedMs` |
| `stream.budget` | 预算压力导致跳过或淘汰 | `loadedBytes, reservedBytes, budgetBytes, skipped` |
| `stream.idle` | 队列与 in-flight 清空（边沿一次） | — |
| `stream.error` | 监听器 / dispose 等非致命异常 | `phase, message, cellId?` |

**`cell.loaded` 语义约定**：本设计中它表示"可通行就绪"（所有 required committed），不是"所有层都到了"。visual 到位用 `cell.visualReady`。任何 UI / 测试断言门禁只看 `cell.loaded` / `isCovered`。

### 5.3 方法表

| API | 签名（简） | 语义 |
|---|---|---|
| `setAnchor` | `setAnchor(a: Anchor, o?: {teleport?: boolean; holdPreviousMs?: number}): void` | 设 anchor；每 tick 可调，内部按 `anchorEpsilonM` 去抖。`teleport:true` 时 epoch++、撤旧窗口外任务、hold 旧 cell（§6.6）。`route` anchor 的 s 越界 → `RangeError`。 |
| `request` | `request(cellId, o?: {layers?: StreamLayer[]; priority?: DemandPriority; reason?: string}): StreamRequest` | 底层 demand：缺省 `layers = requiredLayers(cell)`；`promise` 在请求层全部 committed 时 resolve；`cancel()` 撤 demand（无人再要 → queued 删 / loading abort），promise 以 `cancelled` reject。ticket 在 resolve 后仍保活，直到 `cancel()`。 |
| `ensure` | `ensure(cellId, layers?: StreamLayer[], o?: {signal?: AbortSignal; priority?: DemandPriority}): Promise<CellReady>` | 一次性：`request` + await + finally `cancel`。默认 required 全套，**只在请求层全部 committed 时 resolve**。终态失败 reject `StreamError`；需 `retry(cellId)` 后再 ensure。`signal` abort → reject `aborted`。成功后不保活。 |
| `acquire` | `acquire(cellId, owner: string, o?: {layers?: StreamLayer[]; priority?: DemandPriority}): CellLease` | 同步登记 lease（refcount）+ critical demand；`lease.ready` 在 `layers`（缺省 required）committed 时 resolve。未 release 前不因任何原因淘汰。 |
| `release` | `release(lease: CellLease): void` | 只释放该 lease 自己的一份，幂等；重复调用 / 过期 lease 不重复扣减。释放后不立即卸载，由窗口 / grace / 预算决定。 |
| `preload` | `preload(cells: PreloadItem[], o?: {layers?: StreamLayer[]}): PreloadTicket` | 投机需求，最低 band B4。**不**随 anchor 窗口变化自动取消：持久到 `cancel()` / dispose / switchRoute，或被预算压力优先丢弃（丢弃不算失败，settled 仍 resolve）。`layers` 缺省 required（含层闭包）；`settled` 永不 reject。 |
| `tick` | `tick(dtMs: number): void` | 唯一时间驱动；每帧一次，clamp 0..250 ms。不 await、不阻塞。执行顺序见 §6.1。 |
| `abort` | `abort(target?: AbortTarget, reason?: string): void` | 取消非 lease 的 queued / loading；不卸载已 ready 层；**不改 anchor**。anchor 仍需的层下一 tick 会重新排队（abort 是"打断重来"，不是卸载）；要停派发用 `pause`，要撤需求改 anchor / release。 |
| `retry` | `retry(cellId: string, layer?: StreamLayer): void` | 清终态失败与退避，让失败层立即重新排队（若仍被 anchor / lease / request 需要）。ready / loading 时 no-op。之后重新 `ensure` 或等 lease.ready。 |
| `on` / `events` | `on<K extends keyof StreamerEventMap>(type, fn): () => void` | 订阅 §5.2 事件；`events` 为 `EventBus<StreamerEventMap>`。 |
| `isCovered` | `isCovered(s: number): boolean` | 严格门禁（§5.4）；越界 → false；不看 anchor 是否就在 s。 |
| `isCoveredAt` | `isCoveredAt(x: number, z: number): boolean` | 2D tile 的等价门禁（`plaza` cell 的 bounds 包含点且 required ready）。 |
| `getLayer` | `getLayer<T>(cellId: string, layer: StreamLayer): T?` | 只返回已 committed 的层资源；未 ready / 已 evict → undefined。仅 system / 测试用。 |
| `teleport` | `teleport(anchor: Anchor, o?: {holdPreviousMs?: number}): Promise<CellReady>` | `setAnchor({...anchor, teleport:true})` + `ensure(current cell required)`；旧 cell 在成功前 hold（§6.6）。 |
| `switchRoute` | `switchRoute(routeId: string, anchor?: Anchor): Promise<CellReady>` | 新 route required 就绪后再卸旧 route；失败保留旧 route（§6.6）。 |
| `pause` / `resume` | `pause(reason?: string): void` / `resume(): void` | 停 / 恢复派发（已 loaded 层保持；pause 时不推进退避 / 超时时钟，见 §7.1）。 |
| `snapshot` / `state` | `snapshot(): StreamerSnapshot` / `state(cellId): CellSnapshot?` | 只读数据：loaded / pending / failed / leases / bytes / counters / last events。 |
| `whenIdle` | `whenIdle(): Promise<void>` | 无 queued / loading / 未到期退避时 resolve（测试与切场景用；不等待 anchor 的未来需求）。 |
| `dispose` | `dispose(): Promise<void>` | pause → abort all → 等 in-flight 落定（有界）→ 强制卸全部 cell（含 lease，lease 变 stale）→ 清监听；幂等；之后 tick / 请求 no-op。 |

补充：`ensure` / `acquire` 若遇到任何请求层已是终态失败，立即以同一 `StreamError` reject（不自动重试）；`retry(cellId)` 后再来。`request` 的 `priority` 缺省 `normal`；`ensure` / `acquire` 的 `priority` 缺省 `critical`。`ensure` 的显式 demand 不会因 anchor 移走而取消（它是一次显式请求）；anchor 移动只取消 anchor 自己的需求。

**层闭包（先决补齐）**：`demandLayers(cell, requested)` = `requested`；若 requested 含任何非 required 层（visual / audio / hlod），则把该 cell 的 `required(cell)` 一并加入先决，否则按 I3 永远等不到调度。`ensure` / `acquire` / `request` / `preload` 缺省 `requested = required(cell)`。所以 `ensure(cell, ["visual"])` 实际等待 `required ∪ visual`；`ensure(cell, ["collision"])` 只等 collision（required 的子集不自动补其它 required，门仍看全 required；这是给只想确认 collision 的 system 用的）。

### 5.4 门禁语义（正式定义）

```text
required(c)  = route.streaming.requiredLayers ?? ["gameplay", "collision", "navigation"]
cellAtS(routeId, s):
  s < route.sMin || s > route.sMax → null
  s === route.sMax → 最后一个 cell                    // 端点闭区间
  else → 满足 c.s[0] <= s < c.s[1] 的唯一 cell       // 边界归下一个 cell
isCovered(s) = cellAtS(activeRouteId, s) != null
               && required(cell).every(l => layerState(cell, l) === "ready")
```

- `ensure(cell)` 的默认层 = `required(cell)`；`ensure` 只在**调用方请求的层**全部 ready 时 resolve。注意：`ensure(cell, ["collision"])` 不代表门已开——门永远看 `required(cell)`。B3 验收要求 `required` 为完整三元组。
- `visual`、`audio`、`hlod` 绝不参与门禁；`isCovered` 不使用它们。
- `fixedTick` 协议：`if (!streamer.isCovered(lastS)) { freeze; updateAnchor; return }`——不调用 `player.step`，不记 `fallRespawn`，不推进模拟；输入清零 / 保持。下一 tick 再试。**禁止**用 `guide.atS` 的 clamp 或 `cellAtS` 的夹取掩盖越界（修 S-04）。
- 严格越界：`s < sMin` 或 `s > sMax` → false（`teleport` 越界先由 app 校验；`setAnchor` throw）。
- `isCoveredAt(x,z)`：找 `kind === "plaza"` 且 bounds 包含 `(x,z)` 的 cell，`required` 全 ready → true；无 tile / 越界 → false。
- 只要 required 缺一层，`isCovered` 就 false；若 required 声明了但 manifest 为 null → 在 `WorldDatabase` 验证期 / 首次请求时 `missing-layer` 终态错误，绝不静默通过。

### 5.5 用法示意

```ts
// Boot：先等门禁层，再进 title；visual 继续在后台流（除非 title 需要）
const db = await loadWorldDatabase()
const streamer = new WorldStreamer({ db, loaders })
streamer.on("cell.failed", (e) => showRetry(e.cellId, e.code))
streamer.on("stream.stalled", (e) => showLoading(e.waitedMs))
const startAnchor = { kind: "route", routeId: "street", s: spawnS } as const
streamer.setAnchor(startAnchor)
await streamer.ensure(cellAtS(spawnS).id)              // 只等 required

// 每帧：导 anchor（可每 tick 调）→ tick 推进计时/调度
function frame(now: number) {
  const dt = Math.min(250, now - lastNow); lastNow = now
  streamer.setAnchor({ kind: "route", routeId, s: lastS, dirSign })
  streamer.tick(dt)
  // … render
}

// 固定 tick 门禁：不可步进时冻结，而不是 respawn / 穿地形
if (!streamer.isCovered(lastS)) { freezeInput(); return }
const snap = player.step(intent, FIXED_DT); lastS = guide.nearest(snap.x, snap.z, lastS).s

// 物理 / 导航等 system 可以拿 lease 保护自己正在用的层
const lease = streamer.acquire(cellId, "physics", { layers: ["collision"] })
await lease.ready; /* … */; streamer.release(lease)

// 传送：两阶段（见 §6.6），旧 anchor 由调用方保存
const ticket = streamer.teleport({ kind: "route", routeId, s: targetS })
freezePlayer(); await ticket; player.teleport(target); lastS = targetS
```

`WorldState.streaming` 的兼容投影由 `routeRuntime.ts` 负责（§9 M3）：`current` = 当前 anchor cell；`loaded` = snapshot.loaded；`pending` = pending 的去重 cellId；`loadedBytes`；`cells` = route.cells.length；`events` 由新事件映射为旧的 `load-start / load-end / unload / ensure-wait` 形状（过渡期）；M4 完成后 HUD 直接读新 snapshot。

---

## 6. 调度：层顺序、窗口、租约、卸载、传送

### 6.1 分层加载顺序与优先级

**层 tier 与门禁**：

1. `T0 = requiredLayers`（目标 gameplay → collision → navigation）。三者都是门禁层，**全部 committed 才 `cell.loaded` / `isCovered` true**。
2. `T1 = visual`。**cell 级**：本 cell 的 required 未全 ready → 不发 visual。**窗口级（gate-first）**：活跃窗口里只要还有任何 required（B0 / B1）queued 或 loading，就不派发任何 visual。
3. `T2 = audio`，`T3 = hlod`：永不参与门禁；正常排在 visual 后。例外：teleport 时可用显式 `request(cell, {layers:["hlod"], priority:"critical"})` 作为过渡画面（§6.6）。

**调度 band（同一时刻按这个顺序取任务）**：

| 顺序 | band | 任务 | 抢占规则 |
|---|---|---|---|
| 0 | B0 gate | 当前 anchor cell 的缺失 required；`ensure` / `acquire` 的 critical demand 层 | 最优先；无空 slot 时可 abort B3/B4 的 in-flight 投机任务腾位 |
| 1 | B1 ahead-gate | 活跃窗口内其它 cell 的 required（近→远） | 在 B0/B1 全部排空之前**不派发任何 visual** |
| 2 | B2 current-visual | 当前 cell 的 visual（以及可选的当前 hlod） | 仅当该 cell required ready；in-flight 不被抢占（默认） |
| 3 | B3 ahead-visual / audio | 窗口内其它 cell 的 visual（距离↑）、当前 audio | 可被 B0/B1 抢占（若还没 in-flight 或 slot 不足） |
| 4 | B4 speculative | 显式 preload、behind 的重新预热、远 hlod | 首批被取消 / 抢占 |

**排序 key**：`[band, layerRank, distanceToAnchor, seq]`；`layerRank = gameplay 0, collision 1, navigation 2`（同 band 内 canonical 顺序）；distance = cell 区间到 anchor s 的距离（2D 用 AABB 距离）；seq 入队序号保证 FIFO 公平、防饿死。

**并发**：`maxConcurrent` 缺省 2、硬上限 3；一个 slot = 一次 `cell × layer` attempt（不是 record，不是 cell）。`maxConcurrent=1` 时必须严格按 gameplay → collision → navigation → visual 启动；>1 时允许 T0 的层并行（例：2 个 slot 先 gameplay + collision，任一完成后 navigation，然后才 visual）。

**抢占**：`B0/B1` 等待且无空 slot 时，按 band 从低到高选 in-flight 的 B4 → B3 任务 `abort("preempted")` 腾位（取消不是失败、不占 attempt）；B2 当前 visual 默认不被抢。被抢的任务若仍在窗口内，之后的 tick 重新入队。`preempted` 计入 counters，事件 `cell.cancelled reason="preempted"`。

**Admission（伪代码）**：

```text
canDispatch(task):
  if task.layer in required(task.cell): return true
  if task.cell.required not all ready: return false
  if any required task in active window is queued/loading: return false   // gate-first
  if task.layer == "visual" and task.cell.s[0] > anchor.s + visualLookaheadM: return false
  return budgetOk(task)
```

**`tick(dtMs)` 的一个合理实现顺序**（全部同步，不 await）：

```text
1  clock += clamp(dtMs, 0, 250); if disposed → return
2  if anchorDirty: planDesired(); anchorDirty = false      // §6.2
3  合并 demand（anchor / request / ensure / lease / preload）；对不再被需要的 queued 取消、loading abort
4  到期退避 → queued；超时的 attempt → abort + 记一次失败 / 退避
5  eviction 候选（出窗过 grace、预算压力）；stall 检测（§7）
6  while active < maxConcurrent: task = pickBest(admitted queue); 若无 → break; dispatch(task)
7  清空且曾经忙 → emit stream.idle；更新 snapshot / 计数
```

Layer 的状态机：`idle → queued → loading → ready`；失败 → `backoff → queued`（循环到 attempts 上限）→ `failed(terminal)`；取消 → `idle`；evict → `idle`。一个 `cell × layer` 同时最多 1 个 attempt；多个 waiter 共享同一个 promise（去重）。

一次完整门禁事件的典型顺序（fixture：required 三元组、maxConcurrent=2）：

```text
cell.requested(c0) → layer.start(c0 gameplay) → layer.start(c0 collision)
→ layer.ready(c0 gameplay) → layer.start(c0 navigation) → layer.ready(c0 collision)
→ layer.ready(c0 navigation) → cell.loaded(c0)          // 门开：此时 visual 还没开始
→ layer.start(c0 visual) → layer.ready(c0 visual) → cell.visualReady(c0)
```

### 6.2 anchor plan：窗口、预取、保留

```text
ahead  = anchorCell.prefetch?.aheadM  ?? route.streaming.lookaheadM  ?? cfg.lookaheadM
behind = anchorCell.prefetch?.keepBehindM ?? route.streaming.keepBehindM
                                        ?? route.streaming.unloadBehindM ?? cfg.keepBehindM
if dirSign >= 0:  windowS = [s - behind, s + ahead]     // 缺省 dirSign = +1
else:             windowS = [s - ahead,  s + behind]
desired = { c | c.kind == "route" && c.s[1] > windowS[0] && c.s[0] < windowS[1] }
          ∪ { hlod cells whose s / bounds intersects window }   // 只展示，不 gate
```

- **方向**：`dirSign = sign(玩家速度 · guide tangent)`（由 app 从 guide 算；streamer 不读 guide）。无方向/静止时按 +s。`dirSign` 改变会重算窗口；之前"身后"的 cell 变为"前方"，但它们仍在窗口里 → 不卸载、不重新下载（快速回退命中）。
- **窗口覆盖当前 cell**：`s` 在 cell 内时，窗口必含当前 cell（只要 ahead/behind ≥ 0 且宽度 > 0）。四周到端点时自然截断，不 wrap。
- **按距离而非下标**：100 m cell、s=80、lookahead 150 → 窗口 [5,230] → 含 0/1/2 三个 cell（2 个 ahead），旧 `ci..ci+1` 只会要 0/1（S-05）。200 m cell、s=10、150 → 含 0/1。
- **去抖**：`setAnchor` 可每 tick 调用，但只有 |Δs| ≥ anchorEpsilonM（2 m）或 dirSign 变 / teleport 才重算 desired。anchor 的 s 始终更新（stall 用）。
- **prefetch 语义**：`cell.prefetch` 只在 anchor 的当前 cell 是本 cell 时生效（"从这个 cell 出发看多远"）；`route.streaming.visualLookaheadM` 只收紧 visual 的距离。
- **离开窗口**：queued → 立即取消；loading → 若无其它 demand / lease 就 abort；loaded → 记 `leftAt=clock`，过 `evictGraceMs`（2 s）且无 lease / demand → 淘汰。re-enter 窗口则撤销 `leftAt`。这取代 `farAhead` 特判（S-06）。
- **2D point anchor**：`radius = anchor.radiusM ?? max(ahead, behind)`；desired = `kind === "plaza"` 且 bounds 与 `[x±radius, z±radius]` 相交的 tile，按 AABB 距离排序；`hlod` 同理；不含 route / interior。`isCoveredAt(x,z)` 用点是否在 tile bounds 内判定（约定半开：`min.x <= x < max.x`，`min.z <= z < max.z`，相邻 tile 不重复归属；y 不参与）。方向向量只影响排序权重，不缩小必须覆盖集（避免侧后缺口）。
- **室内 anchor**：`{kind:"cells", cellIds:[...]}` 只显式选择；route anchor **永不**自动选 `kind === "interior"`。进入 / 离开见 §6.6。
- **HLOD**：`kind === "hlod"` 的 cell 以及 route cell 的 `hlod` 层，都只进入展示 band；即使 hlod 已 ready，`isCovered` 仍只看 required。
- **窗口大小与预算**：desired 是"想要"；预算不足时 visual 的 far-ahead 与 preload 会被跳过；required 不受 visual 预算拒绝（§8）。

### 6.3 引用计数与租约

| 来源 | 产生 | 生命周期 | 算 lease / refcount？ | 保活？ |
|---|---|---|---|---|
| anchor 计划 | `setAnchor` → 每次重算 | 随窗口 | 否（desire） | 窗口内；可被预算降级的是 far-ahead visual |
| `request` ticket | 调用 | `cancel()` / dispose | 否（demand） | 是，直到 cancel |
| `ensure` | 调用 | resolve / reject 后自动 cancel | 否 | 等待期间 |
| `acquire` lease | 调用 | `release(lease)` / dispose | **是** | 硬保护 |
| `preload` | 调用 | `cancel()` / dispose / switchRoute；预算可先丢 | 否（soft demand） | 是，直到 cancel；预算可优先淘汰 |
| transition hold | `teleport` | 新 gate ready 或 holdMs 到期 | 否（临时硬保护） | 是（best effort；预算硬顶可先淘汰最旧） |
| `deps` | manifest | 依赖者 loaded 期间 | 否 | 是 |

- **硬保护集合**：`leaseCount > 0`、有 pending ensure / request demand、当前 anchor 所在 cell 的 gate 层、被存活 cell 的 `deps` 引用、transition hold 中。任何预算 / 出窗 / 淘汰都不能动硬保护 cell（dispose 强制除外，lease 会先变 stale）。**软保护**：未取消的 `preload` demand 只防出窗淘汰，预算 / 抢占可先丢弃（丢弃即取消该 preload，settled resolve）。
- **lease 结构**：`Map<leaseId, {cellId, owner, layers}>`；`leaseCount(cellId)` = 活跃 lease 数；`release(lease)`：若 `lease.released` 或已 stale → no-op（不得重复减）；否则标记 released、`leaseCount--`、重新计算需求。`owner` 只是调试标签，不会自动去重同 owner 的两个 lease。
- **release 后不立即卸载**：cell 仍可能因 anchor 在窗口内而保留；出窗后按 `evictGraceMs`；若在窗口内，保持。若 `ensure` 等的 demand 仍存在，也算保护。
- **租约与 anchor 独立**：`acquire("interior.temple", "portal")` 可以在 anchor 仍为 route 时把室内 cell 保活；anchor 移走不会释放 lease。
- **stale lease**：`switchRoute` 成功 / `dispose` 后旧 lease 的 `released` 语义变为 stale；`release` no-op；`lease.ready` 以 `superseded` / `disposed` 拒绝（若还没 settle）。
- **计数**：`snapshot.leases` 列出 `{cellId, owner, leaseId}`；`counters.acquires/releases`；单测断言 release 后计数 0。

### 6.4 卸载安全（unload safety）

**淘汰前提（全部满足才可 evict）**：

1. `leaseCount(cell) === 0`，无 pending ensure / request demand，无未取消的 preload（soft demand；可被预算先丢），非当前 gate cell，非任何存活 cell 的 dep，非 transition hold（或 hold 已到期）；
2. 已出窗口且 `clock - leftAt >= evictGraceMs`，或预算压力被选中，或 route switch / dispose；
3. 该 cell 关联的所有 attempt token 已失效（abort 已发）；不允许还有"晚到可 submit"的 attempt。

**淘汰顺序（固定、可断言）**：

1. 从 registry / 索引移除（后续 `acquire` / `ensure` 会重新排队，不得到旧资源）；置 `evicting`；
2. 依次调用已提交层的 `dispose`：`hlod → audio → visual → gameplay → navigation → collision`（先撤展示与玩法消费，最后撤导航 / 碰撞）；每层 dispose 成功或抛错后都从 registry 删除、记账；抛错捕获 → `stream.error phase="dispose"`，继续；
3. 清 accounting（`loadedBytes -= cell.bytes`），删 cell record，`getLayer` 变 undefined；lease 必须已为 0；
4. `emit cell.evicted`（一次；`reason ∈ behind|far|budget|route-switch|dispose|teleport`）。重复 evict → no-op。

**迟到结果**：attempt 的 token 与当前 cell 的 `loadToken` 不相等（被 abort / 超时 / 已 evict / epoch 变）→ 绝不写 registry；若 loader 已 resolve 返回资源，streamer 调同一 loader 的 `dispose(resource)` 清掉（失败进 `stream.error`），然后丢弃。这条对 `AbortSignal` 不可中断的 Babylon 导入尤其关键（S-12）。

**loader 契约对应**：

- visual 使用 `LoadAssetContainerAsync`（不是 `ImportMeshAsync` + 手工 `gltf.meshes`）→ `container.addAllToScene()` / `removeAllFromScene()` / `container.dispose()`；多 record 的 `glb-set` 逐个 container 记录；创建的 Blob URL 逐个 `revokeObjectURL`。
- 当前 `gltf.meshes` 之外的 transform nodes / animation groups / skeletons / particle systems 必须纳入资源句柄（S-14）。不使用会对共享资源误伤的 `mesh.dispose(false, true)`。
- collision loader 负责所有 `PhysicsBody` / shape / ground mesh 的创建与释放（B2 之后换成 ColliderProxy → PhysicsWorld 的注册 / 注销）；nav loader 负责 tile 注册 / 注销；audio / hlod 同理。
- **不做跨 cell 共享材质 / 贴图**（B3）；若未来做，另设 `SharedResourcePool` 自带引用计数，不混进 streamer。
- **后置断言（测试用）**：evict 后 `scene.meshes / materials / textures / transformNodes / animationGroups / skeletons / particleSystems` 与 `physics bodies` 计数相对装前基线差为 0（允许 engine 固定基线）；streamer `loadedBytes` 回退；`snapshot.loaded` 不含该 cell；`getLayer` 全 undefined。

### 6.5 事件与快照（读模型）

```ts
export interface StreamerSnapshot {
  anchor: Anchor | null; epoch: number
  loaded: string[]
  pending: { cellId: string; layer: StreamLayer; attempt: number; band: LoadBand }[]
  failed: { cellId: string; layer: StreamLayer; code: StreamErrorCode; attempts: number }[]
  leases: { leaseId: number; cellId: string; owner: string }[]
  loadedBytes: number; reservedBytes: number; peakBytes: number; budgetBytes: number
  counters: { attempts: number; retries: number; cancels: number; evictions: number;
              stalls: number; dedupeHits: number; budgetSkips: number; preemptions: number }
  cache: { jsonBytes: number; hits: number; misses: number }
  events: readonly StreamerEvent[]          // ring buffer 200（dev/e2e 读；生产不进 UI）
}
```

快照是纯数据；原地修改不影响内部。HUD / e2e 只读 `snapshot()`，不读内部 Map。

### 6.6 快速回退、teleport、切场景、室内与 2D

**A. 快速往返 / 边界抖动**

- 保留窗口 `keepBehind`（默认 75 m，§4.2）使边界两侧 cell 同时在 desired 里：过界后旧 cell 仍被保留，立即回头不会重新下载、不会 `cell.evicted`。典型：`s=95 → 105 → 95` 多次 → 0 新 load，loaded set 稳定 2 个 cell。
- `evictGraceMs` 2 s 防 anchor 抖动；`dirSign` 翻转只改窗口方向，不卸载仍在窗口的 cell（§6.2）。
- 若某 cell 正在 loading 时被移出窗口后又马上回来：被 abort 的那次不可复活（token 失效），新请求重新排队；不造成 stale commit。

**B. teleport 两阶段**

1. App 保存：旧 anchor、玩家 pose、`lastS`；冻结固定 tick（`freeze=true`：不 `player.step`、不记 fallRespawn）。
2. 调 `streamer.teleport(targetAnchor)`（等价 `setAnchor(target, {teleport:true})` + `ensure(current required)`）：`epoch++`；旧窗口外 queued 立即取消、旧窗口外 in-flight abort；旧已加载 cell 进入 **transition hold**（在 new gate ready 或 `teleportHoldMs` 5 s 之前不被普通出窗淘汰；预算硬顶时先淘汰最旧非当前）；新 anchor 的 current required 以 B0 排队。
3. 返回的 promise 未 resolve 前：`isCovered(targetS) === false` → `fixedTick` 冻结；HUD 可由 `stream.stalled` 显示加载态；可选 `request(hlod)` 作过渡画面（不 gate）。
4. `await` 成功（新 current required 全 committed）→ App 才 `player.teleport(target)` 并 `lastS=targetS`；门开，visual 可继续后台加载。旧 cell 在成功时解除 hold，按窗口 / grace / 预算正常淘汰。
5. 终态失败（reject `StreamError`）→ App 调 `setAnchor(oldAnchor)` 回滚；旧 cell 仍在 hold 内、required 仍 ready → `isCovered(oldS)` 立即 true，恢复原位；显示 `retry` 入口。**不把失败时玩家留在空中 / 不记 fallRespawn / 不写存档。**
6. 连续多次 teleport：新 epoch 取代旧；旧 `teleport()` promise 以 `superseded` reject（或忽略）；旧 attempt 的迟到结果丢弃，只有最后一次 anchor 能打开门禁。
7. `R` 回起点 / fall 后 `resetPlayer` 也走同一流程（不再直接 `player.teleport` + 等下一 tick）。`simulate()` 的 `teleport` 测试通过直接调用 streamer 或等待 `ensure` 后的 `isCovered` 验证。

**C. `switchRoute(routeId, anchor?)`（切场景 / 整 route 切换）**

- 当前实现用整页 reload（app 254–259），B3 提供 in-app 版本：`epoch++`；旧 route 的 demand 暂停但不销毁；新 route anchor 默认 `{kind:"route", routeId, s: spawn.s}`；新 current required 以 B0 加载；**新 gate ready 之后**才 invalidate 旧 lease（变 stale）、`evict(reason="route-switch")` 所有旧 route cell（含 visual），然后 resolve。
- 失败：新 route 的 `ensure` reject；旧 anchor / 旧 cell 保持（不 dispose）；调用方回滚到旧 anchor 并继续保持可玩。只有成功后 emit 旧 cell 的 `cell.evicted`。
- 切换期间新旧 route 的字节会暂时并存：预算按 `maxTotalBytes` 计算；旧 route 非当前 visual 可先被预算淘汰。切换在 loading 态（GameRoot `loading`）执行、暂停模拟，结束后 `playing`。
- 成功后的旧 lease 由 `lease.released` 语义变 stale；旧 route 事件不再发；旧 `ensure` promise 以 `route-changed` reject（若未 settle）。
- 点 `?zone=` 仍可整页 reload（保留为回退路径）；`switchRoute` 是 B5 之后的入口。

**D. 室内独立 cell**

1. 玩家触发 portal：App 保留 route anchor；`const lease = streamer.acquire(interiorId, "portal", {layers: ["gameplay","collision","navigation","visual"]})`；需等 `lease.ready` 才切镜头 / 传送玩家。
2. 成功：`setAnchor({kind:"cells", cellIds:[interiorId]})`（只显式这一组；可加 `deps` 的宿主 cell 保持通过 `acquire(hostId, "portal-host")` 或让 `interior.deps=[hostId]` 自动保护）→ 玩家瞬移到室内。route anchor 永不自动选 interior。
3. 离开：`setAnchor(oldRouteAnchor)`（若 host 仍 lease 保护则立即覆盖）→ `release(interiorLease)`；无 lease 且出窗 → 过 grace 后 `cell.evicted`。
4. 失败：`lease.ready` reject → 留在室外、显示重试；原 anchor 未改，可玩不中断。

**E. 2D 宽场地与 HLOD**

- `anchor.kind="point"`：以 `radiusM`（缺省 max(ahead, behind)）选 `plaza` bounds 相交 tile；`isCoveredAt(x,z)` 判定点所在 tile required；其他同上。B3 先以合成 tile 单测验收，真实数据由 B5 之后提供。
- `hlod`：可作为 route cell 的 `hlod` 层，或独立 `kind:"hlod"` cell（按 s / bounds 选）。只展示、永不门禁；teleport 时可显式提权作过渡画面。B3 不要求真实 HLOD 资产，先做接口与单测。

---

## 7. 撤销、超时与重试

### 7.1 状态与取消语义

| 操作 | queued | loading | 已 ready | 改 anchor？ | 计失败？ |
|---|---|---|---|---|---|
| `abort(cellId)` / `ticket.cancel()` | 删队列，ticket reject `cancelled` | `signal.abort`，ticket reject `cancelled`；anchor 仍要则下 tick 重排 | 不动 | 否 | 否 |
| anchor 移出窗口 | 取消 | 无其它 demand 时 abort | 过 grace 后 evict | 是（`setAnchor`） | 否 |
| `abort("all")` | 全删 | 全 abort | 不动 | 否 | 否 |
| `retry(cellId, layer?)` | — | no-op | no-op | 否 | 清失败 / 退避 |
| `teleport` | 旧窗口外取消 | 旧窗口外 abort | hold 后按规则 evict | 是 | 否 |
| `switchRoute` 成功 | 旧 route 取消 | 旧 route abort | 旧 route 全 evict | 是 | 否 |
| `dispose()` | 全清 | 全 abort + await | 全部 evict（lease stale） | — | — |

- **每次 attempt 的取消**：`AbortController.abort(reason)` → `signal.aborted=true`；loader 必须尽快 reject `AbortError`（或 resolve 后由 token 校验丢弃）。取消**不计失败、不消耗 attempt**；若 demand 还在（anchor / lease），新的 attempt（attempt 从 1 重新计）下一 tick 排队。
- **过期写回防护**：attempt 开始时保存 `token = {epoch, cellGen, layerAttemptId}`；`layer.ready` / `failed` 回调先比对当前 `epoch`、`cell.loadEpoch`、`layer.attemptId`；不匹配就只做资源清理，不写 state、不发 `layer.ready`。
- **`pause()` / `resume()`**：暂停派发（如 gameRoot 非播放态可选），已 loaded 层保持可用；`pause` 时 `tick` 只处理已完成响应与 abort，**不推进退避 / 超时时钟**（实现固定这一选择并单测）。切标签后 `dt` clamp 0–250，不能补 5 分钟的时间。
- **`dispose()`**：`disposed=true` → 所有 attempt abort → `Promise.allSettled` 等（上限 `disposeWaitMs`，建议 2000）→ 依次 evict 所有 cell（含 lease 的；lease 变 stale）→ 清监听。幂等；之后 `tick` no-op、新请求直接 reject `disposed`。避免 unhandled rejection：ticket 的 promise 内部挂一个空 catch（被 await 时仍能收到 rejection）。

### 7.2 错误分类与重试策略

| code | 何时 | 自动重试？ | 说明 |
|---|---|---|---|
| `network` | fetch reject（连接 / CORS / 断网） | 是 | |
| `http` | `!res.ok` | 408 / 429 / 5xx 是；其它 4xx 否 | 终态要带 status 与 url |
| `timeout` | attempt 超过 `layerTimeoutMs` 仍未 settle | 是 | 计入一次失败 |
| `aborted` | 调用方 `ensure` 的 AbortSignal | 否 | 只取消该调用方 demand |
| `cancelled` | `abort()` / 出窗 / preempt | 否 | 不是失败；anchor 仍要则重排 |
| `superseded` | 新 teleport / switchRoute / dispose 取代旧 ticket | 否 | |
| `hash-mismatch` / `schema` | byte / sha / JSON / format / 必需字段不符 | 限一次：丢弃缓存、重新下载；仍失败 → terminal | 防止用坏缓存死循环 |
| `loader` | loader / validate 抛错（非以上） | 是，默认按可重试 | 终态 emit `cell.failed` |
| `missing-layer` | required 层 manifest 为 null / 未知 format | 否 | 应在 `WorldDatabase` 验证期拦截 |
| `route-changed` / `disposed` | stale lease / 已销毁 | 否 | |

**退避**：第 k 次失败（k 从 1 起，含首次）之后：

```text
delayMs(k) = min(retryMaxMs, retryBaseMs * 2^(k-1)) * (1 + retryJitter * (2*random() - 1))
缺省：base=400, max=8000, jitter=0.2 → 约 400 → 800 → 1600 ms；到期由 tick 时钟检查。
```

- 总计 `maxAttempts = 3`（含首次）。3 次失败后进入 `failed(terminal)`：**不再自动重试**；emit `cell.failed {cellId, layer, code, attempts, message}`；`ensure` 的 promise 已 reject；`stream.stalled` 可能已在此之前发过（不重复）。
- `retry(cellId, layer?)`：清 terminal 状态、attempts 归零，立即重新排队（若仍有 demand）；之后调用方重新 `ensure` 或等 `lease.ready`。**新 `ensure` 在 terminal 状态不会自动重试**（直接以缓存的 StreamError reject）——防 UI 误触发无限循环。
- 退避期间若 anchor 移走、lease 释放：该层需求消失 → 取消失败等待（不计数）。回来若仍要：新请求 attempt 从 1 起；但 terminal 状态保留直到 `retry`。
- 单层失败不影响同 cell 其它已 ready 层；required 任一层 terminal → 整个 cell 门不开，`cell.failed`；其它层可继续或中止（建议：停止该 cell 新任务、保留已 ready 层；retry 只补失败层）。
- **不弹窗式自动重试风暴**：每层同一时刻只有 1 个 attempt；有退避；3 次封顶。单测要断言 10 s 内失败层只被调 `load` 3 次。

### 7.3 超时与 stall

- `layerTimeoutMs`（缺省 15000）：从 attempt dispatch 起的内部时钟；`tick` 发现超时 → `abort("timeout")` → 记一次失败 → 走退避。**不等不响应 signal 的 loader**：token 已失效，迟到结果丢弃 / dispose。
- `stallAfterMs`（缺省 3000）：当前 anchor 的 gate required 未全部 ready、且尚未 terminal 失败 → 自 `uncoveredSince` 起计时，超过阈值 emit `stream.stalled`（每次等待 episode 仅 1 次；包含 `waitingFor` 列表与 `waitedMs`）；门开 / terminal 后重置。HUD 用它显示"加载慢 / 重试"；它不替代失败判定。
- **不存在"无限等待"**：每次 attempt 有超时；`maxAttempts` 封顶；`ensure` 若传 `signal` 可随时取消；调用方 UI 也可以超时后 `abort`。单测用 hang loader 验证：t=15s 触发 timeout、attempt 3 次后 reject。
- 提醒：`stream.stalled` 的 waitedMs 是内部 tick 时钟（暂停/隐藏时冻结），不是墙钟。

---

## 8. 缓存与预算

### 8.1 预算维度

| 维度 | 限制 | 超限行为 |
|---|---|---|
| 并发 | `maxConcurrent`（2，上限 3） | 排队；B0/B1 可抢占 B3/B4 |
| 字节 | `maxVisualBytes` / `maxTotalBytes`；`loaded + reserved` | 先 LRU 淘汰可淘汰的，再跳过 visual 排队；required 可在 `stream.budget` 告警下超软预算 |
| 重试 | `maxAttempts` 3 + 指数退避 | 终态失败；手动 retry |
| 时间 | `layerTimeoutMs`、`stallAfterMs`、`evictGraceMs`、`teleportHoldMs` | timeout → retry；stall → 事件；grace → 淘汰 |
| 主线程 | `tick` 目标 ≤ 4 ms（软，测 `tickMs` p99）；loader 的重活在适配器里 | 超了就拒发新任务，下帧继续（`tickBudgetMs` 仅限派发；不控制解码） |

**字节记账**：dispatch 时 `reserved += Σ record.bytes`；commit 时 `reserved -= 预留`、`loaded += 实测/校验的 record bytes`；失败 / 取消退还 reservation；evict 时 `loaded -= cell.bytes`；`peakBytes = max(loaded + reserved)`。`snapshot.budgetBytes = maxTotalBytes`。实际加载字节与 manifest 不符（validator 本该拦住）→ 以校验后的 `bytes` 为准，并 `stream.error` 记一次。

**预算拒绝顺序**：

1. required 层：**始终派发**（不受 `maxVisualBytes` 限制）；若超 `maxTotalBytes` 则 `stream.budget` + `budgetOverruns++`，仍不允许卡住门禁。
2. 非 required 层（visual / audio / hlod）：`loaded + reserved + bytes > 限额` → 先 `tryBudgetEvict()`：候选按（出窗非保护 cell → far-ahead 预取 visual → behind 窗口 visual → 当前 hlod）优先级 + LRU（`lastWantedAt` 最小）；绝不淘汰 lease / ensure 或 request 的 hard demand / 当前 gate cell / 当前 cell required / 被依赖 cell；`preload` 是 soft demand，预算压力时最先被丢弃；current visual 只能作为最后手段（记 `budgetSkips` / `stream.budget`）。
3. 仍不足 → 任务留队列并标 `budgetBlocked`；不每 tick 重复 emit（每次 episode 一次）；等淘汰或 anchor 变化后再试。**不能靠把 current visual 抖掉来"达标"**：预算应校准为至少容纳当前窗口，不允许 throttle 打到反复加载同一 cell。
4. 预取可降级：`visualLookaheadM` 可收紧 far-ahead visual（required 仍全窗口）。

### 8.2 缓存分层

| 层 | 内容 | 尺寸 / 生命周期 | B3 是否做 |
|---|---|---|---|
| L0 驻留（residency） | 已 commit 的层资源（mesh / body / nav tile / gameplay） | 随 cell；evict 即释放；字节计入预算 | **是**（唯一必需） |
| L1 JSON raw LRU | 只缓存 `gameplay` / `collision` / `navigation` 的原始 JSON 字节，key = sha256 | 默认 ≤ 8 MiB；evict 后仍可命中；重入重新实例化（不经网络） | 是（小实现；`worldFetch.ts`） |
| L2 HTTP cache | 浏览器对 `record.url` 的缓存；建议 URL 带内容哈希（`?v=<sha16>`）或 immutable Cache-Control | 浏览器管；PWA / 离线章节属 F | 是（只保证 URL 稳定 + 复用） |
| 解码资产缓存在内存 | 不放 GLB / 不放 Babylon 资源（避免双倍内存） | — | B3 明确不做；若以后要共享贴图，另立带 refcount 的池 |

- `JsonLayerCache`: `get(sha) → Uint8Array | undefined`；`set(sha, bytes)` 超限按 LRU 淘汰；命中后仍做 sha / 解析校验（缓存值是已校验的）；hash mismatch 时删该项并重下。`snapshot.cache = {jsonBytes, hits, misses}`。
- 不允许缓存已 dispose 的 Babylon 对象。`getLayer` 只读当前 committed。
- 参考 F 阶段 PWA 的"按章节缓存"；B3 只负责不阻断（hash 化 URL、缓存接口可替换）。
- 注意：当前 manifest 的 URL 不带哈希。B3 实施时可在 build 输出里给记录 url 加 `?v=<sha16>`（不改字段语义，validator 容忍 query）或另加字段；这是可选优化，不阻塞 B3。

### 8.3 初始配置（初始值，**不是验收读数**）

配置优先级（后者覆盖前者）：**内置默认 → `route.streaming` → `cell.prefetch` / `cell.budgets` → `new WorldStreamer({config})`**。构造参数用于质量档与测试（小预算、短超时），必须能覆盖 manifest。

| 配置 | 起始值 | 依据 / 备注 |
|---|---:|---|
| lookaheadM | 150 | development-plan B3 目标；当前 85 / 70 / 300 |
| keepBehindM | 75 | 50–100 中值；等基准 |
| visualLookaheadM | = lookaheadM | 可收紧 visual 预取 |
| maxConcurrent | 2 | 上限 3；"最多 2–3 并发" |
| maxAttempts / retryBaseMs / retryMaxMs / retryJitter | 3 / 400 / 8000 / 0.2 | 400→800→1600 ms ±20% |
| layerTimeoutMs | 15000 | 单次 attempt（整层） |
| stallAfterMs | 3000 | `stream.stalled` 边沿 |
| evictGraceMs | 2000 | 出窗后延迟 |
| teleportHoldMs | 5000 | 新 gate 未定前的旧 cell 保护 |
| anchorEpsilonM | 2 | 重算去抖 |
| tickBudgetMs | 4 | tick 内派发软预算；超过则下帧再派 |
| maxVisualBytes | 32 MiB（std）/ 64 MiB（high） | **待基准**；必须 ≥ 当前窗口所需 |
| maxTotalBytes | 48 MiB（std）/ 96 MiB（high） | **待基准** |
| jsonCacheBytes | 8 MiB | L1 JSON LRU |
| eventRing | 200 | snapshot 事件环 |

> 这些只是在没有基准前的合理起点；B3 实现后必须用 `test-results/b3-streamer-*.json` 锁定，并写入 `docs/gates/B.md` / budget 记录。不能把上表当作"已达标"或"中端机预算"。质量档由 app 生成 `StreamerConfig`（standard / high）覆盖。

### 8.4 与当前数字的关系（只作参照，不当作目标）

- street 3 cells 全量 visual ≈ 13.82 MB（4.83 + 6.20 + 2.79）；window 150 + 75 在 244.9 m 的街道上基本覆盖全部 3 个 cell → `maxVisualBytes` 32 MiB 留有 1 个 cell 余量。当前 `lookahead 85 / behind 40` 的窗内最大也是 3 个。
- stairs（11 cell，约 2.05–2.18 MB/个）：window 225 m → 约 4 个 cell ≈ 8.5 MB。
- full（66 × ~174 KB，200 m/cell）：window 225 m → 2 个 cell ≈ 0.35 MB visual；full 的 lookahead 300 需读的窗内最多 2–3 个。
- 这些是 manifest 字节，不是 GPU/JS 堆实际占用；验收要同时记录 `performance.memory` / renderer info（如有）与 `peakBytes`。

---

## 9. 从现有代码迁移的步骤

> 原则：**先建新内核与测试，再接 app，最后删旧代码**；每一步都保持可玩、可回退。当前不允许 git 写操作，所以 M5 删除前用文件级备份 / 快照；flag `?streamer=v2`（仅 dev + e2e 构建）是回退开关，M5 后靠备份。

### M0 · 冻结审计（本轮，仅本文件）

- 产出本文件；记录 §1.1 快照（a-check 事件、manifest 结构、行号）。
- 范围：只写 `docs/plans/B3-streamer-v2.md`；不改代码，不跑 build/probe，不碰 git。
- 退出：lead 接受此设计、拍板 §12 的未决项。

### M1 · 契约字段 + `WorldDatabase` 查询（不改行为）

1. `worldContract.ts` 增量（全部 optional）：`WorldRoute.streaming` 增补字段；`WorldCell` 增 `kind? / bounds? / deps? / prefetch? / budgets?`；`WorldLayer.format` 仍由 layer 自带。不换 `schemaVersion`。
2. `worldDatabase.ts`：`loadWorldDatabase` 记录 `manifestUrl` / `baseUrl`（相对 manifest 所在目录）；新增 `cellAtS(routeId, s): WorldCell | null`（严格边界：`s===sMax` 含最后一个；越界 null；不得夹取）、`cellsInS(routeId, s0, s1)`、`cellsInBounds(...)`、`requiredLayers(route, cell)`、`resolveLayerUrl(record)`、`cellsForAnchor(anchor)` 的基础拼装；保留旧 `route()/cell()`。`cellsInS` 用排序后的 `s` 二分而非 `findIndex`。
3. 运行时校验：`requiredLayers` 引用不存在 / null 层 → `loadWorldDatabase` 抛错（`missing-required-layer`）；当前 legacy route 的 `requiredLayers` 暂由 build-world 显式写 `["collision"]`，validator 发 `legacy-steps-missing` 警告；不把它宣传为完成态。
4. `build-world.mjs` / `validate-world.mjs` 按 §4.4 加字段与校验（若 lead 将 validator 归到其他 owner，则由 B3 impl 协同提交；本轮不改）。
5. 单测：U-19（边界、区间、越界、URL、legacy、validation）。
6. **退出**：`npm run typecheck`、`npm run world:validate`、`npm run test:unit`、`npm run check:e2e` 仍全绿；旧行为无变化。

### M2 · `WorldStreamer` 纯核心 + fake-loader 单测

1. 新增 `src/world/streamerContract.ts` 与 `src/world/worldStreamer.ts`：按 §5 API、§6 调度、§7 重试、§8 预算实现。core 不 import Babylon / Havok。
2. 新增 `src/world/worldFetch.ts`：`fetchRecordBytes`（signal、bytes、sha256）；JSON LRU。可先只被单测与之后 loader 使用。
3. 新增 `tests/unit/worldStreamer.test.mjs`（沿用 `node --experimental-strip-types --test`）与 `tests/unit/worldDatabase.test.mjs`：覆盖 §10 的 U 组。`FakeLayerLoader` 支持延迟、失败、超时、abort 观察、dispose 计数；时间只用 `tick(16)` 推进。
4. 完成后做一次 API 自审：任务点名的 `request / ensure / acquire / release / tick / preload / abort / retry / events` 全部有实现与单测。
5. **退出**：U 组全绿；`grep` 证明 core 无 engine import；`tsc --noEmit` 通过。**此步不接 app，旧路径不受影响。**

### M3 · 适配器 + `ZoneRuntime` façade + `?streamer=v2` 影子开关

1. `src/world/loaders/visualLoader.ts`：从 street/stairs 抽出 glb 装载（`glb` 与 `glb-set` 多 record 统一）；改用 `LoadAssetContainerAsync` / `AssetContainer` 管理，包括 nodes / materials / textures / animationGroups / skeletons；返回可 dispose 句柄。设置与原行为一致（isPickable=false、receiveShadows、triangles 统计）；并保留 stairsWorld 当前的 `preprocessUrlAsync`（v4 GLB 的 `../textures/...` 共享贴图解析，`stairsWorld.ts:96-108`），否则迁移会丢贴图。
2. `src/world/loaders/collisionLoader.ts`：先注册现有三种 format（`street-obbs-v1`、`stairs-ramp-rows-v1`、`corridor-ramp-strip-probe-v1`），把 `buildStreetGround` / `buildStairsGround` / guard walls 从 zone 文件搬入；输出与 dispose 都归它。B2 的 `collider-proxy-v1` 到位后新增一个 format 适配器即可，不动 streamer。落实 B2 §3.3：`records.length===1`、format/schemaVersion 必须等于 `collider-proxy-v1`，校验文档的 `cellId/routeId/s/units/overlapM` 与 manifest 一致；不符 → `cell.failed`（`schema`），不 fallback。`groundOverlapM` 的 seam 重叠在 B2 数据侧解决（S-20），B3 不再在运行期加 overlap 生成。
3. `gameplayLoader` / `navigationLoader`：当前无数据（null）时注册为空；若被 required 引用则 validation 先拦。`audioLoader` / `hlodLoader` 可先留接口 / 空实现。
4. `routeRuntime.ts`：把 streamer 包成 `ZoneRuntime`：`guide/spawn/spawnYaw/lowestAllowedY/stats` 继续由 route bootstrap 提供；`ensureCoverage(s)` → `ensure(cellAtS(s).id)`；`tickStreaming(s)` → `setAnchor(routeAnchor(s, dirSign))`；`isCovered(s)` → `streamer.isCovered(s)`（严格）；`streamingInfo()` → 投影 §5.5；新增 `tickFrame(dtMs)` → `streamer.tick(dtMs)`。app 只需在 `frame()` 里加一行 `zone.tickFrame?.(dt)`。
5. env：`?streamer=v2` 或 `VITE_STREAMER=v2` 在 dev/e2e 选新路径；默认仍走旧 loader。生产默认仍旧路径，直到 M4。
6. 单测 / e2e：I-01、I-02、I-03（v2 的 smoke / 状态探针 / reset-stream）。
7. **退出**：v2 与旧路径在 street / stairs 上 smoke 4/4；`probe-state`、`probe-reset-stream` 通过；无 console error；不要求首可玩更快（仅观察）。

### M4 · `app.ts` 收敛到 streamer（v2 成为默认）

1. App 持有 `WorldStreamer`；初始化：`loadWorldDatabase()` → route → guide → `setAnchor(spawn)` → `await ensure(current required)` → 进 title；visual 继续（可用事件驱动 loading 进度）。首可玩不再 `await` 整 cell visual（M3 的 facade 也一样，因为 facade 走 ensure）。
2. `frame()`：`setAnchor({kind:"route", routeId, s:lastS, dirSign})`（每帧可调）→ `streamer.tick(dt)`；`fixedTick` 用严格 `isCovered(lastS)`：false → 冻结、不 step、不记 fallRespawn；`simulate()` 的 `ensureCoverage` 换成 `ensure(cellAtS(lastS).id)`（需明确 await 语义，见下）。
3. `teleportAtS` / `resetPlayer` 改两阶段（§6.6）：保存旧 anchor / pose → `teleport(target)` → 成功才移动 player；失败回滚旧 anchor + 显示重试。`fixedTick` 不再依赖"下 tick 自动 tickStreaming"。
4. 事件接线：`cell.failed` → 重试 affordance（调用 `retry(cellId)` 后再 `ensure`）；`stream.stalled` → 加载提示；`cell.evicted` / `cell.loaded` → 可选的 dev 日志 / HUD；`cell.loaded` 与 `cell.visualReady` 分开显示进度。
5. `state().streaming` 兼容视图保留（HUD / 现有测试）；新增 dev/e2e-only `window.__openworld.streamer()` 返回 `snapshot()`（`HAS_E2E_ADAPTER` 门控，不进生产）。`WorldState.stats` 可先保持旧的 first-cell 形状或从 snapshot 派生。
6. **`simulate()` 与流式**：确定性走测不能测真实帧预取（S-23）。B3 把"逻辑正确性"（ensure/gate）与"真实时间流式"（rAF 驱动）分开：`simulate` 继续 await ensure 到门开；新增 real-frame 的 e2e 探针（用 Playwright 实时行走 / 固定 rAF 驱动器）记录 `stream.stalled`、边界等待、预取事件。是否在 simulate 里主动 `await new Promise(r => setTimeout(r, 0))` 让出 macrotask，需作为单独实验（会改变走测时长，不能悄悄改）。
7. 默认切 v2；保留 flag 回旧路径到 M5 通过。
8. **退出**：§11 AC-01~AC-10（除 M7 部分）通过；`check:e2e` 全绿；新 real-frame 边界测试通过。

### M5 · 删除 ad hoc streamer 与死代码

1. 删除 `streetWorld.ts` / `stairsWorld.ts` 的 loaded / pending / events / loadCell / tickStreaming / ensureCoverage / isCovered / streamingInfo / dispose 闭包；builder 已搬入 loaders 后删除这两个文件（或只留导出兼容别名一个版本）。
2. `zone.ts`：删 `ensureCoverage / tickStreaming / isCovered / streamingInfo` 的 optional hooks 与 `WorldState.streaming` 的旧 `ReturnType<...>` 依赖；`guide / spawn / lowestAllowedY` 改由 `routeRuntime` 的 bootstrap 提供。`lowestAllowedY` 目前靠区域 loader 现算（street 260 行 / stairs 235–239），要移到 route bootstrap / manifest `bounds`，不能在删文件时丢失。
3. `app.ts`：去掉 `this.zone.isCovered &&`、`?.` 、`requestedZone === "stairs" || "full"` 的 loader 分支；route 选择由 manifest 与 anchor 决定，UI 文案才看 route.kind/title。
4. 删旧事件名 / 旧事件投影（只保留 HUD 需要的新 snapshot 字段）；更新 `WorldState.streaming` 类型；更新测试引用。
5. `grep` 验收：`src/game` 不再出现 `pending` map / `loaded.set` / `loadCell` / `tickStreaming`；`src/world` 的 loaded 状态只存在于 `worldStreamer`。
6. **退出**：`npm run check`、`npm run check:e2e`、typecheck、生产构建全绿；`probe-state`、`probe-reset-stream`、`probe-prod-surface` 通过；无死 import。

### M6 · 策略参数与预算锁定（用基准而不是猜）

1. 应用 §8.3 起始值：lookahead 150 / keepBehind 75 / maxConcurrent 2；`cell.prefetch` 可按区覆盖。
2. 跑 B3 基准：真实帧边界走测、限速 50 Mbps/30 ms、传送 20 次循环、反向 10 次、失败注入、内存峰值；记录到 `test-results/b3-streamer-*.json`（文件名建议）并在本文件 / `docs/gates/B.md` 填数。
3. 对照 `docs/gates/A.md` 的 baseline：street wallReady 588–680 ms、appReady 400–467 ms、首 cell 4.83 MB 等（同一机器同方法）；首可玩不得明显退化；目标 p99 ≤50 ms、每 10 min >33 ms 的 streaming 卡顿 0、无"可走空 cell"（development-plan §4）。
4. 调整并签收：`maxVisualBytes` / `maxTotalBytes` 至少覆盖窗口所需；若预算不足导致抖动（同一 cell 反复加载 / evict），提高预算或缩 visual 预取；把最终数值写回 gate / budget 文档。
5. **退出**：§11 中所有带数字的 AC 有同机同法报告；否则不宣称达标。

### M7 · 泛化 anchor（2D / 室内 / HLOD / switchRoute）

1. 2D point anchor / plaza tile 选择 / `isCoveredAt`；内室 `cells` anchor + portal lease；`hlod` 选择与 teleport 过渡；`switchRoute`。
2. B5 之后可把真实宽场地 / 室内 data 接上；B3 先以合成 fixture 做 U / e2e。
3. **退出**：U-18、U-20、I-09 / I-10 通过；没有数据时这些路径不影响 route 主路径。

### 9.1 回退与风险

- **回退**：M1–M4 保留旧 loader 与 `?streamer=v2` flag；flag off 即旧路径。M5 前给 `streetWorld.ts` / `stairsWorld.ts` / `app.ts` / `zone.ts` 留文件级快照（不放公开目录）；任一 v2 回归可回滚。无 git 写操作。
- **不动的边界**：不重写 `PlayerController` / `routeGuide` 的定位算法 / `GameRoot` 状态机；不改 B1 的源数据结论；不替 B2 定义 ColliderProxy 结构。
- **风险与缓解**：
  1. **严格 gate-first 让 current visual 等 ahead required** → required 是小 JSON/小层，预期只增较小延迟；用 real-frame 首屏 / 首可玩指标验证；若过差，把"gate-first"退成"per-cell + 全局保留 gate 并发"需 lead 拍板（D-03）。
  2. **预算过紧导致 thrash** → 必须按窗口容量校准；`budgetSkips` 与同 cell 重复加载计数作为观测；先大后小。
  3. **loader 不尊重 abort / 断言难** → LayerLoader 契约写死；fake loader 测 token；Babylon container 采用可回收导入，视觉用容器级 dispose。
  4. **AssetContainer 替换 ImportMeshAsync 改变渲染行为** → I-01 计数 + 截图 / smoke 对照；必要时保留旧 visual 路径到 M4 之后。
  5. **旧 tests 依赖旧事件名 / `streamingInfo` 字段** → façade 投影 + 按 AC 更新；不删到新测试覆盖为止。
  6. **B1/B2/B4 未完成** → B3 不宣称 B 门 / 全路线；只验收合成 route 的 correct gate + street/stairs legacy parity。
  7. **并发时钟 / 隐藏标签** → tick dt clamp；不补追；stall 计时用内部时钟；文档说明。

---

## 10. 测试矩阵

> 本矩阵是**实现后**要落地的测试；本轮只定义，未运行。新增单测文件：`tests/unit/worldStreamer.test.mjs`、`tests/unit/worldDatabase.test.mjs`；e2e 探针：`tests/probe-streamer-*.mjs`（或扩展现有 probe）。`FakeLayerLoader` 支持延迟 / 失败 / 超时 / AbortSignal 观察 / dispose 计数；时钟只由 `tick(16)` 推进；随机固定（`jitter:0` 或固定 random）。

### 10.1 单元测试（Node，无浏览器 / 无 Babylon）

| ID | 场景 | 断言（必须） |
|---|---|---|
| U-01 | 窗口按 s 距离，非下标 | 100 m cell、anchor s=80、dirSign=+1、ahead=150、behind=75 → desired = cell 0/1/2（2 个 ahead）；s=180、dirSign=-1 → 0/1/2；s=350、+1 → 窗口 [275,500] → cell 2（behind 保留）+ cell 3（ahead）；越界 → 无 gate。位移 <2 m 不重算，≥2 m 或 dirSign 变才重算。 |
| U-02 | 预取提前量 | s=80 时 cell 2 的 required 已入队 / 或已完成（即使还没到 s=200 边界）；旧 `ci..ci+1` 行为不满足。 |
| U-03 | 层顺序 / gate-first | maxConcurrent=1：事件严格 gameplay → collision → navigation → 然后才 visual；`cell.loaded` 在首个 visual.start 之前。maxConcurrent=2：required 全部 ready 前无任何 visual.start（含 ahead-visual）。 |
| U-04 | 门禁：三元组 | fixture cell（三层非 null）：gameplay+collision ready、nav pending → `ensure` 未 resolve、`isCovered=false`；nav ready → ensure resolve、`isCovered=true`、`cell.loaded` 一次；此时 visual 未 ready 仍为 true；visual 后 `cell.visualReady`。 |
| U-05 | ensure 语义 / 层闭包 | `ensure(cell)` 默认 required；`ensure(cell, ["collision"])` 只等 collision，但 `isCovered` 仍要 full required；请求非 required（visual）自动补 required 先决，不会死锁；已 ready 立即 resolve；terminal 失败后直接 reject（不自动重试）；signal abort reject `aborted`。 |
| U-06 | 去重与并发 | 50 个并发 `ensure(cell)` → 每层 `load` 只调 1 次（`dedupeHits` 增加）；6 个 desired cell、loader pending 时 `active ≤ maxConcurrent`；resolve 一个才放行下一个；`maxConcurrent=3` 上限。 |
| U-07 | 抢占 | B4 preload 在飞 + 新 B0 需要 slot → preload 收到 abort（`cell.cancelled` reason=preempted），B0 立刻 dispatch；B2 当前 visual 不被抢。 |
| U-08 | abort / 迟到结果 | queued 时 abort(cell) → ensure reject `cancelled`、loader 未调；loading 时 abort → signal.aborted=true；之后 loader resolve → 无 `layer.ready`、无 loaded 记录、资源被 dispose；anchor 仍要 → 新 attempt 成功；重复 abort 幂等。 |
| U-09 | timeout + stall | hang loader：t=3 s 发 `stream.stalled` 一次；t=15 s 超时 → abort、失败计数、退避、到 3 次 terminal → `cell.failed`；无无限 await；`waitingFor` 含 cell/layer。门开 / terminal 后 stall 可再次按 episode 触发。 |
| U-10 | 重试 / 退避 | 前 2 次失败第 3 次成功：tick 时间间隔 400 / 800 ms（jitter=0，误差 tick 粒度）；attempts 与事件正确；期间无并发重复 attempt。 |
| U-11 | terminal / retry | 3 次失败 → `cell.failed` 一次、ensure reject、10 s 内不再自动调 load；`retry(cellId)` → 重新排队（attempt 重置），成功后可 ensure；ready / loading 时 retry no-op。 |
| U-12 | 租约 | acquire → anchor 移走 / teleport 到 95 m 外，10 s 后仍 loaded；release 后过 grace → evicted；double release 不重复扣；pending ensure 也保护；stale lease release no-op；`snapshot.leases` 对齐。 |
| U-13 | eviction 安全 | 出窗过 grace、无 lease → evict：每层 disposer 恰 1 次且顺序固定；`getLayer` undefined；`cell.evicted` 一次；重复 evict no-op；disposer 抛错被捕获并记账，其余层继续；`deps` 依赖的 cell 被保护；re-enter 在 grace 内取消 evict。 |
| U-14 | 预算 / LRU | 小 `maxVisualBytes`：required 全数 dispatch（可超软预算 + `stream.budget`），visual 超额被跳过或淘汰 LRU；不淘汰 lease / current gate；淘汰后队列恢复；budgetBlocked 不每帧 emit。 |
| U-15 | teleport | 从 s=50 teleport 到 s=850：旧 cell 在 new gate 前保证 loaded（hold）；新 gate 前 `isCovered(850)=false`；成功 resolve 后旧 cell 成淘汰候选；旧 queued/loading 被 abort；连续两次 teleport → 第一次 `superseded`，只有最后 anchor 生效；无 stale commit。 |
| U-16 | teleport 失败 + 回滚 | 新 cell loader 3 次失败 → teleport reject；旧 anchor 设回 → 旧 `isCovered` 立即 true（旧 cell 仍 hold），无重新加载；无 fallRespawn 计数（由 app 测试）；之后 retry 成功可再 teleport。 |
| U-17 | 快速回退 / 反向 | 过界 95→105→95 反复 10 次（dirSign 翻转）：不出现新 load、不 evict（窗口保留）；loaded set 保持 2；`dirSign` 反复不引起抖动；10 次翻转后无泄漏。 |
| U-18 | switchRoute | 两 route fixture：成功时新 current required committed 之后才 evict 旧 route；旧 lease 变 stale、release no-op；旧 ensure 未 settle → route-changed；失败时旧 anchor / 旧 cell 仍可用；旧 cell evicted 事件只在成功后出现。 |
| U-19 | 数据 / 边界 / 校验 | `cellAtS`：s=边界 → 下一个；s===sMax → 最后；越界 → null；`cellsInS` 含跨边界；缺 required 层 / 重复 id / 重叠 / deps 环 / 非法 maxConcurrent → 抛错；`resolveLayerUrl` 相对 baseURL；legacy `requiredLayers:["collision"]` 语义显式；完整三元组 fixture 通过。 |
| U-20 | 2D / 室内 / HLOD / deps | point anchor 只选 `plaza` bounds 相交 tile，`isCoveredAt` 点包含；route anchor 不选 interior / plaza；explicit cells anchor 只选列出 cell；hlod 永不 gate；`deps` 的 required 先 committed 且 dep 被保护。 |
| U-21 | 事件 / 快照 / 监听器 | `seq` 单调；事件类型与 payload 字段齐全；监听器抛错 → `stream.error`、后续 tick 继续；snapshot 纯数据不可改内部；事件环 200；`whenIdle` 在无 queued/loading 时 resolve。 |
| U-22 | dispose | in-flight + loaded 时调用：signal abort、已加载层逐个 dispose、lease 变 stale、tick no-op、重复 dispose 幂等、无 unhandled rejection；dispose 后请求 reject `disposed`。 |
| U-23 | 配置优先级 / 随机 | 默认 < route.streaming < cell.prefetch / budgets < 构造 config；jitter=0 时完全确定；jitter>0 用注入 random 可复现。 |

### 10.2 适配器集成 / 浏览器 e2e

| ID | 场景 | 断言 / 证据 |
|---|---|---|
| I-01 | visual loader dispose | 加载 → 记录 `scene.meshes / materials / textures / transformNodes / animationGroups / skeletons / particleSystems` 计数 → evict 后差为 0（相对 baseline）；多 record `glb-set` 全部释放；无遗留 Blob URL。 |
| I-02 | collision loader | 加载后 physics body 数 = fixture；evict 后回到 baseline；没有 stale collision 阻挡；street / stairs 旧 formats 与 B2 新 format 各一例。 |
| I-03 | v2 parity（四象限） | `?streamer=v2` 跑现有 smoke 4/4；`check:e2e`、`probe-state`、`probe-reset-stream`、`probe-prod-surface` 通过；0 console / pageerror；state streaming 字段与旧契约兼容。 |
| I-04 | 真实帧边界行走 | 不用 `simulate` 同步循环：rAF 驱动行走（或 Playwright 实时按键）跨 2 个边界 + 反向；记录 `stream.stalled`、门禁冻结 tick 数、load start/end；正常网速下稳态无 gate 等待，无 `fallRespawn`。限速 50 Mbps/30 ms 同样记录。 |
| I-05 | 传送 / reset / 泄漏 | 20 次随机 `teleportAtS`（含回起点、跨远距）；结束时 loaded ≤ 窗口容量；连续 10 回合后 scene 对象计数与第一次基线一致；无 stale loaded；`fallRespawns` 不因 freeze 增长。 |
| I-06 | 失败注入 | Playwright 拦截下一 cell 请求：500 / abort / 挂起；断言冻结（s 不前进）、不 fall、`stream.stalled` 出现、`cell.failed`、UI 可重试；放行后 `retry` → 恢复行走；不重复重置进度。 |
| I-07 | 断网 / 弱网 | 边界前 CDP offline → 冻结、提示、不崩；恢复网络 → retry 成功。限速 50 Mbps → 记录首可玩 / p99 / stall。 |
| I-08 | 重置 / 旧事件兼容 | `probe-reset-stream` 在 v2 下：reset 后 loaded 只含 spawn 附近；`state().streaming.loaded` 不累积；旧 HUD 文案仍可读。 |
| I-09 | 2D / 室内 / HLOD e2e（有数据后） | 合成或真实 plaza tile 进入/离开；室内 portal lease 进入 / 退出 / 失败回滚；hlod 不 gate；`switchRoute` 成功 / 失败回滚。 |
| I-10 | 生产边界 | `npm run build` / `build:e2e` 成功；e2e-only `window.__openworld.streamer()` 不出现在生产（`probe-prod-surface` 扩展）；typecheck 0 错。 |

### 10.3 指标与基准（B3 报告必须含）

| 指标 | 定义 / 测量 | 目标 / 用途 |
|---|---|---|
| `gateWaitMs` | 玩家 s 进入新 cell 到 `isCovered` 变为 true 的等待（分 p50/p95/max）；或 `fixedTick` 冻结 tick 数 × 16.67 ms | 稳态 0；与 A baseline 对比；development-plan §4 的 p99 ≤50 ms / 0 hitches 为最终验收目标（需目标机） |
| `prefetchLeadM` | `cell.loaded` 时玩家 s 距该 cell 起点 / 边界的距离；负值 = 到边界才完成 | 证明 150 m 预取：稳态应 > 0 且跨 100–200 m cell 边界前 ready |
| `stallEvents` / `stallMs` | `stream.stalled` 次数、覆盖等待时长 | 正常网络 0；失败注入时出现一次 |
| `dupLoads` | 同一 cell×layer 在未 evict 前的 `layer.start` 次数 | 期望 1（0 duplicate）；retry 除外（受 maxAttempts 约束） |
| `staleCommits` / `unhandledRejections` | token 不匹配仍 commit 的计数 / 页面未处理 rejection | 0 / 0 |
| `maxInFlight` | tick 快照 active 最大值 | ≤ maxConcurrent（缺省 2；配置 3 时 ≤3） |
| `peakBytes` / `loadedBytes` | 见 §8.1；分 route 记录 | ≤ 预算；10 分钟循环后无单调增长 |
| `evictLeakCounts` | evict 后 scene / physics 对象数与 baseline 差 | 0 |
| `firstGateReadyMs` / `timeToReadyMs` / `timeToFirstInteractiveMs` | 启动到 required ready / title / 可交互 | 同机同法对照 A baseline；首可玩不应因分层而退化（预期更早） |
| `frame p99 / >33 ms hitches` | 真实帧行走（非 simulate） | 记录 B3 数字；最终目标见 development-plan §4 |
| `retryCallsPerCellLayer` | 失败注入下 10 s 内 load 调用次数 | = maxAttempts（3），无风暴 |

---

## 11. 验收标准

> 以下全部满足才算 B3 实现通过；**本轮（只写文档）一项未验**。B1 / B2 / B4 未过时，不因此宣称 B 门通过或全路线可走。

| ID | 通过判据 | 证据 |
|---|---|---|
| AC-01 | **单一 streamer**：`src/world/worldStreamer.ts`（+ contract/fetch）是唯一调度；`streetWorld.ts` / `stairsWorld.ts` 不再有 loaded / pending / loadCell / tickStreaming 状态（M5 后文件删除或只剩 builder 适配），app 不再用 optional 流式 hooks。 | grep + 文件清单 + 单测 |
| AC-02 | **门禁**：完整三元组 fixture 中任一 required 未 ready → `isCovered=false`、`ensure` 不 resolve、固定 tick 不 step、不增 fallRespawn；三者 ready 即 true；越界 `s` 为 false（U-01/U-04/U-05/U-19）。street / stairs 过渡期 `requiredLayers:["collision"]` 显式且不当作最终态。 | 单测事件/状态 + e2e freeze 断言 |
| AC-03 | **层顺序**：任一 cell 的 visual 不在其 required 前派发；活跃窗口有 required 待办时不派发 visual；`cell.loaded` 发生在首个 visual.start 之前；`visual` 不参与 gate（U-03/U-04）。 | 事件 trace 顺序断言 |
| AC-04 | **预取 / 保留**：100 m / 200 m cell fixture 下 lookahead 150 可覆盖 2 个 ahead cell；窗口含 behind 75；跨边界稳态 0 gate wait（真实帧验证可见）；反向 10 次 / 过界回退不重复加载、不 evict（U-01/U-02/U-17、I-04）。 | 事件 trace + `prefetchLeadM` / `gateWaitMs` 报告 |
| AC-05 | **并发 / 去重**：in-flight ≤ maxConcurrent（2；最高 3）；50 并发 ensure 每层单次 load；B0/B1 可抢占 B3/B4，B2 不抢（U-06/U-07）。 | 计数器 + 事件 |
| AC-06 | **取消 / 超时 / 重试 / stall**：abort 队列与在飞；迟到结果 0 commit / 回收；timeout → 退避 → 3 次止；`cell.failed` / `stream.stalled` 正确；`retry()` 后可恢复；无无限 await、无 60Hz 重试风暴（U-08~U-11）。 | 单测 + 失败注入 e2e |
| AC-07 | **租约 / 卸载安全**：lease、demand、当前 gate、deps 不被淘汰；release 后可淘汰；evict 后所有层 disposer 恰一次、顺序固定、计数回零、`getLayer` 空、无 late commit；对象计数回到 baseline（U-12/U-13/U-22、I-01/I-02/I-05）。 | 单测 + 场景对象计数 |
| AC-08 | **teleport / 快速回退 / 切场景**：teleport 前冻结 / 旧 cell hold / 成功才移玩家 / 失败回滚旧 anchor；连续 teleport supersede；`switchRoute` 成功才卸旧、失败保留旧；室内 / 2D / HLOD fixture 符合 U-15/U-16/U-18/U-20。 | 单测 + §10.2 |
| AC-09 | **预算 / 缓存**：required 不被预算卡；visual 受 `maxVisualBytes` / `maxTotalBytes` 约束；LRU 正确；budget 事件一次一个 episode；loaded 无单调增长；JSON LRU 生效；GLB 不重复缓存（U-14、I-05、§10.3）。 | 计数器 / 报告 |
| AC-10 | **可观测**：§5.2 事件与 snapshot 齐全；`seq` 单调；监听器异常不影响调度；`cell.loaded` / `cell.visualReady` 语义与文档一致；`stream.stalled` 只边沿一次（U-21）。 | 单测 + dev snapshot |
| AC-11 | **与 A 阶段基线等价**：street / stairs 的 `check:e2e` 4/4、`probe-state`、`probe-reset-stream`、`probe-prod-surface`、`npm run check` 全绿；typecheck / build 0 错；同机对照 wallReady / 首可玩 / p99 不回退（记录数字，不承诺中端机）。 | 测试日志 + 预算报告 |
| AC-12 | **数据 / 校验**：§4 字段能从 manifest 读入；validator 与 `WorldDatabase` 校验 V1–V7 / U-19；runtime 层 sha/bytes 校验失败有错误码；legacy 过渡 declared。 | validator + 单测 |
| AC-13 | **交付证据**：上述单测 / e2e / 基准输出存 `test-results/`，数字与结论写回 `docs/gates/B.md`（由 lead 汇总）；本文件实现后更新状态。 | 报告链接 |

**红线（任一出现即不通过）**：required 未齐却 `isCovered=true` 或继续 step；任何 stale commit；lease 未释放就 evict；evict 后对象 / 账目泄漏；重试超过 maxAttempts；unhandled rejection；生产包暴露 e2e 流式调试 API。

**本文件不包含的验收**：全路线 0→10412.2 双向往返（B1/B2/B6）；真实 NavMesh 寻路（B4）；真正 HLOD 资产 / 2D 宽场地数据质量（B5+）；目标中端机 60 fps 与 p99（C 门）；PWA 离线缓存（F）。

---

## 12. 未决问题 / 需 lead 拍板

| # | 问题 | 建议 / 影响 |
|---|---|---|
| D-01 | `streaming.requiredLayers` 字段归谁写、legacy 用 `["collision"]` 显式降级是否同意？ | 建议由 B3 实现步更新 build-world + validator；B4 nav 落地 / gameplay 入驻后切回三元组；否则 B 门不通过。若 lead 不同意加字段，只能在代码里按层 null 推断，退化成隐式降级，不推荐。 |
| D-02 | 字段命名：`keepBehindM` 新名 + 旧 `unloadBehindM` 别名；`cell.prefetch` 仅当 anchor 位于本 cell 时生效？ | 建议按 §4.2；`keepBehindM` 与旧值冲突 → validation error。需要 B1/B2 数据 owner 同步。 |
| D-03 | 是否接受严格 **gate-first**（活跃窗口全部 required 完成前不发 visual；current visual 可能等 ahead required 小层）？ | 建议接受（直接兑现"gameplay+collision+nav 先于 visual"）；若基准显示首屏 / 首可玩明显变差，可改成 per-cell gate + 保留 gate 并发，作一次有数据的决策。 |
| D-04 | 预算初始值（32/64 MiB visual；48/96 MiB total）与基准 owner | 只是起点，待真实帧基准校准；需要 lead 指定谁在 B3 实现后跑同一台机并签收。 |
| D-05 | `cell.loaded` 新语义 = required committed；旧 `streamingInfo.events` 映射旧事件名 | 建议按 §5.2；旧测试如强依赖旧事件名，用 façade 投影过渡，M5 后删。 |
| D-06 | `abort` 后 anchor 仍要会重排；新增 `pause()/resume()` | 建议接受：abort 是打断重来不是卸载；要停用 pause 或改 anchor。否则需给 abort 的 "抑制直到 anchor 变" 语义额外加状态。 |
| D-07 | B2 ColliderProxy 的 `format` 名与 loader 输入形状 | B3 现在只假设 `layer.format` + records URL；B2 交付后新增一个 collisionLoader 映射即可；需 B2/B3 对齐命名（建议 `collider-proxy-v1`）。 |
| D-08 | 是否允许在 `HAS_E2E_ADAPTER` 下新增 `window.__openworld.streamer()`（snapshot / 事件环）供 e2e 断言 | 建议允许，仅 dev / e2e 构建；生产不存在（probe-prod-surface 验证）。否则 e2e 只能读 HUD 文案，难以验收预算 / stale commit。 |
| D-09 | 2D / 室内 / HLOD / `switchRoute` 是 M2–M4 一起做还是 M7 作为可选阶段？ | 建议 core 的 anchor 类型与调度支持在 M2 就写（单测 U-20），真实数据与 e2e 放 M7；这样不阻塞 street / stairs parity。 |

---

*本文件由 B3 子任务（b3-streamer）编写；只新增此文件。审计引用来自 2026-12-19 的快照；实现后须以新证据更新并重新验收。*
