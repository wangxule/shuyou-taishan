# B1 · 26 站 full-route arc-s 映射（`world-src/route-stations.json`）

> **S5 注记（task-27 b1-station-reroute，2026-12-19 19:40 +08）**：owner W-R1 后新增 5 条 `fullDetours` 把 7 个 low 站重新接回 guide。**当前快照：full-profile `f3e1fc83…`（1,921,500 B，13,042 行，sMax 9869.632718558894）；world contentHash `17314c5a85530fc0`；confidence high 16 / medium 10 / low 0**；7 站 offsetCurrentM：jingshiyu 0.01、yuhuangding 0.02、bixiaci 0.36、tianjie 1.26、wuyueduzun 2.04、wangrensong 3.80、chaoyangdong 7.78。本文 §1–§11 是 task-18/20 的 S1 历史记录（13/6/7、sMax 8902.465 等旧数字）；**最新表/计数以 §4 的 AUTO block（`scripts/update-route-stations.mjs` 生成）与 `world-src/route-stations.json` 为准**。S5 细节见 `docs/plans/B1-route-cleanup.md` 末节与 `docs/gates/B1-s5-snapshot.md`。

日期：2026-12-19 · 任务：task-18（b1-station-wire）；**S1 重算同步**：task-20（b1-stair-redrape）· 状态：**candidate source mapping，未接入 build/runtime**

本文件在 task-16（b1-arc-reparam）的 **B1 G2 full-guide 弧长重参数化**之后重算；又在 task-20（b1-stair-redrape，S1）**楼梯 1:1 保行 re-drape** 之后再次重算（S1 改 3 个楼梯窗：rows 11,700→13,043、sMax −0.00044、union 8–10 的 arc 端点/ids 更新；§11.2）。更新：`world-src/route-stations.json`（schema `route-stations-2`）、本文件；新增 `scripts/update-route-stations.mjs`（复算 + `--check`；§4 的 AUTO 表由它生成）。未改 `build-world.mjs` / `validate-world.mjs`，未跑 build 或走测。

**快照**：`public/data/generated/full-profile.json` sha256 `08e43c315811cee9…`（1,887,990 B；13,043 行；arc s 0–8902.465）；`public/data/world.v2.json` contentHash `5059d0fa2f1b35fb`（world sha256 `0ef14b96…`，generatedAt `2026-12-19T09:54:03.454Z`）；`world-src/decisions/data-repairs.json` sha256 `53723ef3…`；sourceS 参照（pre-reparam）profile sha256 `163a0a69…`。完整 hash 见 §6.1 与 JSON `snapshot`。

## 1. 结论（TL;DR）

- **26/26 站有 arc s，0 missing。** `s := arcAtSourceS(sourceS)`，`sourceS := centerline.stops[i].distM`（0 → 10412.2，原 s 口径保留在 `sourceS`）。新 s 域 0 → 8902.465（= full profile sMax），严格递增。
- **B1 G2 后 full 的 s 是累计水平弧长。** `arrays.s` 13,043 行；`lengthM = sMax = 8902.46495118527`；`zeroLengthSteps 1633`。`sourceS` 10412.2 仍见每站与中心线；candidate decisions 的 fromS/toS 与 street/stairs 的 s 仍是 source-s 域。
- **跨 route 不可比**：street s 1652.6–1897.5、stairs s 8251.5–8890.1 仍是 source-s；full arc s 数值区间与它们重叠，但是另一把尺。一律用 `(routeId, s)` 作键。
- **confidence（offsetCurrentM 26/26 与 163a0a 相同；S1 后未变）：high 13 / medium 6 / low 7。**
  - low 7 站（offsetCurrentM > 20 m）：jingshiyu 200.26、yuhuangding 82.14、chaoyangdong 61.46、tianjie 58.91、wangrensong 41.70、wuyueduzun 39.23、bixiaci 25.09。
  - medium 6 站：yitianmen 4.97、zhongtianmen 3.67、yunbuqiao 7.35、shengxianfang 9.52、nantianmen 19.28、hongmengong 2.22。
- **candidate union（arc 域）：18 段 / 1377.60 m / 15.47% of arc span（source-s 2874.8 m / 27.61%）；16/26 站 s 落在 union 内。**
- **sNearestCurrent 不再单调（1 处倒序）**：yuhuangding 8680.3 < wuyueduzun 8693.3。**不得用 sNearestCurrent 排序 / 当站地址**；站序用 `order` / nominal `s`（§3.7）。
- **相对旧 `B1-stations.md`（9b205b 快照）**：s 全部改为 arc；4 站几何 offset 变了（hongmengong 0.69→2.22 high→medium；jingshiyu 96.21→200.26；wuyueduzun 0.64→39.23 high→low；yuhuangding 6.27→82.14 medium→low）；分布 15/6/5 → 13/6/7（§11）。
- **S1（task-20，17:54 +08）楼梯 re-drape 后的变化**：rows 11,700→13,043（3 个 stair fullBypass 换 fullStairBypasses，回填 1,668 raw stair 行，旧被削 325 行）；zeroLengthSteps 824→1,633；sMax 8902.46539098→8902.46495119（−0.00044 m）。站 s：**shengxianfang 7766.472747→7765.282406、nantianmen 7897.303778→7913.629237**（=新 jin stairSections toM）；tianjie/bixiaci/tangmoya/wuyueduzun/yuhuangding/riguanfeng 各 −0.00044。offsetAtSM：shengxianfang 9.97→9.68、nantianmen 19.32→26.06；offsetCurrentM/confidence 26/26 不变。union 8–10 的 ids 换成 `b1-8588-stairs-redrape` / `b1-8682-stairs-requantize` / `b1-8871-stairs-requantize`、arc 端点重映射（§11.2）。
- **未做**：low 7 站 source-level 可达性处置；弧长重参数化本身的 gate 签收（task-16）；本表接入 build / world.v2 / validate-world / runtime（接口建议见 §10）。B1 是否 PASS 以 gate 文档为准，本文件不判。

## 2. s 口径与来源链

### 2.1 两把尺（arc s vs source-s）

| 项 | arc s（当前 `station.s`） | source-s（`station.sourceS`） |
|---|---|---|
| 定义 | 沿当前 candidate full-route 中心线的累计水平 (x,z) 距离 | 中心线 `stops[].distM = cumulativeM[stops[].index]` |
| 域 | 0 → 8902.46495118527（`sMax`） | 0 → 10412.2 |
| 来源 | `generated/full-profile.json arrays.s`（B1 G2 17:30 +08；S1 17:54 +08 后） | `data/v2/geo/hongmen-centerline.json` |
| 同域 | full-profile arrays.s；world.v2 routes[full].sMin/sMax；full collision sRange/data.s | centerline / corridor/profile arrays.s；candidate decisions fromS/toS；street route s；stairs route s |
| 舍入 | 存 6 位小数（§3.1）；`sMax` 原值 | 中心线 0.1 m 舍入（±0.05 m） |

- `s` 现在真的是米（弧长），`delta s = 水平步长`（`arcLengthInvariant` 校验 max|Δs−hypot(Δx,Δz)| < 1e-9）。
- 但 **street/stairs 的 s 未重参数化**：`world.v2` 的 street 仍 1652.6–1897.5、stairs 仍 8251.5–8890.1（source-s）。例如 guandimiao 的 `sourceS=1652.6` 等于 street sMin，而它的 arc s=1651.517；hongmengong `sourceS=1897.5` 等于 street sMax，而 arc s=1882.429。**不能拿 full arc s 与 street/stairs s 比较或相减。**
- `currentArcAtS` 字段保留为 `s` 的别名（B1 G2 后按定义恒等）；新代码请直接读 `s`。

### 2.2 来源链（只读核对）

1. **旧站 26 站数据**：`data/stops.json` — id/order/name/englishName/lat/lon/altitude_m/route_km。`route_km` 由 `data/route-profile.json` 的 26 站经纬度折线 haversine 累计（R=6371.0088 km）得 8.406 km；旧文档复算 26/26 与 `route_km` 差 ≤0.0005 km（§7）。
2. **v2 seed**：`data/v2/landmarks.seed.json` — 同 26 个 id/order、同 lat/lon/elevationM；只作身份/坐标交叉核对。
3. **中心线 sourceS**：`data/v2/geo/hongmen-centerline.json`（`scripts/v2/build-geo.mjs` 生成）。26 个 seed 坐标投影到 OSM 步行图；按站序做 25 段 Dijkstra 最短路径（含 经石峪 out-and-back 支路，+664.9 m）；Douglas–Peucker(ε=1.0 m) 后约 18 m 重采样到 873 点，并把 26 站 + 4 个十八盘锚点强制为采样点；`stops[].index` → `points/cumulativeM`；`stops[].distM = cumulativeM[index]`。
4. **交叉校验**：`data/v2/tours/hongmen.json` 的 26 条 `stops[].distM` 与中心线 26/26 完全相等（x/z、elevationM 也相等）。旧 v2 tour 的 26 站表用的就是这个 source-s。
5. **B1 G2 重参数化（2026-12-19 17:30 +08，task-16）**：`scripts/build-world.mjs` 在 candidate 决策全部施加到 `fpRows`（source-s）之后，用 `arcS[i] = arcS[i-1] + hypot(Δx, Δz)` 替换 `arrays.s`；`lengthM = sMax = 8902.46495118527`；chunk/cell 边界和 stairSections 用同一个 `arcAtSourceS` 映射；candidate decision 的 fromS/toS 保持 source-s 域（只在构建期用于削行），不写回。
6. **B1 stairs R1 / S1（2026-12-19 17:54 +08，task-20）**：`fullStairBypasses` 用 1:1 保行 re-drape 取代 3 个 stair `fullBypasses`（`b1-8588-stairs-redrape` ← `b1-8588-stairs-bypass`；`b1-8682-stairs-requantize` ← `b1-8682-small-bypass`；`b1-8871-stairs-requantize` ← `b1-8871-stairs-bypass`）。窗内 raw stair 行回填（`s/y/stepIdx/zoneIdx/riser` 原样，只 x/z 投到弦）：rows 11700→13043（旧 325→raw 1668 行）；`zeroLengthSteps` 824→1633；`sMax` 8902.46539098→8902.46495119。arc s 变化仅限 3 窗及其后（−0.00044 总量级）。
7. **本次站映射**：`station.s = arcAtSourceS(station.sourceS)`，用 pre-reparam 163a0a sourceS 参照（S1 后按 §3.1 重构行表）→ 当前 arcS 的行映射。

### 2.3 必须记住的 caveat

- **`stops[].x/z` 是 snap 后的中心线点，不是 seed 坐标**。`snapDistM` 是 seed 坐标到 snap 点的偏移：最大 56.1 m（快活三里）；>20 m 还有 对松山 43.1、回马岭 33.8、岱庙 26.9；>10 m 共 10 站。要放实体地标用 seed lat/lon（landmarks.seed local），要放「步道上的站点」用 centerline x/z。
- **s 不是官方里程**：official 9.5 km / 7863 steps；centerline source-s 10,412.2 m 含 经石峪 支路（不含支路 9,747.3 m）。不要拿 9.5 km 或 route_km 缩放 s。
- **sourceS ≠ arc s**：26/26 站的 sourceS（中心线 distM）与 arc s 不同（除两端 0 与 sMax），差最大 −1509.74 m 量级（全域 sMax 10412.2 → 8902.465）。文档/代码不要混用两者；旧字段 `currentArcAtS` 现在等于 `s`。
- **s 与十八盘 anchor 差**：station `shengxianfang` sourceS=8732.5，anchor `shengxianfang` distM=8735.6（差 3.1 m；tour walk 也有一段 3.1 m 的 walk-21）。二者都是 source-s 值，不可混用。
- **yitianmen 的名称簇**：stop sourceS=1881.2；三个同名坊 portal（1827/1844/1861）都更早（§3.6）。portal s 是 street/source-s 域。
- **S1 后 arc s 只在 3 个 stair 窗变化**：shengxianfang / nantianmen 的 s 大变（§11.2），其余 24 站 s 不变或 −0.00044。引用 task-18 旧 s 数值的文档/代码必须换成当前值。

## 3. 对齐方法

### 3.1 sourceS → arc s 映射（S1 后：行表重构）

B1 G2 时行数仍 11,700：pre-reparam `163a0a` 的 sourceS 序列与当前 arc 行同行一一对应。**S1 后行数 13,043**：3 个 `fullStairBypasses` 窗（8573.6–8658.4 / 8660.8–8774.8 / 8816.5–8939.1）把 raw stair 行回填（旧 325 行 → raw 1,668 行；`s/y/stepIdx/zoneIdx/riser` 原样，只 x/z 重投）。窗外行序/几何不变（仅 generated rows 的 stepIdx/zoneIdx 0→−1，2,569 行）。

所以 sourceS 行表按下列方式重构（`sMapping.sourceSReconstruction` 记录全部计数）：

1. **窗外**：沿用 pre-reparam `163a0a` 的 arrays.s 序列（11,375 行）。
2. **窗内**：用 `public/data/corridor/profile.json` 的 arrays.s（raw source-s）对 3 个 `fullStairBypasses` 窗回填（1,668 行）。
3. 拼成 13,043 行 `srcS[]`，与当前 `arcS[]` 同索引；校验：
   - 窗内 rows 的 `y/stepIdx/zoneIdx/riser` 与 raw corridor 逐行相等（1,668/1,668）；
   - 窗外 11,375 行的 `x/y/z/tx/tz/riser` 与 pre-reparam 参照逐项相等（0 diff）；sourceS 序列也相等；
   - 行数 13,043 = 11,700 − 325 + 1,668；sourceS 非降且末值 = 10412.2。
4. `arcAtSourceS(q)` 与 build-world 同式：

```
srcS[i] = 重构的 sourceS 行表（见上，13,043 行）
arcS[i] = current full-profile arrays.s[i]      (arc s)
arcAtSourceS(q):
  q <= srcS[0]      -> 0
  q >= srcS[last]   -> arcS[last]
  lo = first i with srcS[i] >= q
  srcS[lo] === q    -> arcS[lo]
  else t = (q - srcS[lo-1]) / (srcS[lo] - srcS[lo-1]); return arcS[lo-1] + t*(arcS[lo]-arcS[lo-1])
```

- 与 `build-world.mjs` 的 `arcAtSourceS`（§563–598）同式。
- 结果 `s` 存 6 位小数；`sourceS` 原样保留（0.1 m）。
- mapping 全表见 JSON `sMapping.stationMappings`（26 对）、`sMapping.unionBoundaries`（18 个 union 端点对）、`sMapping.sourceSReconstruction`（3 窗 oldRows/rawRows/newRowStart/newRowEnd 等）。
- sourceS 参照 profile sha256 `163a0a69…`（路径记在 `snapshot.sourceSProfile`；在 `.tmp/b1-arc-reparam/baseline/...` 或 `.tmp/b1-clear02-topology/step2-c2/...`；若移动/丢失：`--source-s-profile PATH`）。S1 前的 arc 快照 `b1c0a9e9…` 在 `.tmp/b1-stair-redrape/baseline/...`，仅作 diff 对照（脚本不依赖它）。

### 3.2 对当前 full-profile 的几何对照

对每站（中心线 snap 点 `P=(x,z)`，`s`=arc s）：

| 字段 | 算法 |
|---|---|
| `s` | `arcAtSourceS(sourceS)`，6 位小数；`sourceS = centerline.stops[i].distM` |
| `offsetAtSM` | P 到 `Q(s)` 的欧氏距离（m）；`Q(s)` = full-profile arrays 在 arc s 处的线性插值 (x,z)。S1 后 24 站同 163a0a；shengxianfang 9.97→9.68、nantianmen 19.32→26.06 |
| `sNearestCurrent` | 把 P 投影到当前 full-profile 折线各段（点→线段最近点），取最近点的 arc s（1 位小数） |
| `offsetCurrentM` | 上述最近点的欧氏距离（m，2 位小数）；S1 re-drape 未改变任何站的最近点距离 → 26/26 同 163a0a |
| `currentArcAtS` | 保留为 `s` 的别名（G2 后恒等） |
| `candidateRanges` | 覆盖 `s` 的激活 candidate union 区间（arc 域 + source-s 端点） |

`offsetCurrentM` / `confidence` 26/26 与 163a0a pre-reparam 逐站一致；`offsetAtSM` 24 站一致，仅 shengxianfang / nantianmen 因 S1 改值（§11.2）；`sNearestCurrent` 26/26 数值与 b1c0a9e9 相同。脚本另行校验 `sEqualsArcAtSourceS`、`sourceSReconstruction` 等。

### 3.3 candidate replacement union

`decisions/data-repairs.json` 中 `status=candidate-pending-field-validation` 的 active replacements：`hairpin-chord-candidate`（fromS 1874.6 → fullExtensionToS 1914，并入 b1-1896-corner-fillet 1885.6–1905.6） + pending `fullBypasses` 10 个 + pending `fullCurves` 8 个 + pending `fullStairBypasses` 3 个（S1，本表 union 8–10）→ 按 source-s 排序、合并重叠（含 fillet）→ **18 个 union 区间**（共 22 个 active entries）。`fullStairSmooths`（1 个，8352.17–8361.12）是中心线平滑，不是 replacement 窗口，与 task-18 一样**不计入** union。

- source-s 合计 **2874.8 m / 10412.2 = 27.61%**；`arcAtSourceS` 端点映射后 **1377.60 m / 8902.465 = 15.47%**。
- **16/26** 站 s 落在 union 内；10 站不在（daimiao, daizongfang, guandimiao, wanxianlou, doumugong, hutian, huimaling, duisongshan, shibapan, riguanfeng）。
- superseded / rejected 的 decision（b1-3475-zone-bypass、b1-3800-hairpin-redesign-long-hermite、b1-10076-zone18-bypass、b1-10117-arc5、b1-9974-zone17-18-bypass，以及 S1 被 supersede 的 b1-8588-stairs-bypass / b1-8682-small-bypass / b1-8871-stairs-bypass 等）**不计入** union。

| # | active ids（ids[0] = 主 decision） | source-s 窗口 | arc s 窗口 | arc 长度 (m) |
|---:|---|---|---|---:|
| 1 | `hairpin-chord-candidate`, `b1-1896-corner-fillet` | 1874.6–1914 | 1872.585731–1889.678033 | 17.09 |
| 2 | `b1-clear02-merge-3386-4190-chord` | 3386–4190 | 3361.405877–3498.176196 | 136.77 |
| 3 | `b1-5660-zigzag-bypass` | 5625–5710 | 4932.136761–4971.777137 | 39.64 |
| 4 | `b1-5860-uturn-bezier`, `b1-5955-uturn-bezier`, `b1-5936-seam-fillet` | 5802–5976 | 5063.540413–5172.877726 | 109.34 |
| 5 | `b1-6264-loop-bypass`, `b1-6264-loop-entry-fillet` | 6240–6295 | 5436.8198–5480.467101 | 43.65 |
| 6 | `b1-6851-loop-bypass` | 6848–6983 | 6031.655829–6137.873828 | 106.22 |
| 7 | `b1-7375-switchback-bypass` | 7341–7417 | 6494.131469–6552.053406 | 57.92 |
| 8 | `b1-7571-hermite` | 7488–7734 | 6622.172914–6784.811838 | 162.64 |
| 9 | `b1-8588-stairs-redrape` | 8573.6–8658.4 | 7622.860253–7700.285386 | 77.43 |
| 10 | `b1-8682-stairs-requantize` | 8660.8–8774.8 | 7702.665969–7804.104919 | 101.44 |
| 11 | `b1-8871-stairs-requantize` | 8816.5–8939.1 | 7845.803904–7931.579027 | 85.78 |
| 12 | `b1-9211-long-bypass` | 9104.1–9378.1 | 8095.787032–8260.748483 | 164.96 |
| 13 | `b1-9453-zone14-bypass` | 9407.1–9477.1 | 8289.698555–8340.494119 | 50.8 |
| 14 | `b1-9638-zone15-bypass` | 9583.1–9721.1 | 8446.006658–8470.592404 | 24.59 |
| 15 | `b1-9858-zone16-bypass` | 9759.1–9860.1 | 8508.368985–8597.978448 | 89.61 |
| 16 | `b1-9863-zone16-bypass` | 9861.1–9887.1 | 8598.734887–8619.006939 | 20.27 |
| 17 | `b1-9909-hermite` | 9896.1–9917.1 | 8627.721718–8642.673609 | 14.95 |
| 18 | `b1-z18-v2-bezier-9931.1-10240.1-p24.1` | 9931.1–10240.1 | 8656.65123–8731.171339 | 74.52 |

`candidateRanges` 条目 = `{id, fromS, toS, ids, sourceFromS, sourceToS}`：`fromS/toS` 是 arc s，`sourceFromS/sourceToS` 是原 decision 的 source-s 窗口；`ids[0]`（= `id`）是按原始 source-s 跨度最大的主 decision，`ids` 是该 union 区间合并的全部 active decision。**S1 后 union 8–10** 的 ids 变成 `b1-8588-stairs-redrape` / `b1-8682-stairs-requantize` / `b1-8871-stairs-requantize`，arc 窗口随新映射更新；0–7 不变；11–18 整体 −0.00044 左右（见上表）。

### 3.4 confidence rubric（与 JSON `confidenceLegend` 一致；表示「对当前 candidate guide 的可用度」）

| confidence | 条件 | 数量 | 站 |
|---|---|---:|---|
| high | offsetCurrentM ≤ 1.0 m | 13 | daimiao, daizongfang, guandimiao, wanxianlou, doumugong, hutian, huimaling, kuaihuosanli, wudafusong, duisongshan, shibapan, tangmoya, riguanfeng |
| medium | 1.0 < offsetCurrentM ≤ 20 m | 6 | yitianmen, hongmengong, zhongtianmen, yunbuqiao, shengxianfang, nantianmen |
| low | offsetCurrentM > 20 m | 7 | jingshiyu, wangrensong, chaoyangdong, tianjie, bixiaci, wuyueduzun, yuhuangding |

> 26/26 的 sourceS 来源本身同级（centerline distM，与 tour 一致）；confidence 的差别只在「s 处的当前 candidate 几何是否还贴着站」。`high` 也不代表 sourceS 可信度更高或 arc s 已获 gate 签收。S1 后 offsetCurrentM 26/26 未变 → 分布仍 **high 13 / medium 6 / low 7**。

### 3.5 字段说明（`world-src/route-stations.json`，schema `route-stations-2`）

顶层：`schemaVersion`（`route-stations-2`）、`generatedAt`、`title`、`status`、`scope`、`pathBase`、`snapshot`、`sDefinition`、`sMapping`、`confidenceLegend`、`summary`、`legacyRouteKm`、`candidateReplacementUnion`、`candidateReplacementUnionNote`、`sources`、`references`、`portals`、`stations[26]`、`validation`、`gaps`、`methodNote`。

每站字段（**加粗 = 本次重算/新增**）：`id`、`order`、**`name`**、`englishName`、**`aliases`**、`chapter`、`type`、**`s`**（arc）、**`sourceS`**（旧 s，新增）、**`source`**、**`confidence`**、**`notes`**、`routeKm`、`lat`、`lon`、`altitudeM`、`x`、`z`、`snapDistM`、`sNearestCurrent`、`offsetCurrentM`、`offsetAtSM`、`currentArcAtS`（=s）、`candidateRanges`、`portalIds`。

- `s`：arc s（6 位小数，与数字 evidence 一致）；`sourceS`：中心线 stops[].distM（原 `s` 迁移而来）。
- `source`：`data/v2/geo/hongmen-centerline.json#stops[i].distM`（sourceS 的来源；i = order−1）。
- `aliases`：只用于检索匹配，不是官方别名表（保留旧值）。
- 误差三层：`snapDistM`（seed→centerline snap 偏移，源字段）；`offsetCurrentM`（→当前 candidate 最近点）；`offsetAtSM`（同 s 处偏离）；arc s 映射舍入 ±0.0000005 m（6 位小数）。
- `candidateRanges`：空数组 = 不在任何激活 candidate replacement 内；否则 `{id, fromS, toS, ids, sourceFromS, sourceToS}`（§3.3）。
- `portalIds`：指向顶层 `portals[].id`；只有 2 站非空。
- `snapshot`：`fullProfile{sha256,sha256_16,bytes,rows,sMax,sourceSMax,zeroLengthSteps}`（S1：rows 13043、zeroLengthSteps 1633）、`worldV2{sha256,contentHash,generatedAt}`、`decisions{sha256}`、`sourceSProfile{path,sha256}`。校验 freshness 就用这些 hash（不要用 generatedAt 比较）。`summary.stairRedrape` 记录 S1 windows 3 / rows 11700→13043 / oldRows 325 / rawRows 1668。
- `sMapping`：`sourceSProfile`、`arcProfile`、`method`、`sourceSReconstruction`（S1 行表重构：3 窗 oldRows/rawRows/newRowStart/newRowEnd/outside 计数）、`stationMappings[26]`、`unionBoundaries[18]`。

### 3.6 portal 链接规则

`world-src/route-audit/portals-street.json` 的 4 个 portal 是唯一已审计门户（street portals only）。按名称簇把它们挂到站（**语义链接，不是同点**）；portal s 是 street/source-s 域，**不可与 station arc s 相减**。

| portal id | 名称 | portal s（source-s） | width×height (m) | clearanceS | 挂靠 station | portal s − station sourceS (m) |
|---|---|---:|---|---|---|---:|
| yitianmen-fang | 一天门坊 | 1827 | 2.65×2.8 | 1825.075–1828.925 | yitianmen | -54.2 |
| kongzi-denglinchu-fang | 孔子登临处坊 | 1844 | 3.1×3.1 | 1841.85–1846.15 | yitianmen | -37.2 |
| tianjie-fang | 天阶坊 | 1861 | 2.5×2.8 | 1859.15–1862.85 | yitianmen | -20.2 |
| hongmen-arch | 红门拱洞 | 1898 | 2.95×2.6 | 1892.5–1897.5 | hongmengong | +0.5 |

- `yitianmen` 的 3 个坊 portal 的 s 比站 sourceS 早 20–54 m；不要把 portal s 当站 s。
- `hongmengong` sourceS 1897.5 与 红门拱洞 portal 1898 只差 +0.5 m；`clearanceS 1892.5–1897.5` 与 street route sMax 1897.5 相接（clear 区到 1897.5，portal center 1898）。
- 其余 22 站没有 portal 记录；M11_CORRIDOR_PLAN §5 提到的其它红门宫门户（西院门/元君殿门等 3 个）未在 `world-src` 形成净空审计 → G4。

### 3.7 sNearestCurrent 非单调（不得当排序键）

- 26 站 `sNearestCurrent`（arc）：0, 666.8, 1651.5, 1872.6, 1882.7, 2281.0, 3157.0, 3580.6, 4874.1, 5034.0, 5457.0, 6032.1, 6512.0, 6550.1, 6654.4, 6715.9, 7109.8, 7480.4, 7763.5, 7896.1, 8179.3, 8402.6, 8607.6, **8693.3**, **8680.3**, 8902.5。
- 唯一倒序：order 25 yuhuangding 8680.3 < order 24 wuyueduzun 8693.3（Δ −13.0 m）。clear-06 的 z18 v2 bezier 让两站的最近点互换。
- **用途限制**：`sNearestCurrent` 只是「站 x,z 到 guide 的最近点」读法，不是站地址、不是站序；排序/进度/到达判定一律用 nominal `s` / `order`（或用 `offsetCurrentM` 做可达度）。
- 该检查在 `validation.checks` 里是 `severity: advisory`、`ok: false`；`validation.ok` 只表示 hard checks 通过（14/14）。

## 4. 26 站总表

下表由 `scripts/update-route-stations.mjs` 生成（`<!-- BEGIN AUTO:stations -->` 块，勿手改）；`s` 与 `sourceS` 均为 m；`sNearestCurrent` / `offsetCurrentM` / `offsetAtSM` 见 §3.2；`snap` = `snapDistM`。

<!-- BEGIN AUTO:stations (scripts/update-route-stations.mjs; do not edit by hand) -->

**当前快照（自动生成，勿手改）**：full-profile sha256 2d09eb0687e58b2852094e019bc75d2ceb8249b6efb78133c71b9dc5a497c143（1720291 B，13042 行，arc s 0–9887.019）；world.v2 contentHash 7e4c5242ed684f3a，generatedAt 2026-12-20T12:48:10.790Z；data-repairs sha256 c221f9611e1f90aa5ce9727754a48cbb5906f179b202d15e5ff8c5b660bb6f67；sourceS 参照 profile sha256 163a0a6928c9ec45f6c255f6c007d604939036539a43fbb013c10fad512e5c71。

**派生计数**：confidence high 16 / medium 10 / low 0；candidate union 39 段，arc 3134.65 m（31.7% of arc s），source-s 3647.4 m（35.03%）；17/26 站 s 落在 union 内；offsetCurrentM mean 2.59 / max 19.28（nantianmen）；sNearestCurrent 倒序 0 处。

| # | id | 站名 | s arc (m) | sourceS (m) | sNearestCurrent | offsetCurrentM (m) | offsetAtSM (m) | snap (m) | confidence | candidateRanges ids |
|---:|---|---|---:|---:|---:|---:|---:|---:|---|---|
| 1 | daimiao | 岱庙 | 0 | 0 | 0.0 | 0.00 | 0.00 | 26.9 | high | — |
| 2 | daizongfang | 岱宗坊 | 694.126365 | 667.5 | 694.1 | 0.00 | 0.01 | 11.7 | high | — |
| 3 | guandimiao | 关帝庙 | 1677.312876 | 1652.6 | 1677.3 | 0.00 | 0.00 | 11.3 | high | — |
| 4 | yitianmen | 一天门·孔子登临处 | 1896.81873 | 1881.2 | 1897.5 | 4.27 | 4.35 | 2.1 | medium | b1-g2-radius-02, hairpin-chord-candidate, b1-1896-corner-fillet, b1-g2-fillet-t1-f01-c06-1875, b1-g2-fillet-t1-f02-c06-1915 |
| 5 | hongmengong | 红门宫 | 1902.455977 | 1897.5 | 1904.0 | 6.66 | 6.93 | 2 | medium | b1-g2-radius-02, hairpin-chord-candidate, b1-1896-corner-fillet, b1-g2-fillet-t1-f01-c06-1875, b1-g2-fillet-t1-f02-c06-1915 |
| 6 | wanxianlou | 万仙楼 | 2299.134985 | 2305.4 | 2299.1 | 0.00 | 0.01 | 3.4 | high | — |
| 7 | doumugong | 斗母宫 | 3174.9731 | 3181.5 | 3175.0 | 0.00 | 0.00 | 11.4 | high | — |
| 8 | jingshiyu | 经石峪 | 3738.663518 | 3801.8 | 3678.9 | 0.01 | 33.07 | 2.4 | high | b1-station-detour-jingshiyu-3386-4190 |
| 9 | hutian | 壶天阁 | 5447.938181 | 5566.5 | 5447.9 | 0.00 | 0.00 | 13.4 | high | — |
| 10 | huimaling | 回马岭 | 5594.458951 | 5772.3 | 5594.6 | 0.65 | 0.67 | 33.8 | high | b1-g2-fillet-t2-f15-c10 |
| 11 | zhongtianmen | 中天门 | 6018.695241 | 6269.4 | 6016.7 | 3.67 | 4.20 | 0.9 | medium | b1-6264-loop-bypass, b1-6264-loop-entry-fillet, b1-g2-fillet-t1-f04-c12-6297 |
| 12 | kuaihuosanli | 快活三里 | 6572.488604 | 6848.4 | 6572.6 | 0.05 | 0.14 | 56.1 | high | b1-6851-loop-bypass, b1-g2-fillet-t3-f32-c20, b1-g2-radius-06 |
| 13 | yunbuqiao | 云步桥 | 7038.378522 | 7363.8 | 7038.9 | 7.35 | 7.36 | 10.1 | medium | b1-7375-switchback-bypass, b1-g2-fillet-t4-f35-c02 |
| 14 | wudafusong | 五大夫松 | 7077.475871 | 7415.1 | 7077.0 | 0.11 | 0.50 | 5.8 | high | b1-7375-switchback-bypass, b1-g2-fillet-t4-f35-c02 |
| 15 | wangrensong | 望人松 | 7197.691641 | 7544.5 | 7190.5 | 3.80 | 9.50 | 1.1 | medium | b1-station-detour-wangrensong-chaoyangdong-7488-7734 |
| 16 | chaoyangdong | 朝阳洞 | 7276.044775 | 7619 | 7307.0 | 7.78 | 36.65 | 7.4 | medium | b1-station-detour-wangrensong-chaoyangdong-7488-7734 |
| 17 | duisongshan | 对松山 | 7721.935997 | 8059.1 | 7721.9 | 0.01 | 0.01 | 43.1 | high | — |
| 18 | shibapan | 十八盘 | 8090.27433 | 8431.2 | 8090.3 | 0.00 | 0.00 | 10.8 | high | — |
| 19 | shengxianfang | 升仙坊 | 8375.040719 | 8732.5 | 8373.3 | 9.52 | 9.68 | 0 | medium | b1-8682-stairs-requantize |
| 20 | nantianmen | 南天门 | 8523.388048 | 8890.1 | 8505.8 | 19.28 | 26.06 | 0.9 | medium | b1-8871-stairs-requantize |
| 21 | tianjie | 天街 | 8812.926119 | 9248.9 | 8812.4 | 1.26 | 1.38 | 6.2 | medium | b1-station-detour-tianjie-9093-9378 |
| 22 | bixiaci | 碧霞祠 | 9168.177224 | 9653.6 | 9161.8 | 0.36 | 6.02 | 2.7 | high | b1-station-detour-bixiaci-9577-9721 |
| 23 | tangmoya | 唐摩崖 | 9367.557725 | 9872.7 | 9367.1 | 0.39 | 0.56 | 2.4 | high | b1-9858-zone16-bypass, b1-9863-zone16-bypass, b1-g2-radius-01, b1-9909-hermite, b1-g2-radius-03, b1-g2-fillet-t1-f08-c32-9861, b1-g2-fillet-t1-f09-c32-9895, b1-g2-fillet-t1-f07-c31-9758 |
| 24 | wuyueduzun | 五岳独尊 | 9529.595913 | 10045.6 | 9474.2 | 2.04 | 56.15 | 2.9 | medium | b1-station-detour-wuyueduzun-yuhuangding-9931-10240 |
| 25 | yuhuangding | 玉皇顶 | 9601.518162 | 10117.7 | 9521.7 | 0.02 | 45.34 | 0.6 | high | b1-station-detour-wuyueduzun-yuhuangding-9931-10240 |
| 26 | riguanfeng | 日观峰·拱北石 | 9887.018596 | 10412.2 | 9887.0 | 0.00 | 0.00 | 0.8 | high | — |

candidateRanges 列展示 union interval 的 ids（id = 跨度最大的主 decision，ids = 合并的全部 active decisions；arc fromS/toS 与 source-s 端点见 JSON）。

<!-- END AUTO:stations -->

**非 high 的备注（摘；完整 `notes` 在 JSON）**：

- **yitianmen (medium)**：hairpin-chord union（arc 1872.59–1889.68）内；最近 s=1872.6，offset 4.97；同 s offsetAtSM 6.59；3 个坊 portal 都早于 sourceS 1881.2。
- **hongmengong (medium)**：hairpin union 内；最近 s=1882.7，offset 2.22（旧 9b205b 快照 0.69/high）；同 s 2.24；sourceS 1897.5=street sMax；红门拱洞 portal 1898（Δ+0.5 m）。
- **zhongtianmen (medium)**：b1-6264-loop-bypass（arc 5436.82–5480.47）内；最近 s=5457.0，offset 3.67；同 s 4.20。
- **yunbuqiao (medium)**：b1-7375-switchback-bypass（arc 6494.13–6552.05）内；最近 s=6512.0，offset 7.35；同 s 7.36。
- **shengxianfang (medium)**：b1-8682-stairs-requantize（arc 7702.67–7804.10）内；s 7765.282406（S1 后，旧 7766.472747）；最近 s=7763.5，offsetCurrentM 9.52；同 s 处 offsetAtSM 9.68（旧 9.97）；anchor sourceS=8735.6 比 stop sourceS 8732.5 大 3.1 m。
- **nantianmen (medium)**：b1-8871-stairs-requantize（arc 7845.80–7931.58）内；s 7913.629237（S1 后，旧 7897.303778；=新 jin stairSections toM）；最近 s=7896.1，offsetCurrentM 19.28；同 s 处 offsetAtSM 26.06（旧 19.32）。
- **jingshiyu (low)**：b1-clear02-merge-3386-4190-chord（arc 3361.41–3498.18；source-s 3386–4190）→ 最近 s=3580.6，offset **200.26**（旧 96.21 → 新 200.26，clear-02 merge 把 3386–4145 hairpin complex + 4145–4190 exit bend 合成直弦）；同 s 处 **254.90**。
- **wangrensong (low)**：b1-7571-hermite → 41.70；同 s 41.97。
- **chaoyangdong (low)**：b1-7571-hermite → 61.46；同 s 61.88。
- **tianjie (low)**：b1-9211-long-bypass → 58.91；同 s 59.03。
- **bixiaci (low)**：b1-9638-zone15-bypass → 最近 8402.6 / 25.09；同 s 48.38。
- **wuyueduzun (low)**：b1-z18-v2-bezier-9931.1-10240.1-p24.1 → 39.23；同 s 40.92（旧 0.64/high）。
- **yuhuangding (low)**：同 z18 bezier → 82.14；同 s 87.19（旧 6.27/medium）；且 sNearestCurrent 8680.3 落在 wuyueduzun 8693.3 之前（§3.7）。
- 例外但 high：tangmoya 0.47、wudafusong 0.11、kuaihuosanli 0.03 虽在 candidate 区段内，当前几何仍贴着站（按 rubric 归 high）。

## 5. 缺口与后续（与 JSON `gaps` 对应）

1. **G1-arc-s-does-not-equal-source-s [caveat]** — B1 G2 已把 full guide 的 s 重参数化为累计水平弧长（sMax 8902.46；原 source-s 10412.2）。sourceS 仍保留在每站（centerline stops[].distM）；candidate decisions 的 fromS/toS 与 street/stairs 的 s 仍是 source-s 域。full arc s 与 street/stairs s 数值区间重叠但不同域；必须先按 routeId 分域，不得跨 route 比较/相减 s。
2. **G2-7-stations-severed-by-candidate-bypass [blocking]** — 7/26 站 offsetCurrentM >20 m（low）：jingshiyu 200.26, yuhuangding 82.14, chaoyangdong 61.46, tianjie 58.91, wangrensong 41.70, wuyueduzun 39.23, bixiaci 25.09。需 source-level 恢复支路/改线或加 spur 后才可宣称可达。与旧 9b205b 快照比：jingshiyu 96.21→200.26（clear-02 merge）；wuyueduzun 0.64→39.23、yuhuangding 6.27→82.14（clear-06 z18 bezier）；hongmengong 0.69→2.22（high→medium；clear-01 b1-1896-corner-fillet 覆盖本站）。
3. **G3-6-stations-offset-1to20m [warning]** — 6/26 站 candidate offset 1–20 m：yitianmen 4.97, hongmengong 2.22, zhongtianmen 3.67, yunbuqiao 7.35, shengxianfang 9.52, nantianmen 19.28。名义 s 仍可用；若在 candidate guide 上放触发点用 sNearestCurrent。
4. **G4-portals-incomplete [blocking]** — world-src 只有 4 个 street portal（街段 4/4）；其余 hero 区 portal 未审计；M11_CORRIDOR_PLAN 提到的 7 portal 只有 4 个有净空数据。
5. **G5-stop-vs-portal-s-not-same [warning]** — yitianmen sourceS=1881.2 而 3 个同名坊 portal s=1827/1844/1861（早 20–54 m）；hongmengong sourceS=1897.5 vs 红门拱洞 portal s=1898（Δ0.5 m）。这些 portal s 是 street/source-s 域；只做名称簇语义链接，不当作同一 s，也不可与 full arc s 混算。
6. **G6-snap-offset [caveat]** — snapDistM >20 m 有 4 站：kuaihuosanli 56.1、duisongshan 43.1、huimaling 33.8、daimiao 26.9；>10 m 共 10 站。s 是中心线 snap 点；seed lat/lon 只是元数据，不可当站位坐标。
7. **G7-not-integrated [todo]** — route-stations.json 仍是 source-level 文件，未接入 scripts/build-world.mjs、world.v2.json、validate-world.mjs 或运行时。已新增 scripts/update-route-stations.mjs（重算 + --check）；接入接口建议见 §10。
8. **G8-shengxianfang-anchor-vs-stop [caveat]** — 十八盘边界 anchor shengxianfang=8735.6（source-s），stop sourceS shengxianfang=8732.5（差 3.1 m）；两者在现有数据并存（tour walk split 也用 3.1 m 段），不可混用。
9. **G9-legacy-route-km-not-s [caveat]** — 旧 route_km = 26 站折线 haversine 8.406 km，不是中心线 s；等比放大最大误差 617.5 m、平均 288.2 m（最佳线性拟合 R² 0.99734 / RMSE 165.8 m）。不可用 route_km 推导 s。
10. **G10-snearestcurrent-not-monotonic [warning]** — sNearestCurrent 不随站序单调：yuhuangding 8680.3 < wuyueduzun 8693.3（1 处倒序）。z18 bezier（clear-06）后两站最近点互换；不得用 sNearestCurrent 排序/做进度/当站地址；站序用 nominal s / order。
11. **G11-source-s-arc-s-mapping-is-a-snapshot [caveat]** — station s 由 pre-reparam sourceS 参照（sha256 163a0a69…）重构的 sourceS 行表 → 当前 full-profile arcS（13,043 行）线性映射得到：B1 G2 时同行一一对应；S1 后 3 个 fullStairBypass 窗（8588/8682/8871）的行从 raw corridor 回填（旧 325 → raw 1,668 行）。任何 full-profile 几何或行数变化后必须重跑 scripts/update-route-stations.mjs；若映射基准丢失，传 --source-s-profile。当前快照 full-profile sha256 08e43c31…、world contentHash 5059d0fa…。
12. **G12-s1-stair-redrape-arc-shift [caveat]** — S1（task-20 b1-stair-redrape，17:54 +08）把 3 个 stair fullBypass 换成 fullStairBypasses（1:1 保行 redrape）：rows 11700→13043、zeroLengthSteps 824→1633、sMax 8902.46539098→8902.46495119（−0.00044 m）。站 s 变化：shengxianfang 7766.472747→7765.282406、nantianmen 7897.303778→7913.629237（=新 jin stairSections toM），tianjie/bixiaci/tangmoya/wuyueduzun/yuhuangding/riguanfeng 各 −0.00044；offsetAtSM 变：shengxianfang 9.97→9.68、nantianmen 19.32→26.06。union 8–10 的 ids 换成 b1-8588-stairs-redrape / b1-8682-stairs-requantize / b1-8871-stairs-requantize，arc 端点随新映射更新；shibapan 与所有 offsetCurrentM/confidence 不变（13/6/7）。

**建议的消费方式**：站序/章节/叙事用 `s`（现在 = arc m）或 `order`；若要在 **当前 candidate guide** 上放「走到站」的触发点，用 `sNearestCurrent` 且必须先看 confidence（low 7 站未解决；medium 6 站 s 与 candidate 有 1–20 m 偏差）。portal 的 s 只用于 portal 净空/过门约束（source-s 域），不替代站 s。**不要**用 `sNearestCurrent` 排序（§3.7），也不要把 full arc s 与 street/stairs s 混算。

**验收影响**：B1 的「26 站有 s / 0 站无映射」在 source-level 有 26/26 arc-s 映射（数据 + validation 14/14 hard）；但 G2 low 7 站未处置、G4 portal 未全、arc 重参数化本身仍属 task-16 的 gate 工作、S1 stair redrape 的验收归 task-20 的 stairs QA，**不能凭本文件宣称 B1 通过**。**尚未接入**：world.v2 没有 station 表，build-world / validate-world / runtime 未读 route-stations.json（§10）。

## 6. 复算与校验

### 6.1 输入快照（sha256 全值）

以下路径相对 repo root `shuyou-taishan/`（与 JSON `sources[].path`、`pathBase` 一致）。

| 文件 | sha256 | 大小 (B) | 用途 |
|---|---|---:|---|
| `data/v2/geo/hongmen-centerline.json` | `17635edc1861f8192a73b91bee6ae9998223de009866b6d1e21f825cc3365962` | 132325 | sourceS 主来源；x/z/snapDistM |
| `data/v2/tours/hongmen.json` | `43b674740923947ad67b1ebad5708c12e6de27858efcc2d802cea12f5b5cb9ab` | 57066 | sourceS 交叉校验（26/26 相等） |
| `data/stops.json` | `bae0d47b2c67ce1588d71f757fdcc65eb79975ffb4be810a1dfa62fad16cbbdc` | 58444 | 站 id/name/order/lat/lon/altitude/route_km |
| `data/route-profile.json` | `1c31dc40d249f7992220c91a06dea3a8c8dbccb2fdea10d32c31e7a8585a73a2` | 22559 | 旧 route_km 口径 |
| `data/v2/landmarks.seed.json` | `dbad0865dc20010cf360842de540b4e050d235f02e94ce04bb25afd5baf7a4b0` | 9453 | v2 seed 身份/坐标交叉校验 |
| `openworld/public/data/corridor/profile.json` | `e3e1d6fdafa69f9e41789a08d5f1921c507648aa45709f08eeeca517564d220f` | 674343 | raw corridor（source-s 域） |
| `openworld/public/data/generated/full-profile.json` | `08e43c315811cee9238ea78b439d1a64f5eca7c1f718dd8a9b17863523932d52` | 1887990 | 当前 candidate full guide（arc s）→ s / offset / nearest |
| `openworld/world-src/decisions/data-repairs.json` | `53723ef3375209e7c8749cf2ae0ac295194312a2226172e526592fdfc30e575b` | 27694 | candidate union 的 source-s 窗口（含 S1 fullStairBypasses 3） |
| `openworld/world-src/route-audit/portals-street.json` | `a23cbe4855408a7b8314e8e1220206e4fa1dcc52ef70529ee0b928d5245f258d` | 996 | 4 个 street portal（context） |
| `openworld/public/data/world.v2.json` | `0ef14b96e0a5a5afd1905eb0b353753f70b52f951a83f7202a953ce85ecb8ec6` | 199254 | contentHash `5059d0fa2f1b35fb`；generatedAt `2026-12-19T09:54:03.454Z`；guide sha 绑定 |
| `openworld/public/data/generated/street.normalized.json` | `6eb58d20fd9e5733c30d7e02958c16169efd00f4cef027e2ab07355d6c90ed6c` | 269546 | street 段边界（context） |
| `openworld/.tmp/b1-arc-reparam/baseline/public/data/generated/full-profile.json` | `163a0a6928c9ec45f6c255f6c007d604939036539a43fbb013c10fad512e5c71` | 1504703 | **pre-reparam sourceS 参照**：arrays.s = source-s（11,700 行）；S1 后用于窗外 sourceS 序列、窗内由 raw corridor 回填（§3.1） |
| `openworld/.tmp/b1-stair-redrape/baseline/public/data/generated/full-profile.json` | `b1c0a9e9ada4eb9a01e038abf4874edfef3f4757748bd191851bb7afa9154283` | 1649654 | S1 前 arc 快照（只作 §11.2 diff 对照；脚本不依赖） |

- `full-profile` 是 world.v2 route `full` 的 guide：`guide.sha256`（16 位）= `08e43c315811cee9`，`guide.bytes` = 1887990；`sMin 0` / `sMax 8902.46495118527`。
- `world.v2` contentHash 按 `sha256(JSON.stringify(routes)).slice(0,16)` 复算 = `5059d0fa2f1b35fb`（`snapshotBinding` 校验）。
- sourceS 参照 profile 路径写在 `snapshot.sourceSProfile.path`；SHA 不符时脚本拒绝（`--source-s-profile` 可覆盖）。
- **相关 evidence**：**task-20 S1** — `evidence/b1-stair-redrape.json`（ledger：final hashes、stairs QA 7/7、rows 11700→13043、arc caveat）、`evidence/b1-stair-redrape-stairs-qa.json`、`evidence/b1-after-bypass-audit-stairs-r1.json`、`evidence/b1-stair-redrape-probe-final-repeat.json`；**task-16 G2** — `evidence/b1-arc-reparam.json`（基线 163a0a→b1c0a9e9）、`evidence/b1-arc-reparam-boundaries.json`（66 个 chunk/cell 的 source-s→arc 边界映射；同一 `arcAtSourceS`，可用于独立复核；S1 前）、`evidence/b1-after-bypass-audit-arc.json`。
- 任一输入变化（尤其 `full-profile`、`data-repairs`、`world.v2`、`world-src/route-stations.json`）→ 重跑 `node scripts/update-route-stations.mjs`；`--check` 会在 stale 时 exit 1。

### 6.2 校验结果（`route-stations.json.validation`）

`validation.ok = true`：**14/14 hard checks PASS**；**1 个 advisory failure：`sNearestCurrentMonotonic`**（§3.7，非数据错误，是 z18 bezier 的几何后果）。

| check | severity | 结果 | detail 摘要 |
|---|---|---|---|
| stationCount | hard | PASS | 26 stations, order 1..26 continuous; s distinct 26/26 |
| identityMatchesOldStops | hard | PASS | id/order == data/stops.json + centerline.stops；name 26/26；x/z/snapDistM == centerline stops 26/26 |
| sourceSEqualsCenterlineDistM | hard | PASS | 26/26 sourceS === centerline stops[].distM |
| sourceSEqualsTourDistM | hard | PASS | 26/26 sourceS === tours/hongmen.json stops[].distM |
| sStrictlyIncreasing | hard | PASS | s[0]=0 < ... < s[25]=8902.464951 |
| sWithinRange | hard | PASS | all arc s within [0, 8902.465]（6 位小数舍入容差 1e-6） |
| centerlineIndexBinding | hard | PASS | sourceS === cumulativeM[index] 且 x,z === points[index]（26/26） |
| sourceSReconstruction | hard | PASS | 11700→13043 rows；3 窗 old 325 → raw 1668 行；11375 窗外行 geometry+sourceS == pre-reparam 参照（2569 行 stepIdx/zoneIdx 0→−1）；窗内 y/stepIdx/zoneIdx/riser == raw；sourceS 非降、末值 10412.2 |
| requiredFieldsPresent | hard | PASS | name,s,sourceS,source,confidence,notes,aliases,sNearestCurrent,offsetCurrentM,offsetAtSM,candidateRanges 26/26 |
| snapshotBinding | hard | PASS | guide sha `08e43c315811cee9`；bytes 1887990；world contentHash `5059d0fa2f1b35fb`；route s 0..8902.46495118527 |
| arcLengthInvariant | hard | PASS | 13043 行：max|ds−hypot(dx,dz)| = 9.03e-13；non-monotonic 0；zero-length steps 1633；s[last]==lengthM |
| sEqualsArcAtSourceS | hard | PASS | 26/26 s === round(arcAtSourceS(sourceS), 6)；max|dev| = 0 |
| confidenceRubric | hard | PASS | confidence === rubric(offsetCurrentM)：high 13 / medium 6 / low 7 |
| candidateRangesFromUnion | hard | PASS | 16/26 站 s 落在 mapped union（18 段；arc 1377.60 m；15.47%）；source-s 2874.8 m；27.61% |
| sNearestCurrentMonotonic | **advisory** | **FAIL** | 1 inversion：yuhuangding 8680.3 < wuyueduzun 8693.3（order 25 < 24）→ 不得用 sNearestCurrent 排序 |

此外脚本自身在写盘前会硬校验 sourceS 重建（§3.1）：3 窗 oldRows/rawRows 行数守恒、窗内字段逐行 == raw、窗外 11,375 行 geometry+sourceS == pre-reparam 参照、sourceS 非降、`arcLength.sourceSMax` 一致；任一不符直接 exit 1。

### 6.3 可复算公式

```
sourceS[i] = centerline.stops[i].distM  (i = 0..25, order-1)
s[i] = arcAtSourceS(sourceS[i])       (6 位小数; §3.1)
offsetAtSM[i] = |station(x,z) - atS(full, s[i])|
sNearestCurrent[i] = argmin_s |station(x,z) - full polyline(s)|
offsetCurrentM[i] = that min distance
confidence[i] = offsetCurrentM<=1 ? high : offsetCurrentM<=20 ? medium : low
candidateRanges[i] = union.filter(u => s[i] in [u.fromS, u.toS])
sourceS row table = pre-reparam 163a0a source-s sequence + raw corridor rows for the 3 S1 fullStairBypass windows (13043 rows)
union = merge(source-s windows of pending fullBypasses/fullCurves/fullStairBypasses + hairpin[1874.6,1914]) then arcAtSourceS endpoints
```

独立复核点：`s[0]=0`、`s[25]=8902.464951≈sMax`；`len(full)=8902.46495118527`；`high 13 / medium 6 / low 7`；union 18 段 / arc 1377.60 m / source-s 2874.8 m；16/26 站 in union；`sNearestCurrent` 1 处倒序（yuhuangding < wuyueduzun）；`arcLength.zeroLengthSteps=1633`；S1 sourceS 重建：11700−325+1668=13043，窗外 11375 行同 pre-reparam 参照（0 geometry diff），窗内 1668 行 == raw y/stepIdx/zoneIdx/riser。

### 6.4 复算脚本（新增）

`scripts/update-route-stations.mjs`（无第三方依赖，纯 Node）：

```
node scripts/update-route-stations.mjs             # 重算 → 写 world-src/route-stations.json + 本文件 AUTO 块
node scripts/update-route-stations.mjs --check     # 只读；JSON 或 AUTO 块 stale 则 exit 1（可进 CI / validator）
node scripts/update-route-stations.mjs --dry-run   # 只算不写，打印 summary/stationS
node scripts/update-route-stations.mjs --json      # 写盘后再打印机器可读 summary
node scripts/update-route-stations.mjs --source-s-profile PATH   # 覆盖 sourceS 参照（或 env ROUTE_STATIONS_SOURCE_S_PROFILE）
```

- 读 `route-stations.json` 的 26 站身份字段（id/order/name/aliases/chapter/type/x/z/snapDistM/portalIds 等）与 `sources[].path`；重算并写回所有派生字段（`s`、`sourceS`、`sNearestCurrent`、`offsetCurrentM`、`offsetAtSM`、`currentArcAtS`、`confidence`、`candidateRanges`、`notes`、`summary`、`candidateReplacementUnion`、`sDefinition`、`sMapping`、`snapshot`、`sources[].sha256`、`validation`、`gaps`、`methodNote`）。
- `--check` 比较除 `generatedAt` 外的所有 owned 字段（`schemaVersion…methodNote`）+ 本文件 AUTO 块；`--check` 不写盘。
- `--check` 成功输出：`route-stations.json is CURRENT: full-profile 08e43c315811cee9, world contentHash 5059d0fa2f1b35fb, 26 stations, high 13/medium 6/low 7; md AUTO block ok`；并提示 advisory `sNearestCurrentMonotonic`。
- 脚本失败保护：若 hard validation 失败或 sourceS 重建校验不符，**不会写盘**。

## 7. 旧 route_km 对照（为什么不可换算）

- 旧 `data/stops.json.route_km`：0 → 8.406，来自 `data/route-profile.json`（haversine 26 站折线）。与 corridor s（0→10412.2 source-s）不是同一把尺，更不是 arc s（0→8902.465）。
- 等比放大 s′ = route_km × 10412.2/8.406：最大 |误差| **617.5 m**（doumugong），平均 **288.2 m**；只有 3 站差 <10 m、4 站 <50 m。
- 最优线性拟合（s = a·route_km_m + b）：a=1.2538，b=−366.2，R²=0.99734，RMSE 165.8 m（max |residual| 366.2 m 在 daimiao）。**仍不能用**。
- 结论：s 必须由 sourceS（centerline distM）经 arcAtSourceS 得到；不要用 route_km、9.5 km 或任何线性比例近似 s。

| # | id | route_km (旧) | 等比放大 s′ (source-s, m) | s′ − sourceS (m) |
|---:|---|---:|---:|---:|
| 1 | daimiao | 0 | 0.0 | +0.0 |
| 2 | daizongfang | 0.621 | 769.2 | +101.7 |
| 3 | guandimiao | 1.598 | 1979.4 | +326.8 |
| 4 | yitianmen | 1.814 | 2246.9 | +365.7 |
| 5 | hongmengong | 1.827 | 2263.0 | +365.5 |
| 6 | wanxianlou | 2.217 | 2746.1 | +440.7 |
| 7 | doumugong | 3.067 | 3799.0 | +617.5 |
| 8 | jingshiyu | 3.523 | 4363.8 | +562.0 |
| 9 | hutian | 4.815 | 5964.2 | +397.7 |
| 10 | huimaling | 4.979 | 6167.3 | +395.0 |
| 11 | zhongtianmen | 5.367 | 6647.9 | +378.5 |
| 12 | kuaihuosanli | 5.765 | 7140.9 | +292.5 |
| 13 | yunbuqiao | 6.163 | 7633.9 | +270.1 |
| 14 | wudafusong | 6.208 | 7689.6 | +274.5 |
| 15 | wangrensong | 6.279 | 7777.6 | +233.1 |
| 16 | chaoyangdong | 6.346 | 7860.6 | +241.6 |
| 17 | duisongshan | 6.761 | 8374.6 | +315.5 |
| 18 | shibapan | 7.119 | 8818.0 | +386.8 |
| 19 | shengxianfang | 7.405 | 9172.3 | +439.8 |
| 20 | nantianmen | 7.541 | 9340.8 | +450.7 |
| 21 | tianjie | 7.732 | 9577.3 | +328.4 |
| 22 | bixiaci | 7.963 | 9863.5 | +209.9 |
| 23 | tangmoya | 8.03 | 9946.5 | +73.8 |
| 24 | wuyueduzun | 8.104 | 10038.1 | -7.5 |
| 25 | yuhuangding | 8.153 | 10098.8 | -18.9 |
| 26 | riguanfeng | 8.406 | 10412.2 | +0.0 |

## 8. 数据边界与风险

- `data/v2/geo/hongmen-centerline.json` 是 OSM 志愿者几何（非实测测绘）；`stops[].x/z` 是路线 snap 点，不是景点质心。`snapDistM` 见 §2.3。
- 中心线 873 点是重采样（约 18 m，保留拐点/站点/锚点）；sourceS 精度不是连续实测，`distM` 取 0.1 m。arc s 是由行几何累加得到的，不是测绘弧长。
- B1 G2 后 `arrays.s` 在 824 个 zero-length stair riser 行上是重复值；S1 redrape 回填台阶后为 **1,633** 个（s 非严格递增，但非递减）；`atS` / nearest 的实现按 `s[i] <= s` 取最后一个索引，避免除 0。
- 当前 candidate full-profile 还有 after-bypass 净空/几何债（另见 after-bypass-audit 等）；本文件只做 s 对齐，没有重新扫净空，也不评价走测是否通过。
- low 7 站与 medium 6 站说明：**当前 candidate 的 bypass 是设计级候选**，不是最终路由；重新定线后以新的 full-profile 重跑 `node scripts/update-route-stations.mjs`。
- `sNearestCurrent` 非单调（§3.7）：任何拿它当排序键/进度键的下游都会错序（yuhuangding/wuyueduzun）。
- sourceS 参照 profile 在 `.tmp/...` 下（非正式交付目录）；它丢失不破坏已写入的 `s`/`sourceS` 数据，但无法重新推导映射；把源文件另存并传 `--source-s-profile`（sha 必须 163a0a69…）。S1 前 arc 快照在 `.tmp/b1-stair-redrape/baseline/...`（b1c0a9e9…），仅作 diff 对照。
- **S1（task-20）**：3 个 stair 窗 1:1 保行 re-drape，rows 11700→13043、sMax −0.00044；s 在 3 窗及之后变化（§11.2）；sourceS→arcS 参照按 §3.1 重构；`stairSections.fromM/toM` 随 arc 更新（bujin toM 7767.990954，jin toM 7913.629237）。

## 9. 交付物

- **更新** `openworld/world-src/route-stations.json`（schema `route-stations-2`；26 站 arc s + sourceS + offset/sNearest/confidence/candidateRanges/summary/validation/gaps/snapshot/sMapping）。
- **更新** `openworld/docs/plans/B1-stations.md`（本文件）。
- **新增** `openworld/scripts/update-route-stations.mjs`（重算 + `--check` + `--dry-run`）。
- 未改 `scripts/build-world.mjs`、`scripts/validate-world.mjs` 或任何 world 数据；未跑 build / 走测。

## 10. 接入 validator / runtime 的接口建议（未实施，供 lead 派活）

> 本节只给接口与验收点，不改 `build-world.mjs` / `validate-world.mjs` / `src`。建议顺序：10.1 → 10.2 → 10.3，10.4 是最小可选（不改别人的文件就能用 `--check` 兜住 stale）。

### 10.1 build → world.v2：把 arc-s 站表带进运行时

**推荐形状：world.v2 顶层加 `stations`**（不要塞进 `routes[]`，因为 `contentHash = sha256(JSON.stringify(routes)).slice(0,16)` 会把 stations 算进去，改 routes 就会让本文 `snapshot.worldV2.contentHash` 立刻过期，形成 build↔update 的循环）。

```jsonc
// public/data/world.v2.json（顶层）
"stations": {
  "schemaVersion": "route-stations-2",
  "source": "world-src/route-stations.json",
  "snapshot": { "fullProfileSha256": "08e43c31…", "sourceSProfileSha256": "163a0a69…", "generatedAt": "…" },
  "count": 26,
  "items": [
    { "id": "daimiao", "order": 1, "name": "岱庙", "s": 0,
      "sNearestCurrent": 0, "offsetCurrentM": 0, "offsetAtSM": 0,
      "confidence": "high", "candidateRangeIds": [], "x": 26.56, "z": -4.3 }
    // … 26 条；从 route-stations.json 的 stations[] 取字段；candidateRangeIds = candidateRanges.map(r => r.id)
  ]
}
```

- build 流程：`build-world.mjs` 先照常生成 `full-profile` 与 `routes`；然后读 `world-src/route-stations.json`，**先做 freshness 门**：`rs.snapshot.fullProfile.sha256_16 === fullGuide.sha256` 且 `rs.snapshot.fullProfile.bytes === fullGuide.bytes` 且 `rs.snapshot.fullProfile.sMax === route.sMax`；不符 → **fail build**（提示跑 `node scripts/update-route-stations.mjs`），不要静默用旧站表。
- build 后不需要改 `contentHash` 公式（顶层字段不参与）。为了防篡改，validator 直接读 `world-src/route-stations.json` 与 `world.v2.stations.items` 逐项比较即可（或 build 另加 `stationsSha256 = sha256(JSON.stringify(items))`）。
- 若坚持放进 `routes[full].stations`：必须把它纳入 contentHash，并且**嵌入后重跑 `update-route-stations.mjs` 刷新 `snapshot.worldV2.contentHash`**；否则 `snapshotBinding` 会红。推荐还是顶层。
- 最小字段：`id, order, name, s, confidence`；建议带 `sNearestCurrent, offsetCurrentM, offsetAtSM, candidateRangeIds, x, z`（§10.3 的抵达判定要用）。

### 10.2 validator（scripts/validate-world.mjs）建议新增的 blocking 检查

**入口**：`const rs = JSON.parse(await readFile(join(root,'world-src/route-stations.json'),'utf8'))`；`const full = world.routes.find(r=>r.id==='full')`；把 `fullRoute.guide` 的 buffer 已在 `fileCache` 里（`fileCache.get(resolve(dataDir, full.guide.url))`）。新增 check id 建议 `stations.*`，失败用现有 `err()`（可加 `--allow-stale-stations` 逃生门，不默认）。

**硬错误（err）**：
1. **freshness**：`rs.schemaVersion === 'route-stations-2'`；`rs.snapshot.fullProfile.sha256_16 === full.guide.sha256`；`rs.snapshot.fullProfile.bytes === full.guide.bytes`；`rs.snapshot.fullProfile.sMax === full.sMax`；`rs.snapshot.worldV2.contentHash === world.contentHash`。任一不符 → `err('route-stations stale: run node scripts/update-route-stations.mjs')`。
2. **结构**：`rs.stations.length === 26`；`order` 1..26 连续；id 唯一；`s` 严格递增；`s[0] === 0`；`Math.abs(s[last] − full.sMax) <= 1e-6`；`s` 都在 `[full.sMin, full.sMax]`；`confidence ∈ {high,medium,low}`。
3. **sourceS 链**：read `../data/v2/geo/hongmen-centerline.json`（相对 openworld root），`st.sourceS === centerline.stops[i].distM` 26/26；`st.x/z/snapDistM === stops[i].x/z/snapDistM`。
4. **独立复算（用 guide buffer，不信 JSON 自报）**：按 §3.2 从 full-profile arrays 重算 `offsetCurrentM / sNearestCurrent / offsetAtSM`（注意 1633 个重复 arc s 行、零长度段要跳过），断言 `|Δ offsetCurrentM| <= 0.005`、`|Δ offsetAtSM| <= 0.005`、`|Δ sNearestCurrent| <= 0.05`；`confidence === rubric(offsetCurrentM)`。
5. **union/候选**：`rs.candidateReplacementUnion` 的每个 id 都是 `world.decisions` 里 `status==='candidate-pending-field-validation'` 的 decision 且在 source-s 窗口内；union `fromS/toS` 递增不重叠；`st.candidateRanges` 与 `union.filter(u => s∈[fromS,toS])` 一致。
6. **arcLength 契约**（G2）：`full.arcLength.sMax === full.sMax === fullProfile.lengthM`；全 13043 行 `|Δs − hypot(Δx,Δz)| <= 1e-6`（1633 个 zero-length 行 Δs=0 合法）；row count 一致。
7. **（可选）** `world.stations.items` 与 `rs.stations` compact view 逐项相等（若 10.1 已做）。

**warning（不阻塞结构验证，但 gate 要看）**：
- `rs.summary.confidence.low > 0` → `warn('stations low confidence 7/26: ...; B1 26站可到未满足')`；若做 **`--gate-b1`** 模式则升级为 fail（B1 exit 口径：26 站可达）。
- `rs.validation.advisoryFailures` 非空 → warn，特别 `sNearestCurrentMonotonic`（不得用于排序）。
- `rs.summary.maxOffsetCurrentM` 与 `lowStationIds` 打印到 report `stations: {count, high, medium, low, lowIds, maxOffsetCurrentM, snapshotFresh}`，便于 gate 汇总。

**不改 validate-world 的最小替代（可立刻做）**：`package.json` 加 `"stations:check": "node scripts/update-route-stations.mjs --check"` 并串进 `npm run check`（现在 `world:validate` 不读站表；`--check` 已实现同样的 freshness + 分类/union 一致性校验，且 MD AUTO 块 stale 也红）。

### 10.3 runtime 消费（WorldDatabase / app.ts）

- `src/world/worldContract.ts`：加 `export interface WorldStation { id: string; order: number; name: string; s: number; sNearestCurrent: number; offsetCurrentM: number; offsetAtSM: number; confidence: 'high'|'medium'|'low'; candidateRangeIds: string[]; x?: number; z?: number }`；`WorldManifestV2` 加 `stations?: {count:number; items:WorldStation[]; snapshot:{...}}`。
- `src/world/worldDatabase.ts`：`loadWorldDatabase` 里校验 `manifest.stations?.count === 26 && items.length===26 && items.every(...order 1..26, s 递增, confidence ∈ enum)`；加 `get stations(): WorldStation[]`。可选：`WorldDatabase.station(id)`。不做 contentHash 绑定（顶层不在 contentHash 内；freshness 由 validator + snapshot 字段保证）。
- `src/game/app.ts`（HUD/到站）：
  - **站序 = sort by `order`（或 `s`）**，不要按 `sNearestCurrent`（§3.7 倒序）。
  - **进度/到站**：`lastS` 本来就是 `guide.nearest(...).s` —— B1 G2 后 full route 的它 = arc s，**现在与 `station.s` 同域可直接比**：`const arrived = Math.abs(lastS - st.s) <= ARRIVE_WINDOW_S`（建议 8–15 m，按玩法定；这现在是真米）。用 visited id Set 记录，不要用 index/s。
  - **medium**：`sNearestCurrent` 是当前 guide 上离站最近的点；若按 candidate guide 做触发点，可用 `sNearestCurrent` 作为窗口中心（比 `s` 更贴近走得到的点），但 `s` 仍是叙事/站地址。**low**：不触发「已到达」、不显示为可达（可显「未通达/支路待恢复」）——7 个 low 见 §1。
  - **不要把 `station.s` 与 street/stairs 的 `lastS` 比较**：street（1652.6–1897.5）与 stairs（8251.5–8890.1）仍用 source-s；只有 full route 的 guide.s 是 arc s。进入 street/stairs 区域时用各自 route 的 guide（`this.zone` 的 guide）——当前 `app.ts` 的 `lastS` 来自 `this.zone.guide`，天然按 zone 分域，别跨 zone 套用。
  - `candidateRanges` 只在 full arc s 域有意义（已映射）；不要拿它跟 source-s 比较。
- `src/core/saveService.ts`：已访问站存 `stationId[]`（不是 index/s）；默认 `[]`，旧存档兼容。
- 给 QA/调试：`window.__openworld` 可暴露 `stations` 只读数组和当前 `lastS`；不必为玩法新增网络请求（stations 已在 world.v2 内）。

### 10.4 gate 口径建议（B1 26 站）

- **当前可宣告**：`26/26 有 arc s（source-level）`、`26/26 s 映射 validation hard PASS`、`26 站 offset/sNearest/confidence 已按 08e43c31 快照重算`。
- **不能宣告**：`26 站可到`（low 7 站未处置）、`B1 PASS`、`站表已接 validator/runtime`（G7 仍未做）。
- 建议 gate 条件：`stations.snapshotFresh && count===26 && confidence.low===0 && maxOffsetCurrentM<=20`（阈值 owner 签）；`sNearestCurrentMonotonic` 是 advisory，不是 gate 条件。

## 11. 快照变更对照（9b205b → b1c0a9e9 G2 → 08e43c31 S1）

旧 `B1-stations.md` 的派生数字全部绑定 9b205b（08:35Z）。中间经历了 clear-06（269811）与 clear-02 新拓扑（163a0a，09:22Z）、B1 G2 arc 重参数化（b1c0a9e9，09:30Z / world 09:37:30Z）以及 **S1 楼梯 redrape**（08e43c31，world 09:54:03Z）。

### 11.1 9b205b → b1c0a9e9（B1 G2；不含 S1）

**几何 offset 变了的 4 站**（163a0a 已变；B1 G2 只改 s 读数，不再改 offset）：

| 站 | 9b205b offsetCurrentM / conf | 当前 offsetCurrentM / conf | 主要触发 |
|---|---|---|---|
| hongmengong | 0.69 / high | **2.22 / medium** | clear-01 `b1-1896-corner-fillet`（1885.6–1905.6，覆盖本站）等 candidate 改动（163a0a 前已 2.22） |
| jingshiyu | 96.21 / low | **200.26 / low** | clear-02 `b1-clear02-3386-4190-chord` merge（3386→4190 直弦） |
| wuyueduzun | 0.64 / high | **39.23 / low** | clear-06 `b1-z18-v2-bezier-9931.1-10240.1-p24.1` |
| yuhuangding | 6.27 / medium | **82.14 / low** | 同上（clear-06 z18 bezier） |

**全部 26 站**：`s` 由 source-s 换成 arc s（`s = arcAtSourceS(sourceS)`）；`sourceS` = 旧 s；`sNearestCurrent` 相应换成 arc（数值与旧不同，但「最近点」几何相同）；`offsetAtSM / offsetCurrentM / confidence` 与 163a0a pre-arc 相同（B1 G2 不改几何）。S1 后 offsetAtSM 2 站变化，见 **§11.2**；offsetCurrentM/confidence 仍不变。

**分布**：旧 15 high / 6 medium / 5 low → 当前 **13 / 6 / 7**。

**union**：旧（9b205b）22 段 / 2567.8 source-s m / 24.7% → 当前 18 段；source-s 2874.8 m / 27.61%（22 个 active entries：hairpin + 10 fullBypasses + 8 fullCurves + 3 fullStairBypasses 合并）；arc 1377.60 m / 15.47%。

**candidateRanges**：全部按新 union 重算；16/26 站命中（与旧同数，但 id 变了）——jingshiyu 从 `b1-3800-hairpin-redesign-long-hermite` 变 `b1-clear02-merge-3386-4190-chord`；wuyueduzun/yuhuangding 从旧 `b1-10076-zone18-bypass` / `b1-10117-arc5` 变 `b1-z18-v2-bezier-9931.1-10240.1-p24.1`；yitianmen/hongmengong/zhongtianmen 的 union 并入 fillet（ids 含 `b1-1896-corner-fillet` / `b1-6264-loop-entry-fillet`）。S1 后 union 8–10 的 ids 换成 `b1-8588-stairs-redrape` / `b1-8682-stairs-requantize` / `b1-8871-stairs-requantize`（§11.2）。

**新发现**：`sNearestCurrent` 非单调（yuhuangding 8680.3 < wuyueduzun 8693.3）——旧文档的 `sNearestCurrentMonotonic=true` 已不成立；`validation` 把它降级为 advisory FAIL。

**其他**：`SchemaVersion` `route-stations-1` → `route-stations-2`；新增 `snapshot / sDefinition.sourceS / sMapping / currentArcAtS alias / sourceS / summary.arcLengthM / nearestInversions / lowStationIds` 等；`sDefinition` 的 arc 长度从旧 9439.55 改为 8902.46。

### 11.2 b1c0a9e9 → 08e43c31（S1 楼梯 redrape，task-20）

| 项 | b1c0a9e9（S1 前） | 08e43c31（S1 后） |
|---|---:|---:|
| full-profile sha256 | `b1c0a9e9…` | `08e43c31…` |
| bytes | 1,649,654 | 1,887,990 |
| rows | 11,700 | 13,043 |
| sMax | 8902.465390980335 | 8902.46495118527（−0.00044） |
| zeroLengthSteps | 824 | 1,633 |
| world contentHash | 59c699b8617b8a6d | 5059d0fa2f1b35fb |
| world.v2 sha256 | 6e675576… | 0ef14b96… |
| decisions sha256 | afc5860a… | 53723ef3… |
| union arc total | 1377.56 m（15.47%） | 1377.60 m（15.47%） |
| union source-s total | 2874.8 m（27.61%） | 2874.8 m（27.61%） |
| union intervals | 18 | 18 |
| confidence | 13 / 6 / 7 | 13 / 6 / 7 |
| sNearestCurrent 倒序 | 1 | 1（同值） |

**S1 改了什么**：3 个 stair fullBypass → fullStairBypasses 1:1 保行 re-drape（8588 redrape / 8682 requantize / 8871 requantize），窗内 raw stair 行回填（旧 325 → raw 1,668 行；旧 3 个 fullBypass superseded）；非 stair generated rows 的 stepIdx/zoneIdx 0→−1（2,569 行）；stairSections toM 更新（bujin 7769.230661→7767.990954，jin 7897.303778→7913.629237；man 7520.518354 不变）。

**站映射变化**（其余 18 站 s 完全不变；21–26 站 s 各 −0.00044；offsetAtSM 仅 19/20 变）：

| 站 | b1c0a9e9 s | 08e43c31 s | offsetAtSM 前→后 | offsetCurrentM / confidence |
|---|---:|---:|---:|---|
| shengxianfang | 7766.472747 | 7765.282406 | 9.97 → 9.68 | 9.52 / medium（不变） |
| nantianmen | 7897.303778 | 7913.629237 | 19.32 → 26.06 | 19.28 / medium（不变） |
| tianjie | 8182.96418 | 8182.96374 | 59.03（不变） | 58.91 / low（不变） |
| bixiaci | 8458.567207 | 8458.566767 | 48.38（不变） | 25.09 / low（不变） |
| tangmoya | 8607.77978 | 8607.779341 | 0.50（不变） | 0.47 / high（不变） |
| wuyueduzun | 8683.518859 | 8683.51842 | 40.92（不变） | 39.23 / low（不变） |
| yuhuangding | 8701.193669 | 8701.193229 | 87.19（不变） | 82.14 / low（不变） |
| riguanfeng | 8902.465391 | 8902.464951 | 0.00（不变） | 0.00 / high（不变） |

**union 8–10 arc 端点**：7622.860253–7700.285386 / 7702.665969–7804.104919 / 7845.803904–7931.579027（旧 7622.863885–7700.284542 / 7702.684871–7804.104925 / 7845.820293–7931.579467）；union 11–18 的 arc 端点 −0.00044；union 0–7 不变。**shibapan 7480.422434 不变**。
