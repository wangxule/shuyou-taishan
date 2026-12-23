# C · NPC 日程接 app — npcScheduleWire (task-70)

> task-70 · 2026-12-20 · owner `c-npc-wire` · 上游：task-68 `C-npc-schedule.md`（纯核心 + 55 单测，未接 app）
> 状态：**接线 + 单测 + e2e + B1 账本 amend 完成**。本文件是任务交付记录，**不是 C 门 signoff**（C 门审计见 `docs/gates/C-status.md`）。**未执行任何 git 操作**。

## 1. 结论（TL;DR）

- `GameplayController` 在 `tickTimeWeather()`（`tickTimeWeatherCore` 之后）调用
  `tickNpcSchedules(state, book, scheduleContextFromTimeWeather(getTimeWeatherView(timeWeather)))`；
  **book = `[TAISHAN_STREET_VENDOR_SCHEDULE]`**（默认，可用 `npcScheduleBook` 覆盖）。
  `setTimeWeatherTime` / `setWeather` / `clearForcedWeather` 也在 timeWeather 变更后同步 tick；同一 context 去重（不 bump `tickCount`）。
- 读模型：`GameplayView.npcSchedule`（`NpcScheduleView`）+ `window.__openworld.gameplayNpcSchedule()` + `GameplayController.npcScheduleView()`。
- 显示：HUD 时间天气条新增 `#gp-npc-activity` 活动徽标（活动标签 + `data-activity` / `data-rule-id` / `data-activity-label` / `data-transitions` …）；
  B4 的 `NpcRuntime` snapshot 新增 `activity`，现有 `npc-route-marker` 按活动染色（`marker.activity/activityLabel/color`），`npc()` 顶层也带 `activity`。
- 存档：`SaveStateV1.npcSchedule`（可选，`serializeNpcScheduleState` 输出）；旧档没有该字段时从恢复后的 TimeWeather 上下文重新初始化；
  `deserializeNpcScheduleState(raw, book)` 容错（坏档不抛）。
- 验收：`npx tsc --noEmit` exit 0 · unit **537/537**（526 + 11 `npcScheduleWire`）· `c:slice:e2e` **272/272**（233 + 39 新检查）·
  `check:e2e` **PASS**（smoke 4/4、B6 camera 11/11、B4 NPC 34/34）· `npm run build` exit 0 · `check:b1` **29/29**（appTsSha 重冻）。

## 2. 任务要求 → 实现 → 证据

| 要求（task-70） | 实现 | 证据 |
|---|---|---|
| timeWeather tick 之后调 `tickNpcSchedules` | `src/ui/gameplayController.ts`：`syncNpcSchedule()` 在 `tickTimeWeather()` 的 `tickTimeWeatherCore + syncRuntimeTimeWeather` 之后调用；`setTimeWeatherTime/setWeather/clearForcedWeather` 也调用；`advance()` 走 `tickTimeWeather` | unit：`tickTimeWeather advances the schedule on a new minute context only`、`time-window boundaries …`、`advance() ticks timeWeather + schedule`；e2e：`npc.boundary*`、`npc.transitionCounted`、`npc.transitionChain` |
| book = `TAISHAN_STREET_VENDOR_SCHEDULE` | `NPC_SCHEDULE_DEFAULT_BOOK = [TAISHAN_STREET_VENDOR_SCHEDULE]`（`npcScheduleBook` 可选覆盖） | unit：`boots with the default Taishan vendor book`、`custom npcScheduleBook is honoured`；e2e：`npc.bootSchedule` |
| 保存序列化 | `SaveStateV1.npcSchedule?: NpcScheduleState`（`src/core/saveService.ts`）；`GameplayController.npcScheduleSave()`；app `persistProgress()` 写入；`initGameplay()` 读回并传 `npcSchedule` | unit：`npcScheduleSave round-trips …`、`SaveStateV1 optional npcSchedule field round-trips …`、`corrupt / legacy npcSchedule payloads fall back …`；e2e：`extend.saveHasNpcSchedule`、`extend.reload.npcScheduleRestored`、`npc.saveWritesState`、`npc.reload.restored` |
| NPC runtime / marker 或 UI 显示活动 | HUD `#gp-npc-activity` 徽标（`gameplayUi.ts`）；`NpcRuntime.activity` + marker 活动染色（`npcRuntime.ts` / `app.ts`） | e2e：`npc.hud*`、`npc.markerShowsActivity`、`npc.markerTintFollowsActivity`；unit：`npcRuntime: setActivity mirrors …` |
| 可用 dev API 查 | `window.__openworld.gameplayNpcSchedule()`（`NpcScheduleView`）；也在 `gameplay().view.npcSchedule`；`npc()` 的 `activity` | e2e：`npc.apiPresent`、`npc.apiMatchesView`、`npc.viewMatchesApi`、`npc.bootApi` |
| readme | `README.md` 新增「C 垂直切片 / NPC 日程」段 | 本文件 + README |
| 测试 | 新 `tests/unit/npcScheduleWire.test.mjs`（11）；`tests/c-slice-e2e.mjs` 新增 39 检查；`package.json` test:unit 追加该文件 | 见 §5 |
| B1 gate 29 / app 改 ledger amend | `evidence/b1-arc-reparam*.json` 重绑 `appTsSha256` + `cNpcSchedule` 块；归档 `*.s13-cnpcschedule-archive.json` | 见 §6；`evidence/c-npc-b1-gate.log` |
| 不要 git | 未执行任何 git 命令 | — |

## 3. 接线

### 3.1 `src/ui/gameplayController.ts`

- 新增导出：`NPC_SCHEDULE_DEFAULT_BOOK`、`NPC_SCHEDULE_VENDOR_ID = TAISHAN_STREET_VENDOR_SCHEDULE.npcId`。
- `GameplayControllerOptions` 新增：`npcSchedule?: unknown`（存档值，容错）、`npcScheduleBook?: NpcScheduleBook`（默认 `[TAISHAN_STREET_VENDOR_SCHEDULE]`）。
- 字段：`npcScheduleBook`、`npcSchedule: NpcScheduleState`、`npcScheduleContextKey: string | null`、`lastNpcScheduleChanges`。
- 构造：`deserializeNpcScheduleState(options.npcSchedule, book)` → 用 `state.lastContext` 初始化 `npcScheduleContextKey` → `syncRuntimeTimeWeather()` 之后 `syncNpcSchedule()`。
  - 全新档：state 为空 → 首次 tick → `tickCount = 1`、`transitions = 0`、initial change。
  - 读档（context 相同）：`key === contextKey` → 不重 tick → `tickCount` / `transitions` / `sinceAbsMinute` 原样保留。
  - 读档（context 不同）：正常 tick；activity/rule 变了才计 transition。
- `syncNpcSchedule()`：context key = `day|minuteOfDay|season|weather`；仅当 key 变化才 `tickNpcSchedules`（`tickCount` 只按 context 变化增长，避免 60Hz 空转）。
- 新方法：`npcScheduleView()`、`npcScheduleSave()`、`npcScheduleLastChanges()`、`npcScheduleVendor()`（`NPC_SCHEDULE_VENDOR_ID` 行，否则首行）。
- `GameplayView.npcSchedule: NpcScheduleView`（`snapshot()` 里带上）。
- `tickTimeWeather()`：`tickTimeWeatherCore` → `syncRuntimeTimeWeather()` → `syncNpcSchedule()`。
- `setTimeWeatherTime()` / `setWeather()` / `clearForcedWeather()`：`syncRuntimeTimeWeather()` → `syncNpcSchedule()`。

### 3.2 `src/game/app.ts`

- `initGameplay()`：`savedNpcSchedule = sameRoute ? saved.state.npcSchedule : undefined` → 传 `npcSchedule`。
- `persistProgress()`：`state.npcSchedule = this.gameplay.npcScheduleSave()`（与 `state.timeWeather` 并列，`saveVersion` 仍 1）。
- `tickGameplayClock()`：`tickTimeWeather(FIXED_DT)` → `syncWeatherVisual()` → `syncNpcActivity()`。
- `performGameplaySetTime / SetWeather / ClearWeather` 之后也 `syncNpcActivity()`；`startNpc()` / `startNpcFromQuery()` 在 `npcRuntime.start()` 前 `syncNpcActivity()`。
- `syncNpcActivity()`：`npcScheduleRow()`（`gameplay.npcScheduleView()` → vendor 行）→ `npcRuntime.setActivity(row)` + `applyNpcActivityToMarker(row)`。
- 「已有 marker」= B4 `npc-route-marker`：材质按活动染色（emissive 0.9×），`marker.metadata.activity/activityLabel` 记录当前活动；未创建 marker 时 no-op。
- `NpcDebugInfo`（`npc()`）：来自 `NpcRuntimeSnapshot.activity`（`activity` 行：npcId/name/activity/activityLabel/ruleId/priority/fallback/sinceAbsMinute/sinceClockText/transitions）；
  `marker` 额外带 `activity / activityLabel / color`。`NpcMarkerDebug` 同步扩展。
- `OpenWorldApi` 新增 `gameplayNpcSchedule(): NpcScheduleView | null`；`installApi()` 接线。

### 3.3 `src/ui/gameplayUi.ts`

- `#gp-twhud` 内新增（wallet 之后）：`#gp-npc-activity` → `#gp-npc-name` + `#gp-npc-activity-label`；
  新导出 CSS `GAMEPLAY_NPC_CSS`（`mount()` 注入 `GAMEPLAY_CSS + GAMEPLAY_EXTEND_CSS + GAMEPLAY_NPC_CSS`）。
- `renderNpcSchedule(view)`（`render()` 内、`renderTimeWeather` 之后）写 data 属性：
  `data-npc-id / data-activity / data-activity-label / data-rule-id / data-priority / data-fallback / data-transitions / data-since-clock / data-tick-count`；
  文案为「红门街市摊主·摆摊」等（数据驱动，来自 view）。
- 标题/加载等 beforePlay 屏幕仍由 `#gp-twhud.is-hidden` 隐藏；无 schedule 行时 chip 自身 `is-hidden`。

### 3.4 `src/game/npcRuntime.ts`

- 新导出 `NpcRuntimeActivity`、`NPC_ACTIVITY_MARKER_COLORS`、`npcActivityMarkerColor(activity)`。
  颜色（RGB 0..1）：`stall` [0.95,0.55,0.14]（= 原 marker 橙）、`mountain` [0.4,0.8,0.42]、`meal` [0.97,0.78,0.22]、
  `closeStall` [0.68,0.48,0.9]、`rest` [0.36,0.58,0.82]；null/未知 → 原橙。
- `NpcRuntimeSnapshot.activity: NpcRuntimeActivity | null`（emptySnapshot 也带 null）；`NpcRuntime.setActivity(row: NpcScheduleNpcView | null)`、`activityState` getter。
- 仅镜像展示状态：不改 walker / 路径 / 步进（B4 NPC e2e 仍 34/34；`npc()` 的原有字段不变，新增字段向后兼容）。

### 3.5 `src/core/saveService.ts`

- `import type { NpcScheduleState }`；`SaveStateV1.npcSchedule?: NpcScheduleState`（与 `timeWeather` 同风格的可选、加性字段）。`SAVE_VERSION` 仍为 1，`migrateSave` 原样透传。

## 4. 行为（e2e 实测）

- day 0 = 周一；开局 08:00 春 clear → `stall-morning / 摆摊`（transitions 0，tickCount 1）。
- 工作日边界：11:30 `meal-lunch / 用膳` → 12:30 `stall-afternoon` → 17:45 `close-stall / 收摊` → 18:45 `meal-dinner` → 21:30 `rest-night / 休息`。
- 天气：10:00 rain → `weather-rest / 休息`（priority 110）；clear → 回 `stall-morning`；05:45 fog → `weather-close / 收摊`（priority 100）。
- 周末：day 6 08:00 clear → `mountain-weekend / 上山`；rain → `weather-rest`；clear → 回 `mountain-weekend`。
- 庙会日：day 5 11:45 → `fair-day-stall`（priority 40，压过 meal-lunch）。
- 冬季：day 90 06:00 → `winter-late-open / 休息`（priority 25）；08:00 clear → `mountain-winter-weekend / 上山`。
- 存档恢复：day 90 08:00 mountain 存盘 → reload → `tickCount / activity / ruleId / transitions / sinceAbsMinute / lastContext` 全部一致，标题画面即可读到（`gameplay().view.npcSchedule`），开始后 HUD 也恢复。
- marker：`npcStart({routeId:'street'})` 后 `npc().activity.activity === 'mountain'`、`marker.activity === 'mountain'`、`marker.color = [0.4,0.8,0.42]`；换到 day 90 06:00 后 `activity/marker` 变 `rest`、`color=[0.36,0.58,0.82]`。

## 5. 测试与证据

| 命令 | 结果 | 证据 |
|---|---|---|
| `npx tsc --noEmit` | exit 0（无输出） | `evidence/c-npc-typecheck.log` |
| `npm run test:unit` | **537 / 537 pass**（526 既有 + 11 新 `npcScheduleWire`） | `evidence/c-npc-unit.log` |
| `npm run c:slice:e2e` | **PASS 272 / 272**（233 既有 + 39 新；consoleErrors 0、pageErrors 0） | `evidence/c-slice-e2e.json`、`evidence/c-npc-c-slice-e2e.log` |
| `npm run check:e2e` | **CHECK-E2E: PASS**（smoke 4/4；B6 camera 11/11；B4 NPC e2e 34/34；probe-state） | `evidence/c-npc-check-e2e.log` |
| `npm run build` | exit 0（vite build，1.18 s） | `evidence/c-npc-build.log` |
| `npm run check:b1`（amend 后） | **29 / 29 PASS**；此前 28/29（仅 `evidence.snapshotChain` FAIL） | `evidence/c-npc-b1-gate.log`、`evidence/b1-gate-report.json` |

- 新单测文件：`tests/unit/npcScheduleWire.test.mjs`（11 tests）覆盖：boot/default book、context 去重与 tickCount、边界+transitions/since、天气覆盖与恢复、
  周末/庙会/冬季、存档 round-trip、坏档回退（含 lastContext 重建）、SaveStateV1 可选字段、advance/snapshot JSON-safe、NpcRuntime activity+颜色、自定义 book。
- 新 e2e 检查（39）：`npc.bootSchedule / bootApi / hudHiddenOnTitle / hudVisibleAfterStart`；`extend.saveHasNpcSchedule`、`extend.reload.npcScheduleRestored`、`extend.reload.npcHudRestored`；
  `npc.apiPresent / apiMatchesView / timeWindowStall / hudShowsActivity / hudTextAndAttrs / boundary*`（meal/afternoonStall/closeStall/dinner/rest）、`transitionCounted / transitionChain`、
  `hudFollowsBoundary / hudShowsRest / returnStall / weatherRest / hudShowsWeatherRest / weatherClears / weatherCloseStall / fairDayStall / weekendMountain / weekendRainRest /
  winterLateOpen / winterWeekendMountain / winterSeasonContext / viewMatchesApi / saveWritesState / reload.ready / reload.restored / reload.hudShowsRestoredActivity /
  markerShowsActivity / markerTintFollowsActivity`。
- `package.json` 的 `test:unit` 已追加 `tests/unit/npcScheduleWire.test.mjs`（task-68 的 `npcSchedule.test.mjs` 原已在列）。
- e2e 重跑了既有截图（`evidence/c-slice-*.png`、`c-weather-*.png` 等由脚本自动刷新）；`check:e2e` 刷新了 `b4-npc-e2e.json` / `b6-camera-e2e.json`（内容仍 PASS）。

## 6. B1 gate 29/29 与账本 amend

- 改 `app.ts` 后 `npm run check:b1` → **FAIL 28/29**，唯一 blocker `evidence.snapshotChain`：`appTsSha256 a503839e… → 新 hash`（`mismatchesBefore` 记录在 ledger `cNpcSchedule` 块）。
- 只重绑 `inputs.final.appTsSha256`（与 `generatedAt/lastAmendedAt/lastAmendedBy/status` + 新增 `cNpcSchedule` 区块）；**未重跑 546,544 tick 的 B1 walk**；
  world / geometry / collision / nav / visual / walk 证据全部 S13 原样。
- 归档（amend 前）：`evidence/b1-arc-reparam.s13-cnpcschedule-archive.json`、`evidence/b1-gate-report.s13-cnpcschedule-archive.json`。
- 重冻脚本：`.tmp/c-npc-refreeze.mjs`（一次性脚本，同 task-66/67 的 `.tmp/*-refreeze.mjs` 做法；`.tmp` 不入正式资产）。
- 最终：`evidence/b1-arc-reparam.json` → `npm run check:b1` **29/29 PASS**；报告 `evidence/b1-gate-report.json`（`evidence/c-npc-b1-gate.log`）。
- 未宣称：本 amend 不是 B1 走测重跑，也不是 C gate signoff；`docs/gates/C-status.md` 的 C 门判定不变。

## 7. 设计决定 / 边界

| # | 决定 / 边界 |
|---|---|
| D1 | schedule 状态归 `GameplayController`（与 timeWeather 同一个 tick 所有者），app 只做镜像/显示/存档。 |
| D2 | 相同 context 去重：`tickCount` 只在 context 变化时 +1；重复 `setTimeWeatherTime` 同一时刻不产生 change。 |
| D3 | 读档时若 `lastContext` 与恢复后的 TimeWeather context 一致 → 不重 tick（`tickCount` 精确保留）；不一致 → 正常 tick（可能计 transition）。 |
| D4 | HUD 徽标挂在既有 `#gp-twhud`，不新增 overlay；beforePlay 仍整条隐藏。 |
| D5 | marker 仍是一个 sphere（无 NPC 模型/动画/寻路接入改动）；活动只体现为颜色 + debug 字段；`npcStart` 不自动按活动摆到摊/上山位置。 |
| D6 | 不改 task-68 的 `npcSchedule.ts` 核心（纯模块语义不变）；不改 `book` 内容（示例日程仍是模块内 preset）。 |
| D7 | 只在 street（`GameplayController` 仅 street 创建）：stairs/full 无 schedule（`view.npcSchedule` 不存在于其 API；`npc()` 的 activity 为 null，marker 用原橙色）。 |
| D8 | 未做：按活动开关摊位交互 / 动画 / 音效；无农历；无 NPC 多实体。 |
| D9 | 不改 `SAVE_VERSION`；`npcSchedule` 与 `timeWeather` 一样是可选的加性字段（旧档缺字段 → 从当前 TimeWeather context 重新初始化）。 |
| D10 | 不是 C 门 signoff：只交付「NPC 日程基础接线」这一项；「6–10 个有职业与动作的 NPC」等 C-status 的 NOT_DONE 不变。 |

## 8. 复现

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
# 4180 dev server 在跑（npm run dev）时：
npx tsc --noEmit
npm run test:unit              # 537/537
npm run c:slice:e2e            # 272/272 → evidence/c-slice-e2e.json + 截图
npm run check:e2e              # CHECK-E2E: PASS
npm run build
npm run check:b1               # 29/29 (after appTsSha amend)
```

## 9. 证据索引

| 证据 | 说明 |
|---|---|
| `evidence/c-slice-e2e.json` + `evidence/c-npc-c-slice-e2e.log` | 272/272 e2e（含 39 新 `npc.*` / `npcSchedule` 检查 + samples） |
| `evidence/c-npc-unit.log` | `npm run test:unit` 537/537（526 + 11 npcScheduleWire） |
| `evidence/c-npc-typecheck.log` | `npx tsc --noEmit` exit 0（空输出） |
| `evidence/c-npc-check-e2e.log` | `check:e2e` PASS（smoke 4/4、B6 11/11、B4 NPC 34/34） |
| `evidence/c-npc-build.log` | `npm run build` exit 0 |
| `evidence/c-npc-b1-gate.log` | `check:b1` 29/29（amend 后） |
| `evidence/b1-arc-reparam.json` / `evidence/b1-gate-report.json` | 重绑 `appTsSha256` 的 S13 账本 / gate 报告 |
| `evidence/b1-arc-reparam.s13-cnpcschedule-archive.json` / `evidence/b1-gate-report.s13-cnpcschedule-archive.json` | amend 前归档 |
| `evidence/c-npc-wire.json` | 本任务机器可读汇总（计数 / 文件 sha / ledger） |
| `docs/plans/C-npc-wire.md`（本文）、`docs/plans/C-npc-schedule.md`、`README.md` | 文档 |

**声明**：未执行任何 git 操作；本任务不是 C 门 signoff。
