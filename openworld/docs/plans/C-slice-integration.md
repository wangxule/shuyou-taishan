# C · 垂直切片接线 — GameplayRuntime / 对话 / 任务 / 印章 / AudioBus → app

> task-62 · 2026-12-20 · owner `c-slice-integration`
> 状态：**已接线并实测通过**（typecheck 0 err；unit 315/315；C-slice browser e2e 89/89；check:e2e PASS；B1 gate 29/29；B gate waiver-aware PASS）。
> 内容全部为 **设计级测试内容（DESIGN-LEVEL）**：非正式文案、非测绘实测锚点。未执行任何 git 操作。

## 1. 结论（TL;DR）

- 把上一阶段完成的 `src/gameplay/*`（GameplayRuntime / interaction / dialogue / quests / inventory / conditions）真正接进 app：`src/game/app.ts` 启动时按存档建立 runtime，用数据驱动内容跑通一条 street 上的可玩链路，并把交互提示、对话 UI、任务跟踪、印章/图鉴/行囊、AudioBus 音效与存档续玩全部接到真实运行路径。
- 新增 3 个模块：`src/ui/gameplayController.ts`（DOM-free controller：s 邻近判定 / reach region / 视图模型 / 存档）、`src/ui/gameplayUi.ts`（由代码创建 DOM + 注入 `<style>` 的 UI 层，不改 `index.html`/`main.ts`/`styles.css`）、`src/audio/audioDirector.ts`（AudioBus 之上的 Web Audio 音效/床音/对话 duck 层）。
- 新增设计级内容表 `world-src/gameplay/c-street-slice.content.json`（1 条主线 + 1 条支线、3 段对话、6 个交互点、2 枚印章、4 条图鉴、1 个 reach region）。
- 为 reach 目标给玩法内容增加可选 `regions` 字段（`src/gameplay/validate.ts`，纯数据 + 校验；不影响旧内容表与旧单测）。
- 存档：`SaveStateV1` 增加**可选** `gameplay?: GameplayState` 字段（仍是 saveVersion 1，旧档可读；`flags/stamps/inventory/quests` 仍同步写入保持 v1 兼容）。启动时读档并恢复 s 与玩法状态；对话结束/盖印/任务推进/任务完成/pointer-unlock/pagehide 等稳定点自动写档。
- AudioBus 真正运行在浏览器：点击「开始行走」时 `AudioBus.start()`（用户手势解锁），接 11-node 混音图；`AudioDirector` 在其 leaf 输入上挂 2+3 个程序化床音振荡器、7 组 cue 音、对话时 `duck({depthDb:-9})` 压 music+ambience 并在对话结束时释放；暂停/恢复时 suspend/resume AudioContext。无 Web Audio 时静默降级（不抛、不写 app.errors）。
- app.ts 改动导致 B1 证据链的 `appTsSha256` 必须重绑（与 task-60 相同流程）：只改 `evidence/b1-arc-reparam.json.inputs.final.appTsSha256` + 追加 `cSliceIntegration` amendment；旧件存档，重跑 B1 gate → **29/29 PASS**；重跑 B gate → **waiver-aware PASS（0 active blockers；5 literal NOT_DONE 仍 waived）**。

## 2. 要求 → 实现 → 证据

| 要求（task-62） | 实现 | 证据 |
|---|---|---|
| GameplayRuntime state 保存/读取 | `GameplayController.saveState()/loadState()`；`SaveStateV1.gameplay?`（`src/core/saveService.ts`）；`initGameplay()` 读档（`normalizeGameplayState`）并 `restorePlayerAtS(saved.s)`；稳定点 `persistProgress()` 写 `state.gameplay` + `toSaveFields()` | unit `saveService` 往返 / `loadState` 续玩 / v1-only 档；e2e `reload.*`（state + s + 印章 + 不重复发奖） |
| 交互提示 | `GameplayController.promptsAt(s)` → `snapshot().prompt`；`#gp-prompt`（`[G] 交谈 · 关帝庙守门人`）；就近 + available 优先 + blocked 带条件 hint + once used 隐藏 + cooldown 倒计时；G/Enter 或点击 prompt | unit proximity/cooldown/blocked；e2e `prompt.*`,`blocked.*`,`inspect.*`；`evidence/c-slice-prompt.png` |
| Dialogue UI | `#gp-dialogue` 底部卡片：speaker / text / choices（available / disabled+hint）/ 继续 / 离开；数字键 1-9 选择、Enter 继续、Esc 取消；`dialogue.started/ended` ↔ `GameRoot` playing↔dialogue，进入时释放 pointer lock | unit 对话循环/`cancel` 语义；e2e `dialogue.*`；`evidence/c-slice-dialogue.png` |
| 任务跟踪 | `#gp-quest`：当前 active quest 标题/chapter/阶段/目标进度 `value/target`、`☐/☑`、可选标记；completed quest 折叠为「✓ 已完成」；`J` / 按钮开 `#gp-journal`（任务/印章/图鉴/行囊） | unit quest views；e2e `start.trackerObjectives`,`stamp.stageAdvanced`,`main.completedUi`,`journal.*`；`evidence/c-slice-journal.png` |
| 印章 / 收集 | 通关文牒 2 枚印章条（`#gp-stamp-count` 0/2→2/2，`data-collected`）、图鉴 4 条、行囊物品；`addStamp`/`unlockCodex`/`giveItem`/`takeItem`/collect 目标 | unit 印章/图鉴/collect；e2e `stamp.*`,`main.stamps2of2`,`main.codex4`,`porter.sideReward` |
| 数据驱动测试内容（标设计级） | `world-src/gameplay/c-street-slice.content.json`：`$comment` + 所有名称/chapter 均写「设计级」；app/controller/ui 源码不含任何内容 id（单测守卫） | `slice content:*` 6 个单测；`slice source is data-driven` |
| 至少 1 条可玩链路（street：交互点→对话→quest→stamp） | `红门初印` 主线（山门问路 → 红门寻印）+ `一壶女儿茶` 支线；s 锚点全部在 street `1652.6..1897.5`；见 §4 | e2e 89/89（真实 pointer-locked 键盘 + DOM 点击）；`evidence/c-slice-e2e.json` |
| 接 audioBus（可 stub / 真 WebAudio） | `AudioDirector` → 真 `AudioBus`（浏览器）；单测注入 fake AudioContext / AudioBus；`start()` 在开始按钮手势；对话 duck −9 dB；cues: ui/select/deny/stamp/quest/questStep/dialogue/pickup | unit `audioDirector.test.mjs` 6/6；e2e `start.audioStarted`,`audio.dialogueDuck`,`audio.duckReleasedAfterDialogue`,`main.audioQuestCue` |
| 不破坏现有 e2e/check/B1 gate | street-only 启用（stairs/full 不建 gameplay）；现有按键/行为全部保留；B1 ledger 仅 app.ts hash 重绑 + 重跑 | `npm run check:e2e` PASS；`npm run check:b1` 29/29 PASS；`npm run b6:gate` waiver-aware PASS；见 §8 |
| 必要时 refreeze | S13 `inputs.final.appTsSha256` `799d4a6a…`→`49019726…`；追加 `cSliceIntegration` amendment；归档旧 ledger/gate report；重生成 B1/B gate 报告 | §8.3；`evidence/b1-arc-reparam.json`、`evidence/b1-gate-report.json`、`evidence/b6-b-gate-report.json` |

## 3. 接线架构

```text
world-src/gameplay/c-street-slice.content.json   (design-level, data only)
        │  import + validate (GameplayRuntime ctor)
        ▼
GameplayController (src/ui/gameplayController.ts)  ← player s (app fixed tick / simulate / teleport)
  ├─ GameplayRuntime (src/gameplay/*: interactions/dialogue/quests/inventory/conditions)
  ├─ snapshot(): { prompt, nearby, dialogue, journal, insideRegions, s }
  └─ setS(s): |s − region.s| ≤ radiusM → runtime.notify({kind:'reach', target: region.id})
        │ events (dialogue.started/ended, stamp.collected, quest.stage/completed, item.changed…)
        ▼
app.ts  ──► GameRoot (playing ↔ dialogue; pointer lock; input contexts)
  ├─ persistProgress(): SaveStateV1.gameplay = snapshotState() + toSaveFields()
  ├─ toast / prompt.sync / AudioDirector
  ├─ GameplayUi (src/ui/gameplayUi.ts): #gp-quest / #gp-prompt / #gp-dialogue / #gp-journal
  └─ window.__openworld.gameplay*（仅 dev/e2e adapter）

AudioDirector (src/audio/audioDirector.ts) ──► AudioBus (src/audio/audioBus.ts) ──► Web Audio
   start() on Start click · 5 bed oscillators · cue notes · duck(-9 dB) · pause/resume
```

新增 `GameplayContent.regions?: ReachRegion[]`（`{id,label?,s,radiusM}`）：reach 目标此前只有事件名，app 无位置可依。region 是纯数据，`validateGameplayContent` 校验 id 唯一 / s 有限 / radiusM > 0；旧内容表不写 `regions` 仍然合法。app 只在**进入**区域时 `notify({kind:'reach', target: region.id})`（离开再进入会再 notify，目标计数本身封顶幂等）。

## 4. 可玩演示链（DESIGN-LEVEL）

内容表：`world-src/gameplay/c-street-slice.content.json`。**所有 s 锚点是设计级估算**（贴近关帝庙 / 茶肆 / 一天门坊 / 红门宫的名称与街段），不是测绘锚点；所有文案为设计级占位，不是正式剧情。

| 步骤 | 玩家动作 / s | 数据 | 结果 |
|---|---|---|---|
| 0 | 开局（spawn 1654.2） | `cslice.main.first_seal` autoStart + onStart `giveItem item.cslice.stampbook` | 任务 tracker 出现「红门初印 · 山门问路」；行囊「通关文牒 ×1」 |
| 1 | s=1660 `int.cslice.gatekeeper.talk`（r=3） | dialogue `dlg.cslice.gatekeeper`（3 choices，`ask_stamp` 带 item 条件） | `[G] 交谈 · 关帝庙守门人` → 对话 → 告辞（自然结束）→ `markTalked` → `o.ask.gatekeeper` 1/1 |
| 2 | s=1667 `int.cslice.guanmiao.stamp`（r=2.5, once） | 条件 item.stampbook；effects addStamp + unlockCodex | 盖印「关帝庙印（设计级）」→ 图鉴 → 阶段 0 完成 → 阶段 1「红门寻印」 |
| 3 | s=1869.4 进入 `region station.cslice.yitianmen`（r=10） | app `setS` → `notify reach` | `o.reach.yitianmen` 1/1；附近 `int.cslice.yitianmen.view`（inspect, cooldown 20s） |
| 4 | s=1790 `int.cslice.tea.talk`（r=3.5） | 条件 main active 且 stage≥1；dialogue `dlg.cslice.tea` | `accept_side`（条件 flag ask.done + side notStarted, effects startQuest + giveItem tea）→ 支线「一壶女儿茶」active；collect 阶段完成 → 阶段「送茶」 |
| 5 | s=1862 `int.cslice.porter.talk`（r=2.5, 条件 side active） | dialogue `dlg.cslice.porter`；`deliver` → takeItem tea 1 + setFlag | 对话结束 → talk(npc.porter) → 支线 completed → codex tea + 明信片 ×1 |
| 6 | s=1876.5 `int.cslice.hongmen.stamp`（r=2.5, once, 条件 stamp.guanmiao） | addStamp + unlockCodex | 盖印「红门宫印」→ 阶段 1 完成 → 主线 completed → 明信片 +1、codex firstseal、counter |
| 7 | 任意稳定点 → 刷新页面 | `SaveStateV1.gameplay` + `s` | 回到 title；s 恢复（1876.6）；两个任务 completed、2/2 印、行囊不重复发奖 → 点开始继续 |

交互点区间互不重叠（单测断言）：1657–1663 / 1664.5–1669.5 / 1786.5–1793.5 / 1859.5–1864.5 / 1865.9–1872.9 / 1874–1879。任一 s 最多一个有范围 prompt；选择规则：**范围内 available 的最近者**优先，否则显示**最近 blocked**（带 `disabledHint`）；`once` 已用 prompt 直接隐藏；cooldown 显示剩余秒数。

可选目标 / 边界内容：`o.photo.guanmiao` 类 photo 目标未写入本切片（photo 系统不在本次范围）；`int.cslice.yitianmen.view` 仅用于演示 inspect + cooldown。

## 5. app 接线细节（`src/game/app.ts`）

### 5.1 init / street-only

- `initGameplay()` 在 zone/player/snapshot 就绪后、`ready=true` 之前调用；**只有 `zone.id === 'street'` 才建** controller/UI/AudioDirector（stairs/full QA 探针完全不受影响，`gameplay()` 返回 null）。
- 读档：`SaveService.load()` → 若 `routeId` 匹配：先 `restorePlayerAtS(saved.s)`（`guide.atS` + `player.teleport`，clamp 到 sMax），再以 `normalizeGameplayState(saved.state.gameplay ?? saved.state)` 建 `GameplayController({initialS:lastS})`。旧 v1 档（无 `gameplay`）走 `normalizeGameplayState(v1 四字段)`，`autoStart` 会补起缺失的主线。
- 运行时：`GameplayController` 内部 `new GameplayRuntime({content, state, autoStart:true})`（内容静态校验失败会在这里抛 → 记入 `errors()` + `gameplayInitError`）。

### 5.2 固定 tick / simulate / teleport 的 s 同步

- `fixedTick`：顶部 `tickGameplayClock()`（仅 `playing`/`dialogue` 时 `runtime.tick(FIXED_DT)`，cooldown 用）；更新 `lastS` 后 `gameplay.setS(lastS)`。
- `simulate()` 的 60 Hz 环：每 tick `advanceSimulatedGameplay()`（同样仅 playing/dialogue；`tick + setS`）。不改 autopilot 轨迹。
- `teleportAtS` / `resetPlayer` / `restorePlayerAtS`：更新 `lastS` 后 `gameplay.setS(lastS)` → 进入/离开 reach region。
- `setS` 只在「进入」时 `runtime.notify({kind:'reach', target})`；进入可能使任务阶段推进/完成（事件回写 UI、存档、toast）。

### 5.3 输入（`onKey` 第一优先 `handleGameplayKey(code)`；原有 B5 键不变）

| 屏 | 键 | 行为 |
|---|---|---|
| Playing | `G` / `Enter` | `controller.interact()`：当前 prompt；blocked → toast hint（不改变状态）；成功 → 效果/对话 |
| Playing | `J` | `#gp-journal` 开关；打开时释放 pointer lock（lock handler 在 journal 打开时不 → paused），关闭后显示「点击画面继续行走」 |
| Dialogue | `1`–`9` | 选择第 n 个 choice（不可用 → toast hint） |
| Dialogue | `Enter` | 当前节点 `canAdvance` 时 advance |
| Dialogue | `Esc` | `cancelDialogue()`（不跑 onEnd、不 markTalked；已提交的选择效果保留） |
| Dialogue | 其它键 | 吞掉（不触发 V/T/Q/E/数字选档等） |
| Paused/Title | — | 不消费，沿用原行为 |

点击路径与键盘等价：`#gp-prompt` 点击 = G；`.gp-choice[data-available=true]` 点击 = 数字键；`#gp-dialogue-advance` / `#gp-dialogue-cancel` / `#gp-journal-btn` / `#gp-journal-close`。

### 5.4 屏幕状态 / pointer lock / 音频

- `dialogue.started`（事务 commit 后）：`GameRoot.transition('playing' → 'dialogue')` → 若正 pointer-locked 则 `document.exitPointerLock()`（此时 state 已是 dialogue，`pointerlockchange` 不会转 paused）→ `input.releaseKeys()` → `AudioDirector.dialogueOpen()`（voice cue + duck −9 dB）。
- `dialogue.ended`（completed 或 cancelled）：`AudioDirector.dialogueClose()` → `dialogue → playing` → `releaseKeys` → `updateResumeTip()`（提示点击画面重新锁定）→ `persistProgress('gameplay-dialogue-end')`。
- `GameRoot.onScreenChange`：`paused` → `AudioDirector.pause()`；`playing` → `resume()`；离开 playing 时关 journal。
- 现有 pointerlock `lock()` 的「lost while playing → paused」判定加了 `&& !this.gameplayUi?.isJournalOpen()`（仅 journal 打开期间豁免；其它情况不变）。
- `begin()` 在点击手势里 `void this.gameplayAudio?.start()`（不阻塞 pointer lock）。

### 5.5 存档

- `SaveStateV1.gameplay?: GameplayState`（`src/core/saveService.ts`，**additive optional**，`SAVE_VERSION` 仍为 1，`migrateSave` 旧档无该字段照常）。
- `persistProgress(reason)`：`state.gameplay = gameplay.saveState()`；`Object.assign(state, gameplay.runtime.toSaveFields())`（flags / stamps / inventory / quests 同步写，保持 v1 兼容）；原有 worldVersion / routeId / s / playtime 不变。
- 触发点：现有 pointer-unlock / pagehide + 新 `gameplay-stamp` / `gameplay-quest-stage` / `gameplay-quest-complete` / `gameplay-dialogue-end`；`window.__openworld.gameplaySave(reason?)` 强制保存。
- 读档：见 §5.1；`loadState(raw)` 会 `replaceState(normalizeGameplayState(raw))` + `startAutoQuests()`（幂等）+ 重置 inside 集合。

### 5.6 debug API（`window.__openworld`，仅 dev/`VITE_E2E=1`）

新增：`gameplay()`（`{screen,s,view,state,audio,saved}`）、`gameplayInteract()`、`gameplayChoose(id)`、`gameplayAdvance()`、`gameplayCancel()`、`gameplayTeleport(interactionId)`（真实 guide 的 `teleportAtS`）、`gameplaySave(reason?)`。原有 API/WorldState 字段未删未改。

## 6. AudioBus 接线（`src/audio/audioDirector.ts`）

- `AudioDirector` 默认构造 `new AudioBus()`（无 import 依赖、不建 context）；`start()`（由 begin 的点击手势调用）→ `bus.start()` → 11-node 图（master + 5 leaf volume + 5 duck）→ 在 `getInput('ambience')` 挂 2 个 sine（110/165 Hz, 0.05/0.028）、`getInput('music')` 挂 3 个（196/293.66/392 Hz, 0.022/0.014/0.008）床音（总 5 个振荡器）。
- cue（每组 1–4 个 osc → 短 envelope → 对应 leaf input）：`ui`(ui), `select`(ui), `deny`(ui), `stamp`(sfx 3 音), `quest`(ui 4 音琶音), `questStep`(ui), `dialogue`(voice), `pickup`(sfx)；计数总在 `cueCounts` 里累计（start 前是 no-op）。
- `dialogueOpen()`：`bus.duck({owner:'gameplay:dialogue', depthDb:-9, attackMs:60, releaseMs:350})`；`dialogueClose()` 释放同一 handle。e2e 实测：music 0.48→0.1703、ambience 0.64→0.2271、sfx 0.72 不变；结束后 `duckActive=false`。
- `pause()/resume()` → `bus.pause()/resume()`（AudioContext suspend/resume）；对应 GameRoot paused/playing。
- 所有 Web Audio 调用 try/catch：无 AudioContext / autoplay 被拒 → `start()` 返回 false、`cue` 只计数、`lastError` 记录，不抛、不写 app.errors。单测用 fake AudioContext（无浏览器）。
- 范围：程序化 cue/床音，不代表最终音频导演/素材；没有加载音频文件、没有空间化。

## 7. 改动文件

| 文件 | 说明 |
|---|---|
| `world-src/gameplay/c-street-slice.content.json` | 新：设计级切片内容（567 行） |
| `src/gameplay/validate.ts` | 改：`ReachRegion`、`GameplayContent.regions?`、顶层白名单 + 校验（+30 行） |
| `src/ui/gameplayController.ts` | 新：DOM-free controller（prompt/reach/视图/存档） |
| `src/ui/gameplayUi.ts` | 新：DOM overlay + 注入 CSS（#gp-quest/#gp-prompt/#gp-dialogue/#gp-journal） |
| `src/audio/audioDirector.ts` | 新：AudioBus 之上的 bed/cue/duck/pause 层 |
| `src/core/saveService.ts` | 改：`SaveStateV1.gameplay?: GameplayState`（可选） |
| `src/game/app.ts` | 改：initGameplay / 事件绑定 / 键位 / tick / 存档 / 屏幕 / API / UI 同步 |
| `tests/unit/gameplaySlice.test.mjs` | 新：23 tests（内容校验 + controller 全链 + 存档） |
| `tests/unit/audioDirector.test.mjs` | 新：6 tests（fake Web Audio） |
| `tests/c-slice-e2e.mjs` | 新：89 checks 浏览器 e2e |
| `package.json` | `test:unit` 追加 2 个新单测；新增 `c:slice:e2e` |
| `evidence/c-slice-*` | 新：e2e JSON/log、4 张截图、check:e2e log |
| `evidence/b1-arc-reparam.json` 等 | S13 amendment（只 appTsSha256）+ 归档 + 重生成 gate 报告 |
| `docs/plans/C-slice-integration.md` | 本文件 |

未改 `index.html` / `src/main.ts` / `src/styles.css`（UI 由 `gameplayUi.ts` 代码创建并注入 `<style id="gameplay-ui-style">`）。

## 8. 测试与证据

### 8.1 单测（`npm run test:unit`）

- **315 tests / 315 pass / 0 fail**（286 既有 + 23 `gameplaySlice` + 6 `audioDirector`；`gameplayCore` 51 / `audioBus` 19 已在既有列表内）。
- `gameplaySlice.test.mjs` 23 tests 覆盖：内容校验（含 regions 正反例）、设计级标记、street s 范围、交互区间不重叠、目标 target 可解析、app/controller/ui 无内容 id 硬编码、启动 autoStart/文牒、proximity 窗口、once 隐藏、对话循环/条件选项/取消语义、blocked hint 无副作用、盖印→图鉴→阶段推进、reach enter/leave/re-enter、cooldown tick、茶肆 accept_side→collect→送茶→完成、红门印→主线完成、完整 golden path、存档/读档续玩（隔离）、v1-only 存档、reset、SaveService 可选 gameplay 字段。
- `audioDirector.test.mjs` 6 tests：lazy start → 11 gain + 5 oscillators、cue 计数/发声、duck −9 dB/释放、pause/resume、无 Web Audio 降级、注入 AudioBus。

### 8.2 C 切片 browser e2e（`npm run c:slice:e2e` → `tests/c-slice-e2e.mjs`，89 checks）

- 真实 dev server + headless Chromium（WebGL2），真实 `#start-btn` 点击 → pointer lock → `KeyG` 键盘 → DOM click / Digit / Enter / Esc / J → reload。
- 覆盖：boot/title/autoStart → start+audio → prompt → G 开场对话（speaker/text/choices/duck）→ 数字键选择 / Enter / 点击 / 离开 → talk 目标 UI → 存档 → 红门印 blocked hint → 盖印（徽章、阶段、toast、cue）→ reach + inspect cooldown → 茶肆接支线 → 货郎送茶 → 红门印完成主线 → journal 开关 → reload 恢复（quests / stamps / inventory / s / 不重复发奖）→ 重新开始后 journal 关闭按钮 → console/page/api 错误均 0。
- 结果：**89/89 PASS**，`evidence/c-slice-e2e.json`（`ceca4c69…`，13,695 B）、`evidence/c-slice-e2e.log`。
- 截图：`evidence/c-slice-prompt.png`、`c-slice-dialogue.png`、`c-slice-journal.png`、`c-slice-complete.png`（1280×800）。

### 8.3 回归与 refreeze

| 检查 | 结果 |
|---|---|
| `npm run typecheck` | exit 0（0 error） |
| `npm run test:unit` | 315 / 315 pass |
| `npm run build` / `npm run build:e2e` | ✓ built（新 JSON import + TS 模块进 bundle） |
| `npm run check:e2e` | **PASS**：smoke 4/4（street/stairs × standard/high，console/page/api errors 0）；b6 camera e2e 11/11、288 poses、0 violations；b4 npc e2e 34/34；probe-state |
| `npm run check`（typecheck → world:validate → test:unit → check:b1 → b6:camera） | **exit 0 全链 PASS**（world:validate 0 err + collider QA；B6 camera collision 66,012 poses / 0 violations） |
| `npm run check:b1` | **29/29 PASS**，`evidence.snapshotChain` PASS（18/18 file sha + 27/27 assertions） |
| `npm run b6:gate`（`--report evidence/b6-b-gate-report.json --budget evidence/b6-budget-report.json`） | **PASS（waiver-aware）**：0 active blockers；5 literal NOT_DONE 仍 waived；literalVerdict NOT_PASS；live unit 315/315；live b1Gate 29/29；live typecheck exit 0；summary total 33 / pass 24 / notDone 5 / waived 5 / advisory 4 |

**S13 hash amendment（task-62，仅 app.ts）**：

- 旧台账存档：`evidence/b1-arc-reparam.s13-cslice-archive.json`（sha `091afc5a…`）；旧 gate report 存档 `evidence/b1-gate-report.s13-cslice-archive.json`（sha `3d83337e…`）。
- `evidence/b1-arc-reparam.json`：只改 `inputs.final.appTsSha256` `799d4a6a…` → `49019726…`；`lastAmendedAt/By`；追加 `cSliceIntegration` 块（changed / mismatchesBefore / archive / evidence / notClaimed）；`generatedAt` 更新。新 ledger sha：见 §8.4。
- 未改 world / fullProfile / probe / walk / 边界 / 视觉证据：它们与 S13 字节一致。
- `evidence/b1-gate-report.json` 重生成 + 复制 `test-results/b1-gate-report.json`：29/29 PASS。
- `evidence/b6-b-gate-report.json` / `b6-budget-report.json` 重生成：waiver-aware PASS。
- 附带刷新：`evidence/b6-camera-e2e.json`、`evidence/b4-npc-e2e.json`（check:e2e 重跑）、`test-results/p0-matrix-a-check.json`、`evidence/c-slice-check-e2e.log`。

### 8.4 关键哈希（本轮结束状态）

| 文件 | 字节 | sha256（前 16 位） |
|---|---:|---|
| `src/game/app.ts` | 70,484 | `49019726f753dba5` |
| `world-src/gameplay/c-street-slice.content.json` | 15,372 | `02a4ce523a72aae4` |
| `src/ui/gameplayController.ts` | 12,181 | `fe8e54d951ebeea9` |
| `src/ui/gameplayUi.ts` | 24,083 | `a1209ed0ab989fdb` |
| `src/audio/audioDirector.ts` | 8,930 | `0d4465bb85f126b8` |
| `evidence/b1-arc-reparam.json` | 60,704 | `2c28c7c349ea09d8` |
| `evidence/b1-gate-report.json` | 54,619 | `823bb854121bef20` |
| `evidence/b6-b-gate-report.json` | 60,208 | `b4c7bb082c534925` |
| `evidence/c-slice-e2e.json` | 13,695 | `ceca4c69a0439c96` |
| `evidence/c-slice-check-e2e.log` | 13,314 | `16768c35df4ad5e3` |

S13 修订：`appTsSha256` `799d4a6a…` → `49019726…`；旧 ledger sha `091afc5a…`（archive `b1-arc-reparam.s13-cslice-archive.json`）→ 新 ledger `2c28c7c3…`；旧 gate report `3d83337e…`（archive `b1-gate-report.s13-cslice-archive.json`）→ 新 `823bb854…`。完整文件清单/哈希/结果见 `evidence/c-slice-integration.json`。

## 9. 已知边界 / 未做（诚实清单）

- **设计级内容**：文案、s 锚点、名称均为设计级测试数据（`$comment`+名称标注）；不是实测站位、不是正式剧情/文化审校文案。
- **不是 C 门**：商店、时间/天气、NPC 日程、拍照、多存档槽、设置面板、完整主线章节、真实音频素材、角色动画/语音、手柄等仍未做。本切片只验证「玩法核心 → app → UI → 存档 → 音频」这条垂直链路。
- 任务 tracker 只显示**当前阶段**的目标（完成阶段的历史目标折叠；完整图鉴/任务列表在 J 面板但同样只显示当前+最终阶段目标）。
- 对话结束后不会自动重新取得 pointer lock：显示「点击画面继续行走」（浏览器要求手势）；用户点一下即可。这是有意的安全选择（避免 requestPointerLock Promise 失败进 errors）。
- 对话/交互范围仅按 `|s − prompt.s| ≤ radiusM`（一维弧长）判定，未做横向/视线/遮挡判定；同一 s 的 prompt 区间已设计为不重叠。
- `J` 打开时释放 pointer lock（否则按钮点不到）；`Tab` 隐藏 HUD 只作用于原 `#hud-root`，新 `#gameplay-root` 不在其内（UI 是独立 overlay）。
- `simulate()` 只推进 cooldown/reach，不会自动触发交互或对话（保持 autopilot 不变）。
- 老 v1 档回退只恢复 `flags/stamps/inventory/quests` 四字段（`counters/codex/talked/shops` 丢失）——与 C-gameplay-core §13 已知边界一致；新档存完整 `gameplay`。
- 音频只是程序化 cue/床音 + bus 接线；未做素材、空间化、混音审美验收；headless e2e 只验证 AudioContext 状态 / 增益 / cue 计数，不做听感判断。
- `B gate` 仍是 **waiver-aware PASS**（literalVerdict NOT_PASS；5 个 waived blocker 不变），不宣称 literal pass。
- 未执行 git。

## 10. 复现

```text
cd openworld
npm run typecheck
npm run test:unit                                  # 315 pass
npm run c:slice:e2e                                # 89/89 PASS（需 :4180 dev server，与既有 e2e 同约定）
npm run check:e2e                                  # 既有回归：smoke 4/4 + camera + npc + probe-state
npm run check:b1                                   # 29/29 PASS
node scripts/validate-b-gate.mjs --report evidence/b6-b-gate-report.json --budget evidence/b6-budget-report.json
```

如 :4180 无 server：`npm run dev`；或先 `npm run build:e2e` 再 `npm run preview`（check:e2e 会在无 :4180 时自建 preview）。

## 11. 说明 / 反例边界

- 只在 street 启用 gameplay：`?zone=stairs` / `?zone=full` 的 `gameplay()` 返回 null 且不挂 UI（这些是 B 阶段 QA 探针，不应用 street 的 s 语义）。
- 未改任何既有测试断言、阈值、数据；只追加新测试/证据。
- `SaveStateV1` 结构为 additive：`saveVersion` 仍 1，老档/老 reader 兼容。
- B1 `inputs.final` 之外未动 walk 数据；amendment 与 18/18 hash chain、27/27 assertions 均 PASS。

---

# 附 · C extend：timeWeather + shop / wallet 接入 app / UI（task-65）

> task-65 · 2026-12-20 · owner `c-app-extend`
> 状态：**已接线并实测通过**（typecheck 0；unit **429/429** = 407 既有 + 22 新增；C-slice browser e2e **161/161** = 89 既有 + 72 新增；`check:e2e` PASS；B1 gate **29/29**（app.ts hash re-bind）；B gate waiver-aware PASS）。
> 全部为 **DESIGN-LEVEL 测试内容**：非正式文案、非测绘锚点。未执行任何 git 操作。
> 本附节仅追加；上面 task-62 的记录保持不变（其 hash 是当时快照）。

## 12.1 结论（TL;DR）

- 把 task-63 的 `src/world/timeWeather.ts` 与 task-64 的 `src/gameplay/shop.ts` / `wallet.ts` 接进现有 C slice：区钟/天气在 fixed tick 与 `simulate()` 的 60 Hz 环里推进，并**每 tick 同步** `runtime.setTime({minuteOfDay,season})` / `runtime.setWeather(weather)`；顶部新 HUD `#gp-timeweather` 显示季/日/时刻/天气/温度（+强制天气标记），`#gp-wallet` 显示钱包。
- 新增 `world-src/gameplay/c-slice-extend.json`（独立、**不改 task-62 的 c-street-slice.content.json**）：`walletInitial`（coin 30 / token 2）、3 个设计级道具、2 条 codex、1 条 autoStart 支线（买素饼 → collect → 完成解锁图鉴）、2 个 `kind:'shop'` 交互（s=1808 晨市摊 / s=1888 香火铺）、独立 `ShopContent`（2 币种、2 店、3 offer）。
- `GameplayController` 新增：`tickTimeWeather` / `setTimeWeatherTime` / `setWeather` / `clearForcedWeather` / `timeWeatherView` / `timeWeatherSave`，`walletView` / `shopsView` / `openShop` / `closeShop` / `trade`；`snapshot()` 增加 `timeWeather` / `wallet` / `shop` 三个 JSON 只读视图。
- `GameplayUi`：`#gp-twhud`（时间天气 + 钱包条）、`#gp-shop` 商店 overlay（买/卖按钮、价格/库存/限购/持有/hint、锁定提示）；`kind:'shop'` 交互用 G 后打开 overlay 并释放 pointer lock（不进入 paused），`Esc` / 关闭按钮 关闭；shop 打开时所有键由 overlay 消费。
- 存档：`SaveStateV1.timeWeather?: TimeWeatherSaveV1`（additive optional，saveVersion 仍 1）；钱包余额/购买计数继续走既有 `state.counters`（`wallet.*` / `shop.bought.*`）→ 已在 `snapshotState()` 中。**首发钱包**由 content `walletInitial` 经 `addCounter` effect 一次写入并写 marker `cslice.wallet.seeded`（旧档缺钱包 → 首次载入补发一次；已有存档不重复补发）。
- B1 证据：app.ts 改动 → 仅 `inputs.final.appTsSha256` 重绑 + 追加 `cAppExtend` amendment；world / geometry / collision / nav / visual / walk 证据字节不变 → 重跑 `check:b1` **29/29 PASS**。

## 12.2 需求 → 实现 → 证据

| 要求（task-65） | 实现 | 证据 |
|---|---|---|
| timeWeather tick / 驱动 runtime.setTime/setWeather | `GameplayController.tickTimeWeather(FIXED_DT)`（`fixedTick` 的 playing/dialogue 分支）与 `advance()`（`simulate()` 的 60Hz 环）；`syncRuntimeTimeWeather()` 用 `getTimeWeatherView()` 推 `runtime.setTime` + `setWeather` | unit `timeWeather: boots...` / `tickTimeWeather advances...`；e2e `extend.timeSyncedIntoRuntime` / `extend.timeTicksWithFixedLoop` / `extend.clockTicksAfterShop` |
| HUD 显示时间天气 | `#gp-twhud`：`#gp-timeweather`（季 · 第N日 · HH:MM · 天气 · °C · 强制）+ `#gp-wallet`；data-clock/weather/season/forced/day | e2e `extend.timeHudVisible` / `timeHudMatchesView` / `timeHudWeatherText` / `timeHudFollowsTick` / `setTimeHudText` |
| shop interaction `kind:'shop'` | `int.cslice.morning.shop`(s=1808) / `int.cslice.incense.shop`(s=1888) 带 `openShop` effect；`interact()` 成功 + `runtime.events 'shop.opened'` → `activeShopId` → `snapshot().shop`；UI `#gp-shop` 打开 | unit `shop: requireOpen gate + kind:shop interaction...`；e2e `extend.incensePrompt` / `shopOverlayOpens` / `morningShopOpens` |
| UI 买 / 卖 | `#gp-shop` offer 行：`.gp-buy-btn` / `.gp-sell-btn`（`data-shop-action`）→ `performGameplayTrade` → controller.trade → ShopService.buy/sell（一次 runtime 事务）；toast、AudioBus cue、成功即 persist | unit `buy/sell move wallet...`；e2e `extend.buyCake` / `buyGinger` / `sellGinger` / `sellToken` / `buyToast` / `sellToast` |
| 钱包初始 | content `walletInitial: {coin:30, token:2}` → `ensureInitialWallet()`（addCounter effects + marker `cslice.wallet.seeded`，仅一次） | unit `wallet: initial balances...` / `seeding is idempotent...`；e2e `extend.walletInitial` / `walletHud`；reload `walletRestored` / `walletHudText` |
| 钱包 / 商店存档 | `SaveStateV1.timeWeather?`（新）；`wallet.*`/`shop.bought.*` 在 `GameplayState.counters`；`persistProgress` 写 `state.timeWeather`；重载 `GameplayController({timeWeather: saved.state.timeWeather})` 宽容恢复 | unit `saveService: optional timeWeather...` / `controller snapshot round-trip` / `purchased/stock/wallet/quest survives...`；e2e `extend.reload.*`（6 条）与 `extend.saveHasTimeWeather` |
| 条件门 | ① `requireOpen`（晨市摊）；② shop 级 `stamp.cslice.hongmen`（香火铺，未盖印→`shop-locked` + hint）；③ offer 级 `time 06:00–10:00`（晨间素饼）；④ offer 级 `weather anyOf rain/afterrain/snow`（热姜茶）；⑤ `buyLimit 2`、`stock`、`maxPerTrade`、余额不足（token / coin 两种币种） | unit `shop: stamp condition gate...` / `setTimeWeatherTime drives...` / `setWeather...` / `per-trade limit...` / `insufficient funds...`；e2e `extend.shopLockedByStampGate` / `timeGateLocksCake` / `weatherGateLocksGinger` / `buyLimitReached` / `buyInsufficientFundsHint` / `buyLimitDenied` / `insufficientFundsDenied` |
| 用测试内容（设计级） | 新文件 `world-src/gameplay/c-slice-extend.json`（`$comment` + 名称/章节标注「设计级」）；app/controller/ui 无扩展内容 id 硬编码（新单测守卫） | unit `extend content: ...` 4 条 + `extend source is data-driven` |
| 条件与效果复用 | shop 直接复用既有 Condition DSL（time/weather/stamp）与 Effect（openShop/addCounter/giveItem/takeItem/unlockCodex/startQuest/collect）；不新增 DSL 标签；未改 `conditions.ts`/`runtime.ts`/`timeWeather.ts`/`shop.ts`/`wallet.ts` | `validateGameplayContent(merged)=[]`、`validateShopContent(shops, merged)=[]`；unit `onBuy codex + collect quest` |
| 不破坏既有 | 原 c-street-slice.content.json 字节未改；street-only；原 89 条 e2e 断言保留（只把 `reload.trackerShowsCompleted` 2→3，因为新增支线也完成了）；原 unit 407 全过；check:e2e → PASS | §12.5 |
| B1 gate29（app hash） | S13 ledger：`inputs.final.appTsSha256` `49019726…` → `6eda6d8c…`；追加 `cAppExtend` amendment；旧件归档；重跑 gate 29/29 | §12.5 / `evidence/b1-arc-reparam.json` |

## 12.3 扩展内容（DESIGN-LEVEL，独立文件，不改原表）

`world-src/gameplay/c-slice-extend.json` = `{ $comment, walletInitial, gameplay: {items, codex, quests, interactions}, shops: ShopContent }`。
`src/ui/gameplayExtend.ts` 的 `mergeGameplayContent(base, ext)` 在 app init 时做数组拼接（base 在前 → `quests[0]` 仍是主线）。

- **walletInitial**：`{ coin: 30, token: 2 }`（铜钱 文 / 香火券 券；`shops.currencies` 声明）。
- **items**：`item.cslice.cake` 晨间素饼（4 文 / 回收 1 文）、`item.cslice.gingertea` 热姜茶（8 文 / 3 文）、`item.cslice.incense` 红门香（2 券 / 1 券）。
- **codex**：`codex.cslice.market`（支线完成解锁）、`codex.cslice.incense`（买香 onBuy unlockCodex）。
- **quest**：`cslice.side.market` 「晨市尝鲜」autoStart；目标 `collect item.cslice.cake`；完成 `unlockCodex codex.cslice.market` + counter。买下第一块素饼 → 任务完成。
- **interactions**（s 落在原 prompt 区间之外，合并后仍**互不重叠**）：`int.cslice.morning.shop` s=1808 r=3（逛早市）、`int.cslice.incense.shop` s=1888 r=3（交易）；effects=`openShop`。
- **shops**：
  - `shop.cslice.morning` 红门晨市摊（coin，`requireOpen:true`，`maxPerTrade:2`）：`cake` 4/1 文 stock 6 buyLimit 2 maxPerTrade 2，conditions `time 06:00–10:00`（hint 晨间 06:00–10:00 才出炉）；`ginger_tea` 8/3 文 stock 4 maxPerTrade 1，conditions `weather anyOf [rain, afterrain, snow]`（hint 雨雪天才有热姜茶）。
  - `shop.cslice.incense` 红门香火铺（token）：conditions `stamp.cslice.hongmen`（hint 先在红门宫印台盖印，香火铺才开张）；`incense` 2/1 券 stock 3 maxPerTrade 1，`onBuy: unlockCodex codex.cslice.incense`。
- 设计级证据：`$comment` / 名称 / 章节标注「设计级」；s 是街段设计估算（1808 / 1888 在 1652.6..1897.5 内），不是测绘锚点。

## 12.4 接线细节

### 12.4.1 Controller（`src/ui/gameplayController.ts`）

- Options 新增：`shopContent?` / `walletInitial?` / `timeWeather?`（saved raw, tolerant） / `timeWeatherOptions?`（app 传 `{seed:20261220}`）。
- 构造：`new ShopService(runtime, shopContent)`（含校验）、`deserializeTimeWeatherState(saved, options)`、`shop.opened` 监听→`activeShopId`、`ensureInitialWallet()`、`syncRuntimeTimeWeather()`。
- `GameplayView` 新增：`timeWeather: GameplayTimeWeatherView`（clockText/day/season/weather/temperatureC/forced/weatherRemainingMinutes/wetness/snow/sunElevationDeg/daylight/timeContext/runtimeTime/runtimeWeather）、`wallet: GameplayWalletView`（currencies[{id,name,symbol,amount}] + balances）、`shop: ShopView | null`。
- `tickTimeWeather(dtSec)` → `tickTimeWeather(state, dtSec)` → sync；`advance()` 同时 tick 天气时钟。`setTimeWeatherTime(number | {day,hour,minute,minuteOfDay})` 做 clock jump：同步平移 weatherStart/End（保住当前 weather hold 的剩余时长，不触发一连串转移）；`setWeather(weather, durationMinutes?)` / `clearForcedWeather()`。`timeWeatherSave()` = `serializeTimeWeatherState`。
- `trade(action, shopId, offerId, qty)` → `ShopService.buy/sell`；`interact()` 成功后若 `prompt.kind==='shop'` → 从 interaction 的 `openShop` effect 取 shopId 设 active；`openShop/closeShop/shopsView/walletView`。
- `ensureInitialWallet()`：`state.counters[WALLET_SEED_COUNTER] === 1` 就跳过；否则对 `walletInitial` 逐个 `walletEffect` + marker `addCounter` 一次 `runtime.applyEffects(...,'wallet-initial')`。构造 / `loadState` / `reset` 都调用（load 旧档补发一次；已有存档不再补）。
- `loadState/reset` 清空 `activeShopId`（overlay 状态是会话态，不存档）。

### 12.4.2 App（`src/game/app.ts`）

- 模块级：import `c-slice-extend.json` → `C_SLICE_ALL_CONTENT = mergeGameplayContent(C_SLICE_CONTENT, EXT.gameplay)`、`C_SLICE_SHOPS`、`C_SLICE_WALLET_INITIAL`、`C_SLICE_TIME_SEED=20261220`。
- `initGameplay`：把合并内容/商店表/钱包初始/存档 timeWeather 传给 controller；UI callbacks 增加 `onTrade(action, offerId, qty)` 与 `onShopClose()`。
- 时钟：`tickGameplayClock()` 在 playing/dialogue → `gameplay.tick(FIXED_DT) + gameplay.tickTimeWeather(FIXED_DT)`；`advanceSimulatedGameplay()` 的 `advance()` 自动带 timeWeather tick。title/paused 不推进。
- 输入：`handleGameplayKey` 最前：`isShopOpen()` 时消费全部键，只有 `Esc` → `performGameplayShopClose()`；`G` 触发 kind:'shop' 交互后若出现 shop overlay：先 `syncGameplayUi()`（让 isShopOpen 生效）再 `exitPointerLock()`；pointerlockchange 的 paused 判定加 `&& !isShopOpen()`（journal 同理）；离开 playing 时关 shop。
- 交易：`performGameplayTrade/For` → `controller.trade`；成功 → AudioBus cue（buy=pickup / sell=ui）、toast（`买入 … ×n（-4）`）、`persistProgress('gameplay-shop')`；失败 → cue deny + toast hint。`performGameplayShopClose/Open`、`performGameplaySetTime/SetWeather/ClearWeather`。`onGameplayScreenChange` 清理 shop。
- 存档：`persistProgress` 写 `state.gameplay` + `state.timeWeather = gameplay.timeWeatherSave()`（`SaveStateV1.timeWeather?` 新可选字段，`saveVersion` 仍 1；`migrateSave` 旧档无该字段照常）。
- Debug API（`window.__openworld`）：`gameplayTimeWeather()`、`gameplaySetTime(input)`、`gameplaySetWeather(weather, durationMinutes?)`、`gameplayClearWeather()`、`gameplayShops()`、`gameplayOpenShop(id)`、`gameplayCloseShop()`、`gameplayTrade(action, shopId, offerId, qty?)`。**只改 street**：stairs/full `gameplay()` 仍 null（`initGameplay` 早退）。

### 12.4.3 UI（`src/ui/gameplayUi.ts`）

- 新 `#gp-twhud`（top-center，compass 下方）：`#gp-timeweather[data-clock|weather|season|forced|day]`（春 · 第N日 · 08:00 · 晴 · 12°C + 强制 badge）+ `#gp-wallet`（币种条目 `[data-currency]`）。
- 新 `#gp-shop` modal（z=19）：`#gp-shop-name/desc`、`#gp-shop-wallet`、`#gp-shop-close`、`#gp-shop-locked`（shop 锁定时 hint）、`#gp-shop-offers`：`.gp-offer[data-offer-id][data-can-buy][data-can-sell][data-owned][data-stock][data-purchased][data-buy-limit]` + `.gp-buy-btn/.gp-sell-btn[data-shop-action][data-offer-id]`（不可用 → `disabled`）+ `.gp-offer-hint`（buyHint/sellHint）。
- 渲染条件：shop overlay 只在 `screen==='playing' && view.shop && !journalOpen`；prompt 在 shop 打开时隐藏；journal 按钮在 shop 打开时忽略。新增 CSS 走单独常量 `GAMEPLAY_EXTEND_CSS`（注入时 `GAMEPLAY_CSS + GAMEPLAY_EXTEND_CSS`）；未改 index.html/main.ts/styles.css。
- 回调（`onTrade`/`onShopClose`）经 delegated click 接在 #gameplay-root 上。

### 12.4.4 存档

- `SaveStateV1.timeWeather?: TimeWeatherSaveV1`（`src/core/saveService.ts`，导入 type only；`migrateSave` spread 保留旧/新字段；旧档缺 → controller fallback 08:00 day0 clear）。
- `persistProgress` 稳定点：既有 + `gameplay-shop`（成功交易）；`gameplaySave()` API 也保存。
- 重载：`saved.state.timeWeather` → controller `deserializeTimeWeatherState`（tolerant：坏档→默认）；wallet/purchased 来自 `state.gameplay.counters`；先恢复 s，再建 controller。
- 钱包 seed marker：`cslice.wallet.seeded`（不占 `wallet.*` 命名空间，不会显示成币种）。

## 12.5 测试与证据

| 检查 | 结果 |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run test:unit` | **429 / 429 pass**（407 既有 + 22 `tests/unit/cAppExtend.test.mjs`）；日志 `evidence/c-extend-unit.log` |
| `npm run c:slice:e2e` | **161 / 161 PASS**（原 89 + 新增 72）；`evidence/c-slice-e2e.json` + `evidence/c-slice-e2e.log`；新截图 `c-extend-shop-locked.png`、`c-extend-shop.png` |
| `npm run check:e2e` | **PASS**（smoke 4/4、probe-state、b6 camera e2e 11/11 288 poses 0 violations、b4 npc e2e 34/34）；`evidence/c-slice-check-e2e.log` |
| `npm run check:b1` | **29 / 29 PASS**（appTsSha256 re-bound；`evidence/b1-gate-report.json`） |
| `npm run b6:gate` | waiver-aware PASS（fresh unit 429、b1Gate 29/29；`evidence/b6-b-gate-report.json`） |
| `npm run build` | 见 §12.5.1 |

### 12.5.1 新增 unit（22，`tests/unit/cAppExtend.test.mjs`）

- content（4）：merged 校验 + 原表形状未变；设计级/s 范围/区间不重叠；shop 引用 + walletInitial；extension id 无硬编码守卫。
- timeWeather（6）：boot 08:00 春 clear + runtime 同步；tickTimeWeather/advance 推进 + 大 tick 跨天气转移后同步；time 门 06:00–10:00 边界（08:00 开 / 14:00 锁 / 10:00 锁 / 09:59 开）；weather 门（clear 锁 → rain 开 → clearForced 保留 rain → snow → clear）；clock jump 保持 hold 剩余 + 跨日 23:59→00:01；save round-trip + 坏 input fallback。
- wallet（2）：初始 seed + 声明币种；seed 幂等（loadState / new controller / 旧 v1 档补发 / reset 再发一次，不 top-up）。
- shop（9）：requireOpen + kind:'shop' → active view；stamp 条件门 + 无副作用；读视图纯；buy/sell 数额/库存/计数/事件序（buy → sell → denied）；maxPerTrade/buyLimit/stock sold-out；余额不足结构化拒绝；onBuy codex + collect 完成支线；snapshot → 新 controller 持久；JSON round-trip。
- save（1）：`SaveStateV1.timeWeather` 往返 + 旧档 migrate。

### 12.5.2 新增 e2e（72，`tests/c-slice-e2e.mjs` `extend.*`）

- 初始钱包/HUD、两个店初始 locked（`requireOpen`）、香火铺 stamp 条件门（开 overlay → locked hint → 禁用按钮 → `gameplayTrade` 被拒 → Esc 关闭）。
- 红门宫盖印后香火铺开放：token 买香 → token 0、`insufficient-funds` hint/禁用、API 拒绝且 state 字节不变、onBuy codex、卖回 +1 券、关闭按钮。
- timeWeather HUD 与 view/runtime 同步、真实 fixed tick 推进与 HUD 跟随、`gameplaySetTime` → 14:00 HUD/runtime；晨市摊：14:00 素饼 offer-locked → 08:00 可买；强制 clear → 姜茶 locked；买饼 → 钱包 26、支线完成、codex、toast、库存/限购；第二次 → 22、buy-limit 禁用 + API denied；强制 rain → 姜茶可买 → 买(14) → 卖(17)；再设 14:00 → 素饼锁而姜茶开；`gameplayClearWeather` → forced false 保留 rain；Esc 关店。
- 关店后时钟继续 tick + HUD 跟随；`gameplaySave` 后 localStorage 里 timeWeather + wallet/shop counters；reload：时钟/天气/forced/钱包/购买计数/库存/库存剩余/商店 open 状态恢复；title 上不 tick；点开始后 HUD 更新时间钱包并再次 tick；3 条 completed quest。

### 12.5.3 回归改动（仅这 2 处既有断言）

- `reload.trackerShowsCompleted`：`=== 2` → `=== 3`（新增 autoStart 支线 `cslice.side.market` 在 e2e 里会完成）；另加 `extend.reload.trackerHasMarketQuest` 断言其 id。
- `samples` 增字段、`boot` 等原 89 条断言未改；原 unit 407 未改。
- 未改原 `c-street-slice.content.json`（字节不变，`gameplaySlice.test` 仍 23/23）。

### 12.5.4 B1 ledger amendment（task-65，仅 app.ts hash）

- 旧件归档：`evidence/b1-arc-reparam.s13-cappextend-archive.json`（sha `2c28c7c3…`）、`evidence/b1-gate-report.s13-cappextend-archive.json`（sha `1e7506ac…`，29/29 PASS 的上一次 gate 报告）。
- `evidence/b1-arc-reparam.json`：只改 `inputs.final.appTsSha256` `49019726…` → `6eda6d8c…`、`generatedAt/lastAmendedAt`、`lastAmendedBy='c-app-extend (task-65)'`、新增 `cAppExtend` amendment 块。world/geometry/collision/nav/visual/walk 证据未动。
- 重跑 `npm run check:b1` → **29/29 PASS**；`evidence/b1-gate-report.json` 重生成（并复制 `test-results/b1-gate-report.json`）。
- `npm run b6:gate` 重跑 → waiver-aware PASS（5 个 literal NOT_DONE 仍 waived，不宣称 literal pass）。
- 重跑 check:e2e 覆写了 smoke/camera/npc 的 evidence（与 task-62 同约定）；详见 `evidence/c-extend-integration.json`。

## 12.6 已知边界 / 未做（诚实清单）

- **未接渲染光照**：timeWeather 的 sun/ambient/sky/fog 只进 view（`timeWeatherView` 含 sunElevationDeg/daylight；完整 `TimeWeatherView` 不整体放 snapshot，避免大对象）；**没有**改 lit material / fog / 灯光 / wetness-snow 材质 blending。HUD 有显示、条件用得上，但画面光照不随时段/天气变。
- **未接时间/天气事件通知**：没有把 05:30 等阈值自动 `runtime.notify({kind:'time'})`；`time` objective 没被自动触发。条件门只读当前 `runtime.time/weather`（已每 tick 同步）。
- **时间/天气只 street**：stairs/full 的 `gameplay()` 仍 null（B 阶段 QA 探针完全不受影响）。
- **商店**：2 家 / 3 offer（设计级）；无日切补货、折扣、bundle、多币种 offer、随机；库存/限购遵守 C-shop D5（按存档累计、卖不补货）；`onBuy/onSell` 每笔交易一次（未乘 qty，C-shop D6）。
- **active shop overlay 不存档**：重载后关；`state.shops`（openShop 解锁）存。`gameplaySetTime` 是脚本/测试用 clock jump（会平移 hold，不做历史事件重放）。
- **首发钱包 marker**：`cslice.wallet.seeded` 是 app 级 counter（不是内容 id）；旧档首次加载会补发 30/2，之后不 top-up；如果用户改存档删 marker 会再补。
- **未添加**：商店 NPC 动画/语音、议价、多存档槽、拍照、手柄/触屏；`simulate()` autopilot 不会自动触发 shop 交互（仍需 G / API）。
- **不是 C 门**：B gate 仍 waiver-aware PASS（literalVerdict NOT_PASS）；C 总门未验。
- **e2e 稳定性**：time gate 用 `gameplaySetTime` 显式设定；真实 tick 与 HUD 跟随用 waitFor 比较；e2e 全程 161/161 实测 1 次通过（本轮）。
