# 全景精修 W5 — 跑动小起伏不再触发跳动动画（pano-loco-smooth / task-114）

日期：2026-12-20 · 负责人：pano-loco-smooth · 状态：DONE（unit / e2e / QA 全部通过；未跑 gate，未 git）

## 1. 结论（TL;DR）

- **现象**：3 人称 `tier=run`（5.0 m/s）沿 full 路线跑 9,557 m，出现 **820 次** `run → fall → land` 抖动：
  `fall` 2,028 tick、`land` 5,044 tick（占 6.0%），全部播放 **Jump** 片段（`fall`/`land` 都绑 `Jump`）；
  0 次真正 jump 状态。stairs 下坡跑更糟：1803 tick 中 1647 tick 是 fall、56 次硬落地（landingSpeed 4.7–5.7 m/s）。
- **root cause（两层）**：
  1. **Babylon 支撑壳边界抖动**：`keepDistance + keepContactTolerance = 0.03 + 0.12 = 0.15 m` 是 proximity 接触壳；
     角色在壳沿（gap 0.147–0.15）被 `checkSupport` 判 SUPPORTED 后，solver 不会把它往地面拉（grounded 时 `moveVy=0`）。
     路面只要轻微下坡/横坡/台阶棱，gap 漂到 ≥0.15 → manifold 被清空 → `checkSupport=UNSUPPORTED` → `PlayerController.contact=false`；
     3–5 tick 后下落把 gap 补回 <0.15 → `landed=true`（landingSpeed≈0.33–0.65）→ `land` 保持 8 tick。
     **循环 ~8–12 tick 一次**（deep trace: s=6338.33 平路 slope −0.4°，d=0.1498 → `manifoldAfter=[]` → sup=0 ×3 → land）。
  2. **动画层**：`tickAnimation` 收到 `grounded:false` 立刻 `fall`；任何 `landed` cue 立刻 `land`——两者 clip 都是 Jump；
     没有任何 grounding 容差/滞回。`isJump` 又只凭单 tick `verticalSpeed > jumpRiseSpeed`。
- **修复（两层，真跳保留）**：
  - `PlayerController`：raycast 地面探针（`probe×RAY_MASK`，仅 walkable normal）+ **support tolerance 0.3 m** +
    **hover-gap hysteresis**（>0.115 开始回落到 0.10 目标，3 m/s 限速，带持续回落 latch）+ 法线校正 gap；
    **陡坡只在明显下坡时启用**（`allowGroundFollow`），上坡/陡坡保持原始 Babylon 行为（避免 ramp 折面卡死）。
  - `AvatarVisual`：**grounding tolerance 0.1 s**（≤6 tick 的短暂失地不切 fall/land，吞掉随之而来的 landed cue、
    不触发 landing 事件）+ **sustained-rise jump gate 0.03 s**（向上速度需持续 ≥2 tick 才算 jump；单 tick 竖直尖刺不算跳）。
- **效果**（真实 app 60 Hz simulate，全路线 330→9887，20 段）：

| 指标 | 基线 run | 修复后 run |
|---|---:|---:|
| 总 tick | 119,205 | 119,224 |
| 动画进入 fall/jump/land 的 transition | 1,641 | **0** |
| fall tick | 2,028 | **0** |
| land tick | 5,044 | **4**（仅 teleport 落地残留） |
| 物理 grounded=false runs | 820 | 48（全在陡坡上坡，动画已被容差吸收） |
| 物理 landing 事件 | 820 | 48（同上） |

- **QA Q-09**：baseline literal 12/89（77 个方向性 grounded 失败，Q09-R1 waived） → **修复后 literal 89/89、0 失败**；
  stairs 上/下、seam 双向、portal 全部 1.0 grounded。Q09-R1 waiver 不再触发；Q05-G1a 保留（270 hits 未动）。
- **真跳保留**：e2e 用真实 Space：jumpCount 0→1，动画状态 jump 30 tick → fall 33 → land 15 → idle；
  b5-wire-e2e 40/40（jump.counted / landingTelemetry speed 5.264 / airTime 1.067 均过）。

## 2. 复现（基线证据）

- `evidence/pano-polish-loco/scan-full-run-baseline.json`：`scan-full.mjs --tier run --from 330 --to 9887 --step 500`，
  20 段 119,205 tick，820 runs / 820 landings / 1641 次进 fall/land transition。run 长度：1–2 tick 486、3–5 tick 333、6–10 tick 1。
  热点：6038–6375（平路，255+128 次）、8389–8556（stairs）、9087–9200 等。
- `evidence/pano-polish-loco/trace-baseline-stairs-8251-8400-run.json`：上坡跑 2136 tick，11 ungrounded tick / 6 runs，
  48 land tick，6 次 landing（landingSpeed 0.327），全部 Jump clip。
- `evidence/pano-polish-loco/trace-baseline-stairs-down-8400-8251-run.json`：下坡跑 1803 tick，
  `fall:1647 land:136`，56 次 landed，landingSpeed 4.74–5.72 m/s。
- `deep-6338.json` / `deep-8327.json`：逐 tick support/manifold/位置深探；
  路径：`s=6338.33` 平路 d=0.1498→0.15 边界丢 manifold；`s=8327` 上坡 d=0.1497 后 `manifoldAfter=[]`。
- `y-probe.mjs`：平地上 resting gap 取决于出生/落地时的 gap（初始 0.1 就停在 0.1；落地首次接触在 0.147–0.15 → 停在壳沿）。

## 3. Root Cause 细节

1. `PlayerController.step()` 的 `contact = supported && this.vy <= 0`，`supported` 来自 `controller.checkSupport(dt, DOWN)`；
   checkSupport 只使用上一步 `integrate` 留下的 manifold。manifold 是对 `keepDistance + keepContactTolerance = 0.15 m` 的 proximity 查询结果。
2. grounded 时 `this.vy=0; moveVy=0`，`integrate` 只做水平位移——**没有任何向下贴地**（solver 不会把已 supported 的 capsule 往下拉）。
   因此落地/滑行后 capsule 一直悬浮在 gap≈0.147–0.15（等于接触壳半径）。
3. 只要前方地面比脚下低 ~1 mm（平路纵坡 0.4° 即 0.0008 m/tick）或横向有 camber，gap 超过 0.15 → proximity 0 命中 →
   `_updateManifold` 清空 → 下一 tick `checkSupport=UNSUPPORTED` → `contact=false` → gravity 让胶囊下落；
   3–5 tick 后 gap 回到 0.147 → `supported=true` → `landedThisTick=true`（landingSpeed 0.327–0.65）→ `enterLand()`。
4. `tickAnimation`：`grounded:false` 且 `verticalSpeed=-0.1635 ≤ jumpRiseSpeed` → `fall`（clip=Jump）；
   `landed:true` → `land`（clip=Jump，`landSoftDuration 0.12 s` ≈ 8 tick）→ 回 run → 8–12 tick 后重复。
   即用户看到的“稍微不平就跳一下/一蹲”：**不是 jump 状态，而是 fall/land 复用 Jump clip**（`DEFAULT_CLIP_BINDINGS.fall=land='Jump'`）。
5. 下坡更糟：5 m/s 下坡每 tick 地面掉 0.042 m，越过 0.15 后要落 30–35 tick（0.55 s，2.7 m）才再次接触 → 硬 landing → land。

## 4. 修复设计（代码）

### 4.1 `src/game/playerController.ts`

- 新 `PlayerTuning` 字段（默认）：`groundSupportTolerance: 0.3`（m，失地时探针的最大垂直距离）、
  `groundFollowThreshold: 0.115` / `groundFollowGap: 0.1`（m，滞回带）、`groundFollowRate: 3.0`（m/s）。
- `probeGround(maxDistance)`（L452）：`scene.getPhysicsEngine().raycast(feet+0.05 → feet−maxDistance, {membership: CONTACT.probe, collideWith: RAY_MASK, shouldHitTriggers:false})`；
  只有 `normalY >= controller.maxSlopeCosine`（cos50°）才接受。
- `surfaceGap(vGap, normalY)`（L474）：用支撑面法线把垂直射线 gap 换算为近似 shape gap（`ny*(vGap+r)-r`，r=0.32），
  避免陡坡上按垂直距离过度下压（曾把 Q09 jin-shibapan 压进 >50° 折面卡住）。
- **support tolerance / 重新贴地**（L315 起）：若 `checkSupport` 失地、上一 tick grounded、vy≤0、非 jump 按下、`allowGroundFollow`：
  raycast 到 walkable 地面（≤0.3 m）→ 把胶囊下放到 `groundFollowGap` 对应的 gap，并强制 `supported=true`（**不产生 landed / landingSpeed / fall**）。
- **ground follow 滞回**（L492 `followGround`）：每个 grounded tick 在 gap > 0.115 时开始向下回落到 0.10，速度≤3.0 m/s；
  用 `settlingGround` latch 继续到 0.10 才停（避免不同 tickRate 停在阈值下不同高度）；仅当 grounded 才跑。
- **`allowGroundFollow`**（L485）：`normal.y >= 0.95`（平地/缓坡）总是允许；陡坡（stairs，normal.y≈0.9）只在**明显下坡**
  `v·n_horizontal > 0.3` 时允许。上坡陡坡保持原始 Babylon 接触行为——否则在 `jin-shibapan` 的折面（s≈8860/8886）会卡死（已实测复现）。
- 无 app.ts 改动；默认调参对平地的原地/跳跃行为保持原样（unit playerB5 未改一行通过）。

### 4.2 `src/game/avatarVisual.ts`

- `AvatarVisualCoreOptions` 新增：`groundingGraceSeconds?: number`（默认 **0.1 s**，0=关）、`jumpRiseConfirmSeconds?: number`（默认 **0.03 s**，0=关）。
- `updateFromPlayer` 在喂 `tickAnimation` 之前做 **grounding conditioner**（L~780–828）：
  * 连续 `grounded:false` 且非上升、且状态不是 jump/fall → 累计 `groundLossElapsed`；≤0.1 s 时按 grounded 喂入（**不进 fall**）；
    恢复 grounded 时若 `toleratedGroundLoss` 为真 → **吞掉 landed**（不进 land，不出 landing 事件），并清 latch。
  * `rising = sample.vy > tuning.jumpRiseSpeed`：`riseElapsed` 连续累计；≥0.03 s 才 `jumpConfirmed`（**持续竖直速度才判 jump**），
    否则短暂上升被当作容差（不跳）。真实跳跃 vy=5.2：第 2 个 tick 进 jump（晚 1 tick≈17 ms）。
  * 失地超过 0.1 s 或 jumpConfirmed → 照旧进入 fall/jump → land；land 之后状态照旧。
  * `groundingGraceSeconds:0` / `jumpRiseConfirmSeconds:0` 可恢复旧行为（有单测）。

### 4.3 测试改动

- `tests/unit/avatarVisual.test.mjs`：原 jump 单测改为“第 1 个 rising tick 仍 idle、第 2 个 tick 进 jump”（W5 持续上升门槛）；
  新增 4 条：W5 1–2 tick 失地保持 Run（无 jump/fall/land，无 landing 事件）；>0.1 s 仍 fall→land；grace=0 恢复立即 fall；
  jump gate（单 tick 上升不跳 / 持续上升才跳 / confirm=0 恢复）。
- `tests/unit/playerB5.test.mjs`：**未做最终改动**（曾试改 jumpH baseline，已还原）；12/12 通过。
- 新 e2e：`tests/polish-loco-smooth-e2e.mjs`（见 §6）。
- 新增探针/扫描脚本（只读 app，不改 app.ts）：`evidence/pano-polish-loco/probe-loco.mjs`、`scan-full.mjs`、`deep-probe.mjs`。

## 5. 结果

### 5.1 全路线运行扫描（`scan-full.mjs`，真实 app 60 Hz simulate，330→9887，20 段）

| tier | 总 tick | 修复前：fall/land transitions（fall tick / land tick） | 修复后：transitions（fall tick / land tick） | 物理 ungrounded runs |
|---|---:|---|---|---:|
| run 5.0 | 119,205 → 119,224 | 1641（2028 / 5044） | **0**（0 / 4*） | 820 → 48 |
| sprint 6.0 | 99,386 | — | **0**（0 / 7*） | 38 |
| brisk 2.2 | 271,220 | — | **0**（0 / 0） | 57 |

`*` 修复后 stateTicks 里的少量 land 仅出现在每个 teleport 段的起始 tick（`teleportAtS` 落地残留), 非跑动中途；
`trans`（进入 jump/fall/land 的 transition）= 0。

### 5.2 QA Q-09（`tests/b2-collider-qa.mjs`，canonical world `a55922c3543c803e`）

- before: `evidence/b2-collider-qa-canonical.json` → q09 literal `passCount=12/89`，`failedCount=77`（74 reverse_grounded + 3 down），Q09-R1 waived。
- after（`evidence/pano-polish-loco/b2-qa-after-w5-downhill.json` / `b2-physics-after-w5-downhill.json`）：
  **q09 literalPass=true，passCount=89/89，failedCount=0，reasonsHistogram={}**；seam street/stairs/full 双向 grounded 全 1.0；
  stairs down 3/3 grounded 1.0，up 0.985–1.0；portal 8/8；push pass。`waived` 仅剩 `Q05-G1a`（270 hits 未变）。
- 失败过又回滚的中间方案（留存 `b2-qa-after-w5-*.json` 仅作过程记录）：全程 follow（含上坡）→ Q09 jin-shibapan 卡死；
  rescue-only → Δy 超 0.05；陡坡完全跳过 → literal 59/89。最终：`normal.y>=0.95` 或下坡才 follow → 89/89。

### 5.3 单测 / e2e

| 项 | 结果 |
|---|---|
| `npm run test:unit` | **981 tests / 979 pass / 0 fail / 2 skipped**（含 avatarVisual 35/35、playerB5 12/12） |
| `node tests/polish-loco-smooth-e2e.mjs`（新） | **21/21 PASS** → `evidence/pano-polish-loco/w5-loco-e2e.json` + `shots/*.png` |
| `node tests/b5-wire-e2e.mjs` | **40/40 PASS** → `evidence/pano-polish-loco/b5-wire-e2e-after-w5.json` |
| `npm run typecheck` | PASS |
| `scripts/check-e2e.mjs` | 见 §5.4 |

`w5-loco-smooth-e2e` 断言（真实 app，第三人称，`?zone=full&vista=0&camera=third&tier=run`）：
- flatBumpy（6330→6370，基线 15+ 次 dropout）：无 fall/land/jump transition、ungrounded 0、run 主导（463/485），
  真实键盘 W+Shift 跑起来 speed 5.00 / tier run，截图 `shots/w5-A-flat-bumpy-run.png`。
- steepUphill（8330→8400）：ungroundedTicks=4 但 fall/land transition=0（容差吸收），run 1006 主导。
- steepDownhill（8400→8251，基线 56 landings）：ungrounded 0，无 fall/land transition，run 1780 主导。
- realJump（真实 Space）：jumpCount 0→1，jump 30 → fall 33 → land 15 tick → idle；landingCount +1；截图 `shots/w5-D-real-jump.png`。
- console/page errors = 0。

### 5.4 回归

- `node scripts/check-e2e.mjs` → **CHECK-E2E: PASS**（smoke、probe-state 通过；b6-camera-e2e 11/11；b4-npc-e2e 34/34；c-slice-e2e 309/309）。
- 注意：check-e2e 会重写它自己  自己的 evidence（b6-camera-e2e.json / b4-npc-e2e.json / c-slice-e2e.json 等）——正常回归输出。
- 汇总数字见 `evidence/pano-polish-loco/w5-summary.json`（含前后对比、QA 试错记录、source sha）。

## 6. 边界 / 未做 / 风险

- 陡坡上坡（normal.y<0.95）仍保留原始物理：仍然有少量 1–5 tick grounded 抖动（run 48 runs / brisk 57 runs），
  但动画容差已吸收（0 个 fall/land transition），视觉不播 Jump。若要 100% 消除物理 ungrounded，需改 ramp 折面几何（非 W5）。
- `groundingGraceSeconds` 会推迟 0.1 s 才进入 fall：从 0.2 m 级小坎走下去有一瞬仍跑；真实跳跃/大落差不受影响。
- 真实跳跃动画晚 1 tick（0.017 s，sustained-rise gate）。
- 未覆盖：`?vista=0` 下 s 0–330 岱庙区无碰撞（travel-guard W3 在修）；本次扫描从 s=330 起。
- 未跑 gate（按指示）；`evidence/b5-wire-e2e.json` 第一次跑 b5-wire-e2e 时被它重写过（40/40 PASS 内容），后续跑已改输出到 `evidence/pano-polish-loco/`。
- `evidence/b2-collider-qa*.json` 没有改 canonical；新 QA 报告只在 `evidence/pano-polish-loco/`。

## 7. 复现/验证命令

```powershell
# dev server: npm run dev (127.0.0.1:4180) 或 4181 preview
node tests/polish-loco-smooth-e2e.mjs                       # 21/21
node evidence/pano-polish-loco/scan-full.mjs --tier run --from 330 --to 9887 --out evidence/pano-polish-loco/scan-full-run-fix4-final.json
node tests/b2-collider-qa.mjs --world public/data/world.v2.json --report evidence/pano-polish-loco/b2-qa-after-w5-downhill.json --physics-report evidence/pano-polish-loco/b2-physics-after-w5-downhill.json
node --experimental-strip-types --test tests/unit/avatarVisual.test.mjs tests/unit/playerB5.test.mjs
node tests/b5-wire-e2e.mjs
```

## 8. 文件清单（本次 W5）

- 改：`src/game/playerController.ts`、`src/game/avatarVisual.ts`、`tests/unit/avatarVisual.test.mjs`
- 新：`tests/polish-loco-smooth-e2e.mjs`、`docs/plans/PANORAMA-POLISH-LOCO.md`、`evidence/pano-polish-loco/*`
- 未改：`src/game/app.ts`（travel-guard 在写）、`src/game/animationState.ts`、`tests/unit/playerB5.test.mjs`
