# B1 · clear-02 / clear-06 高上跨（overpass）disposition 与可行性

日期：2026-12-19 · 作者：b1-high-analyst（task-10） · 状态：**只读处置建议；不是签字、不是 B1 通过；未改任何数据，未跑走测。**

## 0. 结论速览（先看这一节）

1. **两个区现在都不能作为 bridge/overpass 签收。** B1 的 ≥2.0 m 只是 triage 线（「可接受上跨候选」），不是验收：reviewer G3 要逐区 disposition 签字（fixed / bridge-overpass accepted / out-of-path with proof）并带证据；B1 文档也写明 ≥2.0 m 的「可能的合法桥/上层路…需逐区签字而不能当阻断」。**「after-bypass 扫到 63 m / 25 m 高」本身不是签字依据。**
2. **竖向数字本身够高**：我按 B2 Q-05 的密度重扫（s 0.25 m × 7 列，derived，不是 Havok）：clear-02 的 136/1407 点 >0.35 m，**最低净空 61.643 m**（s=3476.25, λ=+0.75）；clear-06 的 1748/3087 点 >0.35 m，**最低净空 6.333 m**（s=10095.25, λ=+0.75）。两个窗口内**没有任何 (0.35, 2.0) m 的隐藏低净空 fringe**；全带 7 列覆盖的区间与边界见 §3.3。
3. **不够的是证据链，不是米数**（0 项达标）：没有 source-level 的桥/上层设计；两区都是 candidate 改线的副产物（clear-02 **两侧都是 candidate**；clear-06 下层 3 条 candidate、culprit 尾部 arc5 candidate + 原始高台）；没有桥面/护栏/桥台几何；visual 仍是 raw GLB（与 candidate collision 相差到 7.2 m@3472、62.5 m@4065、5.2 m@10050，G4 不过）；**B2 契约没有 overpass/层级表示**（schema 无字段；`groundY(s,λ)` 单值；没有 xz 投影的上层净空 QA）；没有 Havok Q-05、没有上下层碰撞专项、没有 per-tick trace / contentHash 绑定；没有 disposition 登记与 owner waiver。
4. **我的建议**：
   - **clear-06 → 改候选**。derived in-memory replay 里有一个单曲线方案清掉其 312 个 flag（remainder 只剩其它 known zone），G2 数字也不差：主推 `9931.1 → 10240.1, pull 24.1`（maxStepAngle 0.3°, maxSlope 26.6°, boundary 0.6°/0.0°, clash 10.75 m）。见 §5.2。
   - **clear-02 → 参数级改线无解（已扫，见 §5.3）**。要 after-bypass=0 必须做**新拓扑**重画（不是改 pull / 端点能顺手解决的）；否则只能由 owner 走 **「same-route switchback 双层」waiver 例外**，且**不能叫 bridge**（无桥面/护栏/桥台/视觉依据）。签之前必须先补齐 §4 的清单。
   - 换言之：**今天两者都判「不签」**；clear-06 可改候选清零；clear-02 要么新拓扑、要么正式 waiver（仍非 bridge）。

## 1. 输入绑定与数据口径

**本报告的归因数字绑定 culprit 快照**（`world-src/route-audit/after-bypass-culprits.json` sha256 `d0afbdf96682a300da24923bf7ab92d8e7a29434aae30fee6e3fb8a92d3b1bae`）：

- `inputs.fullProfile` = `9b205b2aabc3ecf54b706909e35cb0b28ed0a7ad7788d78f2b8abbf7389a2895`（11,700 行，sMax 10412.2）
- `inputs.worldV2` = `a0d296590e15dac8637d492f1688d4b01e15df47b99b64705b1b0814a6cd259f`（66 full cells）
- `inputs.afterBypassAudit` = `822b888f2bca300ac2bfc9f09893f75d598b39ef31e157fd6329c833cd844603`（356 flagged / 6 zones）
- `inputs.dataRepairs` = `a7035fe9aec4d08431c3d60af7feb505f0145dea3ab434bfc424f366e71eb854`
- collision digest = `5e731887c931386d77e8b11c6e412d6b35c22183fbe7a11cdbd8fcc7ae742866`（66 cell per-cell sha 的 sha）
- 16:50 的 `.tmp/fixer-low-baseline/` 是同一份（full-profile `9b205b…`、world.v2 `a0d296…`、audit `8f9d7c…`，读数同 356/6）。

**写本文时 task-9（低净空修复）仍在迭代**：我先看到 16:56:22Z 的 337 flagged / 2 zones（只剩 clear-02 / clear-06；contentHash `961077c4…`），17:00:12Z 又看到 340 flagged / 4 zones（clear-02、clear-06 + 5935 1 点、6248 2 点回潮；contentHash `af9a59a0…`）。state 在变，**不是终态**。两区的读数在所有观察中恒为 clear-02 25 点 / 62.98 m、clear-06 312 点 / 25.48 m，与 culprit 快照一致；我的 0.25 m 复扫在 16:56 状态复跑也一致。**以 task-9 最终收尾后的 state 为准重取哈希。**

口径：`excess = topY − expectedY`（after-bypass）与 B2 `clearance = topY − y0` 在本报告的用法里等价（Q-05 只是把「2.0 m 内命中」判 fail，见 §3.3）。`topY` 来自 **66 个 full collision ribbon（3 列，lats −2.3/0/+2.3；dys 0/0.035/0）的 topmost 三角面**，**不是 visual mesh**。

## 2. 事实底座（culprit-triangle 归因，直接引用 after-bypass-culprits.json）

| 项 | clear-02 | clear-06 |
|---|---|---|
| flagged | 25 点 / 5 行；s 3472–3476（profile rows 3473–3477）；5 个 lat 全 | 312 点 / 80 行；s 10016.1–10095.1（rows 11302–11381）；lat 覆盖不对称 |
| expectedY → topY | 415.37–415.88 → 477.53–478.38 | 1507.37–1526.21 → 1532.57–1532.87 |
| excess | 61.67–62.98 | 25.48 → 6.36 |
| culprit 三角面 | 18 个，全在 full-020 | 100 个，full-063(177 点)+full-064(135 点) |
| culprit sRows | 4061–4070（profile rows 4062–4071）；vertexY 477.49–478.47 | 10144.1–10156.1、10159.1–10200.1（profile rows 11430–11486）；vertexY 1532.49–1532.88 |
| deltaS | 585.67–597.33（全 farLeg） | 49.67–181.67（全 farLeg） |
| distanceXZ | 0.04–0.78 m | 0.03–1.56 m |
| flagged 来源 | b1-3475-zone-bypass（3386→3502） | b1-9974-zone17-18-bypass 14 点；b1-10022-hermite 35；b1-10076-zone18-bypass 263 |
| culprit 来源 | b1-3800-hairpin-redesign-long-hermite（3656→4145, p0=p1=48.9） | raw-profile 275 点（10148.1–10200.1）+ b1-10117-arc5 37 点（10144.1–10147.1） |
| candidateBypassSource | both（两侧都在 applied candidate span） | flagged-row 275 + both 37 |
| 形态 | 同一条 full route 的远腿（同路折返），不是支路/汇合 | 同上 |

- **clear-02 两侧都是 candidate 造出来的**：flag 行由 `b1-3475-zone-bypass` 的直弦（3386→3502）拥有，culprit 行由 `b1-3800-hairpin-redesign-long-hermite`（3656→4145）拥有；两者都是 `candidate-pending-field-validation`、`confidence: designed`。原始 topmost zone 03 最大 69.22 m；改线后变成现在 62.98 m 的窄区。
- **clear-06 是 mixed**：flag 的 80 行全在 3 条 candidate bypass 上（b1-9974 / b1-10022 / b1-10076）；culprit 的 275/312 点来自 **raw 高台 10148.1–10200.1**（y≈1532.84，近乎水平），37 点来自 arc5 尾 10144.1–10147.1。旧 raw topmost 本来就有 zone18/19（25.42 / 9.81 m）；改线只是把交叉挪成现在 25.48→6.36 m。
- clear-06 的 15 个 flag（s 10056.1–10058.1）在 full-063 / full-064 的 ±1.2 m overlap 里各有一份（同几何）；扫描按 cell 顺序取 full-063 实例，不重复计。

## 3. 为什么现在不能签：逐项证据

### 3.1 来源 / source proof（缺：没有 source-level 的桥或上层设计）

- `world.v2.sources` 只有 corridor-profile / corridor-* / v4 贴图等，**没有 bridge / overpass / deck 的 source**；corridor-profile 的 confidence 是 `designed`（非 measured）。
- 两条腿的 `decisionIds` 都能解析，但状态都是 `candidate-pending-field-validation`，没有一条被 `accepted`；`world.v2.decisions` 里也没有任何 overpass / bridge 的 design decision。
- **OSM 步道源（`data/v2/geo/source/osm-hongmen-walkways.json`，2026-12-18 快照）没有把这两处标成桥**：把世界 xz 经 UTM 50N 反投到 lat/lon 后核对（云步桥 s≈7362 → 36.24588,117.10681，与 OSM named way「云步桥(台阶3733)」36.24581,117.10689 对上，转换可信）；距 s=3474 最近的 `bridge=yes` way 约 **75 m**，距 s≈10050/10180 最近约 **203–206 m**。OSM 的 `bridge=yes` 在云步桥等地是显式存在的；这两处没有。
- 不是「支路/别路」：`sameLegPoints=0`、`farLegPoints=25/312`，是**同一条 `full` route 自己绕回来压在另一段上**（deltaS 585–597 m / 49.7–181.7 m）。所以它最多是「同路 switchback 双层」，不是设计出来的桥。
- **visual 与 collision 不同源（G4）**：`build-world` 的 66 个 full visual 是 raw corridor chunk（当前 world.v2 指向 `v4/corridor/allpaving/paving-*.glb`，artSet m12-v4-allpaving，复用 v3 几何）；full-profile 只驱动 guide + collision。对比 raw `corridor/profile.json`：clear-02 在 s=3472 差 7.2 m、4065 差 62.5 m；clear-06 在 10050 差 5.2 m、10144 差 4.1 m（平台 10180 一致）。**视觉上没有候选的桥面 / 上跨结构**。
- 没有 bridge 需要的结构：B2 §4.5/§7.4 的桥面 = `semantic:ground` + `kind:bridge-deck` ramp + `rail` 护栏 + `solid` 桥台；当前 `full` 全线无 rail/portal（B1-route-cleanup 也写着 full 无护栏、无 portal 数据；不要凭空给 full 造 rail）。上层边缘是 6–63 m 的落差，**无护栏**。

### 3.2 B2 契约：目前没有 overpass / 层级表示（需要先修契约）

- `world-src/schema/collider-proxy-v1.schema.json` 是 `additionalProperties:false`；proxy 字段里没有 level/deck/overpass；顶层也没有 overpasses[]。`layer` 是语义位（ground=1…），**不是高程层级**。
- §9.0 的 `groundY(s,λ)` 是**单值**（按 `rows.s` 覆盖取 ramp，同 (s,λ) 多 ramp 不同 y → Q-04 fail；§9.2 也写「同一 cell 多个 ramp 重叠时也要求同高度」）。所以：(a) 现在这一条 s 单调的 ribbon，s=10016–10095 的 `groundY` 只看下层；s=10144–10200 只看上层——**Q-04/Q-05 根本不会检查 xz 投影上的上/下层叠**，契约里**没有 overpass 净空 QA**；(b) 若按 B2 的桥面语义显式拆出上下两层 `ground` ramp，则会撞上「同 (s,λ) 必须同高」的 Q-04 fail。**两条路都堵**：要么先给契约加 level/deck + 分层的 `groundY`，要么声明「s-keyed 双层例外」并新增 xz 投影的净空 QA。
- §9.3 Q-05 是从 `y0+0.02` 向上 2.0 m 的 Havok 射线（`probe` membership 0x800、collideWith 0x000F）。对 6–63 m 的上跨它 **不会命中→不会 fail**；所以 Q-05 过不等于「上跨被接受」；B2 §9.3 明说 collision 层 QA 与 B1 视觉 topmost 是两个检查，**都过才算净空通过**。而 B1 的「视觉 topmost」也没重跑（现在 after-bypass 的 topY 也是 collision ribbon，不是 visual）。
- 大前提：当前 full 的 collision 还是 legacy `corridor-ramp-strip-probe-v1`（`full-route-collision-probe-1`），**不是 `collider-proxy-v1`**；B2 的 S1/S5 本来就未达成，overpass 签字不能先于 B2 迁移。

### 3.3 三维净空：已有 vs 缺的

**已有**：
- after-bypass 审计 1 m 行距 × 5 个 lat（−0.75/−0.32/0/0.32/0.75）= 25 点（clear-02）、312 点（clear-06）；见 §2。
- 我的 **derived 复扫**（按 B2 Q-05 的采样密度：s 0.25 m 步长 × 7 列 λ∈{−0.75,−0.5,−0.25,0,0.25,0.5,0.75}）——用 B2 §9.0 的 groundY 公式取 y0 与 (x,z)，在同一条 66-cell 3 列 collision ribbon 上按与 audit-after-bypass 相同的 6 m 网格/三角面点内/取最高方法求 topY。**这是解析复算，不是 Havok、不是正式 QA 报告**。
- 复扫结果（窗口 clear-02 3450–3500 / clear-06 10000–10110）：见下表；**没有任何 (0.35, 2.0) m 的 fringe**——边界是从 0 直接跳到 25/62 m，不会「边上藏一个 1.x m 的低净空」。

| 区 | 样本 | >0.35 m | flagged s 范围（distinct s） | 最低净空 | 最高 | (0.35,2.0) | 边界的横向覆盖 |
|---|---:|---:|---|---:|---:|---:|---|
| clear-02 | 1407 | 136 | 3471.5–3476.25（20） | **61.643** @3476.25, +0.75 | 63.063 @3471.5, −0.75 | 0 | 3471.5–3476.0 7/7 列；3476.25 3/7；3476.5 0/7 |
| clear-06 | 3087 | 1748 | 10015.25–10095.25（321） | **6.333** @10095.25, +0.75 | 25.601 @10015.25, −0.25 | 0 | 10016.25–10092.25 7/7 列；head 10015.25→10016.25 由 2/7→7/7；tail 到 10095.25 由 7/7→1/7，10095.5 0/7 |

（与 culprit 的 1 m/5 列读数相比略大：如 62.98→63.06、25.48→25.60，因为细采样补了列/行；同源一致。s=0.25 的 `groundY` 用 collision ribbon 的 `tx/tz` 插值。此复扫在 16:56 状态重跑结果相同。）

**几何读数（derived）**：

| 区 | 穿越角（水平切线） | 下层 footprint 沿路 | 上层 culprit 段（水平长） | 上层局部最大坡 | deltaS | 中线最近 xz |
|---|---:|---:|---:|---:|---:|---:|
| clear-02 | 85.2°（近正交） | 4.75 m（5 行） | 2.0 m / 10 行（整个 Hermite 177.5 m / 489 步） | 26.1° | 585.7–597.3 m | 0.04–0.78 m |
| clear-06 | 36.7°（斜穿） | 80.0 m | 59.7 m / 57 行（y 1532.5–1532.8，max slope 2.8°） | 2.8° | 49.7–181.7 m | 0.03–1.56 m |

注意 clear-02 的上层 culprit 10 个 profile 行只有 2.0 m 水平长（long Hermite 的 s 已不是弧长：177.5 m 水平/489 步，平均 0.36 m/步）。这本身是 G2「按弧长重采样」的旧债；签 overpass 也不能绕过它。

**缺的（签收前必须补）**：
1. 正式 `Q-05`（Havok `physicsEngine.raycast`，probe 0x800，collideWith 0x000F，从 y0+0.02 到 y0+2.0）在全路线 0.25 m × 7 列重跑，报告 `minHeadroomM` + (s,λ,proxyId) + 命中数；不能拿本次解析复扫当签收证据。
2. **xz 投影的 overpass 净空 QA**（新）：对每个下层 (s,λ)，找正上方最近的 ground/solid/rail/door（必须 Havok 或与 Havok 差 ≤0.01 m），要求 ≥2.0 m（并报告 min、位置）；不能只看 s-keyed 的 groundY。同时报「无 lower/upper 同 xz 的未声明重叠」。
3. 对 **visual topmost** 重新扫（B1 的 topmost 本质是视觉/源几何；现在 after-bypass 的 topY 是 collision ribbon），确认与 collision 一致。
4. 上层边界/落差：上跨 deck 的边缘要 rail/solid 保护（当前没有）；护栏/桥台要 source/decision，不得凭空塞。
5. 记录「clear-02 的 2.0 m 带 7/7 列覆盖只在 3471.5–3476.0；3476.25 只有 3/7，3476.5 无」这样的边界条约——签字范围必须以这个 footprint 为准，不能写宽。

### 3.4 上下层碰撞 / 走测：已有 vs 缺的

**已有**：
- 候选 guide + QA collision 的**全路线双向 walk**在 culprit 快照时通过：F 1→10412.1（255,828 ticks，reached，stuck=false，0 fall）；R 10412.1→1（244,873 ticks，同）。`test-results/b-full-route-probe-bi.json` sha `64eb7307…39bb`（与 evidence 副本同）。
- 16:57:22Z 的低净空修复后 `test-results/b-full-route-probe.json` 里也是 F 255,319 / R 244,640，reached、stuck=false、0 fall；`consoleErrors=0, pageErrors=0`（同文件；bi 汇总文件当时还没刷新）。**这只证明「按 s 沿 guide 走」整体能过**，不是逐层碰撞证明。
**缺的**：
1. **没有上下层专项**：缺 Q-09 式 capsule 走测：下层 s≈3471.5–3476.25 / 10015.25–10095.25 的 ±5 m 两向穿过（0 stuck、0 fall、grounded、不撞头）；上层 4061–4070 / 10144–10200 的两向行走（站在上层、不是掉到下层）。需要真实 Havok capsule（r=0.32,h=1.72，60 Hz）从 collider-proxy-v1 文档（不是 legacy ribbon）实例化。
2. **没有 per-tick trace**：当前 probe JSON 只有 summary + traceTail（尾部几条）；`sim` 里没有每 tick 的 s/x/y/z/grounded/speed/cell。G6 要求 per-tick 全 trace 并重复。
3. **证据没有 contentHash 绑定**：probe JSON 没有 world.contentHash / full-profile sha 字段（只在 payload 的 initial stats 里有 startedAt 等），G6 不满足；16:57 的 probe 与当前 contentHash 的对应只能事后人工猜。必须加 hash 绑定并在 clean rebuild 后重跑。
4. **guide 跨腿风险**：`nearestCorridorRow` 的 hint 窗口是 `aroundS−0.5 … +2.0 m`（s 米数）；两区的 deltaS 49.7–597 m 远大于窗口 → 正常走不会跨腿；但两腿 xz 最近只 0.04–1.56 m，**任何 `aroundS=null` 的全局最近 / fall-check 都会选错层**（M11 r7f 经石峪双层就踩过：3598 被判到 4005）。必须把「progressS 单调 + hint 窗口」「fall-check 用 progressS 不用全局 nearest」写成不变量并在 trace 里断言；不得放宽 hint。
5. 没有验证「上层 deck 的支撑来自上层」（例如上层行走时不会因为 groundY 单值/层序而瞬间失去支撑然后 6–63 m 掉落）。

### 3.5 缺口总表（0 项达标）

| 要求 | 现状 | 判定 |
|---|---|---|
| ≥2.0 m 带内净空（derived） | 61.643 / 6.333 m；无 (0.35,2.0) fringe | derived 够高，但非 Havok/非正式 QA |
| 正式 Q-05（Havok，0.25 m×7 列） | 未跑 | **缺** |
| xz 投影 overpass 净空 QA | 契约里没有 | **缺** |
| source-level bridge/overpass 设计 | 无；全 candidate / raw 双层 | **缺** |
| source 状态 / decision | 全是 candidate-pending-field-validation, designed | **缺** |
| bridge 结构（bridge-deck / rail / solid 桥台） | 无；full 无 rail | **缺** |
| visual 与 collision 同源（G4） | visual 是 raw GLB，差 7.2–62.5 m / 5.2 m | **缺** |
| B2 overpass/level 契约 | 无字段；Q-04 同 (s,λ) 同高；无 xz QA | **缺（需改契约）** |
| 上下层 capsule 专项 | 只有全路线双向 walk | **缺** |
| per-tick trace + contentHash 绑定 | 无（只有 summary+traceTail） | **缺** |
| 逐区 disposition / owner waiver | 无（docs/gates/B.md 没有） | **缺** |

**结论：证据不够；不能签。** 这条判断不是因为「还差几米」，而是因为「拿 candidate 的几何当设计依据」被 B1 文档点名禁止（『把 candidate 来源当签字』不要做）。

## 4. 若 owner 仍要签 overpass：必补清单（全部满足才可写 bridge-overpass accepted）

### D1. 一份逐区 disposition 记录（建议新文件，机器可读）

建议 `world-src/route-audit/overpass-disposition.json`（格式待 lead 定，这只是最低字段）：

```json
{
  "schemaVersion": "b1-overpass-disposition-1",
  "zone": "clear-02",
  "disposition": "bridge-overpass-accepted | same-route-overpass-waiver | relayout-required",
  "scope": {
    "lower": {"sRange": [3471.5, 3476.25], "yRange": [415.28, 415.87], "rows": "profile 3473–3477"},
    "upper": {"sRange": [4061, 4070], "yRange": [477.49, 478.47], "rows": "profile 4062–4071"},
    "xzOverlap": "footprint/geometry hash or polygon"
  },
  "deltaS": [585.67, 597.33],
  "clearance": {"minM": 61.643, "at": {"s": 3476.25, "lat": 0.75}, "method": "Havok Q-05x + 0.25m x 7 lat", "report": "...json", "sha256": "..."},
  "decisionIds": ["b1-3475-zone-bypass", "b1-3800-hairpin-redesign-long-hermite"],
  "evidence": [{"path": "...", "sha256": "..."}],
  "sourceProof": [{"kind": "...", "path": "...", "sha256": "..."}],
  "confidence": "designed",
  "owner": "...",
  "signedAt": "YYYY-MM-DD",
  "waiver": "docs/gates/B.md 的原文条目"
}
```

B1 的 after-bypass/culprit 报告需要读这个 register，把被接受的 zone 标为 accepted exception，报告 unresolved = 0；不能只在文档里口头提一句。

### D2. Source / provenance
- 每条应用于两腿的 `decisionIds` 必须从 `candidate-pending-field-validation` 变为可解析的 accepted（或重新记录成源级设计 decision），且有 `appliesTo: full` / fromS / toS / geometry spec / evidence / confidence=designed；`world.v2.decisions` 与 profile provenance 要一致。
- 每个 proxy 的 `sourceRef`（sourceId + confidence + license + pointer）可解析；confidence 不得把 designed 写成 measured；license 不能 unreviewed。
- 若要叫「bridge」：要有对应的 source-level design 文档/决策（桥面 deck kind、护栏 rail、桥台 solid、理由），不能只拿 collision ribbon 的 3 列当桥。
- 视觉：按 G4，候选几何要有同源 visual（新 chunk / design 文件），或明确写 probe-only 不叫设计验收；否则只能说「probe-only qa」。

### D3. B2 契约修订（需 owner 签；不改阈值）
- 增加 overpass/deck 的显式声明（位置：collider-proxy-v1 顶层 `overpasses[]` 或等价的独立登记；字段含 id、lower/upper 的 sRange + 引用、overlap footprint、minClearanceM、evidence、status）。
- 解决 §9.2 的「同 (s,λ) 多 ramp 必须同高」与 `groundY` 单值：声明 level/deck 语义（`groundY(s,λ,deck)` 或「s-keyed 双层例外 + 显式 overpass 登记」）。
- 新增 Q-05x / Q-11（名字待定）：在 xz 投影上对 1.5 m 带每 0.25 m×7 列量测「正上方最近阻挡面」；要求 ≥2.0 m（或 owner 接受的阈值）+ 报告 min 及位置；并断言不同层的支撑面（不靠 s 键的巧合）。
- 新 QA 用 Havok 的同一套 shape/ray（和 Q-05 同源），不能用另一个解析器；解析器只可做交叉检查（差 ≤0.01 m）。

### D4. 三维净空（正式证据）
- 正式 Q-05（Havok，0.25 m×7 列，全路线）pass 报告；`minHeadroomM`、命中数、Top-N。
- 上面 §3.3 的 xz 投影 overpass 净空：报告 min 61.643 / 6.333（以最终值）与 (s,λ)、footprint、边缘覆盖；**证明没有 (0.35,2.0) fringe**（本报告 derived 已示）。
- visual topmost 复扫与 collision 对齐；两边都过。
- 上层边界的 rail/solid 来源 + 通过 Q-09 的 rail 测试；无悬空/嵌入。

### D5. 上下层碰撞 / 走测
- collider-proxy-v1 的 full 三路由迁移完成（B2 S1）后的真实 Havok capsule：
  - 下层 underpass 两向 ±5 m：0 stuck、0 fall、grounded；不撞头/不被上层几何挡。
  - 上层 deck 两向 ±5 m：grounded 在上层（y 约 477.5–478.4 / 1532.5–1532.8），不穿到下层。
  - 双向全路线 1→10412.1→1：reached, stuck=false, fallRespawns=0；**per-tick 全 trace**（s,x,y,z,grounded,speed,cell）；**contentHash + guide sha 绑定**；重复 ≥2 次。
  - guide/fall-check：progressS 单调 + hint 窗口（−0.5/+2.0 m）不变量；trace 断言不跳到另一层（clear-06 的 deltaS 49.7–181.7；clear-02 585–597）。
- 走测必须包含在 overpass 下/上经过时的 s 段，且 trace 中能看出（不能只有整体 endS）。

### D6. 签字与门
- 在 `docs/gates/B.md` 写明：zone、类型（**只能是 same-route overpass exception，不要写成 bridge**）、数值、证据 sha、剩余限制（designed / probe-only / 视觉未重烘）。
- after-bypass 报告把这两区列为 accepted exception；B1 其余要求（G1–G7 中未完成项）照旧。
- 若走 bridge 全语义还缺 §3.1 的桥结构与视觉，因此**不推荐**用「bridge-overpass accepted」这个词；推荐用 `same-route-overpass-waiver (probe-only)`。

## 5. 改候选：derived in-memory replay 与建议

### 5.1 方法与边界

在**内存里**对 baseline full-profile（`9b205b…`，11,700 行）做 splice，完全按 `build-world` 的 fullCurve 公式（p0/p3 + 当前端点切线 + pull；s 等距 n=round(toS−fromS)）重建 3 列 collision ribbon，再用与 `audit-after-bypass` 相同的 6 m 网格 topmost 扫描判 flagged。**未写任何数据；没有 build；没有走路。**

Sanity：在 baseline 上复算 clear-02 = 25 点/max 62.98、clear-06 = 312 点/max 25.48，与 culprit 一致。（replay 的 collision 没有剔 stair riser 行，低净空区会差 ±1 点，不影响 clear-02/06 结论。）

### 5.2 clear-06：有可行候选（推荐走这条）

下表每一行的含义：把 `fromS→toS` 的全部现有行（含 3 条 bypass、arc5、raw 高台）换成一条 candidate 后的 replay 结果。所有行的 **clear-06 区间（10016–10095）都清到 0 个 flag**；剩下的只有其它 known zone。

| 候选（derived，未应用） | 水平长 m | maxStepAngle° | maxSlope° | 边界角° 入/出 | minClash m | clear-06 flags |
|---|---:|---:|---:|---:|---:|---:|
| 9931.1→10240.1, pull 24.1 | 74.6 | 0.3 | 26.6 | 0.6 / 0.0 | 10.75 | **0** |
| 9931.1→10253.1, pull 28.3 | 87.8 | 0.3 | 23.2 | 0.6 / 6.3 | 10.75 | **0** |
| 9931.1→10220.1, pull 19.5 | 63.1 | 0.7 | 34.0 | 0.7 / 0.1 | 10.75 | **0** |
| 10001.1→10281.1，旧 chord 端点 + 当前切线 cubic p30 | 87.8 | 0.6 | 19.4 | 0.3 / 0.0 | 6.14 | **0** |
| 9996.1→10253.1，旧 chord 端点 + 当前切线 cubic p30 | 64.3 | 0.8 | 30.2 | 0.2 / 6.1 | 6.14 | **0** |
| 9933.1→10234.1，旧 chord 端点 + 当前切线 cubic p30 | 68.9 | 0.3 | 31.7 | 0.1 / 0.0 | 9.89 | **0** |
| 10019.1→10253.1, pull 17.4 | 55.8 | 1.2 | 31.0 | 2.1 / 5.9 | 6.14 | **0** |
| 10019.1→10240.1, pull 13.4 | 43.1 | 1.5 | 39.5 | 2.0 / 0.5 | 6.14 | **0** |
| 9990→10240.1, p40/25（旧 topo-18 alt，按当前端点重算；fromS 需吸附到 9990.1） | 57.2 | 1.2 | 37.0 | 0.1 / 0.3 | 6.08 | **0** |

**反例（不要用）**：旧 topo-18 主候选 `9999→10220.1 p15`（按当前端点重算）maxSlope **51.0°**（>50 签收线）→ reject；**真直弦也不行**（不从当前切线对齐的直弦虽然也把 flag 清到 0，但边界角：10001.1→10281.1 为 53.6°/16.6°，9996.1→10253.1 为 54.7°/3.8°，9933.1→10234.1 为 30.7°/17.9°，9999→10220.1 为 49.6°/32.1°——G2 不过，重蹈 3800 直弦的覆辙；所以上表的「旧 chord 端点」行都是加了当前切线 cubic 的版本）；`9980.1→10200.1` 旧 chord 留下 10049–10122 的 15.66 m 新 zone；`10030.1→10200.1/10220.1/...` 的改法会在 10019–10064 留 7–21 m zone；`10097.1→10220.1` 会产生 131° 折角；`10100.1→10200.1` 留 25.24 m zone。

**主推**：**一条 `fullCurve` 取代现在 4 条 span**：`b1-9974-zone17-18-bypass`、`b1-10022-hermite`、`b1-10076-zone18-bypass`、`b1-10117-arc5`（标 `superseded`），新增 `b1-z18-v2-bezier-9931.1-10240.1-p24.1`（tangentMode 用当前端点切线；fromS 9931.1 / toS 10240.1 都在现有 s 行上）。如果求最简：用旧 topo-18 chord 的端点 `10001.1→10281.1` 做当前切线 cubic（pull 30；边界 0.3°/0.0°、maxSlope 19.4°、clash 6.14 m）也行；它只替换 10001.1–10281.1（保留 b1-9974 的前半段），少动一点。

**注意 / 待办（这些数字是 derived，不是通过）**：
- 以上全部是 in-memory replay，不是 build 结果。必须：改 `data-repairs.json`（旧 4 条 superseded；新 1 条 `candidate-pending-field-validation`，`confidence: designed`）、`build-world` 重建 → 重跑 `audit-after-bypass`（期望只剩 clear-02 的 25 点；若 low 区已修好）→ `audit-culprits` → 几何 G2 checks（弧长重采样、单步角、坡；本文只报了 maxStepAngle/maxSlope 两个 coarse 指标）→ `npm run check:e2e` / typecheck → full 双向 probe（F+R，reached，stuck=false，0 fall）。任何一项退化就回滚该条。
- 旧 topo-18 candidate 是**对 raw（pre-bypass）算的**，不能直接照抄；上表是「按当前 baseline 的端点/切线重建」的结果。实际 build 的端点切线要用 `tangentMode: 'current'`（from 9931.1 的当前切线与 raw 差 2.1°），并用 `curAt` 的 exact-row 约束。
- 这样改后：**s 更不是弧长**（例如 9931.1→10240.1 长 74.6 m / 309 s-units，平均 0.24 m/步；当前 clear-06 区也是 56.1 m / 79 步）——这是 reviewer F4 的旧账；采用前要把弧长重采样 / s 语义一并处理或至少在 G2 标注。
- 我们不宣称这个候选的 walk 结果；必须实跑双向。

### 5.3 clear-02：参数级改线没找到可行解

我试过的族（都在 baseline 上、按同一 replay 判 after-bypass）：

| 扫的族 | 范围 | 结果 |
|---|---|---|
| long Hermite `pull0=pull1` 对称扫 | 20–100（12 值） | 3472-zone 永远在，只是沿下弦移动（3456–3492） |
| long Hermite 非对称 `pull0,pull1` | 7×7 网格（20–100） | 无清零；始终 ≥1 个 zone |
| long Hermite `toS` 扫（fromS 3656, pull=chord/3） | 4110–4200 | zone 从 3489→3528 平移，仍存在；toS≤4125 还多出 4126–4133 顶棚（旧问题） |
| long Hermite `fromS` 扫（toS 4145） | 3560–3760 | zone 仍存在；fromS≤3620 还多出 8–86 m 的新 zone |
| b1-3475 下弦改 Bezier（3386→3502） | pull 5–100 对称/非对称；120–500 | 只把 zone 沿 s 平移；大 pull 会出现 60–90° 折角/新 zone。**没有清零解** |

**结论**：clear-02 不是「改 pull 或端点能顺手解决」的候选调整；`b1-3475-zone-bypass` 怎么弯、long Hermite 怎么调，都只是在把交叉点挪位。**若要 after-bypass=0，需要新拓扑**（例如给 long Hermite 一个绕开下层带的 via 点，或重画 3656→4145 的整段；或改 3386→3502 下弦的拓扑走向）。**本轮没有任何可签的候选数字。**

因此 clear-02 的处置只有两条：
1. **新拓扑重画**（另开任务；不能只调现有候选），改完仍要 §6 全套回归；或
2. **owner waiver**：写「same-route switchback double-layer overpass exception（probe-only, designed）」并补 §4 的 D1–D5（§4 D6：不建议把它叫 bridge）。在 §4 清单未补齐前，**不能签**。

## 6. 双走测 / 回归约束（任何 clear-02/06 动作都必须遵守）

**当前证据基线（写时）**：
- culprit 快照：after-bypass 356 flagged / 6 zones；双向 walk 通过（F 255,828 ticks；R 244,873；reached；stuck=false；0 fall）。
- 16:56–16:57（task-9 迭代中）：曾看到 after-bypass **337 flagged / 2 zones**；17:00:12Z 又为 **340 flagged / 4 zones**（5935、6248 回潮）——**中间态不要当结果**。16:57 的 `test-results/b-full-route-probe.json` 显示 F 255,319 / R 244,640，reached、stuck=false、0 fall、0 console/page error；但 `evidence/b-full-route-probe-bi.json` 还是 16:28 的旧汇总（64eb…），且 probe JSON 没有 contentHash 绑定。**以 task-9 收尾后的最终状态重取。**

**硬约束（改后必须依次通过，缺一不算）**：
1. 先等 task-9 收尾、拿最终 state；任何重建后以最终 `full-profile.json` sha + `world.v2.contentHash` 重新绑定。
2. `node scripts/audit-after-bypass.mjs`：目标 0 flagged，或只剩已登记 accepted 的 zone；不得靠改阈值/改声明。重新跑 `node scripts/audit-culprits.mjs` 确认归因也要更新（旧 culprits 文件是 356 快照）。
3. 几何 G2：按弧长重采样后检查单步转角/最小半径/坡度 ≤50°；不支持「只改到 after-bypass 0 就让几何退化」（此前 3800 的 cusp 教训）。
4. `npm run check:e2e`（street/stairs 四象限）PASS、`npm run typecheck`、`world:validate` 通过；full 66 cells 无缺口、overlap 仍在。
5. **双向 full walk**：F 1→10412.1 与 R 10412.1→1 都要 `reachedStopAt:true`、`stuck:false`、`fallRespawns:0`；建议每次 `page.reload` 后稳定复跑 2 次；保存 per-tick 全 trace（s/x/y/z/grounded/speed/cell），并绑定 contentHash + guide sha。**任一次退化 → 回滚该候选。**
6. 不得回退/破坏 low 修复：4 个低净空 zone 必须保持清掉；clear——尤其 1891.6 / 8354 等已修区的读数要再确认。
7. 不得「只改 flagged 行」：clear-02 的 culprit 在 long Hermite（改 b1-3475 的 flag 行没用）；clear-06 的 culprit 是 arc5 尾+raw 平台（只动 10016–10095 的下层没用）。**不得**把 long Hermite 的 toS 退回 4125（重露 4126–4133 顶棚）；**不得**删 culprit 三角面/行（旧试验 787 tris → 165 行 hole）。
8. 如果走 waiver：waiver 不能替代走测；且记录 `docs/gates/B.md`。不得写成「B1 通过 / 0→10412.2 双向已验收 / bridge accepted」——最多写「same-route overpass exception accepted (probe-only, designed)」。

## 7. 给 lead 的决策建议

| 选项 | 动作 | 成本/风险 | 我的判断 |
|---|---|---|---|
| A | 把 clear-02 / clear-06 记为 `same-route-overpass-waiver`（不是 bridge），补齐 §4 D1–D5 + D6 后由 owner 在 `docs/gates/B.md` 签字 | 需要新契约条款 + Havok Q-05x + 上下层 capsule 走测 + hash 绑定；还要接受「上层无护栏、visual 未同源、全是 designed」 | **今天不行**；若时间盒紧是唯一能让 B1 有「逐区签字例外」的路 |
| B | **clear-06 改候选**（§5.2 主推单曲线），清 clear-06 312→0 | 一轮 build + audit + walk；有 derived 的多条可行解 | **推荐**；先做 |
| C | **clear-02 新拓扑**（§5.3 参数扫无解） | 需要真设计（via 点/重画整段），不是一条 pull 的事 | 可以另开；若做不了回到 A |

**我的一句话**：**clear-06 先改候选；clear-02 在没有新拓扑前不要签 bridge（最多按 waiver 写『同路 switchback 双层』例外，且要补清单）；两者今天都不能作为 bridge/overpass 签收。**

## 附录 A · 0.25 m × 7 列 derived 净空复扫（可复算）

- 输入：`.tmp/fixer-low-baseline/full-profile.json`（= culprit 快照 9b205b…）与 66 个 full collision ribbon（`world.v2` full cells；baseline world.v2 `a0d296…`）。16:56 的低净空修复后复跑读数相同（结果附在本节）。
- 方法：对 s 步长 0.25 m（clear-02 3450–3500；clear-06 10000–10110）× 7 列 λ，B2 §9.0 的 `groundY` 插值（collision row 的 x/y/z/tx/tz），再在该 (x,z) 上取 66-cell ribbon 的最高覆盖三角面 topY（6 m centroid grid + point-in-triangle，同 audit-after-bypass）；`clearance = topY − y0`。
- 结果（全表见正文 §3.3）：clear-02 `>0.35` 136/1407，s 3471.5–3476.25，min 61.643，max 63.063；clear-06 `>0.35` 1748/3087，s 10015.25–10095.25，min 6.333，max 25.601；两窗口 `(0.35, 2.0)` 均为 0。
- **不是** Havok 的 Q-05；`clearance` 也不是 B2 的正式 `minHeadroomM` 字段；不能拿它当签收凭据。

## 附录 B · 快速索引

- 归因：`docs/plans/B1-clearance-culprits.md` §2 clear-02 / clear-06；`world-src/route-audit/after-bypass-culprits.json` zones[1]/zones[5]。
- 阈值/规则：`docs/plans/B1-route-cleanup.md` §「净空阈值后的修复优先级」；`docs/reviews/b1-bypass-review.md` G3/G4/G6。
- B2 契约：§4.5 ramp/桥面、§5.1 ground 语义、§7.4 桥面、§9.0 groundY/clearance、§9.2 Q-04、§9.3 Q-05、§9.7 Q-09、§10.1 S1/S5/S8、§10.2。
- 走测：`test-results/b-full-route-probe-bi.json`（64eb…，16:28）；`test-results/b-full-route-probe.json`（1ef0…，16:57，task-9 后）。
- 复现候选 replay：临时脚本在 D:/Temp（未入库）；方法已在 §5.1 写清。本轮未改任何仓库数据。
