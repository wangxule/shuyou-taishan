# C · NPC 日程核心模块 — npcSchedule

> **后续（task-70，已接线）**：`tickNpcSchedules` 已接入 `GameplayController`/app 存档/HUD/NpcRuntime marker，见 [C-npc-wire.md](C-npc-wire.md)。
> 本文是 task-68 核心模块的交付快照；文中「未接 app / 未纳入 test:unit」等表述指 task-68 当时状态。

> task-68 · 阶段 C/E「活的世界 · NPC 日程基础」· 2026-12-20 · owner `c-npc-schedule`
> 交付（仅新增，未改任何既有文件）：
> - `src/gameplay/npcSchedule.ts`（新，1126 行 / 40,649 B）
> - `tests/unit/npcSchedule.test.mjs`（新，1281 行 / 63,846 B）
> - `docs/plans/C-npc-schedule.md`（新，本文件）
> 状态：**核心实现 + 单测 + typecheck 完成**；未接入 app（任务要求只新文件）；未执行任何 git 操作。
> 证据：`node --experimental-strip-types --test tests/unit/npcSchedule.test.mjs` → **55 tests / 55 pass / 0 fail**（~320 ms）；
> `npx tsc --noEmit` → **exit 0**（TypeScript 7.1.2，Node v24.15.0）；既有 `npm run test:unit` → **471 / 471 pass**（未包含本新测试，见 `13`）。

## 1. 结论（TL;DR）

- 新增 pure TS、零新增依赖（唯一 import 是 `src/world/timeWeather.ts`）、无 DOM / Babylon / `Date.now()` / `Math.random()` 的 NPC 日程核心：
  - **5 个活动状态**：`stall` 摆摊 / `mountain` 上山 / `meal` 用膳 / `closeStall` 收摊 / `rest` 休息；
  - **规则** `NpcScheduleRule`：`from`/`to` 时钟窗口（含跨午夜，`from===to` 或省略 = 全天）+ `weekdays` + `days` + `seasons` + `weather`/`blockedWeather` + `priority`；
  - **解析**：`priority` 高者胜；同 priority 取规则表更靠前（index 小）者；无规则命中用 `fallback`（默认 `rest`）；
  - **状态**：`NpcScheduleState` 每 NPC 记 `activity` / `ruleId` / `priority` / `fallback` / `sinceAbsMinute` / `transitions`；`tickNpcSchedules` 返回 `{ state, context, changes, view }`；
  - **TimeWeather 桥**：`scheduleContextFromTimeWeather(getTimeWeatherView(tw))` → `{ day, minuteOfDay, season, weather }`；有整日模拟、强制天气、换季、同 seed 同 tick 粒度一致的集成单测；
  - **序列化**：`serializeNpcScheduleState` 深拷贝（JSON-safe）+ `deserializeNpcScheduleState(raw, book?)` 容错恢复（坏档不抛错，可重建缺失/损坏 NPC）；
  - **校验**：`validateNpcSchedules` / `validateNpcSchedule` / `assertNpcSchedulesValid`（带路径的可读错误）；
  - **参考内容** `TAISHAN_STREET_VENDOR_SCHEDULE`（红门街市摊主）：工作日摆摊/用膳/收摊/休息、周末上山、冬季晚开、雨雪雾收摊歇息、庙会日延长摆摊。
- 55 条单测全过；既有 `npm run test:unit` 471/471 全过；`tsc --noEmit` exit 0。
- 明确未做 / 边界：不接 app、不接存档 schema、不做移动/导航目标、不做农历/节庆日历、不 git（见 `14`）。

## 2. 任务要求 → 实现 → 证据

| 要求（task-68 / lead） | 实现（`src/gameplay/npcSchedule.ts`） | 单测证据（`npcSchedule.test.mjs`） |
|---|---|---|
| 5 个活动状态：摊位/上山/用膳/收摊/休息 | `NPC_ACTIVITIES`、`NPC_ACTIVITY_LABELS`、`NPC_SCHEDULE_FALLBACK_ACTIVITY`、参考日程 `TAISHAN_STREET_VENDOR_SCHEDULE` | `constants: five activity states ...`；`vendor: weekday routine timeline ...` |
| weekday | `WEEKDAYS` / `weekdayOfDay`（day 0 = 周一）/ `weekdayNameOfDay` / `parseWeekday`；规则 `weekdays` 接受 0..6 或 `'mon'..'sun'`；跨午夜窗口按 anchor day 判 | `weekdays: day 0 is Monday ...`；`conditions: weekdays accept names or numbers ...` |
| day | 规则 `days`（绝对日编号，0 起）同样按 anchor day；示例庙会日 `days: [5,15,25]` | `conditions: absolute days gate the anchor day ...`；`vendor: example fair days ...` |
| season | 规则 `seasons`；context `season`；缺省/非法时用 `seasonForDay(day)` 推导（可传 `daysPerSeason`） | `conditions: seasons gate; missing season ...`；`timeWeather: season rollover ...` |
| weather | 规则 `weather` 白名单 + `blockedWeather` 黑名单；context `weather`；未知 id 退化成 `clear` | `conditions: weather allowlist and blockedWeather`；`vendor: rain/snow/fog ...`；`timeWeather: forced rain mid-morning ...` |
| time windows | `from` 含 / `to` 不含；跨午夜（`from > to`）；全天（省略或 `from===to`）；溢出分钟按 `normalizeClock` 回绕 | `time window: from is inclusive ...` 等 3 条 |
| priority / 冲突 | `priority` 默认 0、大者胜、同分取更靠前规则；无匹配 → `fallback`（默认 `rest`）；`matchCount` / `fallback` / `ruleId` 明确 | `priority: higher wins ...`；`resolution: fallback ...` |
| 确定性 tick | `tickNpcSchedules` 纯函数重算全部 NPC（无 RNG / 无 Date）；`changes` / `sinceAbsMinute` / `transitions`；活动是 context 的纯函数 | `tick: activity is a pure function of context ...`；`tick: 1-minute and 30-minute stepping agree ...`；`tick: a direct jump ...` 等 13 条 |
| 接 TimeWeather timeContext | `scheduleContextFromTimeWeather(view)`：`view.clock.day` + `view.timeContext.{minuteOfDay,season}` + `view.weather` → context | `timeWeather: ...` 4 条（整日 288 tick 模拟、forceWeather、换季、tick 粒度） |
| 序列化 | `serializeNpcScheduleState` / `deserializeNpcScheduleState(raw, book?)`；v1；坏档不抛；round-trip 深相等 | `save: ...` 6 条 |
| 校验 | `validateNpcSchedules` / `validateNpcSchedule` / `assertNpcSchedulesValid`；`create` / `tick` 入口强制校验 | `validation: ...` 5 条 |
| 只新文件、不接 app、不 git | 仅新增上述 3 个文件；未改 app / package.json / 存档 / 既有测试；未执行 git | 文件清单（`13`） |
| tests + doc | 55 条 `node:test`，本文件 | `13` |

## 3. 数据模型

```ts
type NpcActivity = 'stall' | 'mountain' | 'meal' | 'closeStall' | 'rest'

interface NpcScheduleRule {
  id: string
  activity: NpcActivity
  from?: string                 // 'HH:MM' inclusive；与 to 一起省略 = 全天
  to?: string                   // 'HH:MM' exclusive；from === to = 全天
  priority?: number             // 默认 0；大者胜；同分取更靠前
  weekdays?: (0..6 | 'mon'..'sun')[]  // anchor day（窗口开始那天）
  days?: number[]               // 绝对日（day 0 起）anchor day
  seasons?: Season[]            // 当前 context.season
  weather?: WeatherId[]         // 当前 context.weather 白名单
  blockedWeather?: WeatherId[]  // 当前 context.weather 黑名单
  note?: string                 // 仅文档，不参与判定
}

interface NpcScheduleDefinition {
  npcId: string
  name?: string
  fallback?: NpcActivity        // 默认 'rest'
  rules: readonly NpcScheduleRule[]
}
type NpcScheduleBook = readonly NpcScheduleDefinition[]

interface NpcScheduleContext {          // 规范化后（整数分钟）
  day: number
  minuteOfDay: number
  season: Season
  weather: WeatherId
}
interface NpcScheduleContextInput {     // 接受宽松输入
  day: number
  minuteOfDay: number
  season?: Season                       // 省略 -> seasonForDay(day)
  weather?: string                      // 省略/未知 -> 'clear'
  daysPerSeason?: number                // 仅缺省 season 时使用，默认 30
}

interface NpcScheduleNpcState {
  npcId: string
  activity: NpcActivity
  ruleId: string | null        // null = fallback
  priority: number
  fallback: boolean
  sinceAbsMinute: number       // 该 entry 首次被观察到的绝对游戏分钟
  transitions: number          // 非 initial 的 entry 变化次数
}
interface NpcScheduleState {
  version: 1
  tickCount: number
  lastAbsMinute: number | null
  lastContext: NpcScheduleContext | null
  npcs: Record<string, NpcScheduleNpcState>
}
```

- state 是 plain JSON-safe；`JSON.stringify` 安全，可直接进存档；**不含** schedule definitions（book 由调用方持有并每 tick 传入）。
- `version === 1`；`tickCount` 从 0 起；`lastContext` 总是规范化后的 context。
- 纯函数契约：`evaluateNpcSchedule` / `tickNpcSchedules` / `createNpcScheduleState` / `deserializeNpcScheduleState` 均不修改输入（单测 JSON 快照对比）。

## 4. 日历与时间窗口语义

### 4.1 weekday / day

- `WEEKDAYS = ['mon','tue','wed','thu','fri','sat','sun']`，**day 0 = 周一**，…，day 6 = 周日。
  `weekdayOfDay(day)` 返回 0..6（负 day 按模回绕：`weekdayOfDay(-1) === 6`）；`weekdayNameOfDay` 返回 `'mon'..'sun'`。
- `parseWeekday`：接受 `'mon'..'sun'` 或整数 0..6，其余（`7`、`-1`、`1.5`、`'MON'`、`'Monday'`）→ `null`。
- **约定**：TimeWeather 的 day 0 是「春 day 0」，没有现实日历锚点；本模块固定取 **day 0 = 周一**（文档明示的 convention）。
  如果内容要别的周起点，可用 `days` 或以后加 offset；目前没有额外 offset 字段。
- `days` 是绝对日（`0..` 的整数），例：示例日程 `days: [5,15,25]` 为庙会日（都落在春季，绝对日）。
- `weekdays` 与 `days` 都按 **anchor day** 判（见 4.2）；空数组等价于省略 = 不限制。

### 4.2 时间窗口

| 形式 | 含义 | 例 |
|---|---|---|
| `from < to` | 当天 `[from, to)` | `05:30–11:30` → 05:30 含，11:29 含，11:30 不含 |
| `from > to` | 跨午夜 `[from, 24:00) ∪ [00:00, to)` | `21:00–05:30` → 21:00..23:59 与 00:00..05:29 |
| 省略 `from`+`to` | 全天（`00:00–24:00`） | 例如天气覆盖规则 |
| `from === to` | 全天（同上） | `08:00–08:00` 也是全天 |
| 只有 `from` 或只有 `to` | 非法：validation 报错；evaluate 视为不匹配 | `'from' and 'to' must be provided together` |

- 分钟粒度：context 的 `minuteOfDay` 先规范化为整数（`floor`）；`normalizeClock` 处理溢出（1440 → 次日 00:00）。
- **anchor day**：跨午夜窗口的日期条件（`weekdays` / `days`）按 **窗口开始那天** 判。
  例：`weekdays: ['mon']` + 21:00–05:30 → 周一 22:00 命中（anchor 周一）；**周二 02:00 仍命中**（anchor 周一）；周二 22:00 不命中；周一 02:00 不命中（anchor 周日）。
- `seasons` / `weather` / `blockedWeather` 按**当前 context** 判（不是 anchor day）。
- `windowStartAbsMinute`（resolution 字段）：当前 occurrence 的窗口起点绝对分钟：
  - 当天窗口：`day*1440 + from`；
  - 跨午夜：`minute >= from` → `day*1440 + from`；`minute < to` → `(day-1)*1440 + from`；
  - 全天：`day*1440`。
  - 它是**窗口起点**，不扣更高 priority 的覆盖/天气切换；「实际被观察到的切换时刻」看 state 的 `sinceAbsMinute`（`7`）。
- `anchorDay`（resolution 字段）：= 窗口开始那天的 day（跨午夜清晨 = day-1）。

### 4.3 条件字段

| 字段 | 类型 | 含义 | 缺省/空数组 |
|---|---|---|---|
| `weekdays` | `(0..6 / 'mon'..'sun')[]` | 允许的星期（anchor day） | 不限 |
| `days` | `number[]`（非负整数） | 允许的绝对日（anchor day） | 不限 |
| `seasons` | `Season[]` | 允许的季节（当前 context） | 不限 |
| `weather` | `WeatherId[]` | 允许的天气（当前 context） | 不限 |
| `blockedWeather` | `WeatherId[]` | 禁止的天气；在 `weather` 之后生效 | 不禁 |
| `priority` | finite number | 大者胜；同分取靠前；默认 0 | 0 |

所有**同时存在**的条件都要通过（AND）。空数组 = 不限制 = 与省略相同（有单测）。
`weather` 是白名单（如 `['clear','cloud']`），`blockedWeather` 是黑名单；两者都存在时先白后黑。

## 5. 规则匹配、优先级与 fallback

1. `normalizeNpcScheduleContext(context)`（整数分钟、season/weather 补默认）；
2. 对每条 rule 依次判：clock window → `weekdays` → `days` → `seasons` → `weather` → `blockedWeather`，全部通过才算 candidate；
3. winner = priority 最大者；同 priority 取 **规则表更靠前**（index 小）者；未写 priority = 0；
4. 无 candidate → `definition.fallback ?? 'rest'`（`ruleId: null, priority: 0, fallback: true, matchCount: 0`；`windowStartAbsMinute = day*1440`）。

`evaluateNpcSchedule(definition, context)` → `NpcScheduleResolution`：

```ts
{
  npcId, activity, activityLabel,
  ruleId: string | null, priority: number, fallback: boolean,
  windowStartAbsMinute: number, anchorDay: number, matchCount: number,
  context: NpcScheduleContext,
}
```

- `isNpcScheduleRuleActive(rule, context)`：单条规则是否生效（同判定逻辑，供预览/调试）。
- `matchCount`：当前 context 命中的规则条数（没有命中 = 0；有 fallback 时也是 0）。
- context 校验契约与 TimeWeather 一致：非有限 `day` / `minuteOfDay` → `RangeError`；非对象 → `TypeError`；未知 `weather` → `clear`；缺省 `season` → `seasonForDay(day, daysPerSeason ?? 30)`。

## 6. 参考日程：`TAISHAN_STREET_VENDOR_SCHEDULE`（红门街市摊主）

> 仅为 **data preset**（在模块里导出，供单测/文档/以后提进内容表）；**未接 app**。
> 示例庙会日 `days: [5,15,25]` 是示意，不是农历。day 0 = 周一；`npcId = 'npc_street_vendor'`，`name = '红门街市摊主'`，`fallback = 'rest'`。

| rule id | 活动 | from–to | prio | 条件 |
|---|---|---|---:|---|
| `rest-night` | rest | 21:00–05:30（跨夜） | 10 | — |
| `stall-morning` | stall | 05:30–11:30 | 10 | — |
| `meal-lunch` | meal | 11:30–12:30 | 10 | — |
| `stall-afternoon` | stall | 12:30–17:30 | 10 | — |
| `close-stall` | closeStall | 17:30–18:30 | 10 | — |
| `meal-dinner` | meal | 18:30–19:30 | 10 | — |
| `rest-evening` | rest | 19:30–21:00 | 10 | — |
| `mountain-weekend` | mountain | 07:00–11:30 | 20 | `weekdays: sat/sun`，`seasons: spring/summer/autumn` |
| `winter-late-open` | rest | 05:30–07:00 | 25 | `seasons: winter` |
| `mountain-winter-weekend` | mountain | 08:00–11:30 | 30 | `weekdays: sat/sun`，`seasons: winter`，`weather: clear/cloud` |
| `fair-day-stall` | stall | 11:30–13:00 | 40 | `days: [5,15,25]` |
| `weather-close` | closeStall | 05:30–21:00 | 100 | `weather: rain/snow/fog` |
| `weather-rest` | rest | 08:00–21:00 | 110 | `weather: rain/snow/fog` |

**春/夏/秋 工作日（clear/cloud/afterrain）**——单测逐边界验证：

| 时段 | rule | 活动 |
|---|---|---|
| 00:00–05:30 | rest-night | 休息 |
| 05:30–11:30 | stall-morning | 摆摊 |
| 11:30–12:30 | meal-lunch | 用膳 |
| 12:30–17:30 | stall-afternoon | 摆摊 |
| 17:30–18:30 | close-stall | 收摊 |
| 18:30–19:30 | meal-dinner | 用膳 |
| 19:30–21:00 | rest-evening | 休息 |
| 21:00–24:00 | rest-night | 休息 |

**变体**（都有单测）：
- **周末（春/夏/秋）**：`05:30–07:00 stall-morning` → **07:00–11:30 mountain-weekend 上山** → 11:30–12:30 meal-lunch → 12:30 起照常。
  （day 6 周日有完整 1440 分钟扫描：rest→stall→mountain→meal→stall→closeStall→meal→rest，transitions 7 次 + 21:00 同活动换规则 1 次 = 8。）
- **冬季**：`05:30–07:00 winter-late-open`（rest，priority 25 压过 stall）→ 07:00 起 stall-morning；周末 **08:00–11:30 mountain-winter-weekend**（仅 clear/cloud；afterrain/rain/fog 不算）；周六晴/云 08:00 上山，雨/雾 → weather-rest，afterrain → stall-morning。
- **雨 / 雪 / 雾**：05:30–08:00 `weather-close`（**收摊** closeStall）→ 08:00–21:00 `weather-rest`（**休息**）；21:00 后照常 rest-night。
  周末同样被压过（不 mountain）；5:00 / 22:00 仍 rest-night。其它天气（clear/cloud/afterrain）不触发。
- **庙会日 `days: [5,15,25]`**：11:30–13:00 `fair-day-stall`（priority 40）把摊摆过午饭：11:30–13:00 为 stall（覆盖 meal-lunch 与 afternoon 的前 30 分），13:00 起 stall-afternoon；day 6 / 35 非庙会日 → meal-lunch。
- **覆盖测试**：4 个季节起始日（1/31/61/91）各 7 天 × 每 15 分钟 × 6 天气 = **16,128 个 context 全部有规则命中**（无 fallback、matchCount ≥ 1），此测试 ~68 ms。

## 7. Tick 状态机与确定性

```ts
const out = tickNpcSchedules(state, book, context)
// out = { state, context, changes, view }
```

- `createNpcScheduleState(book = [], initialContext?)`：
  - 无 context → `{ version:1, tickCount:0, lastAbsMinute:null, lastContext:null, npcs:{} }`（空态）；
  - 有 context → 立即按该 context 初始化全部 NPC（`tickCount:0`，`transitions:0`，`sinceAbsMinute = context 的绝对分钟`），没有 change 事件；
  - 非法 book → 抛 `Invalid NPC schedule definitions: ...`。
- 每次 `tickNpcSchedules` 都**从 book 重算**所有 NPC（不依赖上次 activity 的推断，所以无漂移）：
  1. `normalizeNpcScheduleContext` → `atAbsMinute = day*1440 + minuteOfDay`；
  2. 遍历 `book`（按顺序）：`evaluateNormalized` 出 resolution；
  3. **首次见到该 NPC** → 建 row（`transitions: 0`，`sinceAbsMinute = atAbsMinute`），change `{ initial: true, fromActivity: null, fromRuleId: null }`；
  4. **activity 与 ruleId 都没变** → 保留 row（`sinceAbsMinute` / `transitions` 保持；priority/fallback 刷新）；
  5. **变了** → `transitions += 1`，`sinceAbsMinute = atAbsMinute`，change `{ initial: false, fromActivity, toActivity, fromRuleId, toRuleId }`；
  6. `npcs` 按 book 顺序重建；**book 里删掉的 NPC 被丢弃**，新加的 NPC 以 initial 初始化（definitions 是权威）。
  - `tickCount += 1`；`lastAbsMinute` / `lastContext` 更新；返回的 `view` 是同一 state 的只读读模型。
- `NpcScheduleChange`：`{ npcId, fromActivity, toActivity, fromRuleId, toRuleId, atAbsMinute, atDay, atMinuteOfDay, initial }`。
  **change = entry 变化（activity 或 ruleId 任一）**：例如 09:00 高 priority 的「同活动不同 rule」生效 → `fromActivity === toActivity === 'stall'`，仍发 change 且 `transitions += 1`（有单测）。
- **确定性**（无 RNG、无 wall clock、无累计 drift）：
  - 活动/规则 = context 的纯函数：day 6 的 1440 分钟逐分钟 `tickNpcSchedules` 与 `evaluateNpcSchedule` 每分钟一致（测试）；1 分钟 vs 30 分钟步长跑完两天 → 同一 activity/rule、同一 transitions（16）；
  - **直接跳** vs 逐分钟走：activity / ruleId / transitions 相同（`sinceAbsMinute` 见下）；
  - **`sinceAbsMinute` 是「首次观察到的时刻」**：若从 08:00 直接跳到 12:00，会记 12:00（walk 会在 11:30 记 11:30）。它是 history 字段，不是纯 context 函数。需要「按日程理论起点」时用 resolution 的 `windowStartAbsMinute`。
  - **最小 tick 粒度**：被跳过的短窗口不会被观察为 change（最终 context 的 activity 仍正确）；要收集全部切换，tick 粒度应 ≤ 最短窗口（或在边界时刻调）。当前示例的边界都是整 30 分钟。
- 输入不变：state / book / context 均不被修改（JSON 快照单测）。
- 非法 context（`NaN`/`Infinity`）→ `RangeError`；空 book 的 tick 是合法 no-op（tickCount 仍 +1）。

## 8. View 与辅助

`getNpcScheduleView(state, book?)` → `NpcScheduleView`：

```ts
{
  version, tickCount, lastAbsMinute, lastClockText: 'HH:MM' | null, lastContext,
  npcs: [{
    npcId, name: string | null,
    activity, activityLabel, ruleId, priority, fallback,
    sinceAbsMinute, sinceDay, sinceMinuteOfDay, sinceClockText, transitions,
  }],
  byActivity: { stall: [], mountain: [], meal: [], closeStall: [], rest: [] },
}
```

- 传入 `book` → 行按 book 顺序并带 `name`；不传 → 按 state.npcs 键序、`name` 为 `null`；`book` 中尚无状态的 NPC 跳过（首次 tick 后出现）。
- `byActivity` 永远含 5 个 key（空数组也保留）；id 按行顺序。
- `getNpcActivity(state, npcId)` → `NpcActivity | null`（无状态/未知 id → null）。
- `npcActivityLabel(activity)` → 中文标签；未知 id 原样返回。
- view 是 detached 拷贝：改 `view.lastContext` 不会改 state。

## 9. TimeWeather 桥

`scheduleContextFromTimeWeather(view)` 接收 `getTimeWeatherView(tw)` 的 view，做纯映射并规范化：

| context 字段 | view 来源 |
|---|---|
| `day` | `view.clock.day` |
| `minuteOfDay` | `view.timeContext.minuteOfDay`（已是整数） |
| `season` | `view.timeContext.season` |
| `weather` | `view.weather` |

```ts
import { getTimeWeatherView } from '../world/timeWeather.ts'
import { scheduleContextFromTimeWeather, tickNpcSchedules } from '../gameplay/npcSchedule.ts'

const view = getTimeWeatherView(tw)
const ctx = scheduleContextFromTimeWeather(view)
const out = tickNpcSchedules(state, book, ctx)
state = out.state
```

- 不用 `view.clock.minuteOfDay` 的浮点值——用 `timeContext` 的整数分钟（与 gameplay 条件 DSL 的 TimeContext 同一份）。
- `daysPerSeason` 不需要传：season 已在 `view.timeContext.season` 里。
- 集成单测（4 条）：
  1. **整日模拟**：`createTimeWeather({day:2, minuteOfDay:0})` + `forceWeather(tw,'clear',1440)`，每 5 游戏分钟 tick 一次（288 次）→ 活动时间线 `00:00 rest → 05:30 stall → 11:30 meal → 12:30 stall → 17:30 closeStall → 18:30 meal → 19:30 rest`，transitions 7（含 21:00 rest-evening→rest-night 同活动换规则），末态 `lastContext {day:2, minuteOfDay:1435, season:'spring', weather:'clear'}`；
  2. **强制天气**：10:00 clear→stall；`forceWeather(tw,'rain')` → rest（weather-rest）；`forceWeather(tw,'cloud')` → 回 stall（stall-morning），transitions 2；
  3. **换季**：`day 89 23:50 + 10 分钟` → day 90 00:00、season winter（`view.timeContext.season` → context）；day 90 是周日 → 08:00 winter clear 命中 `mountain-winter-weekend`；day 30 夏 08:00 → `stall-morning`；day 91 06:00 → `winter-late-open`；
  4. **同 seed 同耗时**：同一 seed 的 timeWeather 按 5 分钟步进 288 次 vs 一次 `advanceTimeWeather(1440)` → `timeContext` / `weather` / schedule context 完全相同，tick 结果 same。

## 10. 序列化与容错恢复

```ts
const saved = serializeNpcScheduleState(state)            // deep clone, JSON-safe
const restored = deserializeNpcScheduleState(saved, book) // tolerant
```

- `serializeNpcScheduleState` 深拷贝 `lastContext` / `npcs` / 每条记录；`JSON.stringify→parse` 安全；改 clone 不影响 state。
- `deserializeNpcScheduleState(raw, book?)` 容错规则：
  - 非对象 / 数组 / 基本类型 → 空 state（`createNpcScheduleState(book ?? [])`），不抛错；`version` 存在且 ≠ 1 → 空 state；缺 version 接受（宽容旧数据）。
  - `lastContext`：`{day, minuteOfDay}` 都有限 → `normalizeNpcScheduleContext`（`season` 若非法则按 day 推导，`weather` 非法 → clear）；否则 `lastContext = null`、`lastAbsMinute = null`（**不信任** raw.lastAbsMinute，能从 context 重算就重算）。
  - `tickCount`：非负整数否则 0。
  - 每 NPC 记录：`activity` 必须在 `NPC_ACTIVITIES` 内；`ruleId` 非 string → null；`priority` 非有限 → 0；`sinceAbsMinute` 非法/负 → `lastAbsMinute ?? 0`（向下取整）；`transitions` 非法 → 0；`fallback` 由 `ruleId === null` 推导；`npcId` 以 key 为准；多余字段忽略。
  - 传 `book`（推荐）：只保留 book 里的 npcId；缺失/损坏的记录且 `lastContext` 有效 → 按 `lastContext` 重新 evaluate 建 row（`sinceAbsMinute = lastAbsMinute`、`transitions = 0`）；无 `lastContext` → 留空，下一次 tick 以 `initial: true` 初始化；`book` 里多出的 id 丢弃。传 `book` 时会校验 book。
  - 不传 `book`：只保留 `raw.npcs` 里合法的记录（不重建，无法 evaluate）；坏记录丢弃。
  - 不修改 raw；合法 state 经 JSON round-trip 后 `deepEqual` 原 state，并且 tick 继续与未存档路径完全一致（单测）。
  - 恢复后未 tick 前，`npcs` 可能缺某些 book NPC（无 context 的缺失记录）——`getNpcScheduleView` 会跳过；下一次 tick 自动 initial。

## 11. 校验

- `validateNpcSchedules(value): string[]` — book 级，issues 为空 = 合法，路径形如 `npcSchedules[0].rules[2].activity`。
- `validateNpcSchedule(value, path = 'npcSchedule'): string[]` — 单条 definition。
- `assertNpcSchedulesValid(value)` — 有 issue 即抛 `Error('Invalid NPC schedule definitions:\n - ...')`；`createNpcScheduleState` / `tickNpcSchedules` / `deserializeNpcScheduleState(raw, book)`（book 传入时）都会校验。
- 检查项：
  - book 必须是数组；definition 是对象；`npcId` 非空字符串且 book 内唯一；`name` 可选字符串；`fallback` 必须是 5 个 activity 之一；`rules` 必须是数组。
  - rule 是对象；`id` 非空字符串且 definition 内唯一；`activity` ∈ 5 状态；
  - `from` / `to`：**必须成对**（同时省略 = 全天）；若有则必须 `parseClockMinutes` 合法（`'5:30'` 也接受；`'24:00'` 不接受，用全天或 `00:00`–`23:59`）；
  - `priority` finite number；`weekdays` 数组，每项 `parseWeekday` 合法；`days` 非负整数；
  - `seasons` ∈ `SEASONS`；`weather` / `blockedWeather` ∈ `WEATHER_STATES`；`note` 若在则为字符串；
  - 未知多余字段忽略（向前兼容）；空数组合法；`from===to` 合法；`rules: []` 合法（= fallback）；
  - `validateNpcSchedules('nope')` → `['npcSchedules: expected an array of schedule definitions']`。

## 12. API 速查 + 快速开始

**值 / 常量**：`NPC_SCHEDULE_VERSION`（1）、`NPC_ACTIVITIES`、`NPC_ACTIVITY_LABELS`、`NPC_SCHEDULE_FALLBACK_ACTIVITY`、`NPC_SCHEDULE_PRIORITY_TIERS`（`{routine:10, seasonal:20, weather:100, special:200}` 约定）、`WEEKDAYS`、`WEEKDAY_LABELS`、`TAISHAN_STREET_VENDOR_SCHEDULE`。

**类型**：`NpcActivity`、`NpcScheduleRule`、`NpcScheduleDefinition`、`NpcScheduleBook`、`NpcScheduleContextInput`、`NpcScheduleContext`、`NpcScheduleResolution`、`NpcScheduleNpcState`、`NpcScheduleState`、`NpcScheduleChange`、`NpcScheduleTickResult`、`NpcScheduleNpcView`、`NpcScheduleView`、`WeekdayName`、`WeekdayIndex`、`WeekdaySelector`。

**函数**（均从 `src/gameplay/npcSchedule.ts` 导出）：
- `weekdayOfDay(day)` / `weekdayNameOfDay(day)` / `parseWeekday(value)` / `npcActivityLabel(activity)`
- `normalizeNpcScheduleContext(input)` / `npcScheduleContextAbsMinute(ctx)` / `scheduleContextFromTimeWeather(view)`
- `isNpcScheduleRuleActive(rule, context)` / `evaluateNpcSchedule(definition, context)`
- `createNpcScheduleState(book?, initialContext?)` / `tickNpcSchedules(state, book, context)` / `getNpcScheduleView(state, book?)` / `getNpcActivity(state, npcId)`
- `serializeNpcScheduleState(state)` / `deserializeNpcScheduleState(raw, book?)`
- `validateNpcSchedule(value, path?)` / `validateNpcSchedules(value)` / `assertNpcSchedulesValid(value)`

**快速开始**（未来接线示意，未在 app 中实施）：

```ts
import { createTimeWeather, tickTimeWeather, getTimeWeatherView } from '../world/timeWeather.ts'
import {
  TAISHAN_STREET_VENDOR_SCHEDULE,
  createNpcScheduleState, tickNpcSchedules, scheduleContextFromTimeWeather,
  getNpcScheduleView, serializeNpcScheduleState, deserializeNpcScheduleState,
} from '../gameplay/npcSchedule.ts'

const book = [TAISHAN_STREET_VENDOR_SCHEDULE]
let tw = createTimeWeather({ seed: 20261220 })   // day 0 08:00, clear
let schedule = createNpcScheduleState(book)       // 空态，首次 tick 初始化

// 每个固定 tick（在 tickTimeWeather 之后）：
tw = tickTimeWeather(tw, 1 / 60)
const out = tickNpcSchedules(schedule, book, scheduleContextFromTimeWeather(getTimeWeatherView(tw)))
schedule = out.state
for (const ch of out.changes) {
  if (!ch.initial) console.log(ch.npcId, ch.fromActivity, '->', ch.toActivity, ch.toRuleId)
}
const hud = getNpcScheduleView(schedule, book)    // hud.npcs / hud.byActivity

// 存档 / 读档：
const saved = serializeNpcScheduleState(schedule)
schedule = deserializeNpcScheduleState(JSON.parse(JSON.stringify(saved)), book)
```

## 13. 测试与证据

**本任务测试（新文件）**：`tests/unit/npcSchedule.test.mjs` — 55 条 `node:test`：

| 组 | 条数 | 内容 |
|---|---:|---|
| `constants` / `weekdays` | 1 + 1 | 5 状态/标签/priority tiers；day 0=周一、回绕、parser |
| `context` | 3 | 规范化/溢出/取整；非法抛错；TimeWeather 桥映射 |
| `time window` | 3 | 含/不含边界；跨午夜 + anchor；全天 |
| `conditions` | 6 | weekdays、days、seasons、weather/blocked、AND、空数组 |
| `priority` / `resolution` | 1 + 3 | 高者胜/同分靠前/默认 0；fallback；windowStart/anchor；纯函数 |
| `vendor` | 6 | 工作日时间线；周末上山；冬季；雨雪雾；庙会日；16128 context 无缺口 |
| `tick` | 13 | initial、幂等、transitions/since、跨午夜、天气切换、同活动换 rule、book 权威、initial context、非法 context、1440 分钟纯函数扫描、1min vs 30min、jump vs walk、不变性 |
| `view` | 2 | 空 view/名字/标签/byActivity/since/getNpcActivity；无 book 与去别名 |
| `save` | 6 | 深拷贝、JSON round-trip 继续一致、坏 payload、字段清洗、按 book 重建、不变性 |
| `validation` | 5 | 合法；book 级错误；rule 级错误；合法边界/多余字段；assert/create/tick 抛错 |
| `timeWeather` | 4 | 整日 288 tick 时间线；forceWeather 雨→晴；换季；同 seed tick 粒度 |
| `source` | 1 | 代码无 `Date.now`/`new Date`/`Math.random`，唯一 import 是 `../world/timeWeather.ts` |

**命令与结果**：

```text
cd openworld
node --experimental-strip-types --test tests/unit/npcSchedule.test.mjs
  -> tests 55 | pass 55 | fail 0 | duration_ms ~320  (exit 0)

npx tsc --noEmit
  -> exit 0 (TypeScript 7.1.2)

npm run test:unit
  -> tests 471 | pass 471 | fail 0 | duration_ms 6944.06  (exit 0, 不含本新测试)
```

- **既有测试未回归**：`npm run test:unit` 471/471 通过；本任务只新增 3 个文件，未改任何既有文件。
- **新测试尚未加入 `package.json` 的 `test:unit` 列表**（因「只新文件」限制）→ Lead 待办，见 `14`。
- 测试覆盖的小证明点：day 6 的 1440 分钟逐分钟 scan 与 `evaluateNpcSchedule` 每分钟一致；1 分钟步进 vs 30 分钟步进 48 小时（Spring 周六/周日）→ transitions 都是 16、最终 state 一致；整日 288 tick 时间线精确；`forceWeather` 切换；`day 89→90` 换季；同 seed 同耗时。
- 运行环境：Node v24.15.0，TypeScript 7.1.2（`--experimental-strip-types`，无额外依赖）。
- **未执行 git**（未 add/commit/push/tag）。

## 14. 设计决定、偏差、已知边界

| # | 决定 | 理由 / 影响 |
|---|---|---|
| D1 | **day 0 = 周一**；`weekdays` 支持 0..6 与 `'mon'..'sun'` | TimeWeather 无现实日历锚点，本文档明示 convention；要别的起点用 `days` 或后续 offset |
| D2 | 跨午夜窗口的 `weekdays`/`days` 按 **anchor day（窗口开始日）**；`seasons`/`weather` 按当前 context | 21:00–05:30 的「周一夜」自然覆盖周二凌晨；weather 按当下 |
| D3 | 冲突 = `priority` 大者胜；同分取**更靠前**规则（不按 specificity 自动判） | 规则表顺序可控、可预测；同分顺序有单测 |
| D4 | **change = activity 或 ruleId 变化**；`transitions` 两者都计；`initial` 不计 | 同活动换 rule（例：同 stall 不同窗口）也能通知消费方；单测覆盖 |
| D5 | `sinceAbsMinute` = 首次观察到的 tick；`windowStartAbsMinute` = 窗口理论起点 | 跳步时 `since` 会不同（history 字段）；windowStart 可做展示/排程；文档已明示 |
| D6 | 每次 tick 从 book **全量重算**，不依赖上次 activity 推断 | 无累计漂移；tick 粒度无关（activity/rule）；删 NPC 即丢，新 NPC initial |
| D7 | `fallback` 默认 `rest`；`ruleId:null` / `fallback:true` 标识 | 无规则命中不崩溃也不留空 activity |
| D8 | 序列化 v1；坏档不抛、可重建；**不信任 raw.lastAbsMinute**，能由 context 重算就用它 | 与 timeWeather 的宽容风格一致；round-trip 深相等 |
| D9 | 不加 `dayOfSeason` / 农历 / 节庆循环；`days` 是绝对日 list | 当前 C/E 范围只需 weekday/day/season/weather；以后可扩字段而不破 v1 |
| D10 | 一条 rule 只有一个窗口；多个窗口 = 多条 rule（同 activity，不同 id） | 模型简单；同分时靠前的规则生效，顺序可用来消歧 |
| D11 | `from === to` = 全天；`'24:00'` 不接受（沿用 `parseClockMinutes` 契约） | 与 `src/gameplay/conditions.ts` 的 24h 契约一致；全天请省略 from/to |
| D12 | 空数组（weekdays/days/seasons/weather/blockedWeather）= 不限制 | 数据友好；有单测 |
| D13 | tick 时再跑 `validateNpcSchedules`（每次 `tickNpcSchedules` 入口） | 及早报错；13 条示例规则的校验开销可忽略（测试很快）；若以后高频可加缓存 |
| D14 | 示例 `TAISHAN_STREET_VENDOR_SCHEDULE` 留在模块里，不建 content 文件 | 任务「只新文件」限定 3 个路径；以后可原样提进内容表 |
| D15 | 不发事件 emitter / 无回调；只返回 `changes` | 纯数据；由 app/系统决定调度与动画（和 timeWeather 同 philosophy） |
| D16 | `priority` 只接受 finite number（NaN/Infinity 校验报错） | 简单可预测 |

**未做 / 明确边界（这一轮不交付）**：
- **不接 app**：没有改 `src/game/app.ts` / `gameplayController` / HUD / UI / 存档 schema / `saveService` / `package.json`；没有 NPC 目标点/移动（`NpcWalker`/`NpcRuntime` 未接）。
- **不做**：农历/节令日历/节庆循环、天气预报猜测、跨天 window 的 season 按 anchor day、多窗口 rule、per-NPC 随机 tie-break、事件 emitter、性能基准、动画/音效触发。
- **不是** C 门全量：本任务只是 NPC 日程 core；C gate 审计/接线由别的 task 负责。
- **未做 git**（任何 git 命令）。

**Lead 待办（我未做，因只新文件）**：
1. 把 `tests/unit/npcSchedule.test.mjs` 追加进 `package.json` 的 `test:unit` 脚本（例如放在 `weatherVisual.test.mjs` 后面）；目前只有单文件命令可单独跑（`13`）。
2. 接线时（可选，后续 task）：`TAISHAN_STREET_VENDOR_SCHEDULE` 提进 `world-src/gameplay` 内容表；activity → NPC 目标/站位/动画 的映射；存档 schema 加 `npcSchedule` 字段（`serializeNpcScheduleState` 的输出 + `deserializeNpcScheduleState(raw, book)`）。
3. 若要在玩家里体现「开收市」：按 `getNpcScheduleView(state, book).byActivity.stall` 的 id 列表开关摊位交互；`changes` 可用于转身/收拾/坐下动画；`tickNpcSchedules` 放在 `tickTimeWeather` 之后同一固定 tick 调用即可。

## 15. 未接 app 的接线建议（示意）

```ts
// 伪代码：在固定 tick（fixedTick / simulate）里，tickTimeWeather 之后：
tw = tickTimeWeather(tw, dtSec)
const out = tickNpcSchedules(schedule, book, scheduleContextFromTimeWeather(getTimeWeatherView(tw)))
schedule = out.state
// - out.changes: 刚发生 change 的 NPC（initial 也带），用于动画/音效
// - out.view.byActivity.stall: 当前摆在摊位的 NPC id -> 交互是否开放
// - 每个 NPC 的 activity -> 站位/动作 由 app 自己的映射决定（本模块不管位置）
// 存档: save.npcSchedule = serializeNpcScheduleState(schedule)
// 读档: schedule = deserializeNpcScheduleState(save.npcSchedule, book)
```

- 不要用 `out.view.lastClockText` 做时间推进；它只是 `lastContext.minuteOfDay` 的格式化。
- 同一 context 重复 tick 无害（不产生 changes，只 `tickCount + 1`）；但没必要每帧重复（按分钟变化调用即可）。
- `tickNpcSchedules` 必须传 book，否则无法重算（state 不存 rule 定义）。
- 与 gameplay 条件 DSL 无关：本模块自己判 `weekdays`/`days`/`seasons`/`weather`/时间窗口；没有接 `evaluateCondition`。

---

**交付文件**：
- `openworld/src/gameplay/npcSchedule.ts`（新）
- `openworld/tests/unit/npcSchedule.test.mjs`（新）
- `openworld/docs/plans/C-npc-schedule.md`（新，本文件）

**声明**：仅新增以上 3 个文件；未改任何既有文件、未接 app、未执行 git。

---

## 16. 后续接线（task-70，已完成）

- 接线交付：`docs/plans/C-npc-wire.md`。
- `src/ui/gameplayController.ts` 在 `tickTimeWeather()` 之后调用 `tickNpcSchedules`（book = `[TAISHAN_STREET_VENDOR_SCHEDULE]`），并把结果放进 `GameplayView.npcSchedule`；`setTimeWeatherTime` / `setWeather` / `clearForcedWeather` 之后也同步 tick。
- 存档新增可选字段 `SaveStateV1.npcSchedule`（`serializeNpcScheduleState` / `deserializeNpcScheduleState`）；旧档缺字段 → 从恢复的 TimeWeather 上下文重新初始化。
- 显示：HUD `#gp-npc-activity` 徽标 + `window.__openworld.gameplayNpcSchedule()` + `NpcRuntime.activity` / marker 活动染色。
- 测试：`tests/unit/npcScheduleWire.test.mjs` 11 条（已加入 `package.json` `test:unit`：537/537）；`tests/c-slice-e2e.mjs` 新增 39 条检查（272/272）；`check:e2e` PASS；`check:b1` 29/29（appTsSha amend）。

