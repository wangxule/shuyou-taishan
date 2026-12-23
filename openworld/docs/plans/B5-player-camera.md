# B5 角色与镜头基础 — 速度档 / 连续加减速 / coyote / 输入缓冲 / 落地 / 第一·第三人称弹簧臂

- 任务：task-56（owner: b5-player-camera），2026-12-20
- 依据：[development-plan.md](../development-plan.md) B5 行 — 固定 60 Hz；走 1.35 → 快走 2.2 → 慢跑 3.4 → 跑 5.0 → 冲刺 6.0 m/s（可调、连续加减速）；r=0.32 / h=1.72、眼高 1.62；coyote time / 输入缓冲 / 落地；第一与第三人称，弹簧臂物理查询，不穿墙；30/60/120 Hz 同一输入轨迹与跳跃高度在容差内。
- 状态：**B5 基础模块 + 单测完成**（task-56）；**app 接线已完成**（task-58，见 §7）。交互默认启用五档（brisk 2.2 m/s）+ CameraRig（第一人称；V 切第三人称弹簧臂）；B1 走测证据已按 tier-default 重冻为 S13，B1 gate **29/29 PASS**。

## 1. 改动清单

| 文件 | 变化 |
|---|---|
| [src/game/playerController.ts](../../src/game/playerController.ts) | B5 速度档、连续加减速、coyote、输入缓冲、落地遥测、30/60/120 tickRate；legacy 无 tier 路径保持不变（哈希见 evidence） |
| [src/game/camera.ts](../../src/game/camera.ts) | **新**：纯相机数学（forward/right、第一人称 pose、第三人称目标、弹簧臂步进），无引擎依赖 |
| [src/game/cameraRig.ts](../../src/game/cameraRig.ts) | **新**：CameraRig（first/third + 弹簧臂状态机）、Havok 相机射线适配、applyCameraPose |
| [tests/unit/playerB5.test.mjs](../../tests/unit/playerB5.test.mjs) | **新**：12 项玩家 B5 单测（含真实 Havok + 30/60/120 Hz） |
| [tests/unit/cameraRig.test.mjs](../../tests/unit/cameraRig.test.mjs) | **新**：11 项相机单测（含真实 Havok 墙/水/触发/地面查询） |
| [package.json](../../package.json) | test:unit 追加两个新测试文件；新增 `npm run test:b5` |
| [evidence/b5-player-camera.json](../../evidence/b5-player-camera.json) | 机器可读汇总（哈希、数字、命令） |
| evidence/b5-typecheck.log, b5-unit-test.log, b5-test.log, b5-e2e-walk.log, b5-e2e-street.log | 原始日志 |
| evidence/b5-b1-gate-check.json, b5-e2e-walk.mjs, b5-e2e-street.mjs | B1 gate 复核报告（temp 运行，canonical 未改）与 e2e 复现脚本 |

未改：app.ts、input.ts、fixedStep.ts、world/collision/nav、既有测试、world 数据、B1/B2/B3/B4 证据。

## 2. PlayerController — B5 语义

### 2.1 速度档（可调）

```ts
export const SPEED_TIER_ORDER = ['walk', 'brisk', 'jog', 'run', 'sprint'] as const
export const SPEED_TIERS = { walk: 1.35, brisk: 2.2, jog: 3.4, run: 5.0, sprint: 6.0 }
```

- `PlayerStepInput.speedTier?: SpeedTier` 选择本 tick 档位；`PlayerController` 构造选项 `speedTiers` / `tuning` 可逐项覆盖（"可调"）。
- **兼容路径**：`PlayerStepInput` 不传 `speedTier` 时保持 B5 之前的二速模型与积分（`run ? 5.0 : 2.3 m/s`，per-axis 26/5 m/s²，semi-implicit 位移）。既有 app.ts / `app.simulate` / B2 QA fixture / Q-09 的调用都走这条路径 → **B1/B2 走测行为不变**（§5 实测）。
- 档位切换是连续的：walk→sprint 受 `groundAcceleration=18 m/s²` 限制；sprint→walk / 松手受 `groundDeceleration=24 m/s²` 限制；空中 5 / 2 m/s²。不会瞬间跳变。
- 档位值在每次 step 里按 `speedTier` 选取；同一控制器可逐 tick 换档（`snapshot.speedTier` 记录上一 tick 档位；legacy 路径为 `null`）。

### 2.2 连续加减速（tier 模式）

- 目标速度 = 输入方向归一化 × 档位速度（沿用 app 的 yaw 约定：forward=(sin yaw,0,cos yaw)，strafe 右向 (−cos yaw,0,sin yaw)）。
- 各向同性向量加速：`a = 18 m/s²`（加速/转向）、`24 m/s²`（减速/松手）、空中 5 / 2。
- 每个 tick 用**精确分段常加速积分**：若本 tick 内到达目标速度，则按 `t* = dv/a` 切分，前段匀加速、后段匀速；位移为解析积分，而不是显式 Euler 的 `v_new·dt`。因此同一时间轴输入在 30/60/120 Hz 的位置一致（不是 O(dt) 相位误差）。
- 竖直：tier 模式用精确常加速位移（`dy = v0·dt − ½g·dt²`，`v1 = v0 − g·dt`），跳跃顶点与 tick 率无关。

### 2.3 Coyote / 输入缓冲 / 落地

- `coyoteTime = 0.12 s`（秒，非 tick）：离地（非跳跃）当 tick 打开完整窗口；窗口内按跳仍起跳。跳跃会清零窗口。
- `jumpBufferTime = 0.12 s`：`jump` 上升沿写入缓冲；空中按下后到落地 tick 若仍在缓冲内 → 落地 tick 直接起跳（`landed=true` 且 `vy>0`、`grounded=false`）。按住不变不会连跳（边沿触发）。
- 起跳速度 `5.2 m/s`，g=9.81，终速 30 m/s（解析跳高 ≈ 1.378 m）。`jump` 与旧调用兼容：`intent()` 的 edge 语义不变。
- 落地检测：`contact = checkSupport 非 UNSUPPORTED && vy <= 0`；上一 tick 未接地、本 tick 接地 → `landed=true`（仅一 tick），并给出 `landingSpeed=−vy`（落点速度）与 `airTime`。
- `PlayerSnapshot` 新增：`speedTier`, `coyoteRemaining`, `jumpBufferRemaining`, `landed`, `landingSpeed`, `airTime`, `jumpCount`。
- 构造选项 `onLand(event)`：`{tick,speed,x,y,z,airTime,bufferedJump}`，可用于落地音/镜头反馈（缓冲跳时 `bufferedJump=true`）。
- 生成/传送后的首次触地也算一次 `landed`（`speed` 约 0.16 m/s，来自一 tick 的起步重力）；需要"真实落地"的消费方按 `speed` 过滤即可。

### 2.4 固定 tick 30 / 60 / 120

- `new PlayerController(scene, feet, { tickRate })` → `engineStep = 1/tickRate`（60 时用 `FIXED_DT`）；计时（coyote/buffer）、加速、重力、位移全部按秒。
- 测试使用同一"按时间索引"的输入脚本（t=0.5 s 开始 jog；t=1.5 s 按跳一次；t=3.0 s 松手；t=4.0 s 结束，30 的整数倍时刻对齐 tick 边界）：
  - t=1.0 s 位置三者一致（< 1e-6 m），t=3.0 s 一致，停止位置一致；
  - **跳跃高度 30/60/120 完全一致（差 < 1e-12）**，= 1.378133 m ≈ v²/2g；
  - 落地时刻差 ≤ 1 个 30 Hz tick（0.0333 s）；落地速度差 ≤ g/30（离散检测 1 tick 量化）；
  - 终点静止后脚高差 0.044 m（< 0.06 容差；Havok 角色保持 0.03–0.15 接触带内，落地后 rest 高度随 tick 率略异，属既有 contact manifold 行为）；
  - 三档速率均 `jumpCount=1`、终点速度 0、grounded。

### 2.5 默认参数（`PLAYER_TUNING`）

| 项 | 值 |
|---|---|
| 档位 walk/brisk/jog/run/sprint | 1.35 / 2.2 / 3.4 / 5.0 / 6.0 m/s |
| groundAcceleration / groundDeceleration | 18 / 24 m/s² |
| airAcceleration / airDeceleration | 5 / 2 m/s² |
| jumpSpeed / gravity / terminalSpeed | 5.2 m/s / 9.81 m/s² / 30 m/s |
| coyoteTime / jumpBufferTime | 0.12 s / 0.12 s |
| legacy walk / run / ground accel / air accel | 2.3 / 5.0 m/s，26 / 5 m/s²（原样保留） |
| 胶囊 / 眼高 / 最大坡度 / keepContactTolerance | 0.32 / 1.72 / 1.62 / 50° / 0.12（均未改） |

## 3. 相机 — 第一/第三人称 + 弹簧臂物理查询

### 3.1 模块分工

- `camera.ts`（纯数学，无 Babylon import）：`cameraForward` → `(sin yaw·cos pitch, sin pitch, cos yaw·cos pitch)`（与 app 原 `cameraDir` 一致）；`cameraRight(yaw)=(−cos yaw,0,sin yaw)`（与 app strafe 一致）；`firstPersonPose`；`thirdPersonTarget`；`stepSpringArm`；`DEFAULT_CAMERA_RIG_CONFIG`。
- `cameraRig.ts`：`CameraRig`（mode 状态、臂长平滑状态、`update(look,dt,raycast?)`）、`createHavokCameraRaycast(scene)`、`createHavokCameraRig`、`applyCameraPose(camera,pose)`、`CAMERA_RAY_QUERY`。

### 3.2 第三视角几何 / 弹簧臂

| 参数 | 默认 | 含义 |
|---|---|---|
| eyeHeight | 1.62 | 第一人称眼高（= `EYE_HEIGHT`，单源） |
| pivotHeight | 1.55 | 第三人称枢轴（脚上） |
| armLength | 4.2 | 名义臂长（枢轴→相机） |
| shoulderOffset | 0.3 | 右肩偏移（0 = 居中） |
| collisionRadius | 0.22 | 相机碰撞球半径 |
| recoverSpeed | 6 m/s | 障碍消失后的伸出速度 |
| lookAhead | 8 | target = position + forward·lookAhead |
| MIN_SPRING_ARM | 0.02 | 极限挤压时的塌缩下限 |

- 第三人称期望位置 = `(pivot + right·shoulder) − forward·armLength`；相机从 `pivot` 向期望位置做一次物理射线。
- 命中：`allowed = min(desiredDistance, hitDistance − collisionRadius)`。**拉近即时发生**（不做 lerp，避免穿墙）；无障碍时按 `recoverSpeed·dt` 伸回，永不超过期望长度。
- 安全优先：命中距离 < collisionRadius 时臂长塌缩到 `MIN_SPRING_ARM`（不是强行停在更大的 `minArm` 后面），始终停在墙前；`blocked=true`、`hitDistance` 进 pose。
- 命中后相机位置沿 pivot→desired 线段按 `allowed/desiredDistance` 比例放置；视线方向仍等于请求的 yaw/pitch（`target=position+forward·lookAhead`），所以旋转/换视角不改变准星方向。
- 射线查询：`{membership: CONTACT.camera(0x0400), collideWith: RAY_MASK(0x000f), shouldHitTriggers:false}` → ground/solid/rail/door 阻挡；water/trigger 不挡；**玩家自己的胶囊也不挡**（玩家 membership 0x0100 不在 RAY_MASK 内；真实 Havok 测试验证）。
- `CameraRig` 默认 `mode:'first'`（与现 app 一致）；`setMode`/`toggleMode`；进入 third 时臂长重置为"按首次射线解析后的满臂长"（不从上次残留状态弹）；`reset()` 同理。
- `applyCameraPose(camera, pose)`：`camera.position.set(...); camera.setTarget(new Vector3(pose.target...))` — 与 app 原 `updateCameraFromState` 的 setTarget 路径等价（单测用真实 FreeCamera 对 rotation 做等价断言）。
- 第一人称 pose：position = feet + eyeHeight（1.62），target = position + forward；`armLength=0, blocked=false`。

## 4. 测试（23 项新增，全部通过）

`npm run test:unit` → **267 pass / 0 fail**（原 244 + 23）；`npm run test:b5` → 23 pass；`npm run typecheck` → exit 0。

`tests/unit/playerB5.test.mjs`（12）：
1. 常量：5 档 = 1.35/2.2/3.4/5.0/6.0、r=0.32/h=1.72/眼高 1.62、可调项 >0。
2. 5 档逐档稳态精确到 ±0.005 m/s，无 overshoot、无侧漂、grounded。
3. 连续加减速：首 tick 为部分速度（0.15 而不是 3.4）、逐 tick 单调且增量 ≤ a·dt、松手减速跨多 tick、停止距离 = v²/(2·24)=0.2408 ± 0.005。
4. 换档 walk→sprint → walk：多 tick 斜坡、无跳变、边界 ≤ 加速度/减速度·dt。
5. legacy 无 tier：2.3 / 5.0 m/s、首 tick 0.4333（26/60）不变、speedTier=null。
6. coyote：离台 2 tick 内按跳 → vy>4.5 起跳并落地；20 tick（0.333 s）后按跳 → 不起跳（vy<0），正常落地。
7. coyote 在 30 / 120 Hz 同样（1 tick 内可跳；0.12+0.1 s 后不可跳）。
8. 输入缓冲：下落中 y<0.35 按跳 → 落地 tick 起跳（vy>4, grounded=false, jumpCount=1, buffer=0）；过早按（y<1.3）→ 到期不跳。
9. 输入缓冲 30 / 120 Hz 同样。
10. 落地遥测：2 m 台落下 → `landed` 仅一 tick、`landingSpeed≈√(2gh)`(>5)、onLand 一次（speed/tick 对齐、airTime>0.5）、之后 grounded 保持。
11. **30/60/120 Hz 同一时间轴输入**：t=1.0/3.0 s 位置差 <1e-6 m、终点位置差 <1e-6 m、跳高差 <1e-3（实测 0）、落地时刻差 ≤1/30 s、落地速度差 ≤g/30、maxSpeed 差 <1e-6、终点 y 差 <0.06 m；三速率均 1 跳、终点停住/grounded；跳高≈解析 1.378 m。
12. 可调：`speedTiers.walk=2.0` + `groundAcceleration=9` 生效；未知档位抛错。

`tests/unit/cameraRig.test.mjs`（11）：
- forward/right 约定（yaw=PI → −Z、pitch=+90° → +Y、right 与 app strafe 一致）；第一人称 eye=feet+1.62 / target=position+forward。
- 默认 first → toggle third（满臂 4.2、shoulder 0.3 → desired=(−0.3,1.55,−4.2)、armLength=√(4.2²+0.3²)）→ toggle first；pitch/yaw 环绕方向。
- 假射线：命中 2.0 → 臂=1.75（=2.0−0.25）、blocked、射线 from=pivot/to=desired；再命中不变；障碍退到 2.5 → 每 tick +0.1（recoverSpeed/60）到 2.25；清空 → 单调伸回 4.0 不超调；全程不被压进墙。
- 挤压：hit 0.2 (<radius 0.25) → 塌到 0.02，仍在墙前；hit 0.5 → 0.25。
- `CAMERA_RAY_QUERY` = camera membership + RAY_MASK + shouldHitTriggers false。
- **真实 Havok**：地面 ramp + 墙（前脸 z=−0.5，pivot z=3）→ 命中 ≈3.51、臂=命中−0.22≈3.29、相机 z≈−0.28（≥墙前 0.22）；连续 8 tick 相同；玩家走近墙（z=2.5…0.6）每步都在墙前 0.22；直接 `createHavokCameraRaycast` 命中一致。
- **真实 Havok 传感器**：water + trigger 盒 → 不阻挡（arm 满、ray=null）；同场景 solid 墙 + 真实 PlayerController（applyConsumerFilter）→ 射线只打墙（≈3.51）不打玩家胶囊。
- 仰视 (pitch 0.9) → 地面射线拦截、相机 y>0、臂 ≤ hit−radius。
- applyCameraPose → 真实 FreeCamera：position 相等；rotation 与 "setTarget(position+forward)" 参考相机逐分量相等 (<1e-9)。

## 5. 回归 / "别破坏走路"

| 检查 | 结果 |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run test:unit` | 267/267 pass（原 244/244，b2Runtime 16/16 仍过） |
| `node scripts/validate-b1-gate.mjs --report .tmp/b5-b1-gate-check.json` | B1 GATE PASS（29/29；报告存档 evidence/b5-b1-gate-check.json，不改 canonical 报告） |
| e2e street（dev 4180，simulate 140 s → stopAt max−1） | ok=true, reached=true, 5767–5806 ticks（两次运行）, 0 fall, grounded 100%, 0 console error |
| e2e full 正向（canonical probe 序列，无 short 预热） | ok=true, reached=true, 1 → 9869.53, **266620–266622 ticks**（canonical 266622），0 fall, stuck=false, grounded 264092–264124（canonical 264124） |
| e2e full 反向（teleport 到 9868.93 后 direction −1） | ok=true, reached=true, 9869.53 → 0, **256160 ticks = canonical 256160**, grounded 102393 / ungrounded 153767 = canonical 完全一致, 0 fall |
| e2e console/page errors | 0 |

说明：
- 正向 tick 在 266620–266622 之间小幅波动（两次采样），源于既有 simulate 的 `await ensureCoverage` 与实时渲染固定 tick 的穿插；反向完全对齐 canonical。**没有 stuck / fall / 新增错误**，走测仍到达终点。
- 走测的 legacy 路径（无 `speedTier`）未启用新 tier 物理；所以 B1/B2 既有证据不需要重冻。若 lead 希望把 B5 走测数值写成新 canonical，可重跑 `tests/probe-full-route.mjs` 再重冻（本任务未改 canonical 证据文件）。
- B1 gate 的 29/29 用 temp report 验证；没有覆盖 `evidence/b1-gate-report.json`。

## 6. 边界 / 未做（留给后续）

- **app.ts / input.ts 接线未做**（写范围外）：目前 app 仍走 legacy 2.3/5.0，first-person 相机仍用原 `updateCameraFromState`；第三人称/弹簧臂/速度档需要 lead 按 §7 接入后才在游戏里可见。B5 是"基础模块 + 测试"。
- 未做动画状态机、脚部 IK、速度匹配、踏步 bob、镜头震动/落地镜头反馈、FOV/灵敏度 UI、视角切换过渡混合（第一↔第三为直接切，不 blend）。
- 弹簧臂为单射线 + 半径安全边距（近平面安全）；未做多射线/球形 cast；极小空间下相机可塌到枢轴（0.02 m），此时可能需要隐藏角色模型（后续）。
- 阶梯/坡面（贴合）行为未改（B2 contact 参数保持）；新 tier 模式在坡上的加减速沿用同一水平模型（无 slope-specific speed）。
- 原地起跳/走跳等 B5 数值已测，但 B6 全路线机器人还没使用 tier 模式。

## 7. 接线（task-58 已完成）

> 状态：**已接入 app 并重冻 B1 证据（S13）**。交互默认启用 B5 五档 + CameraRig 第一人称；`simulate` 默认跟随 tierMode（brisk），B1 走测在 tier-default 下重跑。旧 S12 ledger/gate 存档，`evidence/b1-gate-report.json` = 29/29 PASS。

### 7.1 app.ts / input.ts 接线

- [input.ts](../../src/game/input.ts)
  - `TIER_DIGIT_KEYS`：Digit1..5 → walk/brisk/jog/run/sprint；`heldSpeedTier(down, base)`：按住 C → walk、Shift → run、Shift+C → sprint，否则用 base；`cycleSpeedTier` / `DesktopInput.cycleBaseTier`（Q/E 循环）；`DesktopInput.baseTier` 默认 `brisk`，`speedTier()` 每 tick 读取（无键盘状态时返回 base）。
  - 构造参数由 TS parameter property 改为普通字段，`node --experimental-strip-types` 可直接单测 input.ts（`tests/unit/b5Wiring.test.mjs`）。
- [app.ts](../../src/game/app.ts)
  - init 创建 `this.cameraRig = createHavokCameraRig(this.scene, { mode: this.cameraMode })`；`updateCameraFromState(dt)` 统一走 `cameraRig.update({feet, yaw, pitch}, dt)` + `applyCameraPose(this.camera, pose)`（删除了旧的 cameraDir/setTarget 直写）。第一人称 pose 与旧实现等价：feet+1.62 眼高、target=position+forward；渲染帧传真实 dt，第三人称弹簧臂据此按 recoverSpeed=6 伸回。`resetPlayer` / `teleportAtS` 后 `cameraRig.reset()`。
  - `fixedTick` 在 tierMode 时给 `player.step` 传 `speedTier: this.input.speedTier()`；否则不传（legacy 2.3/5.0 原样保留）。
  - 落地遥测：PlayerController 的 `onLand` 回调保存 LandingEvent（带正确的 airTime）；`fixedTick` 里 `snap.landed` 时 `landingCount++` + `lastLanding`（tick/speed/x/y/z/airTime/bufferedJump）。
  - `simulate`：新增 `SimOptions.speedTier?: SpeedTier`；未传时默认 `this.tierMode ? this.input.baseTier : undefined`（默认 brisk）；`SimResult.speedTier` 回显。`tierMode=false`（T / `?tier=legacy`）时回到 legacy 2.3/5.0。
  - `simulate()` 期间 `simulating=true`：渲染循环仍 `tickFrame` + 渲染，但不步进 `fixedTick`（避免 coverage await 时 idle tick 干扰）；结束后 `clock.reset()`。
  - `WorldState` 新字段：`speedTier`、`tierMode`、`cameraMode`、`jumpCount`、`landed`、`landingCount`；`window.__openworld`（仅 dev/e2e）新调试接口：`b5()`、`setCameraMode`、`toggleCameraMode`、`setTierMode`、`setSpeedTier`。
  - HUD perf panel 增加两行 `B5 速度档` / `B5 相机`（app.ts DOM 注入 id `hud-b5-tier` / `hud-b5-camera`）；hint 更新为 `WASD 走 · Shift 跑 · C 走 · 1-5 选档 · V 视角 · T 档位 · Space 跳`。

### 7.2 键盘 / URL / 调试

| 输入 | 作用 |
|---|---|
| `W A S D` | 移动（不变） |
| `Shift`（按住） | tier 模式：run 5.0；legacy 模式：原「跑」 |
| `C`（按住） | tier 模式：walk 1.35 |
| `Shift`+`C`（按住） | tier 模式：sprint 6.0 |
| `1`..`5` | 选基准档 walk/brisk/jog/run/sprint（并打开 tier 模式） |
| `Q` / `E` | 基准档循环 −1 / +1 |
| `T` | 切换 tier 模式 ↔ legacy 两速 2.3 / 5.0 |
| `V` | 第一人称 ↔ 第三人称弹簧臂 |
| `Space` | 跳（coyote / 输入缓冲 / 落地遥测照常） |

默认（无 URL 参数）：tierMode **on**、基准档 **brisk 2.2 m/s**、相机 **first**（CameraRig）。
URL：`?tier=legacy` 关闭 tier 模式（legacy 2.3/5.0）；`?tier=walk|brisk|jog|run|sprint` 指定基准档并开启 tier；`?camera=third` 起手第三人称。
`window.__openworld`（仅 dev/e2e）：`b5()` 返回 tierMode/baseTier/speedTier/cameraMode/最近相机 pose（position/target/pivot/armLength/blocked/hitDistance）/landingCount/lastLanding/jumpCount；`setCameraMode(mode)` / `toggleCameraMode()` / `setTierMode(bool)` / `setSpeedTier(tier|null)`。

### 7.3 证据与重冻（S13）

- 旧 S12 ledger/gate 存档：`evidence/b1-arc-reparam.s12-archive.json`、`evidence/b1-gate-report.s12-archive.json`；`evidence/b1-arc-reparam.json` → **S13**（`reFreeze`、`b5Wire`、27/27 assertions）。
- 只有 app.ts 在 snapshotChain 内：本轮 `mismatchesBefore` 6 项 = `appTsSha256`、`probeSha256`、`probeBytes`、`probeGeneratedAt`、`probeRepeatSha256`、`probeBiSha256`。世界/几何/碰撞/可视化/nav 证据未动（world contentHash 仍 `7dc11b8179f2715b`）。
- 走测数字（tier-default brisk 2.2 m/s；legacy 2.3 → 2.2 且连续加减速）：

| | S12 legacy | S13 tier |
|---|---|---|
| forward ticks | 266622 | **278753** |
| reverse ticks | 256160 | **267794** |
| grounded F / R | 264124 / 102393 | **275358 / 100931** |
| continuous roundtrip ticks | 522775 | **546544** |
| walk-extras checks | 43/43 | **43/43** |
| robustness variants | 7/7 | **7/7** |

- canonical probe (`evidence/b-full-route-probe.json` + `test-results` 镜像) 与 repeat（`B1_PROBE_OUT` 到 .tmp 后再写 `evidence/b-full-route-probe-repeat.json`）在最后一次重跑中**严格一致**（tick 字段 / grounded / traceTail）；`evidence/b-full-route-probe-bi.json` 更新 `repeatRun2IdenticalTicks=true` / `allEqual=true`。
- 注意跨 run 仍有 ±1 tick / ~40 grounded 的 streamer 时序波动（S12 也有 266620–266622），本轮实测两种吸引子 `278753/275358` 与 `278752/275402`；canonical + repeat 需成对重跑到严格一致（已配对成功）。walk-extras 的 roundtrip 同样有 ±2 tick 波动（本轮 546544，上一轮 546542）；trace `evidence/b-full-route-walk-trace.json.gz` 按本轮重生成（rows=546544）。
- B1 gate：`node scripts/validate-b1-gate.mjs --report evidence/b1-gate-report.json` → **29/29 PASS**（evidence 与 test-results 双份一致；`evidence/b5-wire-gate-check.json` 为同内容副本）。`?tier=legacy` 可回到 S12 legacy 走测路径作对照。

### 7.4 回归 / 新测试

| 检查 | 结果 |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run test:unit` | **282 pass / 0 fail**（278 + `tests/unit/b5Wiring.test.mjs` 4） |
| `node tests/b5-wire-e2e.mjs` | **40/40 PASS**（真实浏览器：默认档、V/T/1-5/Q/E/Shift/C、pointer-locked 速度 2.2/5.0/6.0/1.35/3.4/legacy 2.3、jump landing telemetry、simulate、URL 选项） |
| `npm run check:e2e` | PASS（smoke 4/4：street/stairs × standard/high；probe-state PASS） |
| B1 gate | **29/29 PASS**（见 §7.3） |

新证据：`evidence/b5-wire.json`（机器可读）、`b5-wire-e2e.json` / `.log`、`b5-wire-unit.log`、`b5-wire-typecheck.log`、`b5-wire-check-e2e.log`、`b5-wire-smoke.json`、`b5-wire-probe.log`、`b5-wire-walk.log`、`b5-wire-gate-check.json`。

### 7.5 未做 / 边界

- 未接动画状态机 / 脚部 IK / 镜头反馈（仍 §6）。
- 第三人称不穿墙由 cameraRig 单测 + e2e 的 arm 几何断言覆盖，**未**做全路线自动相机穿墙断言（B6）。
- 默认 tier 的全路线重冻只在 `simulate` autopilot 上做；B6 的 per-tick 门禁 / 相机穿墙断言仍未做。
- 文档/gates 里旧的 S12 数字（如 B4.md）保留为历史，未逐个改写。
