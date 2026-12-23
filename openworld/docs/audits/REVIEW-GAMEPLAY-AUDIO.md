# REVIEW-GAMEPLAY-AUDIO — gameplay / audio / timeWeather / NPC / avatar / scenery 独立代码审查

- 日期：2026-12-21（Asia/Shanghai）
- 审查者：review-gameplay-audio（task-137）
- 性质：**只读审查**；未修改任何源码、内容 JSON、world 数据、测试阈值或 gate。复现脚本只写在 `openworld/.tmp/review-*.mjs`（临时文件，不属于交付物）。
- 范围：`src/gameplay/**`、`src/audio/**`、`src/world/timeWeather.ts`、`src/game/{npc*,avatar*,sceneryFx,weatherVisual,animationState}.ts`，以及它们在 `src/game/app.ts`、`src/ui/gameplayController.ts`、`src/ui/audioGuidePanel.ts` 中的 state 使用（只读）。
- 方法：逐文件静态阅读 + 定向 grep（timers/listeners/async/dispose/state 写入）+ 2 个 Node 复现 + 4 个 Playwright 页面级复现 + 现有单测/类型检查复核（未重跑全量 e2e/gate，未重绑任何 gate）。

## 0. 结论摘要

| ID | 严重度 | 问题 | 主要位置 |
|---|---|---|---|
| GA-01 | **P1** | `AudioExperience.playGuide` 异步重入/取消失效：旁白重叠、duck 永久泄漏（音乐/环境声永久 -9 dB）、`stopGuide` 后旁白仍会开始 | `src/audio/audioExperience.ts:442-507, 510-515, 811-834` |
| GA-02 | **P2** | `AudioBus.pause()` / `resume()` 异步竞态：快速切换后 context 仍 suspended 而 `paused=false`（或相反：暂停中却播放） | `src/audio/audioBus.ts:444-478` |
| GA-03 | **P2** | 暂停只冻结世界时钟/冷却；fixed tick 仍推进 NPC walker、玩家残余位移与动画状态机 | `src/game/app.ts:3298-3308, 3367-3371, 1443-1448, 2875-2881` |
| GA-04 | **P2** | `timeCycleEnabled=false`（时间定格）被 `simulate()` 绕过，世界时钟仍前进 | `src/game/app.ts:1434, 1445-1447, 4386`; `src/ui/gameplayController.ts:402-406` |
| GA-05 | **P2** | 脚步声用独立 `AudioContext`，绕过共享 `AudioBus` 的生命周期/暂停/混音图 | `src/game/avatarFootsteps.ts:159-205, 288`; `src/game/app.ts:3803-3811, 1451-1461` |
| GA-06 | **P2** | `playtimeSec` 被写成 `performance.now()/1000`（页面启动秒数），每次重载归零 | `src/game/app.ts:2017` |
| GA-07 | **P3** | `WeatherVisual.applyWetness` 每 60 Hz 全量扫 `scene.materials`（湿态还有 O(n²) `includes`），与注释不符 | `src/game/weatherVisual.ts:660-662, 788-823` |
| GA-08 | **P3** | `app.dispose()` 清理不完整：NPC population / weatherVisual / audioBus / gameplayAudio / gameplayUi 未释放 | `src/game/app.ts:3885-3927` |
| GA-09 | **P3** | 目标 kind `time` / `photo` 无任何运行时生产者；验证器也不校验 objective target 引用 | `src/gameplay/quests.ts:20`; `src/gameplay/validate.ts:320-329` |
| GA-10 | **P3** | `DialogueRunner` 事务回滚不还原 `visited`（仅诊断字段，但会脏） | `src/gameplay/dialogue.ts:226-232, 274` |

严重度口径（本报告）：**P1** = 常规操作可触发、状态损坏/用户明显可感；**P2** = 边界/竞态/一致性缺陷，影响体验或状态正确性；**P3** = 低风险、性能、清理与测试缺口。

**基线结果（未被本审查改动）**：`npx tsc --noEmit` 通过（exit 0）；以下 10 个单测文件 257 项全部通过：`gameplayCore`、`gameplaySlice`、`audioBus`、`audioDirector`、`timeWeather`、`shop`、`weatherVisual`、`audioAutoGuide`、`avatarFootsteps`、`sceneryFx`。所以下面问题都是现有测试**没有覆盖到**的 path。

---

## GA-01 [P1] `AudioExperience.playGuide()` 异步重入 / 取消失效 → 旁白重叠 + duck 永久泄漏

**位置**
- `src/audio/audioExperience.ts:442-507`（`playGuide`；关键行 450 `await _ensureGuide()`、459 `_stopGuideVoice(false, true)`、463 `await _loadClip`、483 `bus.duck(...)`、485 `this._guidePlay = {...}`）
- `src/audio/audioExperience.ts:510-515`（`stopGuide` 只处理当前 `_guidePlay`）
- `src/audio/audioExperience.ts:769-794`（`_finishGuide` 只 release 当前 play 的 duck）
- `src/audio/audioExperience.ts:811-834`（`_observeAutoGuide` / `_startAutoNarration`：`_autoStartingId` 只保护自动路径）
- 触发面：`src/ui/audioGuidePanel.ts:499-526`（`_playHistory`/`_playPoi`/`_play` 没有 busy 锁，快速双击两个条目即可并发进入 `playGuide`）

**根因**
`playGuide()` 在实现播放前有两次 `await`（`_ensureGuide()`、`_loadClip()` 里 fetch+decode）。唯一的互斥工作 `_stopGuideVoice(false, true)` 发生在 await **之前**；await 回来之后不再检查"这次请求是否已被取消/是否有更新请求"，直接 `bus.duck(...)`、`createBufferSource()`、`_guidePlay = {...}`。因此：
1. 两个 `playGuide` 并发：A、B 都过了互斥，先完成后 `_guidePlay` 只指向 B，A 的 source 继续播、A 的 duck 没人持有（`_finishGuide`/`stopGuide` 都只碰 `_guidePlay` 的当前 duck）→ A 的 duck **永久 active**，music+ambience 一直 -9 dB，直到刷新页面。
2. `stopGuide()`（或对话开始时 app 调用的 `stopGuide(true)`，见 `src/game/app.ts:1464-1466`）发生在加载中：`_stopGuideVoice` 当时 `_guidePlay` 还是 null，随后 await 返回仍会启动旁白、建 duck。
3. 自动导览正在加载时 `setAutoGuide(false)` / `stopGuide(true)` 把 `_autoStartingId` 清空并 stop，但挂起的 `playGuide({auto:true})` 完成后仍会开始播。

**复现**（`.tmp/review-audio-repro.mjs`，Node + `--experimental-strip-types`，FakeCtx + 真 `audio/guide.json`；无需浏览器）
```
CASE1 并发 playGuide(daimiao) + playGuide(daizongfang):
  ra=true rb=true, guideState.entryId=daizongfang,
  bus.getDucks() = 2  [guide:daimiao, guide:daizongfang]
  after both guide sources onended + 500ms:
  ducks = 1  [guide:daimiao, phase=active]   <-- 永久残留；music/ambience 永久被压到 -9 dB
CASE2 加载中 stopGuide(true):
  await playGuide -> ok=true, getGuideState().playing=true, entryId=daimiao, ducks=1
CASE3 自动旁白加载中 setAutoGuide(false):
  isAutoGuideEnabled()=false, getGuideState().playing=true, entryId=daimiao, ducks=1
```

**影响 / 建议**
- 影响：快速点两站解说/自动旁白与手点并发时，出现两段旁白叠音 + 音乐环境声永久被 duck（约 -9 dB），且只能刷新页面恢复；`stopGuide`/对话打断/关闭自动导览在加载窗口内全部失效。
- 建议：给 `playGuide` 增加 generation token（递增 `_guideRequestSeq`；每次 await 后检查 token，不匹配则 return false 并清理刚建的 source/duck）；或串行化（加载期间只保留最新请求）。`stopGuide`/`setAutoGuide`/`dispose` 同时递增 token。duck 用 handle 记录并确保每种退出路径都 release。
- 相关测试缺口：`tests/unit/panoramaAudio.test.mjs` 只测顺序 await 的 `playGuide`/`stopGuide`（629/673-675/887-894），没有"加载中取消""并发 playGuide""停用 autoGuide while loading"用例。

---

## GA-02 [P2] `AudioBus.pause()/resume()` 异步竞态：`paused` 标志与 `ctx.state` 脱节

**位置**：`src/audio/audioBus.ts:444-458`（`pause`）、`465-478`（`resume`）。关键：449 只在 `ctx.state === "running"` 时 `await ctx.suspend()`；451 的 await 之后不复查 `this._paused`；467 在 `resume()` 一开始就 `this._paused = false`，469 又只在 `isResumableState(ctx.state)` 时 `await ctx.resume()`。

**根因**
1. 反向：`pause()` 已把 `_paused=true` 并挂起 `ctx.suspend()`（真实 AudioContext 的 state 变 suspended 是异步的）；此时 `resume()` 运行：`_paused=false`，但 `ctx.state` 还是 `running` → 跳过 `ctx.resume()`；随后 suspend 完成 → **context suspended，`_paused=false`**。之后没有 suspend 会再被触发，声音静音但状态显示运行。
2. 对称地：`resume()` 已置 `_paused=false` 且 `ctx.resume()` 未 settle（`ctx.state` 还 suspended）；此时 `pause()`：`_paused=true`，但 `ctx.state !== "running"` → 跳过 suspend；resume 完成后 → **context running，`_paused=true`**，暂停中播音。

**复现**（`.tmp/review-audiobus-race.mjs`，deferred `suspend()`）
```
after pause() call:  paused=true  ctx.state=running
after resume():      paused=false ctx.state=running
after suspend resolves: paused=false ctx.state=suspended  effectiveGain music=0.48  BUG=true
```
入口是真实存在的：`enterPause()` → `onGameplayScreenChange("paused")` → `gameplayAudio.pause()`（`src/game/app.ts:1451-1455`，`audioDirector.pause()` 是 `void bus.pause()`）；`resumeFromPause` 同理。Esc 后立刻继续/快速多次暂停即可撞上。

**建议**：在 await 后根据目标状态复查（如 `pause` 完成后若 `_paused===false` 则立即 `resume()`）；或用 monotonically increasing `_lifecycleSeq`，每次 await 后确认仍是最新请求；不要只看 `ctx.state` 的门。**测试缺口**：`audioBus.test.mjs:681-739` 只测顺序 await 的 pause/resume 和 rejection 回滚。

---

## GA-03 [P2] 暂停不冻结世界 tick：NPC walker 继续走、玩家残余位移与动画状态机继续推进

**位置**
- `src/game/app.ts:3298-3308`：`frame()` 里 `const ticks = this.clock.take(dt)` 之后没有 screen 判断，`simulating` 为 false 就调用 `fixedTick`。
- `src/game/app.ts:3367-3371`：`fixedTick()` 第一行 `this.stepNpcFromLoop()`，随后 `tickGameplayClock()`（其中才有 `playing/dialogue` 判断，见 1427-1439）。之后继续 `player.step()`（3422）、`gameplay.setS`（3427）、`syncNpcPopulation`（3429）、`travelGuard.observe`（3433-3441）、`updateAvatarFromSnapshot(FIXED_DT)`（3449）。
- `src/game/app.ts:2875-2881`：`enterPause()` 只 `input.releaseKeys()` / 转 screen / exitPointerLock / save，没有冻结固定 tick 或清零速度。
- 对比：`advanceSimulatedGameplay`（`src/game/app.ts:1443-1448`）是有 `screen !== "playing" && screen !== "dialogue"` 守卫的——交互主循环缺同一个守卫。
- 现有 e2e 只断言了世界时钟冻结：`tests/c-slice-e2e.mjs:609-612`（`pause.worldClockFrozen`）。

**复现**（`.tmp/review-pause-repro.mjs`、`.tmp/review-settings-npc-repro.mjs`，Playwright + 正在运行的 4180 服务）
```
按 W 跑动 1.5s： screen=playing speed=2.195 s=1657.6 avatarState=walk
按 Esc 后 150ms： screen=paused speed=0 avatarState=idle
  x/z 从 -199.924,-1573.836 漂到 -199.901,-1573.971（约 0.137 m 的暂停中位移）
NPC walker（先 npcStart()）：暂停后 200ms tick=50；screen=paused 再等 1.2s tick=123（+73 ticks）
```
也就是说暂停后：玩家残余速度仍在解算（滑行约 0.14 m）+ 动画状态机在暂停期间完成 walk→idle 迁移 + NPC walker 以 60 Hz 继续走 + guard 的 `observe` 仍在跑（可能触发 last-safe 恢复）。世界时钟、交互冷却因 `tickGameplayClock` 的 screen 守卫而冻结，所以 e2e `pause.worldClockFrozen` 是 PASS 的，掩盖了此问题。

**建议**：在 `fixedTick` 开头按 `gameRoot.state` 守卫世界推进（只保留 `tickSceneryFx` 等表现层），或 `enterPause()` 立即 `player.haltHorizontal()` 且 `stepNpcFromLoop`/`updateAvatarFromSnapshot` 只在 playing/dialogue 时调用。补一条"暂停 1.2s 后 s/NPC tick 不变"的 e2e。

---

## GA-04 [P2] `timeCycleEnabled=false` 的时间定格在 `simulate()` 路径被绕过

**位置**
- `src/game/app.ts:1434`：正常 fixed tick 有 `if (this.settings.timeCycleEnabled !== false) this.gameplay.tickTimeWeather(FIXED_DT)` 守卫。
- `src/game/app.ts:1443-1447` → `src/ui/gameplayController.ts:402-406`：`advance(dtSec, s)` 无条件 `this.tick(dtSec); this.tickTimeWeather(dtSec); this.setS(s)`。
- `src/game/app.ts:4386`：`simulateTicks()` 每 tick 调 `advanceSimulatedGameplay()` → 绕过 1434 的守卫。`simulate()` 也暴露给 e2e/autopilot（`window.__openworld.simulate`，`app.ts:5085`）。

**复现**（`.tmp/review-timecycle-debug2.mjs`，Playwright）
```
未钉住：simulate(2.5s) 前 08:00(480) → 后 08:03(483)   (正常)
钉住 timeCycleEnabled=false：1.1s 真实等待后仍 10:00(600)  (正常)
  再 simulate(2.5s) → 10:02(602)   <-- 时间定格被绕过
```
（`settings().effective.timeCyclePinned === true` 同时为真。）

**建议**：`advanceSimulatedGameplay` 依据 `timeCycleEnabled` 决定是否调用 `gameplay.advance` 的 timeWeather 部分（或 `advance(dt, s, {tickTimeWeather: false})`），并补单测/e2e：钉住后 simulate 不应改变 `timeContext.minuteOfDay`。影响：模拟/自动走测（以及依赖 simulate 的 e2e 流程）与玩家设置的行为不一致；时间条件（条件 DSL `time`）可能在"定格"时仍满足/失效。

---

## GA-05 [P2] 脚步声用独立的 `AudioContext`，绕过共享 `AudioBus` 的暂停/生命周期/混音图

**位置**
- `src/game/avatarFootsteps.ts:159-172`：`WebAudioFootstepSink` 默认 factory 调 `new AudioContext()`（自建 context），198-201 每次 `play()` 还尝试 `ctx.resume()`。
- `src/game/avatarFootsteps.ts:178-196`：`ensure()` 建自己的 ctx/noise buffer；`240-244` 的 `dispose()` 才 close 这个 ctx。
- `src/game/app.ts:3803-3811`：`ensureAvatarFootsteps()` 只传 `volume/surfaceFor`，不传 audioBus context；`src/game/app.ts:1004-1009` 的共享 `AudioBus`（music/ambience/sfx/voice/ui 五母线）并不包含它。
- `src/game/app.ts:1451-1461`：暂停/继续只 suspend/resume AudioBus（`gameplayAudio.pause()` → `bus.pause()`），不会触及 footstep 的 ctx。`AudioDirector` 的 `cue` 等走 bus；脚步走另一个图。

**影响**
1. AudioBus 暂停（暂停菜单）时这个独立 context 仍 running → 已排队的脚步仍可能响；AudioBus.dispose / audioBus volume/mute 逻辑不再统一。
2. 页面出现第 2 个 `AudioContext`（浏览器有并发上限，Safari/iOS 更严）；`resume()` 是在 fixed tick（非用户手势）里发出的，可能一直 suspended 而无声。
3. 音量现在靠 `applySettingsToRuntime` 的 `avatarFootsteps?.setVolume(avatarFootstepVolume())`（`app.ts:2761`）人工同步，和 AudioBus 的 `sfx`/`master`/mute 有两条真值来源，任何直接调 `audioBus.setMuted/ setVolume` 的路径（测试、e2e、未来 UI）都会不同步。

**页面级复现**（`.tmp/review-footstep-ctx.mjs`，Playwright）：
```
walking: avatarFootsteps.audioState="running"  audioExperience.bus.contextState="running"
按 Esc 后: screen="paused"  avatarFootsteps.audioState="running"  bus.contextState="suspended"
```
即 `AudioBus.pause()` 后共享 context 已 suspended，但脚步声的独立 context 仍 running。

**建议**：复用共享 `AudioBus`（`audioBus.getContext()` + `getInput("sfx")` 节点）播放，或让 `AvatarFootsteps` 接受一个 bus 级 sink；至少把 `pause/resume` 接到它的 ctx。补一个"暂停时 sound sink 也 suspended"的测试（现在单测只注入 spy sink，`avatarFootsteps.test.mjs` 不覆盖 WebAudioFootstepSink 的生命周期）。

---

## GA-06 [P2] `playtimeSec` 被覆盖为页面启动以来的秒数；重载后游玩时长归零

> 交叉：与 `docs/audits/REVIEW-CORE-UI.md` 的 CUI-04 是同一问题（该报告用 70 分钟旧档→保存后变 2 秒做了实测）；此处独立复核一致，建议按 UI/存档线归并。

**位置**：`src/game/app.ts:2010-2017`（`persistProgress`）
```ts
const previous = this.loadActiveSave()
const state = previous?.state ?? newSaveState(...)
...
state.playtimeSec = Math.round(performance.now() / 1000)   // line 2017
```
- 存档管理器把 `playtimeSec` 展示为"游玩时长"：`src/ui/saveManager.ts:241-255, 269-275, 316`（`formatPlaytime`），`tests/unit/saveManager.test.mjs:209-236` 就是以分钟/小时为主来断言。
- `previous.state.playtimeSec` 被读进来了，却在 2017 行被无条件覆盖；`performance.now()` 是页面导航后的单调时钟，不是累计游玩时长。

**复现（静态即可）**：存档里 `playtimeSec=600` → 页面加载并触发任意一次 `persistProgress`（盖章/任务/暂停/交易/pagehide）→ 新 `playtimeSec` = 本次页面启动到现在的秒数（通常是十几秒）。每刷新一次归零；保存管理器显示的时长会反复变小。

**建议**：`const base = typeof previous?.state.playtimeSec === "number" ? previous.state.playtimeSec : 0; state.playtimeSec = Math.round(base + (performance.now() - this.sessionStartAt) / 1000)`，并记录 session 起点；或在固定 tick 里累加。补持久化时长单调性测试。

---

## GA-07 [P3] `WeatherVisual.applyWetness` 每 60 Hz 全量扫描所有 material；湿态还有 O(n²) 的 includes

**位置**：`src/game/weatherVisual.ts:660-662`（注释称 "material scan only does work when wetness is non-zero"）、`788-823`（`applyWetness`）；调用链 `src/game/app.ts:1434-1436`（每个 fixed tick 都 `syncWeatherVisual()`，与 timeCycle 开关无关）→ `1707-1722` → `weatherVisual.apply(view)` → `writeTarget` → `applyWetness`（`weatherVisual.ts:775`）。

**事实**
- 即使 `wet === 0`（绝大多数时间），`applyWetness` 仍要先 `for (const material of materials) classifyMaterial(material)` 一遍（794-798 行），然后再遍历判断。注释里的"only does work when wetness is non-zero"不成立。
- 湿态时：`if (!this.touchedWetMaterials.includes(material)) push`（816 行）对每个 material 线性扫描数组 → O(n²)；`scene.materials` 是有序数组。
- 规模参照：full 主线一次 `weatherVisual` snapshot 的 `materialCount=163`（`evidence/pano-w18/pano-w18-e2e.json:1041-1042`，`wetMaterialCount=163`）。按 60 Hz 计每秒约 1 万次 classify + 湿态 ~1.6 万次 includes 比较（另有 set albedo 调用），绝大部分是无关工作。
- 附：`writeTarget` 无条件 `this.scene.fogEnabled = true`（`weatherVisual.ts:774`），即使 baseline 的 `fogEnabled` 是 false（`baseline.fogEnabled` 只在 dispose 恢复）；对原本关 fog 的场景是未声明的视觉变化。

**建议**：缓存上次 wetness，未变化且 scene.materials.length 未变时跳过；`touchedWetMaterials` 改 Set/WeakSet；只在 material 增删或 wetness 变化时重算。基准对比 163 material 场景的固定 tick 开销。

---

## GA-08 [P3] `app.dispose()` 清理不完整：NPC population / weatherVisual / audioBus / gameplayAudio / gameplayUi 未释放

**位置**：`src/game/app.ts:3885-3927`（`dispose`）。已释放：avatar、avatarFootsteps、sceneryFx、roadside、landscape、entryVista、cityStreet、streetC、audioGuidePanel、audioExperience。**未**释放：
- `this.npcPopulation`（`NpcPopulationRuntime.dispose()` 在 `src/game/npcPopulationRuntime.ts:552`，30 实例 × 4 mesh = 120 mesh + 多张 StandardMaterial；`app.ts:4091` 创建）。
- `this.weatherVisual`（`weatherVisual.ts:741` 的 dispose 会还原 lights/fog + wet materials；不调用会让 `lastTarget` 保持，dispose 后下一次 `syncWeatherVisual` 又会 apply —— 因为 weatherVisual 没置 null）。
- `this.audioBus`（`src/audio/audioBus.ts:485-509` 的 dispose 会清 duck timer / disconnect / close context；1004-1009 创建，app 的 dispose 完全不调用）与 `this.gameplayAudio`（`AudioDirector`；共享 bus，是否单独 dispose 要设计）。
- `this.gameplayUi` 没有 unmount（`src/ui/gameplayUi.ts:92` 只有 mount），`gameplayUi` 的 DOM 监听器（163 行 root click）与 `#gameplay-root` 保留。

**影响**：`dispose()` 被 `tests/avatar-app-e2e.mjs:471,475` 调用（并测幂等），而 frame loop 继续运行（注释 3881-3884 亦说 render loop keeps running）。重复 init/dispose 会累积 NPC mesh、AudioContext、DOM listener；audio context 不关则后续新建 audio 可能达浏览器上限。

**建议**：`dispose()` 里对 npcPopulation / weatherVisual(dispose 后置 null) / audioBus / gameplayAudio / gameplayUi 补齐；为"dispose 后无 enabled npc mesh、audio ctx closed、weather lights restored"加断言。

---

## GA-09 [P3] 目标 kind `time` / `photo` 无任何运行时生产者；objective target 不做引用校验

**位置**
- 声明：`src/gameplay/quests.ts:20` — `OBJECTIVE_KINDS = ["reach","talk","interact","collect","photo","time"]`；`validateObjectiveEvent` 接受这些 kind（`quests.ts:372-383`）。
- 实际 notify 来源只有：`runtime.ts:257`（`interact`）、`runtime.ts:515`（`collect`）、`dialogue.ts:302`（`talk`）、`gameplayController.ts:398`（`reach`）。全仓 grep 没有向 `runtime.notify` 传 `kind: "time"` 或 `kind: "photo"` 的调用；也不存在 `photo` 完成后 notify 的路径。
- `src/gameplay/validate.ts:320-329`：objective 只校验 `kind` 合法、`target` 是非空字符串，不校验 `interact`→interaction.id、`talk`→dialogue.npc、`collect`→item.id、`reach`→region.id 是否存在（当前 content 恰好都对得上，我脚本核过：0 个 dangling；`time`/`photo` 当前 content 0 个）。

**风险**：内容作者如果写 `{kind:"photo"}`/`{kind:"time"}` 或拼错 target 的引用，`validateGameplayContent()` 通过、游戏启动，但任务永远推进不了（无生产者/无目标），只能靠人工发现。`time` 条件（条件 DSL 的 `time`）与 `time` objective 是两回事，容易混。

**建议**：要么在 app 层补 photo 完成 / 时间到达的 notify 生产者，要么在 `validateGameplayContent` 里禁止尚未实现的 kind / 校验 target 引用；加"每个 objective target 存在于相应 catalog"的静态断言（和 `shop.ts` 的做法一致，`shop.ts:364-400`）。

---

## GA-10 [P3] `DialogueRunner` 事务回滚不还原 `visited`

**位置**：`src/gameplay/dialogue.ts:121-133`（`visited` 字段）、`226-232`（`cursor()/restoreCursor` 只复制 current）、`274`（`visited.push(node.id)`）；回滚点 `src/gameplay/runtime.ts:349-366`（`withTx` 只 `restoreCursor(cursor)`）。事务失败（例如对话中的 effect `takeItem` 不足/循环/未知节点）后，`visitedNodes` 仍包含被回滚尝试过的节点；`start()` 只在 `dialogue.start()` 时 `this.visited = []`（181 行），失败回滚后不重置。

**影响**：`visitedNodes` 只用于诊断/测试（`get visitedNodes`）；但任何基于它的 UI/测试会看到"回滚掉的节点也算访问过"。影响小。建议让 `cursor()` 一并返回 visited（或提供 snapshot/restore），并在 `withTx` 回滚时恢复。

---

## 11. 测试缺口（按上述问题对应的）

1. **AudioExperience 异步窗口**（GA-01）：无 "并发 playGuide"、"load 中 stopGuide"、"load 中 setAutoGuide(false)"、"load 中对话打断" 用例；现有测试都是 `await playGuide()` 后再断言。
2. **AudioBus 生命周期竞态**（GA-02）：只测顺序 await 的 pause/resume；无 deferred suspend/resume 的并发用例。
3. **暂停语义**（GA-03）：e2e 只有 `pause.worldClockFrozen`（`tests/c-slice-e2e.mjs:609-612`）；没有对 player 位置/velocity、NPC tick、avatar state 的暂停断言。
4. **timeCycle 定格 × simulate**（GA-04）：`night-moon-settings-e2e.mjs`/`timeWeather` 单测未覆盖 `simulate()` 路径。
5. **playtimeSec 累计**（GA-06）：saveManager 单测只测 `formatPlaytime`；没有"reload 后 playtime 单调"断言。
6. **footstep 生命周期**（GA-05）：所有 `avatarFootsteps` 单测都注入 spy sink，不实例化 `WebAudioFootstepSink`，所以独立 ctx 问题不可见。
7. **objective 生产者/引用校验**（GA-09）：只有 core 的 `notify` 单测，没有"内容里所有 objective 可达"的验证。
8. **app.dispose**（GA-08）：avatar e2e 只检查 dispose 幂等 + 抛错；没有资源计数断言。

---

## 12. 已核对未发现问题的点（避免误报）

- `src/gameplay/conditions.ts` 的 `time` 窗口（含 over-night `from > to`、`from === to` 全天、跨午夜的 `minute >= from || minute < to`）、`quest` 的 stage/minStage/maxStage 守卫、condition/effect 校验与严格字段白名单，读下来自洽；`validateGameplayContent` 当前 content 无坏引用（脚本核对 interaction/talk/reach/collect target 0 dangling）。
- `QuestService.settleInto` 的链式 stage 推进有 `guard`；`GameplayRuntime.withTx` 在失败时恢复 state + dialogue cursor + interaction timers，事件在 commit 后才发；`shop.ts` 的 buy/sell 检查顺序与 `maxQty` 计算（perTrade/stock/buyLimit/balance/owned）合理，金额用 `Number.isSafeInteger` 校验；`wallet` 读负数归零。
- `timeWeather` 的 `normalizeClock` / `deserializeTimeWeatherState` / `advanceTimeWeather` 的边界（过期 forced、expired end、epsilon snap、`weatherStartAbsMin <= endAbs`）现有 257 测试覆盖且通过；我逐段读了 `integrateSurface` 和 `computeSunAngles` 未发现 NaN/不变量破坏。
- `npcPopulation.buildNpcVisiblePool` 的 hysteresis / 每 tier 预算 / 排序，`planNpcAvoidance` 的 candidate 过滤（"0 偏移候选"会被 `isClear` 正确过滤），`npcPopulationRuntime.update` 的 key（minute,q(centerS),q(lateral),config,enabled）与 hysteresis reset 逻辑；`npcWalker` 的到达/卡住 watchdog、步进轮询与事件计数——逐段检查无明显 off-by-one。
- `animationState.tickAnimation` 的 landing→land hold→locomotion、interact、turn 滞回、gait 相位/footstep 边界（0.5/1.0 + 1e-12 epsilon）与 `avatarVisual.updateFromPlayer` 的 W5 grounding tolerance：逐段走查已测 + 边界用例，未发现确定 bug（但 "landed cue"，"buffered jump" 等边角仅有少量覆盖）。
- 本轮没有新增 console/page error（Playwright repro 运行 `errors` 为空）。

---

## 13. 复现脚本索引（openworld/.tmp，临时文件）

| 文件 | 覆盖 |
|---|---|
| `.tmp/review-audio-repro.mjs` | GA-01（并发 playGuide / load 中 stopGuide / load 中 setAutoGuide(false)）；Node `--experimental-strip-types` |
| `.tmp/review-audiobus-race.mjs` | GA-02（deferred suspend 的 pause→resume 竞态）|
| `.tmp/review-pause-repro.mjs` | GA-03（Playwright：W 跑动→Esc→暂停 1.2s，观察 s/x/z、speed、avatarState）|
| `.tmp/review-settings-npc-repro.mjs` | GA-03 NPC walker tick + GA-04 初探（Playwright）|
| `.tmp/review-timecycle-debug2.mjs` | GA-04（timeCycleEnabled=false + simulate 2.5s）|
| `.tmp/review-footstep-ctx.mjs` | GA-05（Playwright：暂停后 footstep ctx 仍 running，AudioBus suspended）|
| `.tmp/review-timecycle-debug.mjs` | GA-04 初次探针（0.5s simulate 的分钟取整）|

> 备注：上述 repro 脚本只位于 `.tmp/` 临时目录，不在交付 scope 中，不是 gate/证据文件；没有改任何 `src/`、`world-src/`、`public/data/`、`tests/` 或 gate 文件。