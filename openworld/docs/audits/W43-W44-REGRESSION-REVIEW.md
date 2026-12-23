# W43/W44 回归复核 + d38126de 重绑状态（review-gates · task-159 follow-up）

> **时点**：2026-12-21 17:36–17:48 +08（09:36–09:48Z）· 响应 world-unify 的 W43/W44 广播 · 只读复核（唯一写入 = 本文件；复跑输出在 `.tmp/w42-review/`）
> **快照**：world contentHash **d38126de356a2a8b** · v2 **e6b97688d1736ecd**（822,308 B）· v3 **b9ce232115a856e8**（1,557,687 B）· v4 **48293cf9a3f9cfcf**（1,296,592 B）· union **ff9096d9165c127a** · union manifest **a86d9655b770144e** · spatial-graph **4d8808d633ad50ac** · profile **2ad6f730da7c47ac** · attractionsHash **d390f52959c70fd1** · app.ts **cb72b09b38c97bdd**（338,518 B）
> ⚠️ 审阅期间 10+ 个 owner 在同时跑 e2e：CPU 99%、chrome 50 进程 / node 16 进程（17:39 实测）。**多处新 e2e 因此超时**；本报告的“当前状态”是 17:36–17:42 的时点快照，会随重跑变化。

> **17:45 更新（最重要）**：并发退去后重跑，W34 51/51、W36 75/75、W40 67/67、W35 81/81、pano-guard 57/57 都转 PASS（先前 timeout 是并发 flake）。**剩一个真回归：W37 interiors e2e 从 b96 的 180/180 → d381 的 160/198 FAIL**（hongmen-tea 走不进；见 §5）。

## 0. 结论

**W43/W44 数据层：没发现回归。** 我独立复跑：`validate-spatial-assembly` **22/22 PASS**、`validate-w44-shoulder` **6/6 PASS**、`validate-world` v2/v3/v4 **0 errors / 0 warnings**；world/union/graph 哈希与 world-unify 广播一致。W31 e2e evidence 已绑 d381 / 87/87，W33 22/22 d381，W38 40/40 d381。

**但 current 状态还不是 “d381 重绑完成”**：
- **W41 gates 仍绑旧 world b96bf9bae2acf55e（15:39Z）**，不是 d381；`PANORAMA-W41-REBIND.md` 的 final 也是 b96bf9ba。需要按 d381 重冻（W41 重跑）。
- **unit 在 d381 上：1146 tests / 1129 pass / 9 fail / 8 skipped**（17:36 实测）。9 fail 是 W41 的 b96 hash pins + W44 语义（`navGraph.test.mjs:821` 断言 2.3m 路带，W44 13 列已 6.5m → `6.5 !== 2.3`）。
- **并发超时把 4 份 e2e evidence 写成失败**：17:38 的 `pano-w34/overview-e2e.json`(809 B)、`pano-w36/pano-w36-route-life-e2e.json`(768 B)、`pano-w37/pano-w37-interiors-e2e.json`(841 B)、`pano-polish-travel/pano-guard-e2e.json`(670 B) 都是 `page.goto: Timeout 30000ms exceeded`。**不是 W43/W44 逻辑回归**（当时 CPU 99%）；需安静后串行重跑。
- **W40 新跑 63/66**（09:38:10Z）：3 个 weather check 挂，`clear` 采样 = crowd 0.22 / lantern 1，恰是 20:30 evening 的 baseIntensity 0.22 → 像是 setClock 后 living view 还没跟上就采样（并发/时序 flake，不是数据回归）。需复跑确认。
- **还没重绑完的**：W32（b96, 9/9 旧）、W35（b96, 79/81, legacy fetch fail 2）、W39（b96, 34/34 旧）、W37/W36/W34（被 timeout 覆盖）、W40（63/66）。
- **W43/W44 的语义变化/缺口**：`navGraph` 2.3m→6.5m 需更新断言；guandimiao 整庙左移后旧 “anchor in attraction bounds” 断言失效（W43 文档已自述）；4 个 relocated onroute portal 只有 static validator 没有 e2e 走测；hongmen-arch 模型仍偏 6.77m。

## 1. 我复跑的 (d381)

| 项 | 结果 | 备注 |
|---|---:|---|
| `validate-spatial-assembly` | **22/22 PASS** | inputs: union ff9096d9 / manifest a86d9655 / graph 4d8808d6 / profile 2ad6f730 / worldV3 b9ce2321 |
| `validate-w44-shoulder`（copy→.tmp） | **6/6 PASS** | wideRamp 65/65+1 noRamp；shoulderPresent 65 chunks/162,564 tris/4,634,328 B；lateralNoVoid 95,900 samples void 0；coverage void 1.344%；smooth p99 0.19 / >0.45 81=0.39%；residual gap 577/13,909=4.148% |
| `validate-world` v2/v3/v4 | **0 errors / 0 warnings** ×3 | layerCoverage: visual 79+1 delegated, collision/nav/gameplay/audio/hlod 80; 6-layer allDelivered |
| W31 e2e evidence（world-unify 跑，09:34:48Z） | PASS 87/87 | worldContentHash d38126de, union ff9096d9, 0 console/page |
| W33 e2e（09:37:51Z） | PASS 22/22 | d381 / attractionsHash d390f529 / profile 2ad6f730 |
| W38 footik e2e（09:38:09Z） | PASS 40/40 | 绑 d381（本轮 evidence 新写） |
| W40 living e2e（09:38:10Z） | **63/66** | 3 weather fail（见 §2 R-02） |

## 2. 回归 / 风险 findings

### R-01 · 并发超时 → 4 份 e2e evidence 被写坏（待串行重跑）
- 17:38 前后：`pano-w34/overview-e2e.json`（809 B，checks=[e2e.uncaught page.goto Timeout 30000ms]）、`pano-w36/pano-w36-route-life-e2e.json`（768 B，fatal page.goto timeout，checks=[]）、`pano-w37/pano-w37-interiors-e2e.json`（841 B，checks=[fatal]）、`pano-polish-travel/pano-guard-e2e.json`（670 B，checks=[fatal]）。
- 同一时刻 CPU 99%、50 个 chrome、16 个 node；4180 能返回 200 但耗时 697ms。**判断：并发负载导致，不是 W43/W44 引入的逻辑错误**（W34/W36/W37 的旧 b96 版此前都是 51/51、180/180、W36 0 fatal）。
- 影响：这几份 evidence 现在是 FAIL（0/N），**如果 W41 直接引用 current evidence 会当 FAIL**。需要等 owner 串行重跑并通过。

### R-02 · W40 63/66 weather 失败 — 很可能是时序 flake，但必须复跑确认
- 失败：`weather.crowdDamped`（clear 0.22 / rain 0.34 / fog 0.62 / afterrain 0.96）、`weather.incenseDamped`（clear 0.16 / rain 0.31 / afterrain 0.46）、`weather.lanternsFogRain`（clear 1 / rain 0.21 / fog 0.175）。
- `weather.clearAtNoon` 过（clock=10:00, market open），但 clear 的 crowd=0.22 / lantern=1 正好等于 `livingTaishan.ts:274` 的 evening baseIntensity 0.22 / 夜间 lantern —— 像是 20:30→10:00 的 living view 尚未跟上采样。`clearV` 与 300ms 等待在 CPU 99% 下不够。
- 需在负载降下后重跑 W40（确认 66/66）；若仍 63/66 → 是 W41 triad（gameplay 作为 required layer 后 tick/顺序）或 W43/W44 引入的真实 regression，需回 world-unify。

### R-03 · W44 的 13 列宽碰撞改变了 “2.3m 路带” 的旧语义 — 单测/文档需同步
- `tests/unit/navGraph.test.mjs:793`「…all edges stay inside the 2.3 m ground band」→ `:821 assert.equal(halfWidth, 2.3)` 实得 **6.5**；`manifest.checks.corridorHalfWidthM` 也是 2.3。W44 把 route-ground ramp lats 从 ±2.3 扩到 ±6.5（`w44.wideRamp`）→ 该断言必须改成新区间（并确认 nav lanes 仍在 band 内、nav 宽度是否需要跟）。
- 同类 W41 pin 失效：`worldDatabase.test.mjs:21` 期待 b96bf9ba → actual d38126de；`pwa.test` 章节目录 hash；`W40 anchors` world hash pin；`W26 audit` hash pin 等。这些是 rebind 工作（W41），不是 W43/W44 几何 bug。

### R-04 · W43 guandimiao 侧移的旧语义：stationAnchor 不再落 attraction bounds
- W43 文档 §5.3 已自述：`stationAnchor in attraction bounds` 对 guandimiao 变为 false（整庙左移 10.5m 后 station 在路边）。W28 audit/gate 与任何用旧 anchor↔bounds 断言的测试需按新语义重绑；否则会红。
- shift 后 shell 横向 +6.78 → −3.72（距 road edge 1.42m）；bbox/anchor/views/inventory 已搬（W43 文档自述）。我的 spatial-assembly 22/22 只证明 chunk bounds/anchor grounded/capsule clear 仍 PASS（inBounds 是 chunk bounds）。

### R-05 · 4 个 relocated onroute portal 只有 static validator，没有走测 e2e
- `validate-spatial-assembly` 的 `portal.onrouteRelocated` 4/4 + `noLegacyStreetS`（clear volume 0 blocked）是静态采样（1,743 samples）。
- `tests/pano-w31-spatial-assembly-e2e.mjs:33` 的 GATE_IDS 仍只有 10 个 W27 门廊；e2e 87/87 的 `portal.gates20` 是那 10 个。**新 relocated 4 个（yitianmen-fang / kongzi-denglinchu-fang / tianjie-fang / hongmen-arch，s 1847.63/1864.62/1881.60/1903.69）没有 e2e 走穿** → 建议补 s−2→s+2 走测（hongmen-arch 是台阶段，dy 0.9）。

### R-06 · W43/W44 自己披露的残留（不是回归，但别写“完全修好”）
- **hongmen-arch 模型仍偏 6.77m**：portal 数据已 relocated，但 hongmengong 的 Portal_HongmenArch 模型节点未搬；s1896–1902 红墙贴路/corridor 隧道仍在（W43 §5.1）。
- **只搬了 guandimiao**：其余 13 side 站未侧移/平垫（W43 §5.2）。
- **路肩仍非全闭合**：lat 6.6–8 void 1.34%（515/38,320）；gap rows 577/13,909 = 4.15%；p999 1.21m / max 14.12m；shoulder 是单色 mossy rock 非贴图融合（W44 §4）。
- **体积变重**：union triangles 503,725 → **943,166**（+87%）；bytes 18.39 MB → **24.18 MB**（+31%）；proxies 2,752→2,818；**W44 后没有新的加载/内存/FPS 测量**（W44 §4.5 自述）。只记录为风险，不判回归。

## 3. 收口缺口（按 d381 重绑清单）

1. W41 重跑并重冻：gates（B1/C/D/E/F/B6）、`snapshot.worldV2` sha16 e6b97688 / v3 b9ce2321 / v4 48293cf9、app cb72b09b（现在 gates 还是 b96 的 15:39Z 版本）；`PANORAMA-W41-REBIND.md` 的 final 也要改成 d381。
2. unit re-pin：9 fail（navGraph 2.3→6.5、world hash pins、nav projection 1060d31a→新、W26/W40 anchor、pwa chapters 等）→ 改完确认 1146 tests / 0 fail / 8 skip。
3. 串行重跑被并发超时写坏的：W34 51/51、W36（新 e2e）、W37 180/180、pano-guard 54/54；以及 W40 66/66、W32 9/9、W35 81/81、W39 34/34。
4. 语义重绑：navGraph 3m→6.5m band、guandimiao anchor↔bounds（W28）；建议补 4 relocated portal 的走测 e2e。
5. W45（单一大静态网格）开工前注意 W44 的 4.15% gap + 1.34% void + 体积增长作为输入。

## 4. 时点证据状态（17:42 +08）

| evidence | gen | bound | 结果 |
|---|---|---|---|
| pano-w31 e2e | 09:34:48Z | d381 | 87/87 PASS |
| pano-w33 e2e | 09:37:51Z | d381 | 22/22 PASS |
| pano-w38 e2e | 09:38:09Z | d381 | 40/40 PASS |
| pano-w40 e2e | 09:38:10Z | d381 | 63/66（3 weather，疑 flake） |
| pano-w34 e2e | 09:38:42Z | — | FAIL: page.goto timeout（809 B） |
| pano-w36 route-life e2e | 09:37:51Z | d381 | FAIL: page.goto timeout（768 B） |
| pano-w37 interiors e2e | 09:37:44Z | d381 | FAIL: page.goto timeout（841 B） |
| pano-guard e2e | 09:38:13Z | — | FAIL: page.goto timeout（670 B） |
| pano-w32 gongbei e2e | 07:42:06Z | b96 | 9/9（旧） |
| pano-w35 hike e2e | 08:32:19Z | b96 | 79/81（legacy fetch 2 fail） |
| pano-w39 layers e2e | 07:47:29Z | b96 | 34/34（旧） |
| gates C/D/E/F/B6/B1 | 07:39Z | b96 | 旧（15:39 版，非 d381） |
| unit | 17:36 实测 | d381 | 1146 / 1129 pass / 9 fail / 8 skip (exit 1) |

_复核到此。数据层 W43/W44 未见回归；主要是并发超时/旧 pin/语义重绑的收口工作。后续以 W41 重冻后的状态为准。_

## 5. 17:45 更新 — 并发退去后的重跑结果（重要）

| evidence | 17:42 时点 | 现在 | 结论 |
|---|---|---|---|
| pano-w34 overview | timeout FAIL 809B | **51/51 PASS**（09:43:46Z） | 并发超时；重跑 PASS |
| pano-w36 route-life | timeout FAIL 768B | **75/75 PASS**（09:39:13Z） | 并发超时；重跑 PASS |
| pano-w40 living | 63/66（3 weather） | **67/67 PASS**（09:40:09Z） | 时序 flake；重跑 PASS |
| pano-w35 hike | 79/81（旧 b96） | **81/81 PASS**（09:43:19Z） | 重跑 PASS（d381） |
| pano-guard | 54/56（2 recoveries） | **57/57 PASS**（09:44:47Z） | 重跑 PASS（前次 flake） |
| pano-w33 slope | 22/22 | 22/22 PASS | d381，已确认 |
| pano-w38 footik | 40/40 | 40/40 PASS | d381，已确认 |
| pano-w31 e2e | 87/87 | 87/87 PASS | d381，已确认 |
| pano-w32 gongbei | 9/9（b96） | 未重跑 | 待 |
| pano-w39 layers | 34/34（b96） | 未重跑 | 待 |
| **pano-w37 interiors** | timeout 841B → **160/198** | **160/198 FAIL**（09:42:30Z） | **真回归**（见下） |

### W37 回归细节（W43/W44 引入；请 world-unify + content-interiors 看）

- 最新 `evidence/pano-w37/pano-w37-interiors-e2e.json`：d381（w2sha16 e6b97688 / w4sha16 48293cf9），**passed 160 / failed 38**；0 console/page errors。
- 失败分布：`w37-hongmen-tea` 7 · `w37-hutian-tea` 7 · `w37-yunbu-tea` 7 · `w37-tianjie-inn` 7 · `w37-yuhuang-hall` 7 · `quest` 3 = 38；`w37-tangmoya-study` 全过。
- 第一处：`w37-hongmen-tea.walkedInThroughDoor` — 600 ticks 仍 `insideAt:-1`，end local `{a:0,b:-1.17}`，`y=240.33`（floorY 240.44）；trace 从 tick 440 起一直卡在 `(a0,b-1.17,y240.33)`。`floorYReached`/`insideFlagSet`/`promptInsideAvailable`/`audioInteriorScene`/`usedInteractions`/`w37CodexUnlocked` 连带 6 fail。
- 另外 4 个内景的 7 fail 都是 `interact.3..9.visit` 的 `available:false, reason:conditions` / quest `notStarted` → 因为 hongmen 的 `int.w37.quest.take` 没发生（quest 没有开始）的**级联**；tangmoya 不依赖该 quest，所以过。
- **可能根因（我的探针，待 owner 确认）**：W44 13 列 `route-ground` ramp 现在盖到了 hongmen-tea 的室内 footprint（它位于 lateral 2.2、唯一有一步台阶的内景）。用旧 union（e2e-dist 的 790d，W41 时）vs 新 union（ff9096d9）在 hongmen localFrame 下采样：`b=0.2..1.2` 处 old=`landmark-ground-terrace` ≈ 239.7–239.8（比 floorY 低），new=`route-ground` ≈ 240.17–240.32（**高 +0.49..+0.55 m**，仍比 floorY 240.44 低 0.12–0.2）；门口 `b=0` 仍是 route-ground 240.236。即新宽 ramp 与 interior step（b −1.5..−0.9，top 240.29）/ floor (240.44) 在门口叠了。旧 union（b96 时）W37 e2e 180/180 PASS（W41 extras 记录），所以这是 d381 新引入。
- 建议：世界侧把 interior footprint 从 13 列 wide ramp 里排除/保持原 terraces（`build-walkable-union` 按 W37 cells 的 bounds 挖掉 ramp 或压到 floor 下）；或在 W37 interior 侧调整 step/floor；改完串行重跑 W37 e2e。
- 也顺便核对：W37 **static-audit 182/182 仍过**（09:36:44Z）——它是静态几何，抓不到 dynamic capsule 被 ramp/step 卡住；W37 e2e 才能。

**17:45 收口状态**：除 W37 回归外，其他重跑均 PASS；仍待：W32/W39 重跑、gates/unit 按 d381 重冻（现在仍是 b96/15:39Z）、W41 文档 final 改 d381。

### 17:47 根因确认（content-interiors）

- content-interiors 定位：`_tryStepUp` 的 down-cast 命中 floor 前缘，normal=[0.76,0.59,−0.27] → dot up=0.59 < maxSlopeCosine 0.6428 → 拒 step-up；`maxStepHeight 0.4` 与摘除 step collider 都无效。W44 只把房内 `b≥0.3` 的 union ground 从 239.7 抬到 240.2（approach/step 带未变）。
- 与我的采样一致（W44 13 列 ramp 盖进 hongmen room footprint）。处置：等 world-unify 修 W44 wide ramp（把 interior footprint 排除/压低），或 content-interiors 调 hongmen floor/ramp；之后串行重跑 W37 e2e。

### 17:50 后记 — world-unify 已落 W44 interior carve（新 world，非 d381）

- `scripts/build-walkable-union.mjs:474-512` 加了 “W43/W44 regression fix: W37 interior footprint carve”：13 列 route-ground 按 W37 localFrame `a ±2.25 / b −0.95..5.65` 裁掉 6 个内景 footprint 内的三角（减 6 个 shoulder chunk）。
- 新哈希（17:49–17:50 重烘）：world contentHash **9df59574be3c03b5** · v2 **1ab79fb8be77efdc**（822,137 B）· v3 **d5f2478421585a15** · v4 **1c321286b615dcf9** · union **8dd39e3eb9021b13** · graph **064208dfd77ceb2b** · fullProfile 2ad6f730（未变）。
- `evidence/pano-w43/spatial-assembly.json`（09:49:30Z）**22/22 PASS**（新 inputs）。`evidence/pano-w44/shoulder-validation.json`（09:49:42Z）**5/6**：`w44.shoulderPresent` 失败，因为 validator 仍期待 65 chunks，而 carve 后是 **59 chunks**（145,866 tris / 4,159,324 B）→ world-unify 正在同步改 validator。
- 17:50:20Z union/spatial-graph/shoulder manifest 再次被重写（世界仍在动）。**W37 e2e 还没重跑**（仍是 17:42:30 的 160/198 FAIL）。重烘结束后需重跑 W37 e2e 确认 180/180，再按 9df59574 重冻 gates/unit。

## 6. FINAL FREEZE `7f3e49703f64a675`（18:02–18:06 复核）

- world-unify 宣布 FINAL FREEZE；我复核哈希：world contentHash **7f3e49703f64a675** · v2 **7d86fae143ced9dd**（822,131 B）· v3 **4abe160361ffa590**（1,557,456 B）· v4 **8e45947551f709cc**（1,296,415 B）· union **a574dcb593ac1459**（manifest **bf21c8c1ed493af5**）· graph **5e4bf06b0d75a01c** · profile 2ad6f730da7c47ac · shoulder manifest 9293e951a7a993df（59 chunks）。
- 我复跑（只读）：`validate-spatial-assembly` **22/22 PASS**（inputs union a574dcb5 / manifest bf21c8c1 / graph 5e4bf06b / worldV3 4abe1603）；`validate-w44-shoulder` **6/6 PASS**（59 chunks / 145,866 tris / 4,159,324 B；gap 550/12,498=4.401%；p99 0.191m）；`validate-world` v2/v3/v4 **0 errors/0 warnings**。
- 修复落地：6 个 W37 interior chunk（full-009/027/036/059/062/063）回退 3 列 route-ground（不生成 shoulder）；W26 boundary wall 3 段退让（proxies 54→51）；nav half-width 从 nav 配置读（2.3/2.7）不取 6.5 列。
- **W37 e2e 180/180 PASS**（17:55–17:57，绑 7f3e），**W31 e2e 88/88 PASS**（18:01:57，绑 7f3e / union a574dcb5）。W31 新增 `portal.relocatedStreet4`：4/4 W43 relocated street portals 走穿 s−8→s+8→s−8，0 fall/not stuck → **我之前 R-05 的走测缺口已补上**。
- 仍待（18:04 时点）：gates（C/D/E/F/B6/B1）还是 15:39Z 的 **b96bf9ba** 版本；unit 也还是 b96 pin。W33/W38/W40/W34/W35/W36 的 e2e 仍是 **d381** 绑定（W39/W32 仍是 b96）→ owner 正在重跑；W41/pano-gate-rebind 运行中。
- 残留（未变）：hongmen-arch 模型 6.77m 偏移；13 个 side 站未搬；W44 gap 4.40% / void 1.454%（6.6–8）/ p999 1.21m / max 14.12m；union 体积 ~25.0 MB（+36% vs W31 18.39MB）。
- 待 W41 完成后按 7f3e 重冻 gates/unit + 全 e2e；再重跑本复核清单即可。

### 18:06 后记 — “FINAL FREEZE 7f3e” 在 ~1 分钟后被重烘覆盖，实际当前是 f6e2015b

- 18:03:30 `scripts/build-world-v4.mjs` 被改 → `evidence/pano-w31/world-v4-build.json`: before 7f3e4970 → 69259abc → `evidence/pano-w43/rebind.json` 7a69ad99 → world **f6e2015b946a7019**（18:03:37 落盘，之后稳定 >2 分钟）。
- 当前值：v2 **b497cd842ed6efd1**（819,094 B）· v3 **272fc286346888f9**（1,553,459 B）· v4 **01bb61fdc1c42264**（1,293,378 B）· union **a574dcb593ac1459** / manifest **bf21c8c1ed493af5** · graph **5e4bf06b0d75a01c**（union/graph 未变）。
- owners 已转向 f6e2015b：w40 living anchors/unit/e2e（18:04:49 起）、w37 三个 world-validation、w33 audit、w44 shoulder-validation（6/6，inputs worldContentHash f6e2015b）、spatial-assembly 10:04:04（worldV3 272fc286）22/22；18:06:41 一批 unit pins 正在更新。
- 7f3e 的 evidence 作废：W37 180/180（09:55）与 W31 88/88（10:01:57）都是 7f3e 绑定；W37 在 10:01:20 的 rerun 只跑了 4 个内景就 `fatal: layer attempt timed out after 15000ms`（90/91）→ 需静默重跑。
- gates 仍 15:39Z b96（未重冻）；unit 也仍待新 pin。**请 lead/world-unify 确认最终是 f6e2015b（7f3e 已被重烘覆盖）并统一告知。**

### 18:12 — W37 f6e 重绑已确认；其它 owner 陆续 f6e；W35 因 4174 关闭失败

- content-interiors：W37 在 FINAL **f6e2015b** 上 **e2e 180/180 PASS**（10:08:31Z；w2sha16 b497cd84 / w4sha16 01bb61fd）、static 182/182、unit 9/9、validate-world v2/v3/v4 PASS、tsc 0；`final-rebind.json` 记 history 4b4daf39→d38126de→7f3e4970→f6e2015b。我核了 e2e 180/0 与 9/9 log。
- 18:09–18:11 其它也刷新到 f6e：W31 **88/88**（18:11:04）、W33 22/22、W38 40/40、W40 67/67、W34 51/51、W36 75/75。
- **W35 = 54/62 FAIL**（18:09:21，f6e）：8 fail 里含 `fatal: page.goto Timeout` @4174（旧站）、home links to 4174、pointerLock/look/key 等；我测 4174 当前为 **DOWN**（3s 超时）→ 是旧站 4174 没起的环境问题（d381 时 81/81），需起 4174 后重跑。另 `boot.worldContentHashMatches` 报 loaded f6e vs file 7f3e（WORLD_META 来自旧值/旧进程），同属该次混乱重跑，需重跑确认。
- 仍未更新：W39、W32（还是 b96）；gates 仍 15:39Z b96（18:12 仍未动）。

## 7. FINAL #3 · `4c379caa9a1961fb`（W44 switchback guard，18:45–18:47 复核）

- world-unify/lead 宣布 FINAL #3：contentHash **4c379caa9a1961fb** · v2 **6f4e59fe55e79612**（818,559 B）· v3 **8afb39dc21c2df56**（1,552,755 B）· v4 **3bc18dec62abe2dd**（1,292,843 B）· union **58aed72b75d9fc0d**（manifest **c6870a339dfcc52d**）· graph **25ab59c4d474125e** · attr c7eecebe · shoulder manifest **82e1825a3d2bd9ca**（58 chunks / 143,106 tris / 4,080,608 B）· profile 2ad6f730。
- 修复：full-061 hairpin 上层支路 s9223–9232 与下层 s9116.6 仅 6.9–9.8m，13 列 wide ramp 盖住下层（W41 after-bypass 4 flagged / 1 zone）→ **full-061 整 chunk 回退 3 列 ramp + 无 shoulder**（与 6 个 W37 protected chunk 同法）→ protected 7 chunks、wide 58、noRamp 1。
- 我核：after-bypass `flagged 0 / zones 0`（`world-src/route-audit/after-bypass-audit.json` 18:44:52）；复跑 `validate-spatial-assembly` **22/22 PASS**（inputs union 58aed72b / manifest c6870a33 / graph 25ab59c4 / worldV3 8afb39dc）· `validate-w44-shoulder` **6/6 PASS**（gap 496/12,239=4.053%）· `validate-world` v2/v3/v4 **0 errors/0 warnings**。
- 证据：W31 e2e **88/88**（10:42:19Z，4c37）· W37 e2e **180/180**（10:43:35Z，4c37：w2 6f4e59fe / w4 3bc18dec）；spatial 22/22、shoulder 6/6（10:40Z，4c37）。W32 等 owner 18:46 起还在重跑。
- 仍待：**gates 仍 15:39Z b96**（18:46 时未动）→ W41 需按 4c37 重冻（ledger/unit pins）；W33/W34/W35/W36/W38/W39/W40 等需再按 4c37 重跑（18:46 时一堆在跑）。
- 7f3e / f6e / d381 均为历史（记录在 final-rebind/history）。W44 残留不变：gap 4.05%、6.6–8 void 等；union ~25MB；hongmen-arch 模型 6.77m；13 side 站未搬。

### 18:49 — W37 FINAL #3 重绑确认（content-interiors）

- e2e **180/180**（10:46:22Z，world 4c379caa / w2 6f4e59fe / w4 3bc18dec）、static 182/182、unit 9/9、validate-world v2/v3/v4 PASS、tsc 0；`evidence/pano-w37/` 全部 4c37 绑定（final-rebind/summary/README 18:48:40Z）；doc §8A 记 FINAL #3 hairpin guard（full-061 回退 3 列；protected 7 chunks；shoulder 58）。我核了 e2e 180/0 与世界绑定。
- 18:48:53 时 gates 仍 15:39Z b96（未重冻）——pano-gate-rebind 仍待按 4c37 重冻。

## 8. post-FINAL#3 · stationSource sync（18:49–18:52）

- **contentHash 不变 4c379caa9a1961fb**；sync 后：world.v3 sha **bc01687e642b78be**（原 8afb39dc21c2df56）· attractions.json **41e6cac48ca26e56** · landmark-inventory **22665e731f415c24** · route-stations **085f24d49d2b4130**（91,802 B）。v2 6f4e59fe / v4 3bc18dec / union 58aed72b / graph 25ab59c4 / attrHash c7eecebe / profile 2ad6f730 **不变**。
- 原因：route-stations 追加 w41/w45 字段 → panorama gate 31/33 → 重跑 w23-sync-panorama 后 33/33（`evidence/p0-panorama-contract/panorama-gate-report.json` 10:48:44Z，33 checks / 0 errors）→ world.v3 sha 改。
- 我核：world.v3 1552755 B sha bc01687e；attractions 550048 B sha 41e6cac4；inventory 214165 B sha 22665e73；route-stations 91802 B sha 085f24d4；v2/v4 与 union/graph 未变。
- **本节上面的 8afb39dc21c2df56 是 sync 前的值**（§7 写于 18:45–47）。仍引用旧 v3 sha 的 evidence 需改绑：18:49:34 时还剩 25 条（W39 summary 3 / W42 summary 3 / W34 overview-e2e 2 / W39+W42 rebind 4 / W33 final-hashes 1 等）→ owner 正在收尾；W37 已改（summary/final-rebind/README/doc §8A 的 v3 → bc01687e，world-v3-validation 重跑 PASS；e2e 仍 4c37，v4 未变）。
- gates 仍 15:39Z 的 b96（18:49 未动）。

## 9. W47 步骤1 重绑（20:03–20:07，contentHash 仍 4c379caa）

- content-interiors 报：W37 随 W47 步骤1 重绑 → world.v3 **50351566c02bc9f9** · v4 **7d5a3eb95cc974d0** · attractions **6f108af7c72d66f8** · attractionsHash **3fa3cd7a9b0cb2f1**（contentHash 4c379caa 不变）。
- 我核当前文件与 message 一致：v2 6f4e59fe / union 58aed72b / graph 25ab59c4 / route-stations 085f24d4 未变；world.v3 50351566 / v4 7d5a3eb9 / attractions 6f108af7 / attractionsHash 3fa3cd7a。panorama gate 20:03:29Z **33/33**（world sha 50351566）。W37 e2e 180/180（12:05:47Z，w4sha16 7d5a3eb9）。
- **gates 19:11–19:13Z 已按 4c37 重绑过一次**（c/d/e/f/b6 均 waiver-aware PASS，b1 29/29；snapshot 当时 0 stale）。W47 步骤1 改了 v3/v4/attractions + pwa 后：我扫 gate snapshot → 只有 **F gate 3 条 stale（dist/sw.js、dist/pwa-build.json、public/pwa-chapters.json）**；c/d/e/b6/b1 snapshot 0 stale（它们的 snapshot 不含 v3/attr）。→ F 门需按新 pwa 重跑（pwa-chapters 19:57 / dist 20:01 变更）。
- 提示（content-interiors）：e2e 曾 console `ERR_CACHE_WRITE_FAILURE`（254 个旧 playwright profile）→ 清旧 temp profile 后 180/180；其他 owner 若见同类 console 失败可先清 profile。

## 10. W47 FINAL `797d387c5b8c8114`（20:19–20:27）

- content-interiors 报 W37 按 W47 FINAL 重绑：v2 **c8f479e9d193eb41** · v3 **f5a7a735ba0b19ce** · v4 **52f5e3b2b56c836e** · attr **14b43e27bb07f958** / attrHash **4c1fafefb2bf40aa** · route-stations **da8ed2918a92bf00**；contentHash **797d387c5b8c8114**（union 58aed72b / graph 25ab59c4 未变）。
- 我核：world.v2 sha c8f479e9 / v3 f5a7a735 / v4 52f5e3b2 / attr 14b43e27 / route-stations da8ed291 均一致；panorama gate 20:24:01Z **33/33**（world sha f5a7a735）；W37 e2e **180/180**（12:22:00Z，w2 c8f479e9 / w4 52f5e3b2）。
- **gates 又 stale**：19:13 那轮是 4c37（v2 6f4e59fe / app cb72b09b）；现在 app.ts 也变了（大改？）。我扫 snapshot 后发现：c 2/17、d 4/22、e 2/31、f 7/57、b6 1/12、b1 7/13 stale（world.v2、app.ts、route-stations、after-bypass、probe、pwa 等）。→ 需要按 797d 再重冻（pano-gate-rebind）。
- 其它 owner 已在 20:19–20:26 重跑（W31 20:19:02、W33 20:23:20、W34 20:26:15）。

## 11. W49 P1c FINAL `4997064cd74b8e0d`（2026-12-22 18:40–18:55）

- 距 W47 一天：W48 merged 全量接入 + W49 site-first 场地重构（26 站逐站重定位/门洞/平垫/重建碰撞→merged）。W49 P1b：hutian 迁 side −1 + hongmen 门槛缓坡；interiors **2d00039554336e45**。
- 我核当前哈希：contentHash **4997064cd74b8e0d** · v2 **e3bb50e0d4cd0036**（818,912 B）· v3 **bba552e5321ef8f7** · v4 **01b2e7c389b3f044**（1,292,988 B）· union **0a86a610cf984450**（manifest **ee401c17de3bd44d**）· graph **25ab59c4d474125e** · attractions **c98e5c6a0d08f964** / attrHash **ad9e1925a84a9366** · route-stations **aa92bee9366293cc** · shoulder manifest **98875979d807b60b**。
- 证据：W37 e2e **180/180** @4997（10:46:38Z，w2 e3bb50e0 / w4 01b2e7c3 / interiors 2d000395）；W31 e2e **88/88**（10:44:04Z，4997）；spatial-assembly 22/22（10:40:27Z，union 0a86a610 / worldV3 bba552e5）；W44 shoulder 6/6（10:40:35Z，4997）。
- **gates 18:40 的 NOT_PASS 是中间态**：快照 world contentHash **2933e1e9751910ba**（不是 4997；C 4 pass/1 fail/5 notdone、6 active；waiver 未应用；D/E/F/B6 NOT_PASS，B1 29/29）。→ pano-gate-rebind 需按 4997 再重冻；18:54 时 gate 文件还没更新。
- 当时 running：lead / pano-gate-rebind / pano-p1-runtime / pano-travel-guard / overview-cine / hike-merge / foot-ik / layer-completion / world-merge-study / w49-finisher 等，大量 evidence 正在 18:51–18:54 重写。
