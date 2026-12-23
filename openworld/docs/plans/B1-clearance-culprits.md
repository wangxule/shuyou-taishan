# B1 · after-bypass 6 个净空区的 culprit-triangle 归因

日期：2026-12-19 · 作者：b1-culprit（task-5） · 状态：**只读归因底稿**（不是 disposition、不是 B1 通过）

产出：`scripts/audit-culprits.mjs` · `world-src/route-audit/after-bypass-culprits.json` · 本文件。

未修改 decisions / build-world / 任何 public 数据；未跑走测（没有 build、没有 probe）。

> 输入绑定（sha256，完整值在 JSON `inputs`）：
> - `public/data/generated/full-profile.json` = `9b205b2a…2895`（1,484,003 B，11,700 行）
> - `public/data/world.v2.json` = `a0d29659…259f`（185,613 B，full = 66 cells）
> - `world-src/route-audit/after-bypass-audit.json` = `822b888f…4603`（256,015 B，generatedAt 2026-12-19T08:27:15.557Z）
> - `world-src/decisions/data-repairs.json` = `a7035fe9…b854`（16,577 B）
> - 66 个 `generated/full/corridor-*.collision.json`：11,090 行；per-cell sha256 的 sha256 = `5e731887…2866`（`inputs.collisionRibbons.perCell` 逐 cell 记录）
> - JSON `generatedAt` = 2026-12-19T08:36:16Z

## 0. 结论速览

- 对 `after-bypass-audit.json` 的 **356 个 flagged probe / 6 zone** 逐点重扫：**356/356 完全一致**（s、lat、expectedY、topY、excessM 逐字段相等；zone 边界与计数也一致）。每个 flag 的 topY 都唯一归到一个 ribbon 三角面：**127 个 distinct top triangle**。
- 按 B1 计划自己的分诊线（excess ≥ 2.0 m 视为可接受的上跨/overpass 候选）：**4 个低净空 zone / 19 点必须修**；**2 个高 overpass zone / 337 点需要签字或重画**。
- `candidateBypassSource` 全量：`both` 71 / `flagged-row` 275 / `culprit` 2 / `none` 8。即 356 点中 348 点至少有一侧来自 applied candidate span；**只有 clear-05 的 8 点完全是 raw profile**。

| id | flagged s | 点数 | maxEx | 级别 | culprit cell | culprit s（profile row） | flagged 行来源 | culprit 行来源 | 一句话归因 |
|---|---:|---:|---:|---|---|---|---|---|---|
| clear-01 | 1891.6–1895.6 | 8 | 1.01 | 低净空 | full-009 | 1897.6–1899.6（1898–1900） | hairpin-chord-candidate | hairpin-chord-candidate | 1896.6 的 102.8° 拐角：extension 后段的内侧回盖前段 |
| clear-02 | 3472–3476 | 25 | 62.98 | 高 overpass | full-020 | 4061–4070（4062–4071） | b1-3475-zone-bypass | b1-3800-hairpin-redesign-long-hermite | 长 Hermite 的远腿（y≈478）跨在 b1-3475 chord 上方 ~63 m |
| clear-03 | 5935 | 1 | 0.56 | 低净空 | full-029 | 5936–5937（5937–5938） | b1-5860-uturn-bezier | b1-5860-uturn-bezier + b1-5955-uturn-bezier | 两条 U 弯 Bezier 接缝 5936→5937 的 −63.3° 急转 |
| clear-04 | 6248–6249 | 2 | 0.70 | 低净空 | full-031 | 6250–6251（6251–6252） | raw-profile | b1-6264-loop-bypass | b1-6264 bypass 起点 6249→6250 的 −88.0° 急转 |
| clear-05 | 8354.4–8356.1 | 8 | 0.90 | 低净空 | full-043 | 8356.65–8357.76（8629–8633） | raw-profile | raw-profile | 慢十八盘楼梯 8356.09→8356.65 的 −58.8° 弯道 |
| clear-06 | 10016.1–10095.1 | 312 | 25.48 | 高 overpass | full-063, full-064 | 10144.1–10200.1（11430–11486） | b1-9974 / b1-10022 / b1-10076 | raw-profile（275 点）+ b1-10117-arc5（37 点） | 10117 发卡弯之后的高平台远腿跨在 10016–10095 上方（25.48→6.36 m） |

`clear-0N` 是本地编号，与 `after-bypass-audit.zones[0..5]` 同序（zoneIndex 0..5）。上表 “profile row” 是 `generated/full-profile.json` 的 0-based 行号；括号外是 s（米制 route 参数）。

## 1. 方法与可核验性

### 1.1 严格复现 after-bypass 扫描

`scripts/audit-culprits.mjs` 先原样重跑 `scripts/audit-after-bypass.mjs` 的扫描：对 full-profile 每一行 i 与 `lat ∈ {-0.75,-0.32,0,0.32,0.75}`，取 `x=A.x[i]−A.tz[i]·lat`、`z=A.z[i]+A.tx[i]·lat`，在**当前 world.v2 route full 的 66 个 collision record** 组成的 3 列 ribbon 上找覆盖 (x,z) 的最高三角面 topY；`expected=A.y[i]+dyAt(lat,[-2.3,0,2.3],[0,0.035,0])`；`topY−expected>0.35` 即 flag。

结果与 `after-bypass-audit.json` 逐项比对：**flagged 356 = 356；s / lat / expectedY / topY / excessM 全部严格相等（0 mismatch）；由同一条规则重建的 6 个 zone 的 s0/s1/rows/maxExcessM/minLat/maxLat 也完全一致，否则脚本直接 throw。** 另外，每个 flag 保存了 top triangle 的 3 个重心坐标权重；用 `Σ wᵢ·vertexYᵢ` 回放 topY 的误差全部 ≤5 mm（`barycentricTopYReplayMismatch: 0`）。

### 1.2 三角面枚举与归因

- 三角形构建/枚举与 audit 完全同序：`cell（0..65）→ collisionRow r（0..rows−2）→ k=0..1 → half 0→1`；`tri0=(r,k),(r,k+1),(r+1,k)`，`tri1=(r,k+1),(r+1,k+1),(r+1,k)`。`triIndex` 即该枚举的 0-based 全景序号（全量 44,096 个三角面 = Σ_cells (rows−1)×4）。
- 归因取的是**产生 topY 的同一个三角面**（相同的 6 m 质心 grid、相同扫描顺序、相同 `y>top` 严格比较）：不是最近三角面，也不是 `audit-after-bypass` 之外的任何 heuristic。
- 每个 flag 的 `culprit` 里记录：`triIndex`、`cell`、`cellIndex`、`cellS`、`collisionRow(s)`、`quadK`、`half`、`cols`（0..2）、`sRows`（3 个顶点的 collision s）、`profileRows`（3 个顶点对应的 full-profile 行号）、`vertexY`、`centroidXZ`、`culpritS`、`deltaS`、`sameLeg`、`culpritLateralM`、`distanceXZM`、`barycentricWeights`、`candidateBypass(Ids)`、`vertexProvenance`、`provenance`、`alsoInCells`。
- 行映射：collision 的 11,090 行按 s + x + y + z 精确匹配回 `generated/full-profile.json` 的唯一行（**11090/11090 唯一命中**；楼梯同一 s 的 riser 0/1 两行由 xyz 区分；collision 只含 riser=0 行）。注意 flag 行本身是 full-profile **全部**行（含 3 个 riser=1 flag：8622/8624/8626，都在 clear-05）。

### 1.3 候选 bypass 来源（provenance）

`generated/full-profile.json` 没有逐行 provenance 字段，因此这里是**按 build-world 的施加顺序回放**得到的派生归因（脚本内 `candidateProvenance`）：

1. `hairpin-chord-candidate` repair：fromS=1874.6 → `fullExtensionToS`=1914（1874.6–1896.6 的 ADR 0002 lane chord + 1896.6–1914 直延）——即 `hairpin-chord-extension`；
2. `decisions.fullBypasses` 中 status=`candidate-pending-field-validation` 的 15 条（数组顺序）；
3. `decisions.fullCurves` 中 status=`candidate-pending-field-validation` 的 7 条（数组顺序）；
4. 对任意 s，**最后覆盖它的 span 拥有该行**；不在任何 applied span 内的行为 `raw-profile`。superseded / rejected 不参与。

回放后 11,700 行分完：`raw-profile` 9,109 行 + 23 个 applied span 2,591 行；每个 span 的 `rowsInFinalProfile` 在 JSON `candidateProvenance.applied` 里。**这是 derivation，不是 profile 内嵌 provenance**；若以后 build-world 增加真实 provenance 字段，应以那个为准。

`candidateBypassSource` 的取值：`both`（flag 行与 culprit 行都在某个 applied candidate span；或 culprit 三角面跨 seam 时至少一个顶点在 span）、`culprit`（只有 culprit 在）、`flagged-row`（只有 flag 行在）、`none`（都在 raw）。`hasCandidateBypassSource = source !== 'none'`。

### 1.4 阈值与口径

- after-bypass-audit 的 flag 阈值是 **excess > 0.35 m**（沿用原脚本，不改）。
- B1 计划 §「净空阈值后的修复优先级」以 **excess ≥ 2.0 m** 作为可接受的上跨下限（1.72 m 胶囊 + 0.28 m 余量）。因此本报告把 6 区再分为：`low-clearance`（该区 maxExcess < 2.0 m，必须修）与 `high-overpass`（该区 minExcess ≥ 2.0 m，可签 bridge/overpass 或重画）。
- `sameLeg` 沿用 topmost-culprits.json 的 triage 约定：`|deltaS| ≤ 5 m`，其中 `deltaS = mean(3 个 sRows) − flagged s`。**s 在候选 bypass 后已不是弧长**（reviewer F4），deltaS 只是 route 参数距离，不是米制距离；真正的 xz 距离另存 `distanceXZM`。
- 本报告是 3 列 QA ribbon 的 topY 归因，**不是** capsule/visual 碰撞测试，也不替代逐区 disposition。

## 2. 逐区归因

### clear-01 · 1891.6–1895.6 · 8 点 · maxEx 1.01 m · 低净空

| 项 | 数据 |
|---|---|
| flagged | 8 点 / 5 行（row 1892–1896；s 1891.6–1895.6）；lat +0.32×3、+0.75×5；expectedY 242.14–242.71 → topY 242.98–243.14；excess 0.36–1.01 |
| culprit 三角面 | 4 个，全在 **full-009**（cell s 1800–2000）；collisionRow 99–100；sRows 1897.6–1899.6 → profile rows 1898–1900；vertexY 242.95–243.24 |
| top 3 | tri 7666（r99/k1/h0 cols[1,2,1]，sRows 1897.6/1897.6/1898.6，3 flags）；tri 7671（r100/k1/h1 cols[2,2,1]，1898.6/1899.6/1899.6，2 flags）；tri 7667（r99/k1/h1 cols[2,2,1]，1897.6/1898.6/1898.6，2 flags） |
| 来源 | flagged = culprit = **hairpin-chord-candidate**（both：flag 行与 culprit 行都在该 span）；无其他 candidate |
| deltaS | 2.33–7.67（sameLeg 4 / farLeg 4）；distanceXZM 0.20–0.75 |

**根因（几何）**：`hairpin-chord-candidate` 的 `fullExtensionToS=1914` 直延在 **s=1896.6 → 1897.6（row 1897）** 发生 **102.8°** 的 heading 跳变（来向 heading≈−1.50 rad，extension heading≈0.29 rad）。拐角 **+lat 一侧**（内侧）被新段的前几行 triangle（1897.6–1899.6）覆盖：所以 1891.6–1895.6 的 +0.32/+0.75 probe 的 topY 高出 0.36–1.01 m。不是「另一条路」，是同一 candidate 段的拐角自交。

**下一修复建议**：重画 1896.6 拐角（fillet / 弧长重采样的 Hermite 或圆弧，端点切线对齐），不是删三角面。建议局部重写 **rows 1890–1902（s 1889.6–1901.6，覆盖 flag 1892–1896 + culprit 1898–1900 + 余量）**；候选端点仍为 `1874.6 → 1914`（corner at row 1897 / s 1896.6），改后重跑 after-bypass 与 G2 几何门。

### clear-02 · 3472–3476 · 25 点 · maxEx 62.98 m · 高 overpass（≥2.0 m）

| 项 | 数据 |
|---|---|
| flagged | 25 点 / 5 行（row 3473–3477；s 3472–3476）；5 个 lat 各 5 点；expectedY 415.37–415.88 → topY 477.53–478.38；excess 61.67–62.98 |
| culprit 三角面 | 18 个，全在 **full-020**（cell s 4000–4200）；collisionRow 64–70；sRows 4061–4070 → profile rows 4062–4071；vertexY 477.49–478.47 |
| top 3 | tri 16442（r70/k1/h0 cols[1,2,1]，4069/4069/4070，2 flags）；tri 16440（r70/k0/h0 cols[0,1,0]，4069/4069/4070，2 flags）；tri 16432（r68/k0/h0 cols[0,1,0]，4067/4067/4068，2 flags） |
| 来源 | flagged = **b1-3475-zone-bypass**（3386→3502）；culprit = **b1-3800-hairpin-redesign-long-hermite**（3656→4145，pull0=pull1=48.9）；`both` |
| deltaS | 585.67–597.33（all farLeg）；distanceXZM 0.04–0.78 |

**根因（几何）**：**远腿 overpass**。b1-3475 直弦（s 3472–3476，y≈415.4）的正上方 0.04–0.78 m 处，是同一条长 Hermite 的 **4061–4070 段**（y≈477.5–478.5）。这是一个 62–63 m 的竖向分离：按 B1 的 ≥2.0 m 规则**不是低净空 blocker**，可考虑签 `bridge/overpass`；但它显然不是有意的桥——是 3656→4145 长 Hermite 的回头段跨过了 b1-3475 zone 的直线。

**下一修复建议**：先做 disposition 二选一——(a) 若接受上跨，逐区签 bridge/overpass 并写清 62.98 m；或 (b) 要 after-bypass 清零，则重画 **b1-3800-hairpin-redesign-long-hermite 整个 span：s 3656→4145（profile rows 3657–4146）**，让 4061–4070 段（culprit 窗口 profile rows 4062–4071）不再经过 3472–3476 上空；不要只改 flagged 的 b1-3475 bypass（flag 行），culprit 不在它里面。**不要直接把 toS 退回 4125**：那会重新露出 4126–4133 顶棚行（历史 364 flagged 状态）。

### clear-03 · 5935 · 1 点 · maxEx 0.56 m · 低净空

| 项 | 数据 |
|---|---|
| flagged | 1 点：row 5936，s 5935，lat −0.75，expectedY 723.52 → topY 724.08，excess 0.56 |
| culprit 三角面 | 唯一 tri **23981**：**full-029**，collisionRow 137（137–138），k0/h1，cols [1,1,0]，sRows [5936,5937,5937] → profile rows [5937,5938,5938]；vertexY [723.87,724.18,724.15]；distanceXZM 0.30；barycentricWeights [0.277,0.249,0.474] |
| 来源 | flagged = **b1-5860-uturn-bezier**（5802→5936，pull20）；culprit 的 3 个顶点跨 seam：5936→b1-5860，5937×2→**b1-5955-uturn-bezier**（5937→5976，pull20）。`both`；`vertexProvenance` 两个 id 都在 |
| deltaS | 1.67（sameLeg）；culpritLateralM −0.59 |

**根因（几何）**：两条相邻 candidate U 弯 Bezier 的**接缝**：5936→5937 的 heading 跳 **−63.3°**（b1-5860 在此结束、b1-5955 在此开始）。跨 seam 的三角面（sRows 5936/5937/5937，cols 0–1）盖到 5935 行 −0.75 lat 的 probe 上 0.56 m。不是 raw profile，是 seam 处的切线不连续。

**下一修复建议**：把 **b1-5860 + b1-5955 当作一条 C1 连续曲线**（外端点 5802→5976）重算，或至少让 5936/5937 接缝切线对齐；建议重写 **rows 5934–5940（s 5933–5939）** 并重跑 after-bypass/几何门。候选端点沿用 5802、5936、5937、5976；合并端点 **5802→5976**。

### clear-04 · 6248–6249 · 2 点 · maxEx 0.70 m · 低净空

| 项 | 数据 |
|---|---|
| flagged | 2 点 / 2 行（row 6249–6250）：s 6248 lat −0.75 → 835.67→836.37（0.70）；s 6249 lat −0.75 → 836.01→836.40（0.38） |
| culprit 三角面 | 2 个，都在 **full-031**；collisionRow 51；tri 25253（k0/h1 cols[1,1,0] sRows 6250/6251/6251 → profile 6251/6252/6252）；tri 25252（k0/h0 cols[0,1,0] sRows 6250/6250/6251 → 6251/6251/6252）；vertexY 836.33–836.51 |
| 来源 | flagged = **raw-profile**；culprit = **b1-6264-loop-bypass**（6250→6295）；`culprit`（仅 culprit 在 candidate） |
| deltaS | 1.67–2.33（sameLeg 2）；distanceXZM 0.10–0.39 |

**根因（几何）**：b1-6264-loop-bypass 的**起点**：6249→6250 heading 跳 **−88.0°**（raw 来向 heading≈0 → bypass 方向 heading≈−1.51）。bypass 的前几行三角（s 6250–6251）盖到 raw 行 6248–6249 的 −0.75 lat probe 上（0.70 / 0.38 m）。**flag 在 raw、culprit 在 candidate**；修 raw 行没用。

**下一修复建议**：重画 b1-6264-loop-bypass 的起点：用端点切线对齐的 Hermite（pull>0）或把起点提前（让转向分摊在若干行）；终点 6295 与后续的衔接看起来正常。建议重写 **rows 6247–6254（s 6246–6253）**；候选端点：现行 **6250→6295**；可试 **6240→6295** 或 **6235→6295**（端切线取 raw）。

### clear-05 · 8354.4–8356.1 · 8 点 · maxEx 0.90 m · 低净空（raw 楼梯）

| 项 | 数据 |
|---|---|
| flagged | 8 点 / 7 行（row 8621–8627；其中 8622/8624/8626 为 riser=1，3 个 riser 行 flag）；s 8354.41–8356.09（toFixed 后 8354.4–8356.1）；lat −0.75×7、−0.32×1；expectedY 1206.45–1206.97 → topY 1207.21–1207.35；excess 0.38–0.90 |
| culprit 三角面 | 2 个，都在 **full-043**；tri 34128（7 flags；collisionRow 17，k0/h0，cols[0,1,0]，sRows 8357.21/8357.21/8357.76 → profile 8631/8631/8633）；tri 34125（1 flag；r16，k0/h1，cols[1,1,0]，sRows 8356.65/8357.21/8357.21 → 8629/8631/8631）；vertexY 1207.15–1207.47 |
| 来源 | flagged = culprit = **raw-profile**（`none`；无 candidate 来源）；distanceXZM 0.09–1.10 |
| deltaS | 1.29–2.99（sameLeg 8） |

**根因（几何）**：慢十八盘（man-shibapan 8251.5–8471.3）的 raw 楼梯急弯：**8356.09→8356.65 −58.8°**（下一行又 −28.9°；此前 8353.29→8353.85 还有 +39.0°）。是楼梯中线自身的（小 step run ≈0.56 m 上的）折返：上几级 8356.65–8357.76 的 tread 三角盖到 8354.41–8356.09 的 −0.75 lat probe 上。**无 candidate bypass 来源**，是本轮 6 区里唯一完全由 raw profile 引起的。

**下一修复建议**：源级楼梯中线重画（不是 bypass 编辑）：重写 **rows 8618–8635（s 8353.3–8358.3）** 的 8356 弯道，扩大转弯半径/减小转角；候选局部窗口可试 **8353.3→8358.9** 或 **8352.7→8360.0**（未验证），但位于慢十八盘内，必须保持 step rise 0.1747 m、step run≈0.56 m 与台阶 QA。

### clear-06 · 10016.1–10095.1 · 312 点 · maxEx 25.48 m · 高 overpass（≥2.0 m）

| 项 | 数据 |
|---|---|
| flagged | 312 点 / 80 行（row 11302–11381）；s 10016.1–10095.1；5 个 lat 全覆盖（−0.75×77、−0.32×69、0×62、0.32×57、0.75×47）；expectedY 1507.37–1526.21 → topY 1532.57–1532.87；excess 25.48（10016.1）→ 6.36（10095.1） |
| culprit 三角面 | **100 个**，在 **full-063（177 点）+ full-064（135 点）**；sRows 10144.1–10156.1 与 10159.1–10200.1；profile rows 11430–11486；vertexY 1532.49–1532.88；distanceXZM 0.03–1.56；deltaS 49.67–181.67（all farLeg） |
| top 5 | tri 43013（full-063 r175/k0/h1，sRows 10146.1/10147.1/10147.1，10 flags）；tri 43014（full-063 r175/k1/h0，10146.1/10146.1/10147.1，10）；tri 43011（full-063 r174/k1/h1，10145.1/10146.1/10146.1，10）；tri 43227（full-064 r26/k1/h1，10197.1/10198.1/10198.1，9）；tri 43084（full-063 r193/k0/h0，10164.1/10164.1/10165.1，6） |
| flagged 来源 | **b1-9974-zone17-18-bypass** 14 点（10016.1–10018.1）；**b1-10022-hermite** 35 点（10019.1–10030.1）；**b1-10076-zone18-bypass** 263 点（10031.1–10095.1） |
| culprit 来源 | **raw-profile 275 点**（10148.1–10200.1，原平台） + **b1-10117-arc5 37 点**（10144.1–10147.1，arc5 尾）；`flagged-row` 275 / `both` 37；culprit vertex provenance：raw 825 次 + arc5 111 次 |

**根因（几何）**：**远腿高 overpass**。flag 段 10016.1–10095.1 是 3 段 candidate bypass（b1-9974 / b1-10022 / b1-10076）；它们头顶最高的是 **10144.1–10200.1 的远腿**：由 b1-10117-arc5 的最后 4 行（10144.1–10147.1，y≈1532.6–1532.8）接上 raw 的 **10148.1–10200.1 平台**（y≈1532.84）。平台的 (x,z) 正好回到 10016–10095 上方，竖向 25.48 m → 6.36 m（最低也在 10095.1）。这沿袭旧 topo-18/19（原 topmost 25.42/9.81 m）的折返结构；既是 candidate（flag 行）也是 raw（culprit 大部分）。

**边界去重**：15 个 flag（s 10056.1–10058.1，culprit sRows 10171.1–10173.1）的三角面在 full-063 与 full-064 的 ±1.2 m overlap 里各有一份（`culprit.alsoInCells=['full-064']`）；扫描按 cell 顺序取 full-063 的实例，几何完全相同。

**下一修复建议**：按 B1 ≥2.0 m 规则，**最低 excess 6.36 m，不是低净空 blocker**：可逐区签 bridge/overpass；若要 after-bypass=0，则旧 topo-18 的候选端点是现成起点（`b1-bypass-candidates.json`，**基于旧 raw profile、尚未验证**）：

- 主：**b1-z18-bezier-9999-10220.1-p15**（pull15；len 36.68 m，slope 0.743，Rmin 22.7，maxTurn 0.4°）
- 备选：**b1-z18-bezier-9990-10240.1-p40-25**（pull0=40/pull1=25；len 64.33，slope 0.438）；**b1-z18-chord-10001.1-10281.1**（89.69 m，slope 0.302）；**b1-z18-chord-9933.1-10234.1**（65.0 m，0.547）；**b1-z18-chord-9996.1-10253.1**

这些端点会替换 9931–10220 一带现有的 bypass + arc5（含 10117 发卡弯）；改后必须重建 + 重跑 after-bypass + 双向走测。当前 culprit 窗口：**s 10016.1–10200.1（rows 11302–11486）**；arc5 端点 10100.1→10147.1（pull30/40），原地板 10148.1–10200.1。

## 3. 下一步行动顺序（建议，未执行）

按 B1 自己的阈值先把 4 个低净空区排前面，按 maxExcess 降序：

1. **clear-01**（maxEx 1.01，8 点）— 重画 1896.6 拐角；rows 1890–1902；端点 1874.6→1914（corner row 1897）。
2. **clear-05**（0.90，8 点）— raw 楼梯 8356 弯道源级重画；rows 8618–8635。
3. **clear-04**（0.70，2 点）— b1-6264-loop-bypass 起点改 Hermite/提前起点；rows 6247–6254；端点试 6240→6295 / 6235→6295。
4. **clear-03**（0.56，1 点）— 合并 b1-5860 + b1-5955 为 C1 曲线（5802→5976）；rows 5934–5940。
5. **clear-02**（62.98，25 点）— disposition：签 bridge/overpass，或改 long Hermite（3656→4145）让 4061–4070 不跨过 3472–3476。
6. **clear-06**（25.48，312 点）— disposition：签 bridge/overpass，或用旧 topo-18 候选（9999→10220.1 p15 等）重画 10117 发卡弯 + 平台。

**不要做**（与既有审计一致）：删 culprit 三角面/行（会在别处留洞；旧自动删除试验 787 tris → 165 行 hole）；笼统 clamp；把 long Hermite 的 toS 退回 4125（会重新露 4126–4133 顶棚）；只改 flag 行的 raw 行（clear-04 的 flag 是 raw，但 culprit 在 bypass）；把”candidate 来源”当签字。改完必须重建、after-bypass 复扫 0/或逐区签字、再走双向走测。

## 4. 复现与读法

```bash
cd D:/project/opensource/shuyou-taishan/openworld
node scripts/audit-culprits.mjs
# after-bypass-culprits: flagged 356 zones 6 distinct top tris 127
# ... 6 zone lines ...
# wrote world-src/route-audit/after-bypass-culprits.json
```

`after-bypass-culprits.json` 顶层：`inputs`（含 4 个输入 sha256 + 66 cell 的 collision sha256）→ `thresholds` → `method` → `summary` → `nextFixPlan` → `zones[]` → `flagged[]`（356 条，逐点归因）→ `candidateProvenance`（applied spans + rowsInFinalProfile + excluded）。

常用查询：

```js
// 某个 flag 的 top 三角面：
const f = j.flagged.find(f => f.s === 1891.6 && f.lat === 0.75)
f.culprit.triIndex, f.culprit.cell, f.culprit.collisionRow, f.culprit.sRows,
f.culprit.profileRows, f.culprit.deltaS, f.culprit.candidateBypassIds
// 某区的归因/候选端点：
j.zones.find(z => z.id === 'clear-04').nextFix
// 来源回放：
j.candidateProvenance.applied.filter(s => s.rowsInFinalProfile > 0)
```

校验（脚本内断言；不一致会直接 throw）：flagged 356 逐字段 == after-bypass-audit.flagged；zone 6 == audit.zones；每个 flag 的 barycentric weights 回放 topY 误差 ≤5 mm；collision 11090 行全映射到唯一 full-profile 行。

## 5. 局限

- 这是 **3 列 collision ribbon（lats −2.3/0/2.3，dys 0/0.035/0）× 5 个 lateral probe** 的 topY 归因，不是胶囊碰撞/visual mesh/视觉同源验证；也不代表走了这条线（本轮没有走测）。
- after-bypass-audit 的 0.35 m 阈值与本报告的 2.0 m 低净空分诊线是两套口径：`flagged` 356 是审计口径；`regime` 是 B1 计划口径。高 overpass 区在 both 口径下仍被 after-bypass 记为 flagged，需显式 disposition。
- candidate provenance 是按 decisions 顺序回放推导（profile 无内嵌 provenance）；若 `data-repairs.json` 的 status/顺序或 build-world 的 span 逻辑变化，需重跑。
- 候选端点（clear-04 的 6240/6235、clear-05 的 8353→8359、clear-06 的旧 topo-18 候选、clear-01 的 fillet 窗口）都是**未验证建议**，来自本报告几何/历史候选，不是已应用决定；本轮没有修改任何 decisions、build 或数据。

