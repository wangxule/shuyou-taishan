# C · AudioBus — Web Audio 总线核心

> task-41 · 阶段 C「音频与呈现」· 2026-12-19 · owner `c-audio-bus`
> 交付：`src/audio/audioBus.ts`（新）、`tests/unit/audioBus.test.mjs`（新）、本文件（新）。
> 状态：**实现 + stub 单测完成**；未接入 app（任务要求只新文件）；**未做真实浏览器试听**（见 §10）。未执行任何 git 操作。

## 1. 结论（TL;DR）

- 新增 engine-free 混音核心 `AudioBus`：`master` + `music` / `ambience` / `sfx` / `voice` / `ui` 六条总线，11 个 GainNode 的固定图（5 × volume gain → duck gain → master → destination）。
- 支持 per-bus 音量与整体静音、线性/分贝 ducking（attack → hold → release；重叠 duck 取最深）、AudioContext 级 pause/resume、可持久化的 volume settings（独立 storage key，不碰既有 `SettingsService`）。
- 没有任何工程依赖或 import：只用结构接口 `AudioContextLike` / `GainNodeLike` / `AudioParamLike` 对接 Web Audio；可注入 `context` / `createContext` / `storage` / `timer`。单测用内存 stub AudioContext 在 Node 中跑，不需要浏览器。
- 证据：`node --experimental-strip-types --test tests/unit/audioBus.test.mjs` → **19 tests / 19 pass / 0 fail**；`npx tsc --noEmit` → 0 error（Node v24.15.0，Windows）。
- 未改 `src/game/app.ts`、`src/core/settings.ts`、`package.json` 或任何既有文件；`audioBus.ts` 不 import 任何模块。

## 2. 任务要求 → 实现 → 证据

| 要求（task-41） | 实现 | 单测证据 |
|---|---|---|
| 六 bus：Master/Music/Ambience/SFX/Voice/UI | `BUS_IDS = ['master','music','ambience','sfx','voice','ui']`；`LEAF_BUS_IDS` 为五个 leaf；图见 §3 | `graph: six buses, 11 gain nodes ...` |
| gain | 每 leaf：`volume` gain（音量设置）→ `duck` gain（duck 包络）→ `master` gain；`master` 兼管 mute；`getEffectiveGain` / `snapshot.effectiveGains`；`setVolume(..., rampMs)` 平滑 | `volumes: setVolume/setVolumes/mute ...`、`volumes: rampMs ...`、`graph: ...` |
| ducking | `duck()` / `DuckHandle.release()` / `getDucks()` / `releaseAllDucks()`；默认 duck music+ambience；`factor` 或 `depthDb`；attack/hold/release；重叠取最深 | 7 个 `duck:` 开头测试（§6、§9） |
| pause / resume | `pause()` / `resume()` / `start()`：AudioContext.suspend()/resume()；`paused` 标志；init 前可暂停；幂等；失败回滚 | `pause/resume: ...`（2 个测试） |
| volume settings | `AudioVolumeSettings`（六音量 + muted）、`sanitize...`、`load...`、`save...`；storage key `shuyou-ts.audio.v1`；跨实例加载 | `volume settings: ...`、`volumes: constructor settings ...` |
| 不依赖浏览器真跑，stub AudioContext 测 | 结构接口 + 可注入 context/factory/timer/storage；测试自建 FakeAudioParam/FakeAudioContext/FakeTimer | 全 19 个测试均在 `node --test` 下运行，无浏览器、无第三方依赖 |

## 3. 信号图与增益口径

```text
music    -> [volume gain] -> [duck gain] ┐
ambience -> [volume gain] -> [duck gain] │
sfx      -> [volume gain] -> [duck gain] ├-> [master gain] -> AudioContext.destination
voice    -> [volume gain] -> [duck gain] │
ui       -> [volume gain] -> [duck gain] ┘
```

- 建图顺序（`init()` / 首次 `start()` 或构造时传入 `context`）固定：先 `master`，再按 `LEAF_BUS_IDS` 顺序为每个 leaf 建 `volume`、`duck`。因此一个 context 恰好产生 **11 个 GainNode**：`ctx.gains.length === 11`。
- 调用方把声源接到 `audio.getInput('sfx' | 'voice' | 'music' | ...)` 返回的 `volume` gain。`getInput('master')` 抛 `RangeError`（master 是最终级，不是声源入口）。
- 稳态有效增益（`getEffectiveGain(bus)` / `snapshot().effectiveGains`，忽略正在进行的 ramp）：

```text
effectiveGain('master') = muted ? 0 : volumes.master
effectiveGain(leaf)     = (muted ? 0 : volumes.master) × volumes[leaf] × duckFactor[leaf]
duckFactor[t]           = min(1, min{ duck.factor | duck 处于 active 且 targets 含 t })
```

  例：默认音量下 `duck()`（factor 0.35）时 `music = 0.8 × 0.6 × 0.35 = 0.168`，`ambience = 0.8 × 0.8 × 0.35 = 0.224`；`sfx`/`voice`/`ui` 不受影响。
- `mute` 只把 master gain 置 0，不改各 leaf 的音量设置；取消静音后原音量原样恢复（有测试）。

## 4. 公共 API 速查

文件：`src/audio/audioBus.ts`（无 import，无顶层副作用；构造 `AudioBus` 不会创建 AudioContext）。

### 4.1 生命周期

| API | 语义 |
|---|---|
| `new AudioBus(options?)` | 读取/净化 volume settings；若给 `options.context` 则**立即建图**（不自动 resume）；否则等到 `init()`/`start()`。 |
| `init(): AudioContextLike` | 幂等：用 `createContext` 创建 context 并建 11 节点图，把当前 volumes 落到节点；不发 resume。 |
| `start(): Promise<void>` | **用户手势里调用**：`init()`，若未 `pause()` 且 context 为 `suspended`/`interrupted` 则 `await ctx.resume()`。**不会覆盖 paused**。 |
| `pause(): Promise<void>` | 置 `paused=true`；若 context 正在 running 则 `await ctx.suspend()`；幂等；在 init 前调用也安全（只记标志）。 |
| `resume(): Promise<void>` | 清 `paused=false`；若 context 为 suspended/interrupted 则 `await ctx.resume()`；**不创建 context**（不提前解锁音频）；幂等。 |
| `dispose(): Promise<void>` | 终态清理：清所有 duck 定时器 → 断开 11 个节点 → `ctx.close()`（若可用）→ 幂等；之后 mutator 抛 `disposed`，读取（`getVolume` / `snapshot`）仍可用。 |
| 只读属性 | `initialized`、`paused`、`closed`、`contextState`；`getContext()`、`getNodes()`（诊断/测试用）。 |

### 4.2 音量 / 静音

| API | 语义 |
|---|---|
| `getVolume(bus)` / `getVolumes()` | 读当前（`getVolumes` 返回副本；`schemaVersion: 1` 随附）。 |
| `setVolume(bus, value, rampMs = 0)` | clamp 到 0..1；默认立即 `setValueAtTime`；`rampMs>0` 时从节点当前值 linearRamp 到目标（可中途再次调用，会以当前插值重新锚定）。持久化 + `onChange`。 |
| `setVolumes(patch, rampMs = 0)` | 批量；`patch` 可含任意 bus + `muted`；只发一次通知/一次持久化。 |
| `setMuted(muted, rampMs = 0)` / `toggleMuted(rampMs = 0)` / `isMuted()` | master 级静音（`master gain = muted ? 0 : volumes.master`）。 |
| `resetVolumes(rampMs = 0)` | 回到 `DEFAULT_AUDIO_VOLUME_SETTINGS`（含 `muted:false`），应用到节点并持久化。 |
| `reloadVolumes(rampMs = 0)` / `persistVolumes()` | 从 storage 重读并应用；强制写回当前设置（`autoPersist:false` 时不写）。 |

`setVolume`/`setVolumes` 对非有限数字抛 `RangeError`（`/finite/`），未知 bus 抛 `RangeError`（`/unknown bus/`），`rampMs` 非有限抛 `RangeError`（`/milliseconds/`）。越界音量**clamp**（不是报错）。

### 4.3 Ducking

```ts
duck(options?: DuckOptions): DuckHandle
getDucks(): DuckState[]              // active 在前，releasing 在后
releaseAllDucks(immediate = false): void
```

`DuckOptions` / 默认值：

| 字段 | 默认 | 说明 |
|---|---|---|
| `targets` | `['music','ambience']` | 仅 leaf bus；`master` 禁止（抛 `RangeError`）；去重；空数组抛错。 |
| `factor` | `0.35` | 线性增益乘数，clamp 到 0..1。0 = 静音，1 = 不衰减。 |
| `depthDb` | — | 与 factor 二选一；**若给出则优先**。`factor = 10^(depthDb/20)` 再 clamp 到 0..1（>0 dB 被压到 1，不做提升）。 |
| `attackMs` | `80` | duck 开始：从当前节点值 linearRamp 到目标 factor 的时长。 |
| `releaseMs` | `400` | 释放：ramp 回“仍 active 的下一深 factor 或 1”的时长。 |
| `holdMs` | `null` | null/undefined = 手动 `handle.release()`；数字 = 经过 holdMs 后自动开始 release。 |
| `id` | 自动 `duck-N` | 显式 id 在 live duck（active 或 releasing）中必须唯一，否则抛错。 |
| `owner` | `null` | 仅诊断/归属（`getDucks()`、handle 上可见），不参与释放调度。 |

`DuckHandle`：`{ id, owner, targets, factor, depthDb, release(immediate?) }`。`release()` 幂等；`release(true)` 跳过释放 ramp 直接跳回；在 releasing 阶段再次 `release(true)` 会立即结束 releasing。

**重叠语义**：同一 target 的 `duckFactor = min(所有 active duck 的 factor)`；releasing 的 duck 不再参与计算（它只是在 ramp 回退中）。新 duck 加入/离开时，只对**有效 factor 发生变化**的 target 排 automation，新 ramp 总是从节点当前值出发（`param.value` → cancel → setValueAtTime(current) → linearRamp）。所以“深→浅→深”的叠放/先后都稳定；互不相交的 target 集互不影响（均有测试）。

**自动释放与手动释放**：`holdMs` 的定时器通过可注入的 `AudioBusTimer` 调度（默认 `globalThis.setTimeout`）；`handle.release()` 会清掉 hold 定时器。release ramp 结束后记录从 `getDucks()` 消失（`releaseMs:0` 时立即消失）。

**常用配方**：

```ts
// 语音/对话：压 music + ambience ≈ 9 dB，播完手动释放
const d = audio.duck({ owner: 'voice:greeter-01', depthDb: -9, attackMs: 60, releaseMs: 350 })
try { await playLine() } finally { d.release() }

// 或按行时长声明式：2500 ms 后自动开始释放
audio.duck({ depthDb: -9, holdMs: 2500 })

// UI 提示：只浅压 music 180ms
audio.duck({ targets: ['music'], factor: 0.7, holdMs: 180 })
```

数值换算：`factor 0.35 ≈ -9.12 dB`；`depthDb -12 → 0.25119`；`factor 0 → depthDb -Infinity`。

### 4.4 其它导出

- `dbToGain(db)` / `gainToDb(gain)` / `clamp(v, lo, hi)`
- `sanitizeAudioVolumeSettings(unknown)`、`loadAudioVolumeSettings(storage)`、`saveAudioVolumeSettings(storage, settings)`
- `createBrowserAudioContext()`（`globalThis.AudioContext ?? webkitAudioContext`，没有则抛明确错误；单测不走此路径）
- 常量：`AUDIO_VOLUME_STORAGE_KEY` = `shuyou-ts.audio.v1`、`AUDIO_VOLUME_SCHEMA_VERSION` = 1、`DEFAULT_AUDIO_VOLUME_SETTINGS`、`DEFAULT_DUCK_TARGETS`、`DEFAULT_DUCK_FACTOR`、`DEFAULT_DUCK_ATTACK_MS`、`DEFAULT_DUCK_RELEASE_MS`。

### 4.5 `AudioBusOptions`

| 字段 | 说明 |
|---|---|
| `context` | 已有 AudioContext 或 stub；构造时立即建图（单测/嵌入用）。 |
| `createContext` | 懒创建工厂；默认 `createBrowserAudioContext`。 |
| `storage` | `AudioStorage`（`getItem`/`setItem`）；`undefined` = 试 `globalThis.localStorage`（失败则 null）；`null` = 不持久化。 |
| `settings` | 构造期音量覆盖（合并在已存设置上；**在发生改动前不会写回**）。 |
| `autoPersist` | 默认 `storage !== null`；false 时音量改动不写 storage。 |
| `timer` | 仅用于 duck `holdMs` 自动释放的可注入定时器。 |
| `duckDefaults` | 每次 `duck()` 的默认值（可为 `targets`/`factor`/`attackMs`…；per-call 覆盖）。 |

## 5. Volume settings（音量设置）

- 形状：`AudioVolumeSettings = { schemaVersion: 1, master, music, ambience, sfx, voice, ui, muted }`，音量均 0..1。
- 默认值（`DEFAULT_AUDIO_VOLUME_SETTINGS`，初始混音假设，可由音频/策划后续调）：`master 0.8`、`music 0.6`、`ambience 0.8`、`sfx 0.9`、`voice 1.0`、`ui 0.8`、`muted false`；master 预留 20% headroom。
- storage key：`shuyou-ts.audio.v1`；持久化内容示例：

```json
{"schemaVersion":1,"master":0.8,"music":0.6,"ambience":0.8,"sfx":0.9,"voice":1,"ui":0.8,"muted":false}
```

- `sanitizeAudioVolumeSettings`：有限数字 → clamp 0..1；缺失/NaN/错类型 → 对应默认值；`muted` 仅字面 `true` 才算；未知 schema 容忍读（字段逐个净化）；输入非对象 → 默认。
- `loadAudioVolumeSettings(storage)`：storage 为 null / 无 key / JSON 损坏 / `getItem` 抛错 → 默认；`saveAudioVolumeSettings` 吞掉 quota 等写入异常（best effort）。
- **没有修改既有 `src/core/settings.ts`**（任务只允许新文件）。音频设置自成命名空间；`SettingsService` 的 `GameSettings` 里目前没有音频字段。后续若要把音频设置收进统一设置面板，可选项：(a) 继续让 AudioBus 自己持有该 key（推荐，零迁移）；(b) 在 `GameSettings` 加可选 `audio` 字段并迁移。本文件不预设其中一种。
- `setVolume` 等方法自动 `_persist()`；`reloadVolumes()` 可重读 storage（例如另一标签页/设置界面改过后）。

## 6. Ducking 状态机

```text
duck(opts) ──► [active] ──release()/holdMs 到期──► [releasing] ──releaseMs 结束──► 移除
                  │                                    │
                  └──────── release(true) ────────────┴──► 立即移除（无 ramp）
```

- 进入 active 时：目标 factor 由 `min(active)` 重算；若变化 → 从当前值 ramp 到新 factor（attackMs）。
- 进入 releasing 时：先从 active 集合移除 → 重算 `min(active)`；若变化 → 从当前值 ramp 到新 factor（releaseMs）；records 保留在 `_releasingDucks` 直到 releaseMs 定时器到期，`getDucks()` 期间可见 `phase:'releasing'`，但不参与 effective factor。
- 释放幂等；在 releasing 期间再次 `release()` 无效果（除非 `release(true)`）。
- `releaseAllDucks()`：逐个 release；`releaseAllDucks(true)` 同时 snap 掉正在 releasing 的 duck。
- **hold 定时器是墙钟时间**，不是 AudioContext 时间：`pause()` 只冻结 AudioContext 的时钟与 automation，不会暂停 hold 倒计时。效果：暂停期间 hold 到期 → 释放会按冻结的 currentTime 排 release ramp；`resume()` 后 ramp 正常走完。若未来要求“暂停期间不消耗 hold 时长”，可在 app 层暂停时 `releaseAllDucks()`，或后续给 AudioBus 加 pause-aware timer（未做，明确记录）。
- 非法输入统一显式抛错（见 §4.3）；`duck()` 在 `init()` 前或 `dispose()` 后调用抛 `Error`（消息含 `not initialized` / `disposed`）。

## 7. Pause / resume 语义

| 场景 | 行为 |
|---|---|
| context 由 `new AudioContext()` 初始为 suspended（autoplay 政策） | 构造/`init()` 不 resume；在用户手势里 `await audio.start()` 才 resume。 |
| `await pause()`，context running | `paused=true` 并 `await ctx.suspend()`；automation 与 `currentTime` 一起冻结。 |
| `await pause()` 时 context 不是 running | 只置 `paused=true`，不调用 suspend。 |
| `await resume()`，context suspended/interrupted | 清 `paused`，`await ctx.resume()`。 |
| `resume()`，context 已 running | 不重复调用 `ctx.resume()`（只发一次 `onChange`）；幂等。 |
| `pause()` 在 init 前 | 只记 `paused=true`；随后 `start()` 会建 context 但**不会** resume；`resume()` 才继续。 |
| `resume()` 在 init 前 | 清 `paused`；**不创建 context**。 |
| `ctx.suspend()` / `ctx.resume()` reject | 回滚 `paused` 标志并把错误抛给调用方（有测试）。 |
| 两次 `pause()` / 两次 `resume()` | 幂等，不重复调 context。 |

- 本模块**不**注册 `visibilitychange` / `blur` 监听（保持 engine-free、无 DOM 全局监听）；应由后续 app 接入方在 GameRoot 的 pause/resume/失焦状态变化处调用 `audio.pause()` / `audio.resume()`。
- `AudioContext.state === 'interrupted'`（Safari）也按可 resume 处理。
- 暂停时 node 增益、duck 状态与 volume 状态保持不变，不做 extra fade——由 `suspend()` 整体停声。

## 8. Engine-free seam 与 stub 测试

- `audioBus.ts` **0 个 import**；不引用 Babylon、DOM 事件、`window`/`document` 监听、`performance.now`、`Date.now`。只使用 `globalThis.AudioContext`（仅 `createBrowserAudioContext`，按需）、`globalThis.localStorage`（安全 try/catch，默认 storage）、`globalThis.setTimeout`（默认 timer）。
- 结构接口（真实 Web Audio 对象结构上满足，无需 adapter）：`AudioParamLike`（`value`、`setValueAtTime`、`linearRampToValueAtTime`、`cancelScheduledValues`）、`AudioNodeLike`（`connect`、可选 `disconnect`）、`GainNodeLike`（`gain`）、`AudioContextLike`（`currentTime`、`state`、`destination`、`createGain()`、可选 `suspend/resume/close`）。已用一个临时 TS 文件验证 `AudioContext` 可直接传给 `new AudioBus({ context })`（`tsc --noEmit` 通过后删除临时文件）。
- 可注入点：`context` / `createContext`（AudioContext 来源）、`timer`（hold 自动释放）、`storage`（音量持久化）、`settings` / `duckDefaults`。
- 测试 stub（`tests/unit/audioBus.test.mjs` 顶部，约 180 行）：
  - `FakeAudioParam`：记录 `setValueAtTime` / `linearRampToValueAtTime` / `cancelScheduledValues` 的事件时间线；`value` getter 用 `valueAt(ctx.currentTime)` 计算当前插值（支持 ramp 中重锚）。
  - `FakeAudioContext`：`state` 状态机、`calls` 记录（resume/suspend/close）、`gains` 数组（可断言恰好 11 个）、`createGain`、可选 `failNext` 注入拒绝、`advance(seconds)` 推进 currentTime。
  - `FakeTimer`：到期的 deadline 之前先把 fake context 的时钟推进到该 deadline，再执行回调，保证 hold/release 边界时间精确。
  - 断言工具 `approx`（1e-9）；`memoryStorage`（Map 实现）。
- **注意**：stub 只验证控制逻辑与自动化参数的时间线，不验证真实浏览器渲染/输出；真实 `AudioContext` 的 autoplay 解锁、切标签页行为、设备采样时钟等仍需后续浏览器 e2e 验证（见 §10）。

## 9. 验证证据

执行环境：Windows，Node **v24.15.0**，`D:\project\opensource\shuyou-taishan\openworld`。

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
node --experimental-strip-types --test tests/unit/audioBus.test.mjs
# -> tests 19 | pass 19 | fail 0 | cancelled 0 | skipped 0 | todo 0 | duration_ms ~133
npx tsc --noEmit
# -> 无输出（exit 0）
```

| # | 测试（`tests/unit/audioBus.test.mjs`） | 证明 |
|---|---|---|
| 1 | `volume settings: defaults, sanitization and storage round-trip` | 默认值；clamp/NaN/错类型回退；JSON 损坏/部分字段/恶意 storage 回退；save→load 往返 |
| 2 | `dB helpers` | dB↔gain 换算；六个 bus id、duck 默认常量 |
| 3 | `graph: six buses, 11 gain nodes, leaf volume -> duck -> master -> destination` | 精确 11 节点图；`getInput` 返回 volume gain；默认音量落到节点；snapshot；master 不能当 input |
| 4 | `lazy init: volume changes work before a context exists and apply on init()` | 无 context 时可设音量/mute；`init()` 一次建图并把状态落节点；`start()` resume；重复 init 不重建 |
| 5 | `init() surfaces a clear error when no Web Audio implementation or factory exists` | 无 Web Audio 时错误可读；factory 抛错后仍为未初始化 |
| 6 | `volumes: setVolume/setVolumes/mute update nodes, effective gain and persistence` | 音量→节点→effectiveGain；clamp；非法参数抛错；mute/unmute；持久化与跨实例加载；reset/reload |
| 7 | `volumes: rampMs ramps the volume gain from its current value` | 音量 ramp 的起点/中点/终点；ramp 中再次 set 会以当前插值重新锚定 |
| 8 | `volumes: constructor settings override persisted values; autoPersist:false never writes` | `settings` 优先于已存值且不立即写；`autoPersist:false` 不写；改动后写整份 |
| 9 | `duck: default targets music+ambience, linear attack ramp, manual release ramp` | 默认 targets/factor；attack 插值；只影响目标 bus；release 后 state 立即恢复，ramp 走完移除；release 幂等 |
| 10 | `duck: depthDb is converted to a linear factor and clamped to attenuation` | dB→factor；>0 dB 不增益；`depthDb` 优先于 `factor` |
| 11 | `duck: overlapping ducks use the deepest factor and release restores the next deepest` | min 叠加；释放恢复次深/1；浅 duck 不改变深值；disjoint targets 独立 |
| 12 | `duck: holdMs auto-releases via the injected timer; manual release cancels the hold timer` | hold 到期→releasing→release ramp 结束；定时器清理；手动 release 取消 hold |
| 13 | `duck: input validation and duplicate ids are explicit` | master/未知 target/空 targets/NaN/Infinity/重复 id 的显式报错；targets 去重；负 ms clamp；init 前抛错 |
| 14 | `duck: duckDefaults merge under per-call options and owner is reported` | 构造期 duckDefaults 生效；per-call 覆盖；owner 进入 getDucks |
| 15 | `duck: releaseAllDucks releases every duck and clears hold timers` | 批量释放（含 snap）；定时器清零；节点回 1 |
| 16 | `pause/resume: suspend and resume the context, idempotent, and safe before init` | start→running；suspend/resume 调用序列与幂等；init 前 pause 后 start 不 resume |
| 17 | `pause/resume: a rejecting context call rolls the paused flag back` | suspend/resume reject 时 `paused` 回滚并可重试 |
| 18 | `onChange notifies on mixer changes, isolates listener errors and unsubscribes` | 音量/duck 变更通知；抛错 listener 不影响；退订生效 |
| 19 | `dispose: clears duck timers, disconnects the graph, closes the context, is idempotent` | 清理定时器/断开全部 11 节点/close；幂等；之后 mutator 抛 disposed，读仍可用 |

静态计数：19 个 `test(`，226 处 `assert.*`。测试文件无外部依赖，仅 `node:test` / `node:assert/strict` 与 `../../src/audio/audioBus.ts`。

文件指纹（写本 doc 前）：

| 文件 | 行数 | 字节 | sha256 |
|---|---:|---:|---|
| `src/audio/audioBus.ts` | 955 | 34758 | `99A085E4C20608FF25C5F72F7C24B4EC2B8EC6FEF269D545554BEE186E6FEB32` |
| `tests/unit/audioBus.test.mjs` | 806 | 30068 | `F8CFD07493F945005BC4E7C53C7C5C46932E074335B24E07414C3800FAD1A134` |

**没有改 `package.json`**（任务 write scope 只含三个新文件）：`npm run test:unit` 当前仍只跑旧三份测试。lead 若要纳入默认门禁，把 `tests/unit/audioBus.test.mjs` 追加到 `package.json` 的 `test:unit` 脚本即可；单跑命令见上。

## 10. 边界 / 未做 / 风险

- **未做真实浏览器试听/e2e**：本任务是 stub 单测；真实 `AudioContext` 的 autoplay 解锁（必须用户手势）、切标签 suspend、Safari interrupted、不同采样设备的行为未实测。后续接入 app 后应做一次浏览器 smoke（start→音量→duck→pause→resume→dispose）。
- **未接 app**：`src/game/app.ts` / `GameRoot` / 设置 UI / HUD 均未改动；`AudioBus` 目前是可直接接的独立模块（接入草图见 §11）。
- 不含：资源加载/解码、流式音频、空间化（PannerNode/HRTF）、遮挡、混响、压缩/限幅、环境声调度、播放列表/交叉淡化、字幕、总线分析器/电平表。这些属后续 C 任务；本文件只负责混音状态与总线。
- 未在 master 后接 compressor/limiter（图固定 11 节点）；后续若加，`getNodes().master.connections[0]` 断言与“11 节点”文档需同步更新。
- `getEffectiveGain` / `snapshot().effectiveGains` 是**稳态目标**（volume × active duck factor），不是 ramp 中间值；要看当前节点实时值请读 `getNodes().buses[leaf].duck.gain.value`（stub 的 `value` 按 currentTime 求值）。
- 默认音量（§5）是“平衡起点”，不是听感验收结论；音频导演可在 `DEFAULT_AUDIO_VOLUME_SETTINGS` 或运行期设置里调整。
- 一个 `AudioBus` 对应一个 AudioContext；`dispose()` 后终态不可复用（新建实例）。
- duck `holdMs` 为墙钟定时（§6）；`pause()` 不暂停它。
- `onChange` 监听器异常被吞掉（不会破坏音频状态）；未做事件队列/去抖。

## 11. 后续接入草图（尚未实施）

```ts
// 1) 构造：可在模块级/系统装配时做（只读设置，不建 AudioContext）
const audio = new AudioBus()

// 2) 用户手势（现有的“开始行走”点击）内：
await audio.start()

// 3) GameRoot 的 pause / resume / 失焦 / visibilitychange：
await audio.pause()
await audio.resume()

// 4) 设置面板：
audio.getVolumes()                 // 初始化滑块
audio.setVolume('music', 0.5)      // 滑块 input
audio.toggleMuted()                // 静音按钮

// 5) 新声源接入某个 leaf bus（例如脚步 -> sfx）：
const src = ctx.createBufferSource()
src.connect(audio.getInput('sfx'))

// 6) 语音/对话压音乐（见 §4.3）：
const duck = audio.duck({ owner: 'voice:' + lineId, depthDb: -9, holdMs: 2500 })
// …… 播完：duck.release()
```

## 12. task-41 验收清单

- [x] 六 bus：Master / Music / Ambience / SFX / Voice / UI（`BUS_IDS` + 图）
- [x] gain：per-bus volume gain、duck gain、master gain、mute、ramp、`getEffectiveGain`
- [x] ducking：默认 duck music+ambience；factor / dB；attack/hold/release；重叠取最深；handle + 自动释放；诊断
- [x] pause / resume：AudioContext suspend/resume + 标志；init 前安全；幂等；失败回滚
- [x] volume settings：默认值、sanitize、本地持久化（`shuyou-ts.audio.v1`）、跨实例加载、autoPersist
- [x] engine-free：0 import；结构接口；可注入 context/factory/timer/storage；Node stub 测试
- [x] `tests/unit/audioBus.test.mjs`：19/19 通过；`npx tsc --noEmit` 0 error
- [x] `docs/plans/C-audio-bus.md`（本文件）
- [x] 只新增上述三个文件；未改 app、未 git
- [ ] 真实浏览器试听 / app 接入（非本任务，留给 lead 排期）
