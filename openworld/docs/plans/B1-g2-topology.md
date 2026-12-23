# B1 G2 拓扑审计 — 全路线 xz 自交 / 重合 / 近交 / 端点切向（task-28）

- 作者：b1-g2-topology　｜　日期：2026-12-19　｜　任务：task-28
- 范围：**只读分析**。新增 `scripts/audit-g2-topology.mjs`、`world-src/route-audit/g2-topology-audit.json` 与本文件；**未改** `scripts/build-world.mjs` / decisions / full-profile / world.v2 / route-stations / gate / validator；未 rebuild，未跑走测。
- 主快照：**S5 = post-station-reroute `f3e1fc83…`**（13042 rows，sMax **9869.632718559**，mtime 19:37:08 +08）。`--check` **20/20 PASS**，selftest 7/7。
- 判定：**本快照上 10/10 computed checks PASS**（无自交 / 重合 / 近交；端点切向 + 82 个 candidate 边界转角通过）。**这是审计的计算结果，不改 gate**；`g2.selfIntersectionEndpoints` 是否转 PASS 由 lead / owner 决定。near 阈值 / min s-gap / endpoint 容差是 **provisional、未 owner 签**（§5）。
- 快照注意：分析期间 task-27 station reroute 仍在改同一份数据，full-profile 至少变了 4 次（§1.2）；本报告全部主表数字绑 **f3e1fc83**。task-27 已 completed（19:42 复核），最终快照仍是 f3e1fc83；若之后又 rebuild，重跑一行命令即可（§6）。

---

## 0. 一页结论

1. **非相邻边 xz 交叉 / 重合 = 0。** 13042 rows → **11408** 条有效边（1633 个 h<1e-6 的楼梯 riser 零长步不是边）。跳过相邻边后 **65,054,121** 对；20 m 网格 + bbox 过滤后 **306,860** 对做精确线段判定：**proper crossing 0 / endpoint touch 0 / collinear overlap 0**；非相邻重复 xz 顶点 0。独立 bbox sweep 交叉核对：非相邻边 xz bbox 重叠的对 = **0**（x 重叠 31,679 对里 z 重叠 11,407 对，**全部**是相邻边）。
2. **self-distance = 6.734 m**（non-local：s-gap ≥ 10 m）：rows **12230 ↔ 12340**，s **9097.606 ↔ 9207.735**，gap **109.129 m**，dy **−6.19 m**。它在 task-27 新增的 `b1-station-detour-bixiaci-9577-9721` 回环：row 12230 是 detour 前的 raw 段（s 9097.606，union 外），row 12340 在 detour 回环内（union 9080.7–9224.8）→ **xz 6.73 m / 垂直 6.19 m** 的立体近接。
   - 用本审计的 provisional near 阈值 **4.6 m**（= 2 × 3 列 collision strip 半宽 2.3 m，build-world `fullLats=[-2.3,0,2.3]`）→ non-local near pairs = **0**。
   - **但该阈值未签**：若 owner 取 10 m，near pairs = **1589**；7 m → 13；8 m → 76。**「near 0」只在 4.6 m 口径下成立**，必须如实引用。
3. **端点切向连续。** 路线两端 stored `(tx,tz)` 与相邻有效边方向差：**start 0.027° / end 1.585°**（末段只有 0.1005 m 的短 stub；2 m chord 实测 end 偏差 **0.090°**）。端点邻内转角 0° / 1.846°（≤ 已签 30°）；`tx/tz` 单位长度最大误差 0.000678（0 行 >0.01）。
4. **candidate-window 边界转角**（「边界角 / 端点切向」）：`route-stations.sMapping.unionBoundaries`（41 个 union window / **82** 个端点）逐点 snap 到最近 row（82/82，最大 snap err 0.1003 m）→ 实测折线转角 **max 25.058° @ row 13032**（`b1-g2-fillet-t4-f36-c03` toS），median 4.577°，**>30° 0 个**。含 task-27 新 detour 边界：bixiaci toS 23.585°(row 12349)、tianjie toS 22.952°(12006)、wuyueduzun+yuhuangding fromS 20.088°(12559)，都 <30°。
5. **阈值状态**：owner 已签的只有 maxStepAngle 30 / maxSlope 50 / minTurnRadius 1.5 / arcLengthTolerance 1e-6。本审计「阈值无关」的部分：相交 / 重合 = 0（不需要阈值）、边界 / 端点内转角用已签 30°。**provisional（未签）**：near 4.6 m、min s-gap 10 m、端点切向 5°、boundary snap 0.15 m。建议 owner 一并签这 4 个（§5）。
6. **watch item**：新 detour 的 6.734 m 近接（dy 6.19 m）< 2×profile 半宽 13 m、> 2×collision 半宽 4.6 m；after-bypass 当前 0 flagged（19:38:54），但 G2 中心线拓扑不能替代 3D 净空 / 视觉判断。另：stored `(tx,tz)` 在边界行的块状 heading 偏差 max 25.958°（12 个边界点 >10°）——是 block heading，不是几何切线；**advisory only**，不作为 gate 判据。
7. **未做 / 不能声称**：未改 gate / validator，`g2.selfIntersectionEndpoints` 在 `validate-b1-gate.mjs` 里仍是 `NOT_DONE`；不能写 G2 PASS / B1 PASS；本审计只看 xz 中心线（y 仅记录 dy，不用于阈值）。

---

## 1. 输入、快照与口径

### 1.1 主快照（S5，本报告绑这一份）

| 输入 | bytes | sha256（前 16） | 备注 |
|---|---:|---|---|
| `public/data/generated/full-profile.json`（主） | 1,921,500 | `f3e1fc83b92845da` | rows 13042，sMax 9869.632718559，mtime 19:37:08，arcLength.zeroLengthSteps 1633 |
| `.tmp/b1-g2-topology/snapshot/full-profile.json`（快照副本） | 1,921,500 | `f3e1fc83b92845da` | matchesCurrent=true；同目录另有 `full-profile-F3E1FC83.json`，以及 S4 控制副本 `full-profile-S4-4e013c96.json` |
| `world-src/decisions/data-repairs.json` | 76,710 | `662c874a7d84a8ba` | 62 个 active windows（含 5 条 `fullDetours`；`audit-g2-corners` S5 输出 windowsActive 62） |
| `world-src/route-stations.json` | 90,029 | `9d18bff9df6dc5c6` | **边界来源**；`snapshot.fullProfile.sha256 == f3e1fc83…`；`unionBoundaries` 41 个 union（65 ids，含 5 detour）；validation 14/14；low station 0；maxOffset 19.28 m |
| `public/data/world.v2.json` | 248,244 | `2393c8ce16f9b25a` | 同快照 rebuild |
| `scripts/build-world.mjs` | 49,212 | `e3bc84e57f894c23` | task-27 改过（新增 fullDetours 支持） |
| `docs/gates/B1-owner-decision-2026-12-19.md` | 522 | `4defb508ab94680e` | W-R1 签的 4 个阈值 |
| `world-src/route-audit/after-bypass-audit.json` | — | `cfe671ed4396a63c` | 交叉参考：generatedAt 19:38:54，flagged 0 / zones 0（**未**由本审计复核） |
| `.tmp/b1-station-reroute/probe-2.json` | — | `fcbd2728a37e9bb4` | 交叉参考：fwd reach 9869.53 / rev reach 0，stuck=false（非本审计产出） |

### 1.2 快照漂移（分析期间，task-27 迭代中；完成时= f3e1fc83）

| 时刻 (+08) | sha256 前 16 | sMax | 说明 |
|---|---|---:|---|
| 19:20:32 | `4e013c96c7c8668b` | 8821.601575 | S4（task-25 后）；task-28 分配时快照，**控制快照** |
| 19:32:57 | `6be8fc572f71c036` | 9847.382177 | task-27 detour build 1；probe-1 前向 stuck@7171.79（19:35:14） |
| 19:36:06 | `2ca8e09f5940a6bb` | 9877.706115 | detour build 2 |
| ~19:36:45 | `af4137cd0655101d` | — | detour build 3/4 中间（未逐项审计） |
| **19:37:08** | **`f3e1fc83b92845da`** | **9869.632719** | **S5 = 本报告主快照**；probe-2 双向 reach（19:38:21），probe-repeat 19:39:55；task-27 completed，19:42 复核未再变 |

- 中间快照抽查（6be8fc57 / 2ca8e09f）：crossings 0、near(4.6) 0、min self-distance 6.734（同为 rows 12230↔12340，gap 109.129）、boundary max 25.058 —— 拓扑结论一致；只是 arc s 位置不同。
- **S4 控制**：crossings 0、near 0、min self-distance **7.568** @ rows 6291↔6303（s 5451.826↔5462.808，gap 10.145，dy −0.48）、boundary max 25.058、82 点；`--check`（配 baseline route-stations）也 **20/20**。→ reroute 后最近近接从 7.568 变 6.734，源是新 detour（§3.2 / 附录 A）。
- **若之后 full-profile 又变**：`node scripts/audit-g2-topology.mjs --check` 会标 unregistered snapshot；重跑 `--out` 更新 JSON 即可（§6）。

### 1.3 口径（canonical）

- **valid edge**：rows i→i+1，h=|Δxz| > 1e-6 m。13041 步中 1633 个 h<1e-6（= `arcLength.zeroLengthSteps`）不是边；validEdges = 11408。
- **non-adjacent**：valid-edge 序号 |k−l| ≥ 2（跳过共享顶点的相邻边）。有效边已去掉零长步，所以这个口径比 row 差 ≥2 更严。
- **crossing**：严格 proper xz intersection（两段 orientation 异号，|cross|>1e-12 m²）。
- **touch**：无 proper crossing / overlap 且 min xz 距离 ≤1e-6 m。
- **overlap**：共线（一段两端点到另一段直线距离都 ≤1e-6 m）且投影重叠长度 >1e-6 m。
- **near**：**non-local** pair 且 min xz 边距离 ≤ nearThresholdM（默认 **4.6 m**，provisional）。
- **non-local**：**s-gap = s(后段起点) − s(前段终点) ≥ minSgapM（默认 10 m）**。不足 10 m 的是转角邻域，由单步角 / minR 管；**不丢弃**，按 s-gap band 报最小值（§3.2 表）。
- **self-distance**：non-local 非相邻边对的最小 xz 距离。scan radius = 20 m（<6.734 的候选都在内）。
- **endpoint tangent (route ends)**：端点 row 0 / N−1 的 stored `(tx,tz)` 与相邻有效边方向的夹角；另报 2 m chord 角与端点邻内转角。
- **boundary turn**：`sMapping.unionBoundaries` fromS/toS（arc）最近 row 处的折线转角（跨零长步时用最近有效入 / 出边）。
- 长度 / 统计四舍五入到 3 位（±0.001）；原值在 JSON。

### 1.4 复现

```
node scripts/audit-g2-topology.mjs                          # 摘要（本文件数字）
node scripts/audit-g2-topology.mjs --json                   # 全量 JSON
node scripts/audit-g2-topology.mjs --out world-src/route-audit/g2-topology-audit.json
node scripts/audit-g2-topology.mjs --check                  # golden 20/20 + selftest 7/7
node scripts/audit-g2-topology.mjs --selftest               # 合成几何自测
# S4 控制快照（reroute 前）:
node scripts/audit-g2-topology.mjs --check \
  --full .tmp/b1-g2-topology/snapshot/full-profile-S4-4e013c96.json \
  --stations .tmp/b1-station-reroute/baseline/world-src/route-stations.json \
  --snapshot .tmp/b1-g2-topology/snapshot/full-profile-S4-4e013c96.json
# 选项: --near 4.6 --min-sgap 10 --endpoint-tol 5 --boundary-snap 0.15 --no-boundaries
```

`--check` 绑 GOLDENS 里两个 sha（S4 与 S5）；其它 sha 标 unregistered 并只跑 selftest。

---

## 2. 方法

1. 读 full-profile arrays；校验 s/x/y/z/tx/tz 长度一致。
2. 建 valid edges（h>1e-6）。另写 `bboxSweepCrossCheck`：按 minx 排序扫，统计 xz bbox 重叠的非相邻边对（**独立于网格**的交叉核对）。
3. 均匀网格（cell = scan radius = 20 m；每边投 bbox 覆盖的 cell，查 3×3 邻域，|k−l|≥2，去重）；bbox 距离 >20 m 的丢；其余 **306,860** 对做精确 `segmentRelation`。
4. 分类 proper crossing / touch / overlap；对 non-local 同时取 min self-distance、near hits（d≤4.6）、阈值敏感性计数、最近 approach 表、s-gap band 最小值（含 local 带）。
5. 端点切向 + 边界转角（§3.3 / §3.4）。
6. selftest：合成 crossing / overlap / touch / near / clean / right-angle turn / endpoint tangent 7 例全部正确（`--selftest`）。
7. `--check` golden：S5 **20/20**（19 个 summary 字段 + sha + selftest）。

网格候选对统计：`gridCandidatePairs=537,873` → bbox 后 `306,860` → 精确评估 `306,860`。全非相邻对 C(11408,2)−11407 = **65,054,121**，网格只是剪枝（候选在 shared cell；与 bbox 过滤一致）。
独立 bbox sweep：xOverlap 31,679 → zOverlap 11,407（**全部是相邻边** 11,407 对）→ **nonAdjacentBboxOverlap 0** → 非相邻边连 bbox 都不重叠（必然无交叉）。
重复点：non-adjacent duplicate xz vertices = **0**（toFixed(6) 舍入）。

---

## 3. 结果

### 3.1 自交 / 重合

| 项 | 值 |
|---|---:|
| rows / valid edges / zero-length steps | 13042 / 11408 / 1633 |
| non-adjacent valid edge pairs | 65,054,121 |
| grid candidates → bbox → exact | 537,873 → 306,860 → 306,860 |
| **proper crossings** | **0** |
| **endpoint touches (≤1e-6 m)** | **0** |
| **collinear overlaps** | **0** |
| non-adjacent duplicate xz vertices | 0 |
| independent bbox sweep non-adjacent overlap | 0 |
| selftest | 7/7 |

全部 0 → 没有「非相邻边在 xz 交叉 / 重合 / 接触」。列表字段在 JSON `selfIntersection.crossings|touches|overlaps`（空数组）。

### 3.2 self-distance / 近交

**min non-local self-distance = 6.734 m**

- pair: rows **12230 ↔ 12340**；s **9097.606 ↔ 9207.735**；gap **109.129 m**；dy **−6.19 m**（detour 在上方）
- 位置：row 12230 在 detour 之前的 raw 段（s 9097.606，union 外）；row 12340 在 `b1-station-detour-bixiaci-9577-9721` 回环（union 9080.7–9224.8，row 12349 是它的 toS 边界）→ detour 回环在 raw 入口段上方 6.19 m 处经过，xz 6.734 m。
- after-bypass 当前 0 flagged；**G2 只看 xz 不能替代 3D / visual**，作为 watch。
- 上一名：rows 6291↔6303（s 6009.93↔6020.92，gap 10.15 m，d 7.568 m，dy −0.48 m）= `b1-6264-loop-bypass` 的同层 switchback（S4 的最近点）。
- 阈值敏感性（non-local gap≥10；`nearApproach.sensitivity`）：

| near 阈值 (m) | pairs |
|---:|---:|
| 2.3 | 0 |
| 4.6 | 0 |
| 7 | 13 |
| 7.6 | 38 |
| 8 | 76 |
| 9 | 228 |
| 10 | 1,589 |
| 12 | 32,255 |
| 15 | 79,402 |

- **默认 4.6 m → 0 pairs**（provisional）。阈值未签，见 §5。

s-gap band 最小值（**所有** non-adjacent，含 local 带；`selfDistance.byGapBand`）：

| s-gap band (m) | min xz (m) | 对 |
|---|---:|---|
| 0–1 | 0.1799 | 6485 ↔ 6487 |
| 1–2 | 1 | 4316 ↔ 4318 |
| 2–5 | 1.9073 | 6532 ↔ 6537 |
| 5–10 | 4.186 | 90 ↔ 97 |
| 10–20 | 7.5677 | 6291 ↔ 6303 |
| 20–50 | 13.3841 | 6285 ↔ 6308 |
| 50–100 | 7.9915 | 12236 ↔ 12336 |
| 100–∞ | 6.7343 | 12230 ↔ 12340 |

- 读法：local band（<10 m）的最小值 0.18–4.19 m 是楼梯踏步 / 紧转邻域几何，不当作 self-approach（否则 0.17 m 的台阶邻边就永远「近交」）；由单步角 / minR 负责。`≥100` 的 6.734 是新 detour 近接；`50–100` 的 7.9915 也是 same bixiaci 回环对（s 9103.6↔9203.7）。
- **byGapBand 含 local**（不丢信息）。

closest non-local approaches（top 10；greedy 去重，|Δi|,|Δj| ≤ 30 边）：

| # | rows | s | gap (m) | d (m) | dy (m) |
|---:|---|---|---:|---:|---:|
| 1 | 12230 ↔ 12340 | 9097.61 ↔ 9207.74 | 109.13 | **6.734** | -6.19 |
| 2 | 6291 ↔ 6303 | 6009.93 ↔ 6020.92 | 10.15 | **7.568** | -0.48 |
| 3 | 24 ↔ 36 | 24 ↔ 35.43 | 10.43 | **7.707** | -0.15 |
| 4 | 88 ↔ 100 | 86.79 ↔ 98.12 | 10.33 | **7.806** | -0.16 |
| 5 | 6831 ↔ 6843 | 6534.07 ↔ 6545.33 | 10.26 | **7.848** | 0 |
| 6 | 126 ↔ 138 | 124.1 ↔ 135.61 | 10.39 | **8.152** | -0.14 |
| 7 | 6728 ↔ 6740 | 6431.68 ↔ 6443.11 | 10.44 | **8.167** | 0 |
| 8 | 1424 ↔ 1436 | 1421.61 ↔ 1432.88 | 10.27 | **8.366** | -0.75 |
| 9 | 6614 ↔ 6626 | 6318.04 ↔ 6329.65 | 10.62 | **8.567** | 0.08 |
| 10 | 13014 ↔ 13032 | 9850.73 ↔ 9861.6 | 10.16 | **8.713** | -0.1 |

### 3.3 端点切向连续

| 端 | row | s | stored (tx,tz) | \|t\| | 相邻有效边 h (m) | 边方向 | 偏差° | 2m chord° | 邻内转角° |
|---|---:|---:|---|---:|---:|---|---:|---:|---:|
| start | 0 | 0 | (−0.16, −0.987) | 0.999884 | 1.0028 | (−0.159546, −0.987191) | **0.027** | 0.027 | 0.000 |
| end | 13041 | 9869.633 | (0.992, 0.127) | 1.000096 | 0.1005 | (0.995037, 0.099504) | **1.585** | 0.090 | 1.846 |

- 端点 tangent 偏差（provisional ≤5°）：0.027 / 1.585 → PASS；端点邻内转角 0 / 1.846（≤ signed 30°）。
- 末段只有 **0.1005 m** 的短 stub；用 2 m chord 时 end 偏差 **0.090°** → 「端点切向对齐」稳健；1.585° 是 0.1 m stub 的量化效应。
- `(tx,tz)` 单位长度：max |hypot−1| = 0.000678；>0.01 行 0 → PASS。
- 未签：端点 tangent 容差 5°（本报告提出）；内转角用已签 maxStepAngle 30°。

### 3.4 candidate-window 边界切向（边界角）

- 来源：`world-src/route-stations.json` → `sMapping.unionBoundaries`；`snapshot.fullProfile.sha256` == f3e1fc83（匹配）；unionWindows **41**（ids 65，含 5 个 fullDetour）；边界点 **82**（fromS/toS 各一）。
- snap：82/82 在 0.15 m 内；max snap err **0.100333 m**（`b1-8871-stairs-requantize` fromS row 11068）；4 个 >1e-4 全是 stair 窗口：

| id | side | arcS | row | snapErr m | turn° |
|---|---|---:|---:|---:|---:|
| b1-8588-stairs-redrape | fromS | 8211.797268 | 9632 | 0.040151 | 0.416 |
| b1-8588-stairs-redrape | toS | 8289.222402 | 10124 | 0.009155 | 0.999 |
| b1-8682-stairs-requantize | fromS | 8291.602985 | 10138 | 0.018897 | 0.504 |
| b1-8871-stairs-requantize | fromS | 8434.74092 | 11068 | 0.100333 | 4.935 |

- 5 个边界 row 邻接 zero-length 楼梯步（turn 跨零长步取最近有效入 / 出边）：
  b1-8588-stairs-redrape fromS@row 9632 (turn 0.416); b1-8588-stairs-redrape toS@row 10124 (turn 0.999); b1-8682-stairs-requantize fromS@row 10138 (turn 0.504); b1-8682-stairs-requantize toS@row 10812 (turn 2.803); b1-8871-stairs-requantize fromS@row 11068 (turn 4.935)。
- **turn: min 0.000 / median 4.577 / max 25.058；>30° 0**。阈值 = W-R1 signed maxStepAngle 30。
- top 10：

| # | id | side | row | arcS | turn° |
|---:|---|---|---:|---:|---:|
| 1 | b1-g2-fillet-t4-f36-c03 | toS | 13032 | 9861.597582 | **25.058** |
| 2 | b1-5660-zigzag-bypass+b1-g2-radius-08+b1-g2-fillet-t1-f03-c09-5625 | toS | 5710 | 5504.927962 | **24.397** |
| 3 | b1-station-detour-bixiaci-9577-9721 | toS | 12349 | 9216.732526 | **23.585** |
| 4 | b1-station-detour-tianjie-9093-9378 | toS | 12006 | 8893.381435 | **22.952** |
| 5 | b1-8871-stairs-requantize | toS | 11567 | 8520.516043 | **22.8** |
| 6 | b1-g2-fillet-t3-f31-c15+b1-g2-radius-05 | fromS | 6534 | 6243.111239 | **20.901** |
| 7 | b1-g2-fillet-t2-f22-c19 | toS | 6847 | 6549.380565 | **20.854** |
| 8 | b1-station-detour-wuyueduzun-yuhuangding-9931-10240 | fromS | 12559 | 9396.918243 | **20.088** |
| 9 | b1-g2-fillet-t2-f25-c25 | toS | 8123 | 7764.486104 | **16.476** |
| 10 | b1-g2-fillet-t4-f34-c01 | toS | 7165 | 6827.569299 | **16.189** |

- 新 detour 边界 turn：bixiaci toS 23.585 (row 12349)、tianjie toS 22.952 (12006)、wuyueduzun+yuhuangding fromS 20.088 (12559)、wangrensong+chaoyangdong toS 9.626 (7734) —— 都 <30。
- **stored tangent advisory**：boundary 行 stored `(tx,tz)` 与出边实测角差 max **25.958°**（row 13032）；12 个边界 >10°。**advisory**：stored tx/tz 是块状 heading，不是几何切线（`B1-g2-corners.md` §3.3 已说要用折线实测转角）；不作为 G2 判据。

---

## 4. Check 列表（10/10 PASS）

| | id | detail |
|---|---|---|
| PASS | g2.selfIntersection.crossings | non-adjacent xz proper crossings = 0 (evaluated 306860 non-adjacent candidate pairs; adjacent edges + 1633 zero-length steps excluded) |
| PASS | g2.selfIntersection.touches | non-adjacent xz endpoint touches (d <= 0.000001 m, no proper crossing) = 0 |
| PASS | g2.selfIntersection.overlaps | non-adjacent collinear overlaps (overlap length > 0.000001 m) = 0 |
| PASS | g2.selfDistance.minAboveNear | min non-local (arc gap >= 10 m) xz self-distance 6.734 m at rows 12230<->12340 > near threshold 4.6 m |
| PASS | g2.nearApproach.count | non-local edge pairs with d <= nearM (4.6 m) = 0 |
| PASS | g2.endpointTangent.routeEnds | route endpoint stored tangent vs incident edge: start 0.027 deg, end 1.585 deg (provisional tol 5 deg); endpoint-adjacent turns 0 / 1.846 deg <= 30 deg signed |
| PASS | g2.endpointTangent.tangentUnit | stored (tx,tz) unit norm: max abs(hypot−1) = 0.000678; rows over 0.01: 0 |
| PASS | g2.endpointTangent.boundaryTurns | candidate-window boundary turns: 82 points / 41 union windows; max 25.058 deg (row 13032); median 4.577 deg; >30 deg: 0 |
| PASS | g2.endpointTangent.boundarySnap | union boundary points snapped to a row within 0.15 m: 82/82 (max snap err 0.100333 m) |
| PASS | g2.topology.duplicateVertices | non-adjacent duplicate xz vertices (rounded 1e-6) = 0 |

`verdict.computed = PASS`（passCount 10 / totalCount 10）。`--check` golden 20/20；selftest：

| | selftest | detail |
|---|---|---|
| PASS | selftest.crossing | proper crossing detected: 1 |
| PASS | selftest.overlap | collinear overlap detected: 1 |
| PASS | selftest.touch | endpoint touch detected: 1 |
| PASS | selftest.near | near approach detected: 1 d=1 |
| PASS | selftest.clean | clean polyline has no hits |
| PASS | selftest.turnAtRow | right-angle turn = 90 |
| PASS | selftest.endpointTangent | synthetic endpoint tangent + turn: {"dev":0,"turn":90} |

---

## 5. 阈值状态 / 可声称与不可声称

**owner 已签（W-R1, 2026-12-19）**：maxStepAngleDeg 30、maxSlopeDeg 50、minTurnRadiusM 1.5、arcLengthToleranceM 1e-6。
本审计复用的已签项：boundary turn 阈值 30°、端点邻内转角阈值 30°。

**provisional / 未签（本报告提出，建议 owner 补签）**：

| 阈值 | 值 | 依据 |
|---|---:|---|
| near threshold | 4.6 m | 2 × 3 列 collision strip 半宽 2.3 m（build-world `fullLats=[-2.3,0,2.3]`） |
| min s-gap（non-local 定义） | 10 m | 小于它的属于转角邻域；band 表已列出，不丢 |
| endpoint tangent tolerance | 5° | 实测 0.027 / 1.585（2m chord 0.090）远低于任何合理阈值 |
| boundary snap tolerance | 0.15 m | 82/82 在 0.15 m 内，max 0.1003 m |

**可以写**：在快照 **f3e1fc83** 上，G2 拓扑审计（task-28）**10/10 computed checks PASS**：crossings / touches / overlaps 0；near 0 under provisional 4.6 m；boundary turn max 25.058 < 30（signed）；端点切向 0.027 / 1.585。
**不能写**：G2 PASS / B1 PASS（本审计未改 gate）；「near = 0」不带 4.6 m 口径；「全路线 self-distance ≥ 10 m」；把 6.734 m 近接说成没有。
**gate 状态**：`scripts/validate-b1-gate.mjs` 里 `g2.selfIntersectionEndpoints` 仍是 `NOT_DONE`（本任务未改 gate；转 PASS 与否由 lead 决定）。

---

## 6. 复现 / JSON 字段

- 命令：§1.4。
- `world-src/route-audit/g2-topology-audit.json`（48,013 B）：`snapshot`（key/sha/rows/sMax/mtime）、`inputs`（sha + companions + snapshotCopy）、`thresholds`（ownerSigned / auditProvisional / signedStatus）、`definitions`、`summary`（19 个数）、`counts`、`selfIntersection`（crossings/touches/overlaps/bboxSweep）、`nearApproach`（threshold/count/sensitivity）、`selfDistance`（minM/minPair/closestApproaches/sensitivity/byGapBand）、`endpointTangent`（routeEnds / boundary（82 items 全表）/ duplicateVertices）、`checks`（10）、`verdict`、`limitations`、`selftest`、`goldenCheck`。
- 脚本选项：`--json`、`--out <file>`、`--check`、`--selftest`、`--full`、`--stations`、`--snapshot`、`--near 4.6`、`--min-sgap 10`、`--boundary-snap 0.15`、`--endpoint-tol 5`、`--no-boundaries`。

---

## 7. 局限 / 风险

- **xz only**：y 只记录（dyM），不参与判据；3D 净空、after-bypass 是别的证据（当前 0 flagged）。
- **provisional 阈值未签**：near 0 只对 4.6 m 成立；10 m→1589 对、8 m→76 对、7 m→13 对。
- 6.734 m 低于 2×profile 半宽 (13 m)、高于 2×collision 半宽 (4.6 m)；switchback / detour 的「band overlap」不是 G2 中心线自交，是否接受要设计判断。本审计只按 centreline 判。
- boundary 来源 route-stations unionBoundaries 只在 snapshot sha 匹配时使用；4 个楼梯边界 row snap 不精确到 1e-4（≤0.1003 m，已用最近 row）；5 个边界邻接零长步。
- stored (tx,tz) 是 block heading → 仅 advisory（max 25.958°）。
- **单快照**：state 在 task-27 期间改了 4 次；本报告 = f3e1fc83（19:37:08），不是 S4。
- 未做：未改 gate；未 rebuild；未跑走测；未对 3D overpass 做判定。

---

## 附录 A：S4 → S5 对照

| | S4（4e013c96） | S5（f3e1fc83） |
|---|---:|---:|
| rows | 13042 | 13042 |
| sMax | 8821.601575 | 9869.632719 |
| validEdges | 11408 | 11408 |
| crossings / touches / overlaps | 0 / 0 / 0 | 0 / 0 / 0 |
| near（4.6 m，gap≥10） | 0 | 0 |
| min self-distance | 7.568 @6291↔6303（gap 10.145，dy −0.48） | **6.734** @12230↔12340（gap 109.129，dy −6.19） |
| boundary max turn | 25.058 @13032 | 25.058 @13032 |
| boundary >30 | 0 | 0 |
| endpoint tangent start/end | 0.027 / 1.585 | 0.027 / 1.585 |
| `--check` | 20/20（需 baseline stations） | 20/20 |

S4 的 7.568 是同层 switchback（`b1-6264-loop-bypass` 附近，s 5451.8↔5462.8）；S5 里它的 s 平移到 6009.9↔6020.9。S5 新增的 6.734 是 bixiaci detour；S5 其余 top 仍为 switchback。

