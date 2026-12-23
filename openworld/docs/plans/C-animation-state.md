# C · 角色动画状态机核心 — animationState

> task-74 · 阶段 C「角色 · 动画状态机（Idle/Walk/Jog/Run/Sprint、上下坡/上下阶、跳/落/落地、转向、互动）、速度匹配与迟滞、脚步事件」· 2026-12-20 · owner `c-animation-sm`
>
> 交付（仅新增，未改任何既有文件）：
> - `src/game/animationState.ts`（新，1348 行 / 49,397 B）
> - `tests/unit/animationState.test.mjs`（新，1760 行 / 72,813 B）
> - `docs/plans/C-animation-state.md`（新，本文件）
>
> 状态：**核心实现 + 87 条单测 + typecheck 完成**；未接 app / Babylon / 音频（任务只新文件）；未执行任何 git 写操作（无 add/commit/checkout）。
>
> 证据：`node --experimental-strip-types --test tests/unit/animationState.test.mjs` → **87 tests / 87 pass / 0 fail**（~173 ms；Node v24.15.0）；
> `npx tsc --noEmit` → **exit 0**（TypeScript 7.1.2）；既有 `npm run test:unit` → **554 / 554 pass**（未包含本新测试，见 §12）。

## 1. 结论（TL;DR）

- 新增 **纯 TS、零 import、零依赖、零 DOM/Babylon、无 wall-clock、无随机** 的角色动画状态机核心：`src/game/animationState.ts`。
  - **10 个主状态**：`idle` / `walk` / `jog` / `run` / `sprint`（locomotion）+ `jump` / `fall`（airborne）+ `land` / `turn` / `interact`（特殊状态）。
  - **地形第二轴**：`flat` / `uphill` / `downhill` / `stairsUp` / `stairsDown`；`animationStateKey()` 把地形折进移动态，得到 `walk_uphill`、`run_stairsUp` 等 **16 个移动语义键**（+ 5 个纯 locomotion + 5 个特殊 = 26 个 `ANIMATION_STATE_KEYS`）。
  - **速度迟滞**：4 组 enter/exit 阈值（0.25/0.12、2.6/2.2、4.2/3.6、5.5/5.2 m/s）+ 默认 0.06 s 的 `locomotionDwellSeconds` 候选驻留；单 tick 噪声不会翻档；每次只跨一档。
  - **速度匹配**：`timeScale = clamp((speed / naturalSpeed) × slopeFactor, 0.55, 1.8)`，`naturalSpeed` 来自已许可的 taishan-xingzhe v2.2 avatar manifest 的实测值（Walk 1.495、WalkSlow 1.012、RunJog 2.88、Run 5.839）；另有坡道呼吸系数、前倾 `leanRadians`、侧倾 `bankRadians`、`strideLength` / `cadence` / `cycleDuration` / `stepsPerSecond`。
  - **脚步事件**：步态相位与 clip 周期同步推进（`cadence = timeScale / clipDuration`），跨过 0.5 / 1.0 的边界即出 `footstep` 事件（奇边界右脚、偶边界左脚；脚落地与 clip 对齐）；支持一 tick 跨多个边界、事件时间在 tick 内插值；30/60/120 Hz 同输入同计数（6 s → 10 步）。
  - **跳跃/下落/落地**：`grounded` 为空中权威；`jump` 只用于区分起跳/走落；`verticalSpeed ≤ 0` 时 `jump → fall`；落地（`landed` 或隐式回到地面）进 `land`，`landHardness = clamp(landingSpeed/8, 0, 1)`，保持 0.12–0.30 s 后按速度重新分档；落地事件带 speed/hardness/duration/airTime/terrain。
  - **转向**：原地转向，`|turnRate| ≥ 0.7 rad/s 且 speed ≤ 0.55`（驻留后进入）；保持 0.35 rad/s / 0.8 m/s 迟滞；`TurnLeft` / `TurnRight` 用 90° 片段时长做 `timeScale` 匹配；`turnAngle` 积分；硬反向翻转重置角度。
  - **互动**：`talk 1.8 s / wave 1.2 s / use 0.9 s` 定时状态；速度 > 0.8 m/s 或离地取消；`interact` 请求是**边沿 + 闩锁**（同值按住不会重复触发）；落地中/空中/奔跑中请求被忽略。
  - **事件**：`stateChange`（带 from/to/reason/speed）、`footstep`、`landing`、`jump`、`interactStart` / `interactEnd`（cancelled）。
  - **状态 → 参数**：每次 tick 返回 `{ state, frame, events }`；`AnimationFrame` 含 clip、loop、crossFadeSeconds、timeScale、speedRatio、stride/cadence、footstepPhase、lean/bank、turn*、interact*、land* 等可直接喂给动画/音频层的参数；另有静态 `ANIMATION_STATE_DEFAULTS` 表（loop / crossFade / speedMatched / footsteps / airborne / priority）。
- **87 条单测全过**；既有 `npm run test:unit` 554/554 全过；`npx tsc --noEmit` exit 0。
- 明确未做：未接 app / 渲染 / AnimationGroup / 音频；未改 package.json（所以 `npm run test:unit` 不含本文件）；无脚部 IK、无第三人称摄像机、无存档；不用 git（见 §13/§14）。

## 2. 任务要求 → 实现 → 证据

| 要求（task-74） | 实现（`src/game/animationState.ts`） | 单测证据（`animationState.test.mjs`，87 条） |
|---|---|---|
| Idle / Walk / Jog / Run / Sprint | `LOCOMOTION_STATES`、`DEFAULT_LOCOMOTION_THRESHOLDS`、`classifyLocomotion()`；B5 档位桥 `B5_SPEED_TIERS` / `B5_TIER_ANIMATION_STATE` | `locomotion:*` 13 条；B5 tier target speeds；0 → 6 m/s ramp |
| 上下坡 / 上下阶 | `TERRAIN_KINDS`、`nextTerrain()`（4°/2° 迟滞）、`stairs` 信号优先；`animationStateKey()` 合成 16 个移动语义键 | `terrain:*` 6 条（阈值、翻转、stairs 覆盖、16 键全覆盖、`stateKey`、脚步 terrain） |
| jump / fall / land | 空中分支（`jumpCue / verticalSpeed > 0.5` → jump，否则 fall；`vy ≤ 0` → fall）；隐式/显式落地；`land` 保持时长随落地速度缩放 | `air:*` 6 条 + `land:*` 5 条（全链、走落、阈值、软硬、隐式落地、重复 cue、恢复分档、缓冲跳） |
| turn | `turn` 状态 + `turnDirection`（left/right）+ `turnAngle`；迟滞进出；`TurnLeft/TurnRight` 片段；朝向翻转重置 | `turn:*` 9 条（进入/方向/迟滞/慢走转身/速度退出/高速不转身/角度/无脚步） |
| interact（交谈/招手/使用物品） | `INTERACTION_KINDS = talk/wave/use`；定时 + 速度/离地取消 + 边沿闩锁 | `interact:*` 9 条（三时长、进度、取消、忽略、闩锁、自定义绑定） |
| 速度匹配 | `timeScale` 公式 + 片段分辨率（WalkSlow 分流）；`strideLength` / `cadence` / `cycleDuration` / `stepsPerSecond` / `speedRatio` | `speed match:*` 8 条（5 档逐条、clamp、slope、lean/bank、全程 matchedSpeed 一致性） |
| 迟滞 | 4 组 enter/exit 阈值 + 0.06 s dwell；每次只跨一档；单 tick 尖峰被吞；候选回退清空 pending | `locomotion:*` 中的迟滞带、dwell、尖峰、单档爬升/下降 |
| 脚步事件 | clip 周期同步的 gait phase；`footstep` 事件（foot/state/terrain/speed/intensity/stepIndex/phase/time）；tick 内插值；大步长多边界；30/60/120 Hz 一致 | `footsteps:*` 6 条 |
| 落地事件 | `landing` 事件（speed/hardness/duration/airTime/terrain）；`jump` / `stateChange` 事件 | `air: full ... chain`、`land: ...` |
| 状态 → 参数 | `AnimationFrame`（29 个字段）；`ANIMATION_STATE_DEFAULTS`；默认 `clipBindings` | 各状态断言 clip / loop / timeScale / crossFade / lean / bank / progress 等 |
| 纯 TS 核心（无引擎/无随机/确定性） | 零 import；输入/旧状态/tuning 不修改；状态全为原始值，可 JSON 往返 | `tick: does not mutate ...`、`state is JSON-safe ...`、`deterministic ...`、`source: ...` 4 条 |
| tests + doc | 本文件 + 87 条 `node:test` | §12 |
| 只新文件 / 不 git | 只新增上述 3 个文件；未改 app.ts / package.json / 既有测试；未执行 git | §12 文件清单 |

## 3. 范围与接入边界

**本任务只交付纯逻辑核心**（无外部资源项），不改 app/Babylon/音频，也不改 package.json：

- **不改 app.ts** → 不改变 c-slice-e2e 的 app.ts hash；不接真实 AnimationGroup / AnimationController / AudioBus（后续接线任务另做）。
- **不改 package.json** → 既有 `npm run test:unit` 的列表/总数仍是 **554**，**不包含**本任务的 87 条；新测试单独运行：
  `node --experimental-strip-types --test tests/unit/animationState.test.mjs`。
  （是否把这个文件追加到 test:unit 由 lead / c-gate 在汇总时决定；本任务“只新文件”写作用域内不允许改 package.json。）
- **不改既有测试 / 世界数据 / 资产**。默认 clip 元数据只是**只读常量拷贝**，测试把 `../public/v3/avatar/avatar-manifest.json` 与 `src/game/playerController.ts` 的 `SPEED_TIERS` 当 drift guard 读取；源文件未改。
- 不修改存档 schema：动画状态是**瞬时表现层状态**（`AnimationMachineState` JSON-safe，但没有 serialize/deserialize/versioned save；重新进入游戏直接从 idle 起）。
- 不承诺「角色/动画已接入 C 门」：本文件是**核心模块 + 单测**，不构成 C 门退出项的角色动画完成声明。

## 4. 数据模型

### 4.1 AnimationInput（每 tick 一个移动采样）

```ts
interface AnimationInput {
  dt: number                    // 必填；有限且 >= 0，否则 RangeError
  speed?: number                // 水平地面速度（实测位移速度，m/s，>= 0）
  verticalSpeed?: number        // 竖直速度，向上为正（PlayerSnapshot.vy）
  grounded?: boolean            // 物理落地；默认 true；空中/落地转移的权威
  slopeRadians?: number         // 有符号坡度（弧度），正 = 行进方向上坡
  stairs?: 'none'|'up'|'down'   // 地面采样给出的台阶信号（覆盖 slope 分类）
  turnRate?: number             // 有符号 yaw 角速度 rad/s；正 = 左转（同 AvatarController 约定）
  jump?: boolean                // 起跳提示：仅在已离地的首个 tick 区分 jump vs fall；grounded 时忽略
  landed?: boolean              // PlayerController snapshot.landed（边沿）
  landingSpeed?: number         // 落地向下速度 m/s（PlayerController snapshot.landingSpeed）
  airTime?: number              // 落地时滞空秒（LandingEvent.airTime）；缺省用机内累计
  interact?: 'talk'|'wave'|'use'|null   // 互动请求边沿 + 闩锁（同值按住不重复触发）
}
```

所有可选字段缺省：速度 0、平地、无楼梯、无转身、在地面、无事件。dt 不合法会抛 RangeError；其它字段的 NaN/负值会被清洗（speed→0、turnRate→clamp ±20、slope→clamp ±1.5 rad）。

### 4.2 AnimationMachineState（纯 JSON 状态）

```ts
interface AnimationMachineState {
  version: 1
  time: number                 // 机器时钟（秒）
  state: AnimationStateId     // 10 个主状态之一
  previousState: AnimationStateId | null
  stateTime: number           // 进入当前状态后的经过时间；转移 tick 为 0
  terrain: TerrainKind
  pendingState: AnimationStateId | null   // 驻留候选（locomotion 或 turn）
  pendingTime: number
  turnDirection: 'left'|'right'|null
  turnAngle: number           // 本次 turn 状态内积分 yaw（rad，带符号）
  interactKind: InteractionKind | null
  interactElapsed: number
  interactDuration: number
  lastInteractRequest: InteractionKind | null   // 互动边沿闩锁
  landElapsed: number
  landDuration: number
  landHardness: number
  airTime: number             // 当前滞空累计（着地清零）
  gaitPhase: number           // [0,1)：0 = 左脚落地，0.5 = 右脚落地
  lastFoot: 'left'|'right'|null
  stepCount: number
  transitionCount: number
  landingCount: number
  jumpCount: number
}
```

createAnimationState() 返回 idle/t=0 的清空状态；cloneAnimationState() 浅拷贝（全部字段是原始值）；每次 tick 都返回**新对象**，不改入参。

### 4.3 AnimationFrame（状态 → 参数）

```ts
interface AnimationFrame {
  time: number
  state: AnimationStateId
  stateKey: AnimationStateKey      // 'walk_uphill' / 'run_stairsUp' / 'turn' ...
  terrain: TerrainKind
  previousState: AnimationStateId | null
  stateTime: number
  clip: string                     // clipBindings 解析出的 clip 名
  loop: boolean                    // ANIMATION_STATE_DEFAULTS[state].loop
  crossFadeSeconds: number         // 进入该状态的建议 crossfade
  timeScale: number                // 回放速率（速度/转身率匹配 + 坡度系数 + clamp）
  speed: number
  speedMatched: boolean
  speedRatio: number               // speed / naturalSpeed（clamp 前）；非移动态 0
  strideLength: number             // naturalSpeed × clipDuration（一个两步周期走多远）
  cycleDuration: number            // 1 / cadence
  cadence: number                  // timeScale / clipDuration（周期/秒）
  stepsPerSecond: number           // 2 × cadence
  footstepPhase: number            // [0,1)
  leanRadians: number
  bankRadians: number
  turnDirection: TurnDirection | null
  turnRate: number
  turnAngle: number
  interactKind: InteractionKind | null
  interactProgress: number
  landHardness: number
  landProgress: number
  airborne: boolean
  airTime: number
}
```

### 4.4 事件（每 tick 返回的 events）

| type | 触发 | 负载 |
|---|---|---|
| `stateChange` | 任何主状态转移 | `time, from, to, reason, speed` |
| `footstep` | 步态相位跨过 0.5 / 1.0 边界 | `time（tick 内插值）, foot, state, terrain, speed, intensity, stepIndex, phase` |
| `landing` | 显式 `landed` 或隐式回到地面 | `time, speed, hardness, duration, airTime, terrain` |
| `jump` | 进入 `jump` | `time, verticalSpeed, from` |
| `interactStart` | 接受互动请求 | `time, kind` |
| `interactEnd` | 完成（`cancelled:false`）/ 速度取消 / 离地取消（`cancelled:true`） | `time, kind, cancelled` |

`stateChange.reason` 枚举：`speed` / `turnStart` / `turnEnd` / `jump` / `fall` / `landing` / `landRecover` / `interactStart` / `interactEnd` / `interactCancel`。

### 4.5 静态表

- `ANIMATION_STATE_LABELS` / `TERRAIN_LABELS` / `INTERACTION_LABELS`：中文 HUD 标签（待机/步行/慢跑/奔跑/冲刺；上坡/下坡/上台阶/下台阶；交谈/招手/使用物品）。
- `ANIMATION_STATE_DEFAULTS`：每状态 `{ loop, crossFadeSeconds, speedMatched, footsteps, airborne, priority }`。默认绑定下 `frame.loop` 与 clip metadata 的 loop 一致（fall/land 复用 Jump → false；interact 占位 Idle → true）。
- `AVATAR_CLIP_METADATA`：8 个 clip 的 `{ durationSec, naturalSpeed, loop }`，逐值对齐 v2.2 manifest。
- `DEFAULT_CLIP_BINDINGS` / `DEFAULT_LOCOMOTION_THRESHOLDS` / `DEFAULT_ANIMATION_TUNING`。

## 5. 状态与优先级

### 5.1 10 个主状态

| 状态 | 进入 | 保持 / 退出 | 默认 clip | loop | speedMatched | crossFade (s) | priority |
|---|---|---|---|---|---|---|---:|
| `idle` | 速度 < 0.25 或从特殊态回落到静立 | 速度 ≥ 0.25（驻留）→ walk | Idle | true | false | 0.18 | 0 |
| `walk` | → 速度 ≥ 0.25 | 速度 ≥ 2.6 → jog；≤ 0.12 → idle | Walk（<1.25 用 WalkSlow） | true | true | 0.18 | 1 |
| `jog` | walk → 速度 ≥ 2.6 | 速度 ≥ 4.2 → run；≤ 2.2 → walk | RunJog | true | true | 0.18 | 1 |
| `run` | jog → 速度 ≥ 4.2 | 速度 ≥ 5.5 → sprint；≤ 3.6 → jog | Run | true | true | 0.18 | 1 |
| `sprint` | run → 速度 ≥ 5.5 | 速度 ≤ 5.2 → run | Run（复用，timeScale>1） | true | true | 0.18 | 1 |
| `jump` | 离地，jump cue 或 `verticalSpeed > 0.5`（或从 land/interact 切到空中） | 落地 → land；`verticalSpeed ≤ 0` → fall | Jump | false | false | 0.08 | 4 |
| `fall` | 离地且无起跳（走落 / 顶点后） | 落地 → land | Jump | false | false | 0.12 | 4 |
| `land` | 显式 `landed` 或隐式回到地面（state 为 jump/fall） | 保持 `duration` 后 → 按速度重新分档 | Jump | false | false | 0.06 | 3 |
| `turn` | 速度 ≤ 0.55 且 `abs(turnRate) ≥ 0.7`（驻留后） | `abs(turnRate) ≥ 0.35` 且 speed ≤ 0.8 保持；否则立刻退出 | TurnLeft / TurnRight | false | false | 0.10 | 2 |
| `interact` | grounded、speed ≤ 0.8 的互动请求（边沿） | 计时结束 / speed > 0.8 / 离地取消 | talk/wave/use → Idle（占位） | true | false | 0.12 | 3 |

### 5.2 地形第二轴与语义键

- `terrain`：`flat`（默认）/ `uphill` / `downhill` / `stairsUp` / `stairsDown`。**每 tick** 由 `slopeRadians` 与 `stairs` 推导（空中也更新；落地事件用当前 terrain）。
- `stairs: 'up' | 'down'` 直接覆盖 slope 分类；`stairs: 'none'` 时回到坡度迟滞分类。
- `animationStateKey(state)` 的折叠规则：
  - 移动态（walk/jog/run/sprint）+ 非平地 → `<locomotion>_<terrain>`，如 `walk_uphill`、`run_downhill`、`sprint_stairsUp`；
  - 平地 → 原 locomotion 名；idle / jump / fall / land / turn / interact → 原状态名（地形不折进 idle）。
- 26 个合法键 = 5 locomotion + 16 moving×terrain + 5 special：`ANIMATION_STATE_KEYS`（`MOVING_TERRAIN_KEYS` 为 16 个）。

### 5.3 转移优先级（高 → 低）

1. **显式落地** `input.landed === true`：即使同一 tick 也给了 `grounded:false`（B5 缓冲跳）也先记 land。
2. **空中** `input.grounded === false`（且无 landed cue）：jump / fall（含 jump → fall 顶点切换）。
3. **land 保持**：倒计时结束后回到 locomotion（按 enter 阈值重新分档，无 dwell）。
4. **interact**：计时、速度取消、离地取消；新请求在 grounded、非 land、非 interact、非 landed tick、speed ≤ 0.8 时接受。
5. **turn**：迟滞条件满足才保持，否则立刻回 locomotion。
6. **locomotion 速度档**：带迟滞 + dwell。

## 6. 转移规则细节

### 6.1 速度档、迟滞、dwell

```text
walkToIdle 0.12 < idleToWalk 0.25 < jogToWalk 2.20 < walkToJog 2.60
             < runToJog 3.60 < jogToRun 4.20 < sprintToRun 5.20 < runToSprint 5.50
```

- 当前 locomotion 状态决定沿哪条边：例如 state=walk 时只有 `speed ≥ 2.6 → jog` 与 `speed ≤ 0.12 → idle`；2.6 以下 0.25 以上一直保持 walk。
- 每次只**升/降一档**：idle → walk → jog → run → sprint（6 m/s 从静止进入需 4 次 dwell）。下降同理 sprint → run → jog → walk → idle。这样不跳 clip，且每个中间 clip 都有短暂时间。
- **dwell**：候选状态必须连续保持 `locomotionDwellSeconds`（默认 0.06 s）才提交；候选等于当前态则清空 `pendingState` / `pendingTime`；候选改主意（如从 1.35→3.4 闪一下又回 1.35）也清空。默认 dwell=0 时立即切换（测试用）。
- 从特殊态（land / turn / interact / 空中）回到 locomotion 用 **enter 阈值** 重新分档（`classifyLocomotionFromScratch`）：speed ≥ 0.25 → walk，≥ 2.6 → jog，≥ 4.2 → run，≥ 5.5 → sprint，否则 idle；不受迟滞带影响（旧状态已丢）。
- B5 桥：实测速度 1.35→walk，2.2→walk（brisk 落在 walk↔jog 迟滞带 [2.2,2.6)：从静止上来仍 walk；从 jog 降下来仍 jog），3.4→jog，5.0→run，6.0→sprint。`B5_SPEED_TIERS` 与 `B5_TIER_ANIMATION_STATE` 导出；单测对照 `playerController.SPEED_TIERS` 防漂移。
- 输入速度 clamp 到 [0, `maxSpeed`=15]；NaN/负 → 0。

### 6.2 地形迟滞

- `slopeDegrees = slopeRadians × 180 / π`（正 = 上坡）。
- 进入：`deg ≥ slopeEnterDegrees` (4°) → uphill；`deg ≤ −4°` → downhill。
- 保持：uphill 在 `deg ≥ slopeExitDegrees` (2°) 内保持；降到 2° 以下回 flat；若直接 ≤ −4° 则直接翻 downhill。downhill 对称。flat 需 ≥4° 才进坡。
- `stairs = 'up'/'down'` 当 tick 直接覆盖 terrain；下一页无 stairs 信号时按普通坡度规则重算（`stairsUp → uphill` 当 slope ≥ 4°）。
- 地形影响：`timeScale` 的坡度系数（见 §7）、`leanRadians`；`stateKey` 折叠；`footstep.terrain` 为事件携带当前地形。**地形本身不触发状态转移**（state 只看速度/空中/交互）。

### 6.3 turn（原地转向）

- 进入候选：`abs(turnRate) ≥ 0.7 rad/s ∧ speed ≤ 0.55 m/s`（从 idle / 任意 locomotion）；仍是 locomotion-class 候选，走同一个 dwell 0.06 s。
- 方向：`turnRate > 0 → left`（同 AvatarController：+yaw = 左转），`< 0 → right`。
- 保持：`abs(turnRate) ≥ 0.35 ∧ speed ≤ 0.8`；否则立刻退出（无 dwell）；退出时按 enter 阈值重新分档（慢走者 turn 结束后可回 walk）。
- 方向强翻：保持中若新 `abs(turnRate) ≥ 0.7` 且符号与当前 `turnDirection` 相反 → 换方向、`turnAngle = 0`；同向保持时角度继续积分。
- `turnAngle += turnRate × dt`（只在本状态内；离开清零）。`frame.turnDirection` / `turnAngle` 仅 turn 状态非空。
- 速率匹配：`timeScale = clamp(abs(turnRate) / ((π/2) / turnClipDuration), 0.55, 1.8)`（TurnLeft 2.3333 s → 0.673 rad/s；TurnRight 2.1667 s → 0.725 rad/s）。
- turn 不计脚步、`gaitPhase = 0`；`bankRadians = 0`（由 clip 自身承担）；`leanRadians` 仍按坡。

### 6.4 interact

- 三个 kind：`talk` 1.8 s、`wave` 1.2 s、`use` 0.9 s（`tuning.interactDurations` 可调；clip 绑定默认是 Idle 占位，可改 `clipBindings.talk/wave/use`）。
- 接受条件：grounded、`state !== 'land'`、`state !== 'interact'`、本 tick 不是 landed、`startState !== 'interact'`、speed ≤ `interactCancelSpeed` (0.8)、且为**新请求**（`interact !== previous.lastInteractRequest`）。
  - 因此输入 `interact:'talk'` 是“按下那一 tick 的边沿”：**同值按住不会在结束后自动重播**（`lastInteractRequest` 闩锁）；先传 null/undefined 一次再传同 kind 才会重新开始。
  - 奔跑中（speed > 0.8）的请求被忽略（且闩锁记为已请求，避免停步后无意触发）；空中 / land 中的请求被忽略。
  - 允许以 ≤ 0.8 m/s 的慢走速度进入 interact；期间速度 > 0.8 即取消（→ 按速度分档回 locomotion）。
- 计时：进入 tick 的 `interactElapsed = 0`；之后每 tick `+dt`，`elapsed + 1e-9 ≥ duration` 时完成（`interactEnd cancelled:false`）→ 回到按 enter 阈值分档的 locomotion。
- 取消：速度 > 0.8 → `interactEnd cancelled:true` + `stateChange.reason = 'interactCancel'` → 按速度分档；离地 → 先 `interactEnd cancelled:true`，再进 jump/fall（reason 为 jump/fall）。
- `frame.interactProgress = clamp01(elapsed / duration)`；`state.interactKind` 结束时清空；`state.interactElapsed`、`interactDuration` 清零。

### 6.5 jump / fall / land

- **地面为权威**：只有 `input.grounded === false`（或 landed cue 之后的下一帧）才进入/保持空中状态。grounded=true 时 `input.jump=true` 被忽略。
- 空中首 tick（state 不是 jump/fall）：`isJump = input.jump === true || (verticalSpeed 提供且 > jumpRiseSpeed=0.5)`；true → jump（发 `jump` 事件，`jumpCount++`），false → fall。若从 walk 走落，则 `grounded:false, verticalSpeed≤0` → 直接 fall，无 jump 事件。
- 已 jump：若 `verticalSpeed` 有提供且 `≤ 0` → fall（reason 'fall'）；未提供 verticalSpeed 时保持 jump 直到落地（文档化：建议接 PlayerSnapshot.vy）。
- **落地**：两种入口：
  1. 显式 `input.landed === true`（B5 snapshot.landed / LandingEvent；spawn settle 的 landed 也走这里）→ 进入 land；
  2. 隐式：上一 tick 空中、本 tick grounded（无 landed flag）→ 进入 land。
  两者都会：`landingCount++` → `enter('land','landing')` → 发 `landing` 事件。
  - impact：`input.landingSpeed` 若给出就用；否则 `max(0, −verticalSpeed)`。
  - `landHardness = clamp01(impact / landHardSpeed=8)`；`landDuration = landSoftDuration(0.12) + (landHardDuration(0.30) − 0.12) × hardness`（0.12–0.30 s）。
  - `landing.airTime = input.airTime ?? 机内 airTime`（机内 airTime 在空中每 tick += dt；landing 时清零）。
  - land 期间不计脚步、`gaitPhase = 0`、`bank = 0`；`frame.landHardness / landProgress`。
  - 结束：`landElapsed + 1e-9 ≥ landDuration` → `enter(classifyLocomotionFromScratch(speed), 'landRecover')`（按 enter 阈值重新分档；land 挂起期间速度照常更新）。
- **重复 landed cue**：已在 land 时再次 landed=true 不重复发 landing 事件（B5 snapshot.landed 只在落地 tick 为 true；如调用方错误地保持 true，land 仍会按时结束）。
- **B5 缓冲跳**（同一 tick 同时 landed=true 且 grounded=false，PlayerSnapshot 的真实语义）：本 tick 仍记 landing 并进 land；下一 tick grounded=false + vy>0 → 从 land 进 jump（`jump.from = 'land'`，jumpCount++）。单测覆盖。
- **落地后恢复**：速度 5.0 的落地 → land 结束 → run；idle 起跳落地 → idle；速度 1.35 → walk。
- **airTime**：`state.airTime` 空中累加；landing 时置 0；frame.airTime 反映当前滞空（land 帧为 0）。

### 6.6 转移 reason 速查

| reason | 触发 |
|---|---|
| `speed` | locomotion 档位变化（含 turn 候选满足后由待驻留进入） |
| `turnStart` / `turnEnd` | 进入 / 离开 turn |
| `jump` | 进入 jump（含从 land/interact 进空中） |
| `fall` | 走落、顶点之后 jump→fall |
| `landing` | 进入 land（显式 or 隐式） |
| `landRecover` | land 结束回 locomotion |
| `interactStart` / `interactEnd` / `interactCancel` | 互动开始 / 完成 / 速度取消 |

## 7. 速度匹配与参数

### 7.1 clip 元数据（默认绑定 v2.2 taishan-xingzhe manifest 的 8 个 clip）

| clip | durationSec | naturalSpeed (m/s) | loop | 默认用于 |
|---|---:|---:|---|---|
| Idle | 11.6667 | 0 | true | idle；interact 的占位（talk/wave/use） |
| Walk | 1.0667 | 1.495 | true | walk（speed ≥ 1.25） |
| WalkSlow | 1.2 | 1.012 | true | walk（speed < 1.25） |
| RunJog | 0.7333 | 2.88 | true | jog |
| Run | 0.6 | 5.839 | true | run、sprint（复用） |
| TurnLeft | 2.3333 | 0 | false | turn(left) |
| TurnRight | 2.1667 | 0 | false | turn(right) |
| Jump | 1.61 | 0 | false | jump / fall / land |

> 资产事实：manifest v2.2 的 clip 只有这 8 个；**没有** Sprint / 坡度 / 台阶 / fall / land / interact 专用 clip。
> 默认绑定故意**复用最接近的 clip**并暴露 `clipBindings` 覆盖点（`sprint → Run`、`fall/land → Jump`、`talk/wave/use → Idle`）；拿到新许可 clip 后只改绑定，状态逻辑 / 数值参数不变。
> 单测逐值对照 `../public/v3/avatar/avatar-manifest.json`（durationSec、naturalSpeed（null→0）、loop、clip 数量、version==2.2）。

### 7.2 公式

```text
moving (walk/jog/run/sprint):
  naturalSpeed = clipMetadata[clip].naturalSpeed
  clipDuration = clipMetadata[clip].durationSec
  speedRatio   = speed / naturalSpeed
  slopeFactor  = 1 + clamp(slopeRadians, -0.45, 0.45) * 0.5
  timeScale    = clamp(speedRatio * slopeFactor, 0.55, 1.8)
  strideLength = naturalSpeed * clipDuration
  cadence      = timeScale / clipDuration
  cycleDuration= 1 / cadence
  stepsPerSecond = 2 * cadence

turn:
  clipYawRate = (PI / 2) / clipDuration   // 两个 turn clip 都是 90° 转身
  timeScale   = clamp(abs(turnRate) / clipYawRate, 0.55, 1.8)

其它状态: timeScale = 1, speedRatio/cadence/stride = 0
leanRadians = airborne ? 0 : clamp(slopeRadians * 0.16, -0.22, 0.22)
bankRadians = moving ? clamp(-turnRate * 0.07, -0.16, 0.16) : 0
```

- 数值来源：`crossFade 0.18`、`slopeGain 0.5`、`slopeClamp ±0.45 rad`、`leanGain 0.16 / max 0.22`、`bankGain 0.07 / max 0.16`、`min 0.55 / max 1.8`、`walkSlow < 1.25` 都沿用旧 AvatarController（v3）的实测调参并整理进 `AnimationTuning`。
- 速度匹配的自洽性：无坡度且未 clamp 时 `timeScale × naturalSpeed == speed`（单测在 0→6 m/s 全程逐 tick 验证）。上坡 ×(1+0.5·slope) 提高步频；下坡降低；`clamp ±0.45 rad` 后不再变化。
- `strideLength` 是 speed matching 用满时「一个两步周期走过的距离」：Walk 1.495×1.0667=1.5947 m，WalkSlow 1.2144 m，RunJog 2.112 m，Run 3.5034 m。timeScale 被 clamp 时真实位移/周期会略偏离，这是设计边界（见 §13）。
- 刚度边界：`timeScale` 上下限防止极慢/极快滑步；输入 `speed > 15` clamp 到 15（sprint timeScale 1.8 上限对应 Run 10.51 m/s 等效）。

## 8. 脚步事件（gait phase）

- 相位约定：`gaitPhase ∈ [0,1)`，**0 = 左脚落地**，**0.5 = 右脚落地**。进入移动态（从非移动态/land/idle 等）时从 0 起；移动态之间切换（walk↔jog↔run↔sprint）**保留相位**（脚步连续）；离开移动态（→idle/turn/jump/fall/land/interact）清零并把 `lastFoot=null`。
- 推进：`phase += cadence × dt`（`cadence = timeScale / clipDuration`），即与 clip 播放周期同步而不是固定计时器；所以脚步声与脚落地一致，且速度匹配改变 timeScale 时步频同步改变。
- 触发：相位跨过 `k × 0.5`（k=1,2,3,…）时发 `footstep`：
  - 奇 k（0.5, 1.5, 2.5, …）→ `foot: 'right'`，`phase: 0.5`；
  - 偶 k（1.0, 2.0, …）→ `foot: 'left'`，`phase: 0`；
  - 第一个事件总是 right（相位 0 的左脚落地发生在进入移动态的那一帧；不在进入时补发 left，避免 idle→walk 瞬间误响）。
  - `stepIndex` 全局递增（从 1 起，跨状态累计）；`time` 在 tick 内按相位线性插值（早于 tick 结束）；`state` 为当时 locomotion 名；`terrain`/`speed`/`intensity` 同帧。
  - 一大步长（如 dt=3 s）可跨多个边界 → 同一 tick 发多个事件（顺序 + 插值时间递增）。
- 强度：`footstepIntensity` 默认 `walk 0.45 / jog 0.6 / run 0.8 / sprint 1.0`（0..1，可调）。
- 频率示例（1.35 m/s 步行）：timeScale 0.9030，cadence 0.8466 周期/s，半步 0.5906 s，约 1.69 步/s；6 s 共 10 步。
- **tick-rate 不变性**：同输入轨迹下 30/60/120 Hz 6 s 的 footstep 数都是 10、foot/stepIndex 序列逐项一致、时间差 ≤ 一个 30 Hz tick（实测 0.025 s 内差异，来自进入移动态的 tick 相位对齐）；事件数是严格一致，不依赖帧率。相位差来自首个 tick 的起始相位离散化，已文档化。
- 无脚步的状态：idle / turn / interact / jump / fall / land（单测逐项检查）。
- 测试辅助：`state.stepCount` = 累计 footstep 数；`state.lastFoot`；`frame.footstepPhase` = 当前相位。

## 9. 落地与其它事件

- `landing`：`{type:'landing', time, speed, hardness, duration, airTime, terrain}`。
  - `speed`：`landingSpeed` 优先，否则 `max(0, −verticalSpeed)`。
  - `hardness` / `duration` 与 §6.5 一致；`duration` 与随后 land 的实际保持时长一致（单测：`held == ceil((duration−ε)/dt)`，tick 级 ±1e-9）。
  - `airTime`：`input.airTime` 优先（B5 LandingEvent.airTime）；否则机内累计。
  - 落地时 `landingCount++`；同 tick `stateChange`（reason landing）在 landing 事件之前。
- `jump`：`{type:'jump', time, verticalSpeed, from}`；`from` 为起跳前状态（walk/run/idle/land…）。
- `interactStart/End`：见 §6.4。
- 事件顺序（同一 tick）：状态类事件按发生顺序（如 `interactEnd → stateChange → landing` 之类依转移路径）；`footstep` 在该 tick 状态/相位确定之后追加。消费方应**按 type 分派**，不应依赖跨类事件的相对顺序。

## 10. 调参与校验

- `DEFAULT_ANIMATION_TUNING` 包含：thresholds、dwell 0.06、walkSlowBelowSpeed 1.25、slopeEnter/Exit 4/2°、slopeGain .5、slopeClamp .45、leanGain .16、maxLean .22、bankGain .07、maxBank .16、min/maxTimeScale .55/1.8、turn Enter/Exit .7/.35、turnMax/ExitSpeed .55/.8、jumpRiseSpeed .5、landSoft/Hard .12/.30、landHardSpeed 8、interactDurations {1.8,1.2,.9}、interactCancelSpeed .8、footstepIntensity {.45,.6,.8,1}、maxSpeed 15、clipBindings、clipMetadata。
- `createAnimationTuning(overrides)`：对嵌套组做深合并（thresholds / interactDurations / footstepIntensity / clipBindings / clipMetadata 是部分覆盖，其它标量直接覆盖），然后跑 `validateAnimationTuning`，有错抛 Error（列出全部问题）。
- `validateAnimationTuning(tuning): string[]` 检查：阈值 > 0 且严格递增链（walkToIdle < idleToWalk < jogToWalk < walkToJog < runToJog < jogToRun < sprintToRun < runToSprint）、有限数值/范围、slopeExit < slopeEnter、maxTimeScale ≥ minTimeScale、turnExitRate < turnEnterRate、turnExitSpeed ≥ turnMaxSpeed、landHardDuration ≥ landSoftDuration、footstepIntensity ∈ [0,1]、非空 clipBindings、locomotion clip 有 naturalSpeed>0 且 durationSec>0、turn clip durationSec>0。
- 自定义 clip：用 `overrides.clipBindings` + `clipMetadata` 同步提供新 clip 的 duration/naturalSpeed；验证会拒绝缺 metadata 的 locomotion 绑定。若运行期绕开校验导致移动 clip 无 metadata，timeScale 保底 1、不前进相位（防御路径，不建议）。
- 常见改法：想更“跟手”可把 `locomotionDwellSeconds` 调 0.03 或 0；想 5 档全部独立可调阈值；把 brisk 2.2 归到 Jog → 把 `jogToWalk` 调到 1.9、`walkToJog` 调到 2.0。改完由 validate 检查阈值链。

## 11. API 速查 + 接线示例

```ts
import {
  createAnimationState, tickAnimation, createAnimationTuning,
  DEFAULT_ANIMATION_TUNING, AnimationStateMachine,
  animationStateKey,
} from './animationState.ts'

// 纯函数式用法（推荐给固定 tick 循环）
let anim = createAnimationState()
const res = tickAnimation(anim, {
  dt: 1 / 60,
  speed: snap.speed,             // PlayerSnapshot.speed（实测水平速度）
  verticalSpeed: snap.vy,        // PlayerSnapshot.vy（向上为正）
  grounded: snap.grounded,
  landed: snap.landed,            // 仅落地 tick 为 true
  landingSpeed: snap.landingSpeed,
  airTime: lastLandingAirTime,    // onLand(ev.airTime) 记下的值，或省略用机内计
  slopeRadians,                   // 沿行进方向的地面坡度（rad），上坡为正
  stairs,                         // 'none' | 'up' | 'down'（来自地面采样）
  turnRate,                       // yaw 变化 / dt（rad/s，左转为正）
  interact: pendingInteractKind,  // 按下那一 tick 的 'talk'|'wave'|'use'，其余 null
}, tuning)
anim = res.state
mixer.setClip(res.frame.clip, res.frame.timeScale)   // 或 AnimationGroup 的 start/weight
// res.frame.crossFadeSeconds、loop 同帧可读
for (const ev of res.events) {
  if (ev.type === 'footstep') audio.playFootstep(ev.foot, ev.terrain, ev.intensity)
  if (ev.type === 'landing') audio.playLanding(ev.speed, ev.hardness)
  if (ev.type === 'stateChange') hud.setAnimState(ev.to)
}

// 有状态便利壳（内部仍是同一个纯 tick）
const sm = new AnimationStateMachine({ tuning: createAnimationTuning({ locomotionDwellSeconds: 0.04 }) })
sm.tick({ dt: 1 / 60, speed: snap.speed, grounded: snap.grounded, verticalSpeed: snap.vy })
console.log(sm.frame.stateKey, sm.events)
sm.reset()
```

**PlayerSnapshot → AnimationInput 的字段映射（B5）**

| AnimationInput | 来源（playerController.ts 的 PlayerSnapshot / LandingEvent） |
|---|---|
| `speed` | `snap.speed`（实测位移速度） |
| `verticalSpeed` | `snap.vy` |
| `grounded` | `snap.grounded`（跳跃 tick 为 false） |
| `landed` | `snap.landed`（单 tick） |
| `landingSpeed` | `snap.landingSpeed`（>0 仅落地 tick） |
| `airTime` | 可选：`onLand((e) => lastLandingAirTime = e.airTime)`（snap.airTime 已被落零）；省略用机内累计 |
| `slopeRadians` | 地面法线/高度差沿行进方向：`atan2(rise, run)`（上坡为正）；台阶也可给等效坡 |
| `stairs` | 地面采样：单步升程提示时可给 'up'/'down'；不确定给 'none' |
| `turnRate` | 相机/朝向 yaw 的 unwrap 差分 / dt；正 = 左转（AvatarController 约定） |
| `jump` | 可省：`snap.grounded` 已由物理给出；若只给 grounded:false 且无 vy 才用 `jump` 提示 |
| `interact` | 玩法层交互触发的边沿（一 tick 的 kind），非持续 held 标志 |

**接线注意**：playerController 的 `landed=true` 与 `grounded=false` 可以同 tick 出现（缓冲跳）；本机按 §6.5 处理（先 land 后下一 tick jump）。`turnRate` 正负号需与旧 AvatarController 一致（+ 左转）；如果用另一种约定，只需把 `turnRate` 取负传入，或改 `turnDirectionFor`。第三人称的 root yaw/pelvis 补偿由渲染层继续按旧 `AvatarController` 逻辑做，本机只给 `turnAngle` 与 `turnDirection`。

## 12. 测试与证据

**命令（在 openworld/ 下）**

```powershell
node --experimental-strip-types --test tests/unit/animationState.test.mjs
npx tsc --noEmit
npm run test:unit
```

**结果（2026-12-20，Node v24.15.0，TypeScript 7.1.2）**

| 命令 | 结果 |
|---|---|
| `node --experimental-strip-types --test tests/unit/animationState.test.mjs` | **87 tests / 87 pass / 0 fail**，~173 ms |
| `npx tsc --noEmit` | **exit 0**（含新 `src/game/animationState.ts`） |
| `npm run test:unit` | **554 / 554 pass**，~6.7 s（既有列表；**不含**新测试） |
| `git` | 未执行 git 写操作（无 add/commit/checkout；仅开头只读 status 一次） |

**87 条分组**：constants 8 · tuning 2 · initial state 1 · createAnimationState 1 · tick（purity）5 · source 1 · guards 1 · animationStateKey 1 · locomotion 13 · speed match 8 · terrain 6 · turn 9 · footsteps 6 · air 6 · land 5 · interact 9 · AnimationStateMachine 2 · integration 3。

**覆盖要点**

- 常量/表：10 状态 / 26 语义键 / 阈值链严格递增 / B5 档位 / manifest 8 clip 对齐 / bindings 全部有 metadata / defaults / priority；
- tuning：默认校验为空、深合并、各类非法值报错；
- 初始态、clone 独立、tick 输入不被修改（deep-freeze 证明）、JSON 往返、确定性双跑一致、源码无 import/无 DOM/无 Math.random/无 Date（去注释后断言）；
- 运动档爬升/下降、4 组迟滞带（2.5 仍 walk / 2.3 仍 jog / 4.0 仍 jog / 3.8 仍 run / 5.4 仍 run / 5.3 仍 sprint）、边界含等号、dwell 驻留与尖峰被吞、pending 回退清空、一次一档、maxSpeed clamp；
- 速度匹配：Walk/WalkSlow 边界 1.25、timeScale 公式逐项、min/max clamp、坡道系数 ±、lean clamp/air 0、bank clamp/turn 0、0→6 m/s 全程 matchedSpeed≈speed；
- 地形：4°/2° 迟滞、直接翻坡、stairs 覆盖/清除、16 个 moving-terrain key 全覆盖、idle 键不折地形、footstep.terrain 与强度；
- turn：驻留进入/左右方向/clip/timeScale、进入与退出迟滞、慢走转身后回 walk、高速不 turn、turnAngle 积分与翻转、无脚步；
- 脚步：首 3 步 right→left→right 相位与 stepIndex、cadence=timeScale/duration、30/60/120 Hz 同计数、巨大 dt 多边界、walk→jog 保留相位、walk→idle 清零、所有特殊态无脚步；
- jump/fall/land：全链/走落/阈值/显式+隐式落地/硬软 duration/重复 landed 不重复/恢复分档/缓冲跳/airTime 优先；interact：三时长、进度、取消、忽略、闩锁、自定义绑定；
- facade：tick 缓存 frame/events、reset、custom tuning、initialState clone；integration：十状态可达、B5 风格 PlayerSnapshot 完整轨迹、B5 档位 ramp。

**文件清单（仅这 3 个新文件；未改任何既有文件）**

| 文件 | 字节 | 行 | 说明 |
|---|---:|---:|---|
| `src/game/animationState.ts` | 49,397 | 1,348 | 核心模块（零 import） |
| `tests/unit/animationState.test.mjs` | 72,813 | 1,760 | 87 条单测 |
| `docs/plans/C-animation-state.md` | 本文件 | — | 设计/证据快照 |

**c-gate 联动说明**：本任务只新增 3 个文件、不动 `app.ts` / `package.json` / 既有测试 / 存档 → **不改变 c-slice-e2e 的 app.ts hash**，**不改变 `npm run test:unit` 的 554 计数**（未把新测试加入 npm 脚本）。若要纳入 gate 的 unit 数字，需要 gate owner 单独跑上面的新测试命令或后续在 package.json 追加（不在本任务写作用域）。未刷新 evidence/c-npc-unit.log 等既有证据文件。

## 13. 设计决定（D）、偏差与已知边界

| # | 决定 / 边界 | 说明 |
|---|---|---|
| D1 | 地形作为第二轴，不复制 16 个 AnimationStateId | 状态转移不依赖地形；stateKey 给消费者/调试/未来 clip 查表用；避免 10→26 状态爆炸 |
| D2 | 速度档取自 B5 实测速度；brisk 2.2 落在迟滞带 | 从静止到 2.2 → walk；从 jog 降到 2.2 → jog。B5 speedTier 只定目标速度，不直接驱动动画状态（避免 tier 与 speed 不一致时打架）。若产品要 brisk 专属动画需调阈值/加状态。 |
| D3 | 迟滞 + 0.06 s dwell 双层防抖 | 单 tick 噪声不翻档；dwell 也带来 ~0.06 s 起步延迟（可调 0 / 0.03） |
| D4 | 一次只跨一档；特殊态后按 enter 阈值重新分档 | 不跳 clip；从 land/turn/interact 回来没有“上一档”的迟滞记忆，用 enter 阈值（speed ≥ enter 即进） |
| D5 | 默认 clip 绑定复用 manifest 现有 8 clip | 没有 Sprint/坡度/台阶/fall/land/interact 专用 clip：sprint→Run（timeScale>1，6.0/5.839=1.028）、fall/land→Jump、interact→Idle 占位；都可以 clipBindings 覆盖。**不宣称**真实动画素材已接入。 |
| D6 | 速度匹配用 manifest naturalSpeed，加 slopeGain 0.5 | 与旧 AvatarController v3 的实测调参一致；若换目标版本 manifest，测试会提示 drift |
| D7 | 步态相位由 clip 周期推进（非固定计时器） | 脚落地与可见 clip 对齐；同时等价于移动距离匹配（无 clamp 时） |
| D8 | 步相位约定 0=left / 0.5=right；进入移动态从 0 起，首个事件为 .5 的 right | 不在 idle→walk 首帧补发“第 0 步”避免误响；walk↔jog 等移动态间保留相位 |
| D9 | land 时长由 impact 强度决定（0.12–0.30 s），事件带 duration | 软/硬落地同一状态不同时长；没有区分落地左右脚/翻滚/硬直 |
| D10 | interact 是全身定时状态，不是 upper-body overlay | 没有分层混合；时长是调参默认（talk 1.8/wave 1.2/use 0.9），非内容设计定稿 |
| D11 | interact 边沿闩锁 lastInteractRequest | 按住同值不会在结束后重播；必须 null 一次或换 kind 再请求。请求被忽略时也会更新闩锁（“按过但被拒绝”不排队） |
| D12 | landed cue 优先于 airborne；B5 缓冲跳 = land 一 tick → jump 下一 tick | 与 PlayerController 的 snapshot 语义一致；不会丢 landing 事件 |
| D13 | jump cue 只在空中首 tick 使用 | grounded 时 jump 被忽略（grounded 权威）；建议接 snap.grounded + snap.vy，jump 可省 |
| D14 | 无存档序列化 | AnimationMachineState 是纯 JSON、可克隆，但没做 versioned save/load；动画状态被当作瞬时表现态 |
| D15 | 不做 app / mixers / audio / IK / 第三人称 | 任务范围只核心；未改 package.json；未 git |
| D16 | 测试读父级 manifest + playerController 文本做 drift guard | 文件位置：../public/v3/avatar/avatar-manifest.json（openworld 的 public/ 下没有 v3 avatar）与 src/game/playerController.ts；若未来移动需同步改测试 |
| D17 | tick-rate 不变性只保证事件计数/顺序一致 + 时间在 1 tick 内 | 进入移动态的那一 tick 的相位离散化会造成 ≤1 tick 的时间差（30 Hz 0.025 s）；不承诺浮点逐位相等 |
| D18 | 无相位重置的“脚 IK / 坡道踏面吸附 / 台阶落步” | 仅语义状态与步频/脚步事件；脚部贴地/IK 属后续任务 |
| D19 | 无落地取消窗口 / 落地后立即再跳的额外缓冲 | 只有 B5 的 buffered jump 情形；普通“land 中按下跳”要等 grounded 变 false 才走 jump（下一 tick 即生效） |
| D20 | 无转身连续角度到结束 | turn 保持条件消失才退出，不按累计 90° 自动退出；turnAngle 只是积分信息，root yaw 由调用方负责 |

**未做 / 后续可做**：接入 AnimationGroup/mixer（clip 名+timeScale+crossFade 已备好）；接 AudioBus 的 footstep / landing 音（事件已带 foot/terrain/intensity/speed/hardness）；从 ground sampler 提供真实 slopeRadians / stairs；把 turn clip 的 pelvis 90° 补偿接回 third-person；脚 IK；第三人称完整走位集成；把新测试加入 package.json 的 test:unit；c-gate 的 unit 数字更新。

## 14. 后续接线建议（供 lead / 下一 task）

1. **最小接入**：app 的固定 tick（PlayerController 之后）调用 `tickAnimation(animState, input)`；`animState = result.state`；把 `result.frame` 存到 debug 快照 / HUD（`stateKey`、`timeScale`）；`events` 里 `footstep/landing` 先打印 debug（或接 AudioBus 的 cue）。
2. **输入补齐**：`turnRate` 用 yaw unwrap 差 /dt（+ 左转）；`slopeRadians` 用脚底 support 法线或前进方向高度差；`stairs` 用地面采样 step 升程（>0.05m 且持续 1–2 tick → up，负 → down；无则 none）；`interact` 在玩法触发键按下那一 tick 传对应 kind，其余 null。
3. **clip 播放**：若采用 Babylon AnimationGroup：`clip = frame.clip`、`playbackRate = frame.timeScale`、进状态时用 `frame.crossFadeSeconds` 交叉淡入、`frame.loop` 决定 loop；sprint 现在复用 Run，播放速率 1.028 足够接近；等新 clip 到位后改 `clipBindings` + `clipMetadata`（并加一条 manifest/元数据断言）。
4. **落地音**：`landing` 事件 → AudioBus 的落地 SFX（强度可用 `hardness` / `speed`）；`jump` 事件 → 起跳声。
5. **门禁**：如果 c-gate 要把本任务计入 unit 数字，请跑 `node --experimental-strip-types --test tests/unit/animationState.test.mjs` 得 87/87（与既有 554 分开报，避免把未加入 test:unit 的测试算进 npm 输出）；若需要合并，需在 package.json 的 test:unit 列表末尾追加此文件（超出本任务只新文件范围）。
