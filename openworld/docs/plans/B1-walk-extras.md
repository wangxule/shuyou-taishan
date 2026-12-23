# B1 G6 walk extras — task-33：per-tick trace / continuous round-trip / robustness

日期：2026-12-19 · 作者：b1-walk-extras（task-33） · 状态：**candidate-only（B1 gate 仍未通过：27 PASS / 0 FAIL / 2 NOT_DONE）**

本轮把 G6 的三个 extended NOT_DONE 判定从硬编码改成 **computed** 并补上实测证据：

| gate id | before | after |
|---|---|---|
| walk.perTickTrace | NOT_DONE | **PASS** |
| walk.continuousRoundTrip | NOT_DONE | **PASS** |
| walk.robustness | NOT_DONE | **PASS** |

合并后的 gate（含 task-32 b1-visual-reloft 的 G4 visual reloft）：22 PASS / 0 FAIL / 7 NOT_DONE →
**27 PASS / 0 FAIL / 2 NOT_DONE**（blockers 只剩 portals.coverage、g1.fullRouteProvenance）。B1 仍未 PASS；本轮不改 world/build/decisions。
**S6 ledger 已重冻**：evidence/b1-arc-reparam.json（sha 5089cf73…）18/18 snapshotChain hashes + 18/18 assertions；afterbypass.binding PASS。
最终 gate 报告：evidence/b1-visual-source-gate-report.json = evidence/b1-gate-report.json = test-results/b1-gate-report.json（同一字节，sha 13d735be…）。

## 0. 变更文件

| 文件 | 动作 | sha256（前 16） |
|---|---|---:|
| src/game/app.ts | 改：SimTraceRow（加 tick/x/z/cell）；SimOptions（traceEvery / fps / roundTrip / returnStopAt）；teleportAtS(s, lateral)；cellAtS() 从 world.v2 route.cells 取 cell；per-tick trace、roundTrip 原地折返、FixedStepClock 33 fps 帧节奏 | 4805877b09f25084 |
| tests/probe-full-route-walk.mjs | 新：walk extras 探针（一次连续往返 + per-tick trace gzip + 7 个 robustness 变体 + snapshot binding） | 23fb208cc91b3201 |
| scripts/validate-walk-extras.mjs | 新：walk extras 证据 validator（43 checks；--json 给 gate 调用） | d0dcb140bed198ae |
| scripts/validate-b1-gate.mjs | 改（与 task-32 共同）：顶部加 validate-walk-extras.mjs --json 子进程；G6 extras 三个 add 块改为 computed；snapshotChain map 12→18 keys；G4/visualTopmost 两段（task-32） | 4a32c71d5749f540 |
| evidence/b-full-route-walk-extras.json + test-results twin | 新：walk extras 证据（binding + roundtrip 摘要 + trace 元数据 + 7 变体结果；双份 byte-identical） | b8189eaab5f800c7 |
| evidence/b-full-route-walk-trace.json.gz | 新：连续往返 per-tick trace（jsonl+gzip，522,775 ticks，字段 tick/t/s/x/y/z/lateral/grounded/speed/cell） | d47aa87496a83378 |
| evidence/b1-arc-reparam.json | 重冻为 S6（18 snapshotChain keys + 18 assertions）；S5 存档 evidence/b1-arc-reparam.s5-archive.json | 5089cf73a1cf63ef |
| evidence/b1-gate-report.json / b1-visual-source-gate-report.json / test-results/b1-gate-report.json | 27 PASS / 0 FAIL / 2 NOT_DONE 最终报告（三份同字节）；旧 22 PASS 报告存档 evidence/b1-gate-report.s5-archive.json | 13d735beb6a8a5d9 |
| docs/plans/B1-walk-extras.md | 新：本说明 | — |

未改：scripts/build-world.mjs、world-src/decisions/*（world.v2 / full-profile / 66 GLB 属 task-32）、src/game/stairsWorld.ts、tests/probe-full-route.mjs。
canonical probe 未改文件（probeScriptSha256 不变）；其 traceTail 因 simulate() 的 trace 行新增 x/y/z/cell 字段自动带上新字段（traceTail fields: tick,t,s,x,y,z,lateral,grounded,speed,cell）。

## 1. gate 现在判定什么

### 1.1 walk.perTickTrace

gate 顶部（buildReport()）新增子进程：

    node scripts/validate-walk-extras.mjs --json

walk.perTickTrace 的 PASS 条件（任一不成立即 FAIL；证据缺失则 NOT_DONE）：

- evidence/b-full-route-walk-extras.json 的 world contentHash / worldV2Sha256 / guideSha256 / route 字段与当前快照一致；binding before/after 稳定且 ok；served==disk；
- evidence/b-full-route-walk-trace.json.gz 存在，sha256 / bytes 与 evidence.trace 元数据一致；gunzip 后 header schema=b1-walk-trace-1，fields 含 tick,t,s,x,y,z,lateral,grounded,speed,cell；
- rows === evidence.trace.rows === continuousRoundTrip.simulatedTicks（**per-tick**：tick 从 1 连续到 rows，t = tick/60）；
- 每行字段有限、grounded∈{0,1}、cell 是当前 world 的 cell id 且与四舍五入到 0.01 m 的 s 对应的 cell 一致（边界 ±0.011 m 容差）；
- s 从 1 → sMax-0.7 → 0 单调（只允许 0.011 m 舍入回差；实际 nonMonoForward=0 / nonMonoBack=0）；峰值 s ≥ sMax-1；peakTick 与 turnTick 差 ≤5；
- 66/66 cells 都访问；grounded/ungrounded 计数与 roundTrip 摘要一致；y 范围一致；
- 无 teleport：相邻 tick 的 xz 位移 max 0.0550 m（60 Hz、2.3 m/s 正常步长 ≈0.038 m；阈值 0.25 m）；max |Δs| = 1.50 m 只是 guide 的 row s 离散跳变（s 取 row 值，非插值）。

### 1.2 walk.continuousRoundTrip

app.ts 的 simulate(seconds, { roundTrip: true, stopAt, returnStopAt, lookAhead })：

- 同一次 simulate() 调用里 forward 走到 stopAt（sMax-0.7）后**原地**把 direction 翻成 -1（不 teleport、不 reset、不清速度），继续走到 s <= returnStopAt（1.0）。
- 返回 reachedTurn / turnS / turnTick / forwardTicks / returnTicks。
- probe 从初始 spawn（s≈1）调用一次：simulate(10000, { stopAt: sMax-0.7, lookAhead: 1.5, direction: 1, traceEvery: 1, roundTrip: true, returnStopAt: 1.0 })。
- PASS 条件：roundTrip.ok、reachedTurn && reachedStopAt、stuck=false、fallRespawns=0、teleports=0、direction=1、roundTrip=true；
  startS<=1.01 && endS<=1.01 && turnS>=sMax-1 && turnS-startS>0.95*sMax；
  forwardTicks+returnTicks===simulatedTicks 且 turnTick===forwardTicks；
  grounded+ungrounded===simulatedTicks；tickHz 60 / frames===simulatedTicks / clockDroppedTicks 0 / frameFps null；
  **并且** perTickTrace 段全部 ok（trace 的 xz 连续性/峰值/单调是「没有 teleport」的独立证据）。

### 1.3 walk.robustness

PASS 条件：robustness.variants 非空且每个都 ok / reachedStopAt / !stuck / fallRespawns 0 / consoleErrorsDuring 0 / pageErrorsDuring 0 / endS>=sMax-1 / startS<=1.01；
baseline（lookAhead 1.5, lateral 0）存在；lookAhead 集合 ≥2 个值且跨 1.5 两侧；lateral 正负两侧都测且实测 startLateral |≥0.5|；
33 fps 变体 frameFps===33、tickHz===60、clockDroppedTicks===0、simulatedTicks≈frames*60/33（与 baseline 差 ≤10 ticks）；robustness.allPass===true。

## 2. 实测数字（S6 final snapshot：contentHash bb500b2a8ce54973，world sha fa52b793…696，full-profile f3e1fc83…349ee）

| 量 | 值 |
|---|---:|
| sMax / rows | 9869.632718558894 / 13042 |
| continuous round trip | startS 1 → turnS 9869.5322 → endS 0（一次 simulate roundTrip=true） |
| ticks | forward 266,618 + return 256,157 = **522,775**（turnTick 266,618） |
| grounded / ungrounded | 366,475 / 156,300 |
| minY / maxY | 154.11 / 1534.14 |
| fallRespawns / stuck | 0 / false |
| teleports | 0（xz 最大逐 tick 位移 0.0550 m；无跳变） |
| per-tick trace | evidence/b-full-route-walk-trace.json.gz：7,080,375 B gz / 38,607,686 B 文本 / 522,775 行 / sha d47aa874… |
| trace fields | tick,t,s,x,y,z,lateral,grounded,speed,cell |
| cells | 66/66 visited，131 次 cell 切换 |
| validator | 43/43 checks PASS |

canonical probe（未变路径）：F 1→9869.53 = 266,618 ticks；R 9869.53→0 = 256,160 ticks；0 fall / 0 stuck / 0 console+page error。
walk extras 的 roundtrip forward 腿 266,618 ticks 与 canonical forward 完全一致。

## 3. robustness 变体明细

每个变体都先 teleportAtS(1.0, lateralOffset) 做**有记录的**起点设置（setup 记 startS / startLateral / x / z），然后 simulate(6000, { stopAt: sMax-0.7, lookAhead, ... }) 一条 full-route forward：

| id | kind | lookAhead | lateralOffset | fps | ticks | 结果 |
|---|---|---:|---:|---:|---:|---|
| baseline-la1.5 | baseline | 1.5 | 0 | — | 266,617 | ok / reached / 0 fall |
| lookAhead-1.0 | lookAhead | 1.0 | 0 | — | 266,786 | ok / reached / 0 fall |
| lookAhead-1.8 | lookAhead | 1.8 | 0 | — | 266,492 | ok / reached / 0 fall |
| lookAhead-2.0 | lookAhead | 2.0 | 0 | — | 266,397 | ok / reached / 0 fall |
| lateral-plus-0.6 | lateral | 1.5 | +0.6 | — | 266,619 | ok / reached / 0 fall |
| lateral-minus-0.6 | lateral | 1.5 | -0.6 | — | 266,636 | ok / reached / 0 fall |
| fps-33 | fps | 1.5 | 0 | 33 | 266,619（frames 146,641） | ok / reached / 0 fall |

- lateral：teleportAtS(1.0, ±0.6) 后 state().lateral 实测 ±0.59986；走 ~3 s 后 lateral 收敛到 <0.02（autopilot steerCorrection），全路线仍走完。
- 33 fps：simulate 的 fps 选项不改物理 dt（仍 FIXED_DT=1/60）：每帧用 FixedStepClock(5).take(1/33) 累积出 1 或 2 个 60 Hz tick（146,641 帧 → 266,619 ticks），clockDroppedTicks=0；simulatedTicks/frames = 1.8182 = 60/33。
- 已探明边界（未作为 PASS 声称）：lookAhead **2.5 m** 在 s=5565.92 处 stuck（146,665 ticks，lateral 0.599，0 fall；不是碰撞缺口，是前视点过大贴护栏）。所以本轮 lookAhead 鲁棒区间 = **[1.0, 2.0] m**。baseline 1.5 m 与 canonical probe 相同。
- **变体 ticks 有小幅非确定性**（例如 lookAhead-1.0 在另一次运行 266,785、fps-33 266,618）：stairsWorld 的 next-cell 加载是 fire-and-forget（void loadCell），物理 body 插入时序在浏览器会话间有轻微抖动，会改变 groundedTicks（±25 左右）与少量 ticks（±1~2）；不改变任何变体的到达/0 fall 结论。baseline 266,617、lookAhead 1.8 266,492、2.0 266,397、lateral ±0.6 稳定复现。

## 4. repeat 噪声（重要，不藏）

本轮 canonical probe run1（12:04:39Z）与 repeat run2（12:05:34Z）：
- **gate 语义的重复一致**：simulatedTicks 266,618 / 256,160、reachedStopAt、stuck、fallRespawns 全部相等；console/page errors 0/0 → walk.repeatability PASS；
- **不是 bit-identical**：groundedTicks run1 [264066, 102430] vs run2 [264091, 102421]（±25/9）；traceTail 也因此不同（x/z 差 1–2 mm 级）。
- 原因：stairsWorld 的 tickStreaming 用 void loadCell() fire-and-forget 预取下一 cell；异步 body 注入的 tick 相位在会话间不同，physics 接触状态随之微差。S5 当时两次恰好一致；task-32 换新视觉 GLB 后不再 bit-identical。
- 对应处理：evidence/b-full-route-probe-bi.json 的 repeatRun2IdenticalTicks=true（gate 语义：ticks/reached/stuck/fallRespawns 一致）；新增 repeatRun2Identity { gateLevelEqual:true, tickFieldsEqual:false, traceTailEqual:false, groundedTicksEqual:false, differingFields, groundedTicksRun1/Run2, ... } 如实记录；ledger A10 的 claim 改成 gate-level 一致并写出两边 groundedTicks；ledger.walk.repeatRun2.identicalTicks=true、strictIdenticalTicks=false。
- 没有改 gate 的 repeatability 判定（仍用 tick 语义，未放松）；也没有把 groundedTicks 说成相等。

## 5. S6 ledger 重冻

- archive：evidence/b1-arc-reparam.s5-archive.json（旧 S5 ledger）；evidence/b1-gate-report.s5-archive.json（旧 22 PASS gate report）。
- evidence/b1-arc-reparam.json（S6，sha 5089cf73…，19,430 B）：
  - inputs.final：snapshotChain 的 **18** 个 map key 全匹配（12 原 + 6 visual-source：fullVisualManifest/visualSourceAudit/visualShots/fullVisualSource/auditVisualSource/probeFullVisual）+ metadata（worldV2ContentHash bb500b2a…, worldV2GeneratedAt 12:03:28.118Z, fullProfileBytes 1,921,500, probeBytes 42,341） + extras（probeRepeatSha256 82d5fc4e…, probeBiSha256 f330e84a…, routeStationsSha256, appTsSha256 4805877b…, validateB1GateSha256 4a32c71d…, …）；
  - assertions A1–A18 全 true：A1–A15 更新 S6（含 A10 gate-level repeat 说明）、A16–A17 G4 visual reloft（170,391 v / 312,984 t / 11,373,392 B；audit 10/10；band topmost 0）、**A18 walk extras = [PASS,PASS,PASS]**。
- 最终 gate：**27 PASS / 0 FAIL / 2 NOT_DONE**；G6 7/7 PASS；evidence.snapshotChain 18/18 PASS；afterbypass.binding PASS；blockers = portals.coverage, g1.fullRouteProvenance。
- 最终报告三份同字节：evidence/b1-visual-source-gate-report.json / evidence/b1-gate-report.json / test-results/b1-gate-report.json → sha 13d735be…（53,037 B）。

## 6. 复现

    npm run typecheck                                      # 0 errors; unit 96/96 pass
    node tests/probe-full-route.mjs                        # canonical F/R probe (~56s) -> evidence + test-results twin
    B1_PROBE_OUT=.tmp/.../probe-repeat.json node tests/probe-full-route.mjs   # repeat (~51s)
    node .tmp/b1-walk-extras/write-bi.mjs                  # evidence/b-full-route-probe-repeat.json + -bi.json
    node tests/probe-full-route-walk.mjs                   # walk extras: roundtrip+trace+7 variants (~2.9min)
    node scripts/validate-walk-extras.mjs --json           # 43/43
    node .tmp/b1-visual-reloft/refreeze-ledger.mjs .tmp/b1-walk-extras/gate-postwalk-preledger.json
    node scripts/validate-b1-gate.mjs --report evidence/b1-gate-report.json

## 7. 非声称 / 限制

- **33 fps 是「显示帧节奏」**：用 FixedStepClock 把 1/33 s 帧时间折算回固定 60 Hz 物理 tick；不是真实浏览器在 33 fps 下渲染/节流的端到端测试，也不覆盖 GPU 掉帧。
- **lateral 只在起点施扰**：只测 s=1 起点 ±0.6 m 偏差后自动回中并走完全程；未做全程随机/多点横向扰动或独立键盘/手柄输入。
- lookAhead 只声明 [1.0, 2.0]；2.5 会 stuck（见 `3）。
- 本轮不改 G6 #9（正常 title→playing 入口）与 G6 #10（逐 tick 0 缺 cell 断言）；per-tick trace 的 cell 列覆盖 66/66 cells 是间接证据。
- 本轮不改 world/build/decisions；geometry 数字（sMax 9869.632718559、stepAngle 29.59、maxSlope 36.49、minRadius 1.61）与 S5 相同。
- repeat 的 groundedTicks/traceTail 非 bit-identical（见 `4），只有 gate 语义的 ticks/reached/stuck/fallRespawns 一致。
