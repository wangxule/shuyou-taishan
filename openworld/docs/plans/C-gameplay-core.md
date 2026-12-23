# C · Gameplay Core — interaction / dialogue / quests / inventory

> task-40 · 阶段 C「玩法系统全部上线」· 2026-12-19 · owner `c-gameplay-systems`
> 交付（全部新文件）：`src/gameplay/{state,events,conditions,inventory,quests,dialogue,interaction,validate,runtime,index}.ts`、`tests/unit/gameplayCore.test.mjs`、`tests/fixtures/gameplayCore.content.json`、本文件。
> 状态：**核心实现 + 单测完成**。未接入 app（任务约束「只新文件」）；未改任何既有文件；**未执行任何 git 操作**。
> 输入：`docs/development-plan.md` §2.4 / §5.2 / §5.3 与阶段 C「玩法系统全部上线」；架构方案 §6.3；task-40。

## 1. 结论（TL;DR）

- 新增 10 个纯 TS 模块（无 DOM、无渲染依赖、无第三方依赖，唯一 import 是已有的 `src/core/eventBus.ts`）：状态单独成层，条件/效果 DSL 为**封闭 JSON 标签**，quests / dialogue / interaction / inventory 各自可单测，`GameplayRuntime` 负责接线、事务与事件。
- **数据驱动**：`src/gameplay` 内不含任何任务/对话/交互/物品 ID；全部内容来自调用方传入的 JSON 表（`GameplayContent`）。有测试断言核心源码不含 fixture 的任何内容 ID。
- **条件 DSL** 支持开发计划列出的 6 类（flag / 持有物 / 任务阶段 / 时间 / 天气 / 已访谈），另加 stamp / codex / counter 与 all / any / not 组合；**没有 eval / Function / 表达式字符串**，未知 type 或未知字段被校验拒绝。
- **任务**：阶段化目标（reach / talk / interact / collect / photo / time 六种）、可选目标、目标计数封顶、阶段自动推进、onStart / onEnter / onComplete 钩子、advanceStage / setObjective / completeQuest；重复 notify、重复 start、重复 complete 都幂等。
- **对话**：节点 / 选项 / 条件 / 效果 / 节点 conditions + fallback / onEnd；`DialogueRunner` 的视图只读；选项可用性实时随状态变化；**取消**不跑 onEnd、不 markTalked；已提交的选项效果保留。
- **交互**：prompt 快照（可用性、原因、hint）、条件门、一次性 flag（持久化）、冷却（`runtime.tick(dtSec)` 单调钟）；成功的 use 依次为 effects → markUsed → `interaction.used` → interact 目标事件 → 可选对话。
- **事务**：一次公开调用 = 一个事务。状态 + 对话 cursor + 交互计时器快照；FIFO 任务队列处理「effects → quests.notify → 后续 effects」；失败时原地回滚（含已入队的 quest 效果）并丢弃全部缓冲事件；成功后才按顺序发出事件。
- 证据：`node --experimental-strip-types --test tests/unit/gameplayCore.test.mjs` → **51 tests / 51 pass / 0 fail**（约 0.2 s）；`npx tsc --noEmit` → 0 error；与既有 3 个单测文件合跑 → **153 pass / 0 fail**（Node v24.15.0, Windows）。
- 未接入 UI / GameRoot / SaveService，未写正式文案（fixture 标注为 design-level 测试数据）；接入点与建议见 §13、§14。

## 2. 任务要求 → 实现 → 证据

| 要求（task-40） | 实现 | 单测证据（`tests/unit/gameplayCore.test.mjs`） |
|---|---|---|
| 纯数据驱动 interaction | `interaction.ts`：`InteractionDef`、`InteractionService.prompt/prompts/gate/markUsed`；`runtime.useInteraction` 串起完整流程 | `interactions: ...`（7 个）、`integrated: ...` |
| 纯数据驱动 dialogue | `dialogue.ts`：`DialogueDef/Node/Choice`、`DialogueRunner.start/view/choose/advance/cancel` | `dialogue: ...`（7 个）、`integrated: ...` |
| 纯数据驱动 quests | `quests.ts`：`QuestDef/StageDef/ObjectiveDef`、`QuestService.start/notify/advanceStage/setObjective/completeQuest` | `quests: ...`（9 个）、`integrated: ...` |
| 纯数据驱动 inventory | `inventory.ts`：`InventoryService.add/remove/addStamp/unlockCodex/markTalked/openShop/snapshot` + 定义类型 | `inventory: ...`（2 个） |
| 对话选择 | `DialogueRunner.choose`、`DialogueView.choices[]`（`available` / `hint` 实时计算）、不可用选项拒绝 | `dialogue: conditional choices ...`、`dialogue: busy / unknown / bad-choice ...` |
| 任务状态 | `QuestState {status, stage, objectives}`；`QuestService.status/isActive/currentObjectives` | `quests: ...`、`integrated: ...` |
| 条件 / 效果 | `conditions.ts` 的 `Condition` / `Effect` 联合类型 + `evaluateCondition(s)` + `validateCondition(s)/validateEffect(s)`；application 在 `runtime.ts` | `conditions: ...`（6 个）、`effects: ...`（6 个）、`content validation: ...`（6 个） |
| 印章 / 库存基础接口 | `state.stamps/codex/talked/shops/inventory`；`addStamp/unlockCodex/markTalked/openShop`、`stamp.collected` / `codex.unlocked` 事件 | `inventory: stamps / codex / ...`、`effects: basic ...`、`integrated: ...` |
| 数据表与运行时分离；无硬编码任务节点 | `GameplayContent` 由外部传入并静态校验；核心源码无 fixture ID | `data-driven: no fixture content ids ...` |
| 重复触发 / 冷却 / one-shot / 事务式效果 | 幂等 start/notify/complete、once flag、cooldown、withTx 回滚 | `effects: ... rollback`、`interactions: cooldown ...`、`... once ...`、`dialogue: ... atomically` |
| 存档续玩 | `snapshotState / normalizeGameplayState / toSaveFields / applySaveFields`；SaveStateV1 四字段兼容 | `state: SaveStateV1-compatible ...`、`integrated: a mid-quest save snapshot resumes ...` |
| 只新文件 / 不改 app / 不 git | 新文件见 §16；未编辑既有的 `app.ts`、`package.json`、`saveService.ts` 等；未执行 git 命令 | 文件时间戳 + 交付说明；`package.json` 的 `test:unit` 尚未含新测试（见 §15 的 lead 待办） |

## 3. 模块图

```text
src/gameplay/
  state.ts        GameplayState / QuestState / clone / restore / normalize / SaveStateV1 适配   (214 行)
  events.ts       GameplayEvents 类型表（EventBus<GameplayEvents> 的 payload）                  (50 行)
  conditions.ts   条件 DSL + 效果 DSL 的类型、求值、校验；EffectReport 类型                     (464 行)
  inventory.ts    ItemDef/StampDef/CodexEntryDef + InventoryService                             (162 行)
  quests.ts       QuestDef/Stage/Objective + QuestService（纯状态机，只返回后续 effects）      (383 行)
  dialogue.ts     DialogueDef/Node/Choice + DialogueRunner（通过 host 回调改状态）              (319 行)
  interaction.ts  InteractionDef + InteractionService（prompt + gate + cooldown/once 记账）      (189 行)
  validate.ts     validateGameplayContent：结构 + 重复 ID + 悬空引用 + 可达性                    (446 行)
  runtime.ts      GameplayRuntime：事务 / 任务队列 / 效果执行 / 事件缓冲 / 公共 API               (592 行)
  index.ts        桶导出                                                                          (14 行)
```

依赖方向（除特别注明外都是 `import type`，无运行时循环）：

```text
state.ts, events.ts   无 import
conditions.ts         -> state(type), quests(type: QuestChange)
inventory.ts          -> state(type), events(type)
quests.ts             -> state(type), conditions(type: Effect)
dialogue.ts           -> conditions(value: evaluateConditions), state/events/quests(type)
interaction.ts        -> state/conditions/dialogue(type only)
validate.ts           -> conditions(value: validateConditions/validateEffect), 各定义类型
runtime.ts            -> 所有模块 (value)
index.ts              -> 桶导出
dialogue.ts 不 import runtime；它通过下面的 host 接口拿上下文和改状态。
```

- `QuestService` **不应用** effects：`start/notify/setObjective/...` 返回 `QuestOpResult { ok, changes, effects }`，由 `GameplayRuntime` 把 effects 放回同一事务队列。这样任务状态机可以脱离 runtime 单独测试（§12 的 quests 组）。
- `DialogueRunner` 通过 `DialogueHost { state, context(), applyEffects(), notify(), emit }` 与 runtime 对接；host 在 runtime 内部只做 nested 入队，不另开事务。
- 无 DOM、无计时器、无随机数、无网络；所有时间推进只经 `runtime.tick(dtSec)` 与 `setTime()`。

## 4. 状态契约：`GameplayState`

```json
{
  "flags":   { "main.started": true, "dlg.guanmiao.done": true, "interaction.used.int.guanmiao.stamp": true },
  "counters": { "main.stage.entered": 1, "talks.guanmiao": 1 },
  "inventory": { "item.stampbook": 1, "item.tea": 2 },
  "stamps":  ["stamp.guanmiao"],
  "codex":   ["codex.guanmiao"],
  "talked":  ["npc.guanmiao"],
  "shops":   ["shop.tea"],
  "quests": {
    "main.dayclimb": {
      "status": "active",
      "stage": 1,
      "objectives": { "o.talk.guanmiao": 1, "o.stamp.guanmiao": 1, "o.photo.guanmiao": 0,
                      "o.reach.hongmen": 0, "o.collect.tea": 0, "o.talk.tea": 0, "o.time.dawn": 0 }
    }
  }
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `flags` | `Record<string, boolean>` | 内容命名 flag；**保留前缀 `interaction.used.<id>`** 由 `once` 交互自动写入（不要手写同前缀 flag） |
| `counters` | `Record<string, number>` | 任意整数计数（章节计数、次数等）；缺省按 0 读 |
| `inventory` | `Record<string, number>` | itemId → 正整数数量；0 时删除 key（`takeItem` 会删 key） |
| `stamps` / `codex` / `talked` / `shops` | `string[]` | 有序、无重复的集合型记录 |
| `quests` | `Record<string, QuestState>` | questId → `{ status: 'active'\|'completed'\|'failed', stage: number, objectives: Record<string, number> }`；**未开始的任务没有 key** |

**QuestState 约定**：`stage` 是 `quest.stages` 的 0-based 下标；`objectives` 在 `startQuest` 时把该任务**全部阶段**的目标初始化为 0（因此读进度不会 undefined）；完成/失败后仍保留最后 stage 与 objectives（可回看）。

**存档兼容（`src/core/saveService.ts` 的 `SaveStateV1`）**：`flags / stamps / inventory / quests` 四字段为子集，其中 `quests` 的 `{stage, objectives}` 是本模块 `QuestState` 的子集（多出的 `status` 是合法附加字段）。`toSaveFields(state)` 返回这四字段（quests 含 status）；`applySaveFields(target, fields)` 可把旧 SaveStateV1 的四字段写回一个 state（缺 status 的旧任务按 `active`）；`normalizeGameplayState(raw)` 对不可信 JSON 宽容清洗（丢未知字段、坏条目、负数，去重，截断小数）。

- `counters / codex / talked / shops` **不在 SaveStateV1 里**。C 阶段接线时应把完整 `snapshotState()` 作为 `gameplay` 字段存进新存档（或扩展 SaveStateV1）；只走 v1 四字段会丢这四类（本任务未改 saveService，见 §13、§14）。
- 推荐读写路径：
  - 保存：`JSON.stringify(gameplay.snapshotState())`（`snapshotState()` 是深拷贝，隔离）。
  - 读档：`new GameplayRuntime({ content, state: normalizeGameplayState(savedJson) })`；或 `runtime.replaceState(normalizeGameplayState(savedJson))`（会清空当前对话 cursor / 冷却计时 / elapsed）。
  - 旧 v1：`const state = createGameplayState(); applySaveFields(state, save.state)`（缺的 extras 保持空）。
- 辅助函数：`createGameplayState(seed?)`、`cloneGameplayState`、`restoreGameplayState(target, source)`（**原地**恢复，保证所有持引用服务不失效）、`serializeGameplayState(state)`。

## 5. 条件 DSL（`Condition`）

```ts
type Condition =
  | { type: 'all'; of: Condition[] } | { type: 'any'; of: Condition[] } | { type: 'not'; of: Condition }
  | { type: 'flag'; id: string; value?: boolean }
  | { type: 'item'; id: string; min?: number }
  | { type: 'counter'; id: string; min?: number; max?: number }
  | { type: 'stamp'; id: string } | { type: 'codex'; id: string } | { type: 'talked'; id: string }
  | { type: 'quest'; questId: string; status?: 'notStarted'|'active'|'completed'|'failed';
      stage?: number; minStage?: number; maxStage?: number }
  | { type: 'objective'; questId: string; objectiveId: string; min?: number }
  | { type: 'time'; from?: string; to?: string; seasons?: ('spring'|'summer'|'autumn'|'winter')[] }
  | { type: 'weather'; anyOf: string[] }
```

所有节点都可带 `note?: string`（作者注释，不参与求值）；其它未知字段会被 `validateCondition` 拒绝（防拼错）。

| type | 为 true 的条件 | 备注 |
|---|---|---|
| `flag` | `(flags[id] === true) === (value ?? true)` | `value:false` 可判「未设置/假」 |
| `item` | `(inventory[id] ?? 0) >= (min ?? 1)` | 持有物 |
| `counter` | `min <= counters[id] ?? 0 <= max` | min/max 任缺不限 |
| `stamp` / `codex` / `talked` | 对应数组 includes(id) | 已访谈 = `talked` |
| `quest` | 见下 | |
| `objective` | `quests[questId].objectives[objectiveId] ?? 0 >= min ?? 1` | |
| `time` | 见下 | 需要 `ctx.time` 才可能 true |
| `weather` | `ctx.weather` 在 `anyOf` 中 | 缺 `ctx.weather` / undefined 时 false |
| `all` / `any` / `not` | 组合；`all []` = true，`any []` = false | |

`quest` 的语义：

- 没有任何 status/stage 约束（`{type:'quest', questId}`）= 「该任务已开始」（state 里有 key）。
- 给了约束则逐项 AND：`status`（缺省 `notStarted`）、`stage ===`、`stage >= minStage`、`stage <= maxStage` 都必须成立；任务未开始时 stage 约束为 false。
- 例：`{type:'quest', questId:'side.tea', status:'notStarted'}` 在未接任务时 true；`{type:'quest', questId:'side.tea', status:'completed'}` 完成后 true。

`time` 的语义（24h 制，`TimeContext.minuteOfDay` ∈ 0..1439）：

- 窗口为 **[from, to)**；`from` 缺省 00:00，`to` 缺省 24:00（`to` 只在 from 前时按**跨午夜**处理，如 22:00→04:00）。
- `from === to` 视为全天；只给 `from` 表示到日终，只给 `to` 表示从 00:00 起。
- 给了 `seasons` 则还必须匹配 `time.season`（缺 season 则 false）。
- 没有 `ctx.time` 时任何 time 条件为 false；格式非法由校验拒绝，不用在求值时抛错。
- `parseClockMinutes('05:30') === 330`，非法返回 null（`24:00` 不接受，请用 from 缺省/相等表示全天）。

**空条件表** = true：`evaluateConditions(undefined | null | [], ctx) === true`（选项没有 `conditions` 即可用；交互没有 `conditions` 即可用）。`evaluateCondition` 是封闭 switch；未知 type 直接 false（但先被校验拒绝）。

**校验**：`validateCondition(value, path?)` / `validateConditions(list, path?)` 返回 `string[]`（空 = 合法）；例：
`{type:'script', source:'alert(1)'}` → `unknown condition type`；`{type:'flag', id:'a', fn:'...'}` → `unknown field "fn"`；
`{type:'time', from:'25:00'}` / `{type:'quest', minStage:3, maxStage:1}` / `{type:'weather', anyOf:[]}` 都有对应错误。
**禁止任意脚本**：JSON 中没有任何可执行字段；求值器也不会读取函数或字符串表达式。

## 6. 效果 DSL（`Effect`）

```ts
type Effect =
  | { type: 'setFlag'; id: string; value?: boolean }          // 缺省 true
  | { type: 'giveItem'; id: string; count?: number }         // 缺省 1
  | { type: 'takeItem'; id: string; count?: number }         // 缺省 1；不足 -> 失败并回滚
  | { type: 'addCounter'; id: string; count?: number }       // 缺省 1；可为负
  | { type: 'setCounter'; id: string; value: number }
  | { type: 'unlockCodex'; id: string } | { type: 'addStamp'; id: string }
  | { type: 'markTalked'; id: string } | { type: 'openShop'; id: string }
  | { type: 'startQuest'; questId: string }
  | { type: 'advanceStage'; questId: string; to?: number }
  | { type: 'setObjective'; questId: string; objectiveId: string; value?: number }
  | { type: 'completeQuest'; questId: string }
```

| type | 行为（成功时） | 可失败 |
|---|---|---|
| `setFlag` | 置 flag；若值改变 → `flag.changed` | 否（同值 = changed:false） |
| `giveItem` | 加 count，`item.changed`，并**入队 `collect` 目标事件**（target=itemId, count） | 否 |
| `takeItem` | 减 count（到 0 删 key），`item.changed`；不足 → 抛错回滚 | **是** |
| `addCounter` / `setCounter` | 计数加减 / 设值；变化时 `counter.changed` | 否 |
| `unlockCodex` / `addStamp` / `markTalked` / `openShop` | 集合去重加入；首次 → 对应事件 | 否 |
| `startQuest` | `QuestService.start`（幂等）；入队其后续 effects | 未知 quest |
| `advanceStage` | `QuestService.advanceStage`（见 §7） | 未开始/非 active/越界/回退 |
| `setObjective` | `QuestService.setObjective`（绝对值，clamp 到 target） | 未开始/非 active/未知 objective/负值 |
| `completeQuest` | `QuestService.completeQuest` 硬完成（见 §7） | 未知 quest / failed |

- 校验：`validateEffect` / `validateEffects` 返回错误数组。未知 type、未知字段、非法 count（`giveItem/takeItem` 必须整数 >=1）、非法 value 等都被拒绝。
- 每次 `applyEffects` 返回 `EffectReport { ok, error?, applied: {effect, changed}[], questChanges: QuestChange[] }`：`applied` 按**实际执行顺序**包含队列里的后续 effects（比如阶段 onComplete 的 giveItem）。
- **失败**：`ok:false, error`，无部分变更、无事件（§10）。内容加载期的静态引用校验（如 giveItem 指向未知 item）由 `validateGameplayContent` 报告；运行期直接调用 `applyEffects` 只做结构校验（允许动态 id）。
- 事务式语义：整份 effects 列表要么全生效要么全不生效（`takeItem` 不足、未知 quest 等都是失败点）。

## 7. 任务模型（`quests.ts`）

```json
{
  "id": "main.dayclimb",
  "title": "一日登顶",
  "chapter": "第一章 · 山门",
  "description": "…",
  "autoStart": true,
  "onStart":  [{ "type": "setFlag", "id": "main.started" }],
  "stages": [
    { "id": "stage.gate", "title": "入山",
      "objectives": [
        { "id": "o.talk.guanmiao", "kind": "talk", "target": "npc.guanmiao" },
        { "id": "o.stamp.guanmiao", "kind": "interact", "target": "int.guanmiao.stamp" },
        { "id": "o.photo.guanmiao", "kind": "photo", "target": "photo.guanmiao", "optional": true }
      ],
      "onEnter":    [{ "type": "addCounter", "id": "main.stage.entered", "count": 1 }],
      "onComplete": [{ "type": "setFlag", "id": "main.gate.done" }] }
  ],
  "onComplete": [{ "type": "setFlag", "id": "main.completed" }]
}
```

- `QuestDef`: `{ id, title, chapter?, description?, stages: QuestStageDef[], onStart?, onComplete?, autoStart? }`
- `QuestStageDef`: `{ id, title?, objectives: ObjectiveDef[], onEnter?, onComplete? }`
- `ObjectiveDef`: `{ id, kind, target, count? (=1), optional?, description? }`；`id` 在**整个 quest 内唯一**（state 的 objectives 是扁平 map）；`stage.id` 在 quest 内唯一。
- **设计决定 D1**：开发计划写的是「QuestDef { stages[], objectives[] }」；本实现把 objectives 放到**阶段**上（每阶段自己的目标），没有扁平 objectives 数组。阶段是推进与钩子的唯一边界，避免再维护 objective→stage 的映射。见 §14。

### 7.1 六种目标 kind 与触发源

| kind | `target` 语义 | 谁来推进 |
|---|---|---|
| `reach` | 站点/地点 id（如 `station.hongmen`） | 应用层到站/进 cell 时 `runtime.notify({kind:'reach', target})` |
| `talk` | npc id | **自动**：对话自然结束且 `DialogueDef.npc` 存在 → markTalked + `notify({kind:'talk', target:npc})` |
| `interact` | interaction id | **自动**：`runtime.useInteraction(id)` 成功后 `notify({kind:'interact', target:id})` |
| `collect` | item id | **自动**：`giveItem` 效果入队 `{kind:'collect', target:itemId, count}`；也可手动 notify |
| `photo` | 拍照点/subject id | 拍照系统写入后 `runtime.notify({kind:'photo', target})` |
| `time` | 时间标签（如 `'05:30'`） | 时间系统到达该时刻时 `runtime.notify({kind:'time', target:'05:30'})`；**不隐式读钟** |

- `notify(event)` 会把所有 active 任务的**当前阶段**里 kind 与 target 都匹配的目标 +count（`event.count` 默认 1），并封顶到 `count`。
- collect 是「获得时点事件」：**任务开始前已持有的物品不会追溯计数**；任务开始后再 giveItem 才计数（§14 的 D2）。重复 notify 到 cap 后不再变化。
- **talk** 只在自然完成时推进；`cancel()` 不推进。可反复说话：已完成/已封顶的目标不出变化。

### 7.2 状态机

- `start(id)`：未知 → `ok:false`；已有 state（active/completed/failed）→ 幂等 `ok:true` 且 changes/effects 为空。新开始：初始化 objectives 全 0；changes 加 `started`；effects 依序 `quest.onStart` → `stages[0].onEnter` → settle。
- `notify(event)`：无效 event（kind/target/count）→ `ok:false` 不改状态。逐 active 任务按当前阶段匹配；有进展的任务依次 settle。
- **settle**（内部）：while active 且当前阶段**全部非 optional 目标**达到 count：先 push `stage.onComplete`；若是最后阶段 → `status='completed'` + change `completed` + push `quest.onComplete`；否则 `stage+1` + change `stage {from,to}` + push 新阶段 `onEnter`，继续循环（所以「无必选目标的阶段」会立即连跳，受 stage 数上限保护）。
- **optional**：只有 optional 目标未达成不会阻塞阶段/任务；但 notify 仍会记进度（可在 currentObjectives 看到）。`currentObjectives(questId)` 返回当前阶段目标的只读进度。
- `advanceStage(questId, to?)`：`to` 缺省 = 当前 +1；`to === stages.length` = **完成后结束**（先 stage.onComplete，再 quest.onComplete）；`to < stage` 报错；`to === stage` 无操作；`to > stages.length` 报错；非 active 报错。跳过的阶段不自动完成其目标、也不跑其 onEnter（只跑离开阶段 onComplete 与目标阶段 onEnter）；目标阶段 settle 照常。
- `setObjective(questId, objectiveId, value)`：绝对设值并 clamp 到 target；`value` 必须整数 >=0；**可指向任一阶段**的目标（预填未来目标合法；进入该阶段时 settle 会立即按已填值完成）。随后 settle 当前阶段。
- `completeQuest(questId)`：**硬覆盖**——只触发 `quest.onComplete`（不跑当前阶段 onComplete、不跑 onEnter）；未开始的 quest 也会被初始化为 completed（stage=最后阶段）；已 completed → 幂等；failed → 报错。用 `advanceStage(q, stages.length)` 才是带阶段钩子的「走完」。
- 返回 `QuestOpResult { ok, error?, changes: QuestChange[], effects: Effect[] }`；`QuestChange` kinds：`started | objective | stage | completed`（objective 带 `objectiveId, from, value, target`；stage 带 `from, to`）。`GameplayRuntime` 把它们映射为事件（§11）并把 effects 入队。
- 幂等：重复 start、重复 complete、已完成后的 notify、已达 cap 的 notify 均无变化；超出 count 的 notify 被 clamp（`value === target`）。
- `autoStart`：由 `runtime.startAutoQuests()`（或构造 `autoStart:true`）按 content 顺序一并 start；重复调用幂等（`questChanges.length === 0`，不重复 onStart 效果）。
- 没有 `failQuest` 效果（`status:'failed'` 只是类型预留）。

## 8. 对话模型（`dialogue.ts`）

```json
{
  "id": "dlg.guanmiao", "start": "greet", "npc": "npc.guanmiao",
  "onEnd": [{ "type": "setFlag", "id": "dlg.guanmiao.done" }],
  "nodes": [
    { "id": "greet", "speaker": "关帝庙守门人", "text": "…", "textKey": "dlg.guanmiao.greet",
      "choices": [
        { "id": "ask_way", "text": "上山怎么走？", "next": "way" },
        { "id": "ask_stamp", "text": "请指点盖印处。", "conditions": [{ "type": "item", "id": "item.stampbook" }],
          "next": "stamp_info", "hint": "需要先拿到通关文牒" },
        { "id": "leave", "text": "告辞。" }
      ] },
    { "id": "way", "speaker": "关帝庙守门人", "text": "…", "next": "way_more" },
    { "id": "marked", "text": "…", "conditions": [{ "type": "quest", "questId": "side.tea", "status": "completed" }],
      "fallback": "default", "effects": [{ "type": "giveItem", "id": "item.postcard" }] },
    { "id": "default", "text": "…" }
  ]
}
```

- `DialogueDef { id, start, nodes[], npc?, onEnd? }`；`DialogueNode { id, speaker?, text, textKey?, voice?, conditions?, fallback?, effects?, next?, choices? }`；`DialogueChoice { id, text, textKey?, conditions?, effects?, next?, hint? }`。
- 本地化：`text` 是可显示的默认文案（当前中文），`textKey` 可选供本地化表覆盖；`voice` 可选语音 key；`speaker` 是显示名或 npc id。C 核心不做本地化解析。
- **view**（`runtime.dialogueView()` / `startDialogue().view`）：
  `{ dialogueId, nodeId, speaker?, text, textKey?, voice?, choices: {id,text,textKey?,available,hint?}[], canAdvance }`
  - `choices` **包含全部选项**，每项实时 `available = evaluateConditions(choice.conditions, ctx)`（每次 view() 重算，状态变化后立刻反映）；`hint` 是作者写的锁定说明。UI 可自行置灰或隐藏（`available:false` 的选项 `choose` 会被拒绝）。
  - `canAdvance = choices.length === 0`。
- `start(dialogueId)`：若已有活动对话 → `ok:false`（error 含 `already active`）；未知 id → `ok:false`；否则进入 start 节点（经过 conditions/fallback），返回 `{ok:true, dialogueId, view, ended:false}`。
- 进入节点（`goTo`）：先验证 **node.conditions**（失败 → 走 `fallback`；无 fallback → finish('completed')）；再应用 node.effects；成功后才把 current 设为该节点并 emit `dialogue.node`（首节点另发 `dialogue.started`）。节点 conditions 可做「问候变体」入口；loop 检查防止 fallback 环（报错）。
- `choose(choiceId)`：必须存在、必须 `available`（否则 `ok:false`、不动）；按序应用 choice.effects → emit `dialogue.choice` → 有 `next` 进下一节点，无 `next` 结束（completed）。
- `advance()`：节点有 choices 时被拒绝（`choices_required`）；否则沿 `next` 前进，没有 `next` → 结束。
- `cancel()`（Esc / 退出对话）：current 清空，emit `dialogue.ended {reason:'cancelled'}`；**不跑 onEnd、不 markTalked、不发 talk 目标事件**；之前已成功选过的选项效果保留（已提交）。无活动对话时 `choose/advance/cancel` 都 `ok:false`。
- **自然完成**（到终点节点再 advance、或选了无 next 的选项）：依序应用 `onEnd` → `markTalked(npc)`（若 `def.npc`）→ `notify({kind:'talk', target:npc})` → 最后 emit `dialogue.ended {reason:'completed'}`。talk notify 在 markTalked 之后，条件里 `talked` 已为 true；`dialogue.ended` 是这一事务的最后一个事件（其前面可能已有 `quest.objective` / `quest.completed`）。
- 内容校验：`choices.length>0` 的节点不能同时有 `next`；next/fallback/choice.next 必须存在；不可达节点报错；重复 node / choice id 报错。
- 事务接法：`DialogueRunner` 的 host.applyEffects 指向 runtime 的 nested 入队；任一 effects 失败（如 takeItem 不足）→ 整个 choice/enter 回滚（状态、cursor 一起恢复，见 §10）。测试里还覆盖了「choice 效果成功但 next 节点 effects 失败 → 连 choice 的 giveItem 也回滚、cursor 回到原节点」。

## 9. 交互模型（`interaction.ts`）

```json
{
  "id": "int.guanmiao.stamp", "kind": "stamp", "label": "关帝庙印章", "prompt": "盖章",
  "s": 14, "radiusM": 2,
  "conditions": [{ "type": "item", "id": "item.stampbook" }],
  "disabledHint": "还没有通关文牒",
  "effects": [{ "type": "addStamp", "id": "stamp.guanmiao" }, { "type": "unlockCodex", "id": "codex.guanmiao" }],
  "once": true,
  "cooldownSec": 30,
  "dialogue": "dlg.guanmiao"
}
```

- `InteractionDef`: `{ id, kind, label, prompt?, s?, radiusM?, conditions?, effects?, dialogue?, cooldownSec?, once?, disabledHint? }`。
- `kind` 枚举：`talk | inspect | use | enter | stamp | pickup | shop | photo`；`prompt` 缺省按 kind 给动词（talk→交谈、inspect→查看、stamp→盖章、use→使用、enter→进入、pickup→拾取、shop→交易、photo→拍照）。
- **空间不归 core 管**：`s` / `radiusM` 原样出现在 `InteractionPrompt` 里，由 app 按玩家位置/朝向过滤；core 不做距离判定，所以纯数据可测。
- `InteractionService.prompt(id)` 返回 `InteractionPrompt { id, kind, label, prompt, available, reason?, cooldownRemainingSec?, hint?, s?, radiusM? }`；`prompts()` 按定义顺序返回全部（含不可用的，方便 UI 展示提示）；未知 id → null。
- **gate 顺序**：`once 已用 → 'used'` → `conditions 不满足 → 'conditions'` → `cooldownRemaining > 0 → 'cooldown'`（附 `cooldownRemainingSec`）。全部通过 → `{ok:true}`。`hint` 只在 conditions 时取 `disabledHint`。
- `runtime.useInteraction(id)` 成功流程（同一事务，严格按序）：
  1. gate 通过（blocked 是正常结果：`{ok:false, interactionId, reason:'conditions'|'cooldown'|'used'|'unknown'}`，**无状态变更**）
  2. `def.effects`（如有）→ 失败则整个 use 回滚，**不**写 used flag、**不**起 cooldown、**不**发 `interaction.used`
  3. `markUsed`：once → 写 `flags['interaction.used.' + id] = true`；`lastUsedAt[id] = elapsedSec`
  4. emit `interaction.used {interactionId, kind}`
  5. 入队 `{kind:'interact', target:id}` 目标事件并 drain（→ quest 目标推进；如因此阶段完成，会继续跑阶段 effects）
  6. 若有 `def.dialogue`：启动对话（失败则整个 use 回滚）
  7. 返回 `{ok:true, interactionId, dialogue?}`（dialogue 为 `DialogueStartResult`，含 view）
- **once**：保留 flag 前缀 `interaction.used.<id>`（持久化、随 save 走）；第二次 reason='used'。不要用同名 flag 作内容 flag。
- **cooldown**：`cooldownRemaining(id) = max(0, lastUsedAt + cooldownSec - runtime.elapsedSec)`；`runtime.tick(dtSec)` 增加 monotonic elapsed（`dtSec` 必须有限且 >=0，否则 RangeError）。**冷却不进存档**（新 runtime / replaceState 后 elapsed 归 0、lastUsedAt 清空）；once 的 used flag 进存档。`tick` 只能在 Playing（非暂停）跑，由调用方保证。
- 无 `interaction.blocked` 事件（避免 UI/提示轮询造成事件噪音）；blocked 用返回值和 prompt 读。
- 所有交互（含 once）用 `markUsed` 记录 lastUsedAt，但只有 `cooldownSec > 0` 才有冷却效果。
- 对话交互的 `talk` 目标不在 use 时推进，而是在对话自然结束时由 `def.npc` 自动 notify（见 §7.1 / §8）。

## 10. GameplayRuntime：API 与事务语义

### 10.1 公共 API（`runtime.ts`）

| API | 语义 |
|---|---|
| `new GameplayRuntime({ content, state?, events?, time?, weather?, autoStart? })` | 先 `validateGameplayContent`，有错抛 `GameplayContentError`（`.errors`）；`state` 传入会被**原地**使用（不克隆）；`events` 可共享既有 `EventBus<GameplayEvents>`；`autoStart` 立即 `startAutoQuests()` |
| `context() / conditionsMet(conditions?)` | 条件上下文 `{state, time?, weather?}` / 求值 |
| `prompt(id) / prompts()` | 交互 prompt 快照 |
| `useInteraction(id)` | 完整 use 流程（§9） |
| `startDialogue(id) / dialogueView() / chooseDialogue(choiceId) / advanceDialogue() / cancelDialogue()` | 对话流程（§8） |
| `applyEffects(effects, source?)` | 原子施加效果列表；返回 `EffectReport`（失败不抛，`ok:false`） |
| `notify(objectiveEvent)` | 上报目标事件；原子；返回 `EffectReport` |
| `startQuest(id) / completeQuest(id) / startAutoQuests()` | 便捷封装（等价 applyEffects 的 startQuest/completeQuest / autoStart 列表） |
| `tick(dtSec)` | 仅推进交互冷却用的 elapsed 秒；非法参数抛 RangeError |
| `setTime(time) / setWeather(w)` | 更新条件上下文；time 非法 minute 抛 RangeError，负数/超过 1440 会 mod 归一；传 undefined 清空 |
| `events` | `EventBus<GameplayEvents>`（`events.on/off/once/emit`，可 `clear`） |
| `state / elapsedSec / inventory / quests / interactions / dialogue / content` | 只读访问（state 是实际可变对象；约定 app 只读，改状态走 API） |
| `snapshotState() / replaceState(snapshot)` | 深拷贝快照 / 原地替换（清空对话 cursor、计时器、elapsed） |
| `toSaveFields() / GameplayRuntime.stateFromSave(raw)` | SaveStateV1 子集 / `normalizeGameplayState` 的静态包装 |

**错误约定**：游戏级失败（条件不足、弹药不足、未知任务、未知选项……）不抛异常，返回 `{ok:false, error/reason}` 对象；编程/数据错误：非法内容 → 构造抛 `GameplayContentError`，非法 `tick` 参数 → RangeError，非法 effect 结构 → `applyEffects` 返回 `ok:false`（含 error）。

### 10.2 事务（`withTx`）

1. 进入：深拷贝 `state`，保存 `dialogue.cursor()` 与 `interactions.snapshotTimers()`；新建 `tx = { tasks: [], events: [], applied: [], questChanges: [] }`。
2. 工作体入队：effects → `Task {kind:'effect'}`（先 `validateEffect`），objective → `Task {kind:'objective'}`。`drainTx` 以 FIFO 逐个处理，直到队列空：
   - effect 直接改状态（见 §6）；`startQuest/advanceStage/setObjective/completeQuest` 调 `QuestService` → `applyQuestResult`：changes 记入 + emit 对应 quest 事件 + 把 `result.effects` 追加到队尾；
   - objective → `quests.notify` → 同上；
   - `giveItem` → 追加 collect objective 任务到队尾。
   - 队列超过 `MAX_TX_TASKS = 10000` → 抛错回滚（防 effect 环）。
3. 成功：`this.tx = null` → 按序执行缓冲的事件闭包（提交之后才 emit，listener 看到的是已提交状态）→ 返回 `{ok:true, value, report}`。
4. 失败：`this.tx = null` → `restoreGameplayState` 原地回滚 → 恢复 dialogue cursor 与 interaction timers → **丢弃全部缓冲事件** → 返回 `{ok:false, error}`。
5. 所有公开方法（applyEffects / useInteraction / startDialogue / chooseDialogue / advanceDialogue / cancelDialogue / notify / startQuest / completeQuest / startAutoQuests）都包在 `withTx` 里；nested 调用不走 `withTx`（`DialogueHost.applyEffects/notify` 直接入队 + drain），所以**一个公开调用只可能整体成功或整体回滚**。测试里没有出现 nested 事务。
   - 注意：UI 直接调 `runtime.inventory.add(...)` / `runtime.quests.notify(...)` 等底层 service 会绕过事务与 collect 自动通知 —— 接线代码应只调 runtime 的公开方法（例如 `applyEffects([{type:'giveItem',...}])`）。
6. 未覆盖：事件 listener 抛错不在回滚范围内（事件在提交后 flush）；listener 需要自己 try/catch（与原 `EventBus` 一致）。

### 10.3 事件（`GameplayEvents`，`events.ts`）

| event | payload | 何时 |
|---|---|---|
| `flag.changed` | `{id, value}` | setFlag 且值变化 |
| `counter.changed` | `{id, value}` | addCounter/setCounter 变化 |
| `item.changed` | `{id, count, delta}` | add/remove（含 takeItem） |
| `stamp.collected` | `{id}` | 首次加入 stamps |
| `codex.unlocked` | `{id}` | 首次加入 codex |
| `talked` | `{id}` | 首次 markTalked |
| `shop.opened` | `{id}` | 首次 openShop |
| `interaction.used` | `{interactionId, kind}` | 交互成功（effects 成功之后） |
| `dialogue.started` | `{dialogueId, nodeId}` | 首次进入的节点（可能是 fallback 后的节点） |
| `dialogue.node` | `{dialogueId, nodeId, speaker?}` | 每次进入节点（含首节点） |
| `dialogue.choice` | `{dialogueId, nodeId, choiceId}` | 选项 effects 成功后、切换节点前 |
| `dialogue.ended` | `{dialogueId, reason:'completed'\|'cancelled'}` | 结束（completed 在 onEnd/markTalked/talk notify 之后） |
| `quest.started` | `{questId}` | QuestService.start 的 started change |
| `quest.objective` | `{questId, objectiveId, value, target, completed}` | 目标值变化（含 cap 后完成） |
| `quest.stage` | `{questId, from, to}` | 阶段推进（自动 settle 或 advanceStage） |
| `quest.completed` | `{questId}` | 任务完成 |

- 事件只反映**实际变化**：同值 setFlag、重复 addStamp、重复 startQuest 不 emit。`effect.applied` 记录里 `changed:false` 仍可见这些 no-op。
- **一次事务的事件顺序** = 实际执行顺序：如 use stamp：`stamp.collected` → `codex.unlocked` → `interaction.used` → `quest.objective` → `quest.stage` → 阶段 effects 的 flag 事件 →（…）→ `quest.completed`。若中途失败：**一个事件都不会发出**。
- `once` 写保留 flag 不经 `setFlag` effect，故**不发** `flag.changed`（不把内部记账混成内容 flag 事件）。
- 事件 payload 类型由 `GameplayEvents` 约束；`GAMEPLAY_EVENT_TYPES` 给全量名字（单测用）。

## 11. 静态内容校验（`validateGameplayContent`）

`validateGameplayContent(content: unknown): string[]` — 返回人类可读错误，空数组 = 合法。runtime 构造时调用；有错抛 `GameplayContentError`（`message` 汇总 + `.errors` 数组）。

校验内容：
- 顶层必须是 object；未知顶层字段报错（允许 `$comment` / `$schema`）；六个表可为省略或数组。
- 每个表 **id 非空且唯一**（items/codex/stamps/quests/dialogues/interactions/ dialogue node / choice（node 内）/ quest stage / objective（quest 内））。
- 必填字段与类型：name/label/title/text/questId/objectiveId/kind/target 等；数值范围：`count` 整数 >=1、`cooldownSec` 有限 >=0、`radiusM` >0、`price` >=0、`stackLimit` 整数 >=1、`s` 有限、`autoStart` bool、`once` bool、`optional` bool。
- **条件/效果结构**：递归 `validateCondition` / `validateEffect`（未知 type / 未知字段 / 坏时间 / 空 anyOf / min>max …）。
- **悬空引用**：condition 的 item/stamp/codex/quest/objective 必须存在于对应表（objective 必须属于该 quest；quest 的 stage 约束不越界）；effect 的 giveItem/takeItem/unlockCodex/addStamp/quest/objective 必须存在；interaction.dialogue 必须存在；stamp.codexId 必须存在。
- **对话图**：`start` 存在；`next`/`fallback`/choice.next 必须指向存在节点；choices 与 next 不能并存；从 start 沿全部边 BFS，**不可达节点报错**（含 fallback 边）。
- 未校验的东西（有意/未来）：npc id / station id / photo 目标 / flag / counter / shop id 是自由命名空间（无注册表）；未检查时间语义冲突、文案来源。

fixture（`tests/fixtures/gameplayCore.content.json`）是可被校验通过的「设计级」样本：2 个任务（main.dayclimb 三阶段 + side.tea 两阶段）、4 段对话（含节点 conditions/fallback、conditional choices、textKey）、12 个交互（talk/stamp/photo/use/inspect；once/cooldown/time-gated/条件门）、3 个印章、5 个 codex 条目、3 个物品。**仅供测试，不是正式文案**；`$comment` 已标注 design-level。

## 12. 单测证据

命令（不改 package.json，直接指定新测试文件）：

```text
node --experimental-strip-types --test tests/unit/gameplayCore.test.mjs
npx tsc --noEmit
node --experimental-strip-types --test tests/unit/core.test.mjs tests/unit/colliderProxy.test.mjs tests/unit/worldStreamer.test.mjs tests/unit/gameplayCore.test.mjs
```

结果（2026-12-19，Node v24.15.0，Windows）：

- 新测试：**tests 51 / pass 51 / fail 0**（duration ~0.2 s；单测无网络、无 DOM、无第三方依赖）。
- 类型检查：`npx tsc --noEmit` → exit 0。
- 既有 3 个单测文件 + 新测试：**153 pass / 0 fail**（约 6.7 s）。
- 附带覆盖率（非门禁）：`node --experimental-strip-types --experimental-test-coverage --test tests/unit/gameplayCore.test.mjs` → all files 95.82% line / 80.82% branch / 86.83% function（含 core/eventBus 与 saveService 的少量覆盖）；gameplay 核心各文件 line 93.7%–100%。
- Node 运行 TS 使用 `--experimental-strip-types`：因此新代码**不使用** TS parameter property / enum 等需要 transform 的语法（已避开；`index.ts` 可在 strip-types 下直接 import）。

测试分布（51 个）：

| 组 | 数量 | 覆盖点 |
|---|---|---|
| state / save | 3 | clone 隔离、malformed save 清洗、SaveStateV1 子集往返 + JSON 往返 |
| conditions | 6 | 全部原子、quest/objective、all/any/not、time 边界/跨夜/季节、weather、校验（script/未知字段被拒） |
| inventory | 2 | 数量增删/0 清理/RangeError、set 幂等 + 事件 + snapshot 隔离 |
| effects / runtime.notify | 7 | 8 种效果 + 事件顺序、幂等 changed=false、takeItem 失败整体回滚且无事件、takeItem 精确扣减、非法 effect 原子拒绝、collect 自动进度、notify 校验 |
| quests | 9 | start 幂等、notify 推进/钩子顺序、cap + 非法 event、optional、advanceStage、setObjective（含预填未来目标）、completeQuest 硬覆盖、空目标阶段连跳、多任务同事件 |
| interactions + context | 7 | prompt/hint/默认动词、条件阻断无变更 + 成功流程/事件/目标、cooldown + tick、once 持久化、失败 use 回滚、未知 id、setTime/setWeather 驱动 time/weather 门 |
| dialogue | 7 | 条件选项/循环/onEnd、取消语义、busy/未知/坏选项、节点 conditions fallback + 节点效果、选项 effects 失败原子、自然完成 markTalked + talk 目标、next 节点失败回滚 cursor |
| integrated | 2 | 全流程「山门 → 红门街市 → 送茶 → 日出」同时完成 main + side（事件计数、发放、印章、talked、物品）；中途快照恢复后续玩（且快照不被后续运行污染） |
| content validation | 6 | fixture 合法/顶层错形、所有表重复 id、对话悬空/冲突/不可达、条件/效果引用、边界数值、构造抛 GameplayContentError |
| data-driven / runtime | 2 | 核心源码不含 fixture 内容 ID；startAutoQuests 幂等且 autoStart 归数据 |

**Golden path（测试 #41）**：`startAutoQuests`（main 开始，给文牒）→ `int.guanmiao.talk`（条件选项、循环节点、leave 结束）→ 拍照 notify（optional 目标）→ `int.guanmiao.stamp`（addStamp+unlockCodex；interact 目标 → 阶段 0 完成 → 阶段 1）→ `int.hongmen.stamp` → reach hongmen → `int.tea.talk`：accept_side 起 side.tea、buy_tea ×2（collect ×2 → 阶段 1 完成 → 阶段 2）→ `int.porter.talk`：deliver（takeItem 1、received）→ 结束自然完成 talk → side 阶段 0 完成（给 postcard）→ 再 `int.tea.talk` leave → talk 目标 → side.tea 完成 → `int.tea.thanks` 条件节点（再给 postcard）→ `int.yitianmen.stamp` → `notify time 05:30` → main 完成（codex.dawn）。末态：2 个 `quest.completed` 事件、3 个 `quest.stage`、3 个 `stamp.collected`、talked 三个 NPC、inventory 只剩 stampbook×1 / tea×1 / postcard×3。

**Lead 待办（未做，因任务约束只新文件）**：`package.json` 的 `test:unit` 目前写死三份旧测试，尚未包含 `tests/unit/gameplayCore.test.mjs`。请把它追加到 `test:unit`（或在 C 阶段整合测试入口时统一加入）。我**没有**改 `package.json`。

## 13. 与 C 阶段 app 的接线指南

核心未接入 app；下面是建议的接线方式（全部现有文件不动）：

```ts
import { GameplayRuntime, normalizeGameplayState, type GameplayContent } from './gameplay/index.ts'

const gameplay = new GameplayRuntime({
  content: gameplayContent as GameplayContent,        // 由内容表 JSON import / fetch 得到；构造会 validate
  state: normalizeGameplayState(saved?.gameplay ?? null),
  autoStart: true,
  time: { minuteOfDay: clock.minuteOfDay, season: clock.season },
  weather: weather.id,
})

gameplay.events.on('quest.objective', (e) => questLog.onProgress(e))
gameplay.events.on('quest.completed', (e) => questLog.onComplete(e.questId))
gameplay.events.on('stamp.collected', (e) => stampsUI.collect(e.id))
gameplay.events.on('dialogue.started', () => { gameRoot.transition('dialogue'); inputContext.push('dialogue') })
gameplay.events.on('dialogue.ended', () => { inputContext.pop('dialogue'); gameRoot.transition('playing') })
```

1. **固定 tick**：仅 Playing/Dialogue 且未暂停时调 `gameplay.tick(dtSec)`（单调 elapsed，只影响 cooldown；不是世界时钟）。`time/weather` 系统变化时调 `gameplay.setTime(...)` / `setWeather(...)`。
2. **HUD prompt**：每帧或每 0.1 s 取 `gameplay.prompts()`，按玩家位置/s/radiusM 过滤后显示 `prompt`/`label`/`hint`/`available`；交互键按下时调 `gameplay.useInteraction(id)`。blocked 时可用 `reason` 决定是否提示。
3. **对话 UI**：`useInteraction` 返回的 `dialogue` 或 `gameplay.dialogueView()` → 显示 speaker/text（`textKey` 可走本地化表，缺失回退 `text`）与可用 choices；点击 → `chooseDialogue(id)`；"继续"→ `advanceDialogue()`；Esc → `cancelDialogue()` + `gameRoot.transition('playing')`（`dialogue.ended` 监听里也可统一收口）。`chooseDialogue` / `advanceDialogue` 返回 `{ok, error?, ended?, view?}`，失败可显示/忽略。
4. **世界事件**：`runtime.notify({kind:'reach', target: stationId})` 在到站/进区域时；`{kind:'photo', target: photoPointId}` 在拍照系统落盘后；`{kind:'time', target:'05:30'}` 在时钟命中阈值（每日只发一次）；`talk`/`interact`/`collect` 已自动（见 §7.1）。时间/天气条件会读 `setTime/setWeather` 的当前值。
5. **存档**：推荐把 `gameplay.snapshotState()` 放进存档的新字段（如 `save.state.gameplay`，版本号 +1）；`JSON.stringify` 安全。旧 v1 只有四字段时可用 `Object.assign(save.state, gameplay.toSaveFields())`（会丢 counters/codex/talked/shops，需要后续迁移）。稳定点（到站、盖章、购物、对话自然结束、退出）保存；`SaveService` 的备份/迁移不在本任务范围。
6. **UI 只读**：quest log 用 `gameplay.quests.listDefs()` + `status()` + `currentObjectives(id)`；不要直接改 `state`；所有状态变更走 runtime 命令。
7. **输入上下文**：接 `GameRoot` 的 `dialogue` 屏 / `InputContextStack.push('dialogue')`（既有 API），本任务未动 `gameRoot.ts` / `inputContext.ts`。
8. **商店**：`openShop` 只做 `state.shops` 解锁 + `shop.opened` 事件；商品价格/库存/购买属于后续 Shop 任务，本 core 只提供 inventory 与 openShop 落点。

## 14. 设计决定、与计划的偏差、已知边界

| # | 决定 | 理由 / 影响 |
|---|---|---|
| D1 | objectives 挂在 stage 上，`QuestDef` 没有扁平 objectives[] | 阶段是推进/钩子的边界；避免 objective→stage 映射。§7 |
| D2 | time / collect 是**事件驱动**，不隐式读钟 | 纯状态机；时间系统到达阈值时 `notify({kind:'time', target})`；collect 只计获得时点（任务开始前已有物品不追溯）。若 C 阶段需要「持有即算」，可在 start 时按库存 seed 或加一个 `own` 条件（未做）。 |
| D3 | 额外支持 node.conditions + fallback | 满足「对话条件」并支持问候变体；conditions 失败无 fallback 则自然结束（触发 onEnd）。 |
| D4 | cancel ≠ completed | Esc 退出不跑 onEnd、不 markTalked、不推进 talk；既有 choice 已提交效果保留。避免 Esc 刷奖励/误推进。 |
| D5 | cooldown 用 runtime 单调秒，不入存档 | 避免读档后时间语义混乱；once 用持久 flag。冷却只在 `tick` 后变化（确定性可测）。 |
| D6 | openShop 仅解锁 + 事件 | 商店经济/库存/价格是后续任务（任务只要求库存/印章基础接口）。item price/stackLimit 字段只声明/校验，未强制。 |
| D7 | SaveStateV1 是子集；extras 在完整快照里 | `counters, codex, talked, shops` 需 C 阶段扩展存档或存 `snapshotState()`；`toSaveFields` 明确是 v1 兼容接口。未改 saveService。 |
| D8 | once 写保留 flag `interaction.used.<id>` | 无需另设持久字段即可随 SaveStateV1 走；文档约定保留前缀；不 emit flag.changed。 |
| D9 | view.choices 返回全部选项（含 available:false + hint） | UI 可置灰或隐藏；core 不替 UI 决定；choose 永远再次校验。 |
| D10 | `all []` true、`any []` false；空条件表 true | 常规逻辑；避免空数据把内容锁死。 |
| D11 | time 区间 [from,to)；from===to 全天；to<from 跨午夜 | 明确边界（有测试）；缺 time 上下文为 false。 |
| D12 | useInteraction 顺序 effects → markUsed → used 事件 → interact 目标 → dialogue | 失败 effects 不消耗 once/cooldown；interact 目标先于对话内的 talk 目标。 |
| D13 | 事务同时回滚 dialogue cursor 与 interaction timers | 失败 choice 不会停在下一节点；失败 use 不留下 cooldown。 |
| D14 | 静态内容校验引用完整；运行期 `applyEffects` 只做结构校验 | 动态生成 effect 允许新 id；内容表拼错仍被拦截。 |
| D15 | 无 `failQuest` 效果 | 类型里保留 `failed` 状态；C 阶段无失败任务需求。 |

**未做 / 边界**：UI（prompt、对话、任务日志）、app 接线、存档 schema 扩展、商店经济、NPC 日程、TimeWeather 系统、codex UI、内容文案与来源标注、本地化包、音频触发（可监听 events）、性能基准（纯 JS 很小，没有做）。Cooldown 不跨存档；readonly UI 约定不是强 enforcement（state 公开可变，为可测性）。

## 15. 复现 / 待办

```text
cd openworld
node --experimental-strip-types --test tests/unit/gameplayCore.test.mjs     # 51 pass
npx tsc --noEmit                                                           # 0 error
# 合跑（153 pass）
node --experimental-strip-types --test tests/unit/core.test.mjs tests/unit/colliderProxy.test.mjs tests/unit/worldStreamer.test.mjs tests/unit/gameplayCore.test.mjs
```

- **Lead 待办**：把 `tests/unit/gameplayCore.test.mjs` 加入 `package.json` 的 `test:unit`（本任务未动既有文件）。
- 没有改 `src/core/saveService.ts`：C 阶段决定是否扩 `SaveStateV1`（`counters/codex/talked/shops`）或另开 `gameplay` 存档字段。
- 没有改 `app.ts`：接入流程见 §13。

## 16. 新增文件清单

| 文件 | 行数 | 说明 |
|---|---:|---|
| `src/gameplay/state.ts` | 214 | GameplayState / QuestState / 克隆 / 归一化 / SaveStateV1 适配 |
| `src/gameplay/events.ts` | 50 | GameplayEvents 事件表 + GAMEPLAY_EVENT_TYPES |
| `src/gameplay/conditions.ts` | 464 | 条件 + 效果 DSL、求值、校验、EffectReport |
| `src/gameplay/inventory.ts` | 162 | 物品/印章/codex/talked/shop 服务 + 定义类型 |
| `src/gameplay/quests.ts` | 383 | QuestDef/Stage/Objective + QuestService 状态机 |
| `src/gameplay/dialogue.ts` | 319 | DialogueDef/Node/Choice + DialogueRunner |
| `src/gameplay/interaction.ts` | 189 | InteractionDef + InteractionService（prompt/gate/cooldown/once） |
| `src/gameplay/validate.ts` | 446 | validateGameplayContent + GameplayContentError + GameplayContent 类型 |
| `src/gameplay/runtime.ts` | 592 | GameplayRuntime 事务/队列/事件/公共 API |
| `src/gameplay/index.ts` | 14 | 桶导出 |
| `tests/unit/gameplayCore.test.mjs` | 1503 | 51 个 node:test 用例 |
| `tests/fixtures/gameplayCore.content.json` | 771 | 设计级测试 fixture（非正式文案） |
| `docs/plans/C-gameplay-core.md` | 本文件 | 设计与验收证据 |

未改任何既有文件；新增文件都落在 `src/gameplay/`、`tests/unit/`、`tests/fixtures/`、`docs/plans/`。未执行 git 操作。

---
_状态：已实现并自测（51/51）；待 lead 接入 app / package.json test:unit。2026-12-19。_
