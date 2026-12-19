# M11-B1 高精度御道全廊道生成（task-53）

> 状态：**B1 完成**。全 10.41 km 红门御道 corridor mesh（66 chunks，1 m 行 + 十八盘每级 2 行）生成 + 验证；
> **未接 runtime，未改 M10**（public/v2、scripts/v2、data/v2 未动）。timebox 30 min。
> 产物：`public/v3/corridor/`（66 GLB + manifest/profile/qa/kit-stub/viewer），`scripts/v3/build-corridor.mjs`，
> 截图 `docs/v2/screenshots/m11-corridor-*.png`。B0 的 `public/v3/corridor-demo/` 保留不动（旧 demo）。

## 1. 结果（QA 13/13 PASS）

| 指标 | 值 |
|---|---|
| 覆盖 | 全中心线 s 0 → 10,412.2 m（红门御道）、66 chunks（row-based ~200 行/chunk，约 130–200 m 视坡度） |
| 纵向采样 | 十八盘外 **1 m/行**；十八盘 3 段内 **每级 2 行**（tread 起点/终点，run 0.33–0.56 m） |
| 行 / 顶点 / 三角 | **13,042 行** / **170,391 verts**（含 chunk 重叠 1 行的边界拷贝）/ **312,984 tris**（30.06 tris/m） |
| 断面 | **13 列** lats = [-6.5,-5.5,-4.5,-3.2,-2.3,-1.6,0,1.6,2.3,3.2,4.5,5.5,6.5]；石路 **4.6 m**（±2.3，路拱 0.035 m）+ 路缘 ±3.2 + 设计肩坡 0.24 m/m（到 ±6.5 降 0.81 m，**非 DEM**） |
| 台阶 | **1633 级** = 393+767+473 ✓；stepRise 0.1747 / 0.1298 / 0.1554 m；run 0.559 / 0.345 / 0.327 m；最大行高差 0.175 m |
| 材质/属性 | 1 PBR stone material + **COLOR_0**(岩石冷灰路面色噪声/深色 riser/路缘/土肩) + **TEXCOORD_0**（u=lat 映射 0..1, v=s/4）+ **NORMAL**（面积加权） |
| 体量 | 66 GLB **11.34 MB** + profile 0.67 MB + manifest/qa/kit ≈ 12.05 MB（共 71 文件） |
| bounds | min [-2373.7, 153.2, -6922.1] → max [46.6, 1534, -3.3] |

残余数据事实：十八盘之外仍有非台阶陡段（最大 1 m 行高差 **1.08 m** @ s≈7563，如中天门/云步桥一带）——B1 未量化（无官方台阶数），保留平滑坡道；
`qa.json` 的 `smooth-steep-ramps` 记录此值。可用 `stepRise` 同样办法在 B2 给这些段加台阶（需设计坡度）。

## 2. 文件（`public/v3/corridor/`）

- `corridor-000.glb … corridor-065.glb` — 每 chunk 一行 node（`Corridor_041_8200-8293`），primitive attributes POSITION/NORMAL/TEXCOORD_0/COLOR_0 + indices，material `yudao_stone`。
  标准 chunk = 2613 verts / 4800 tris / 174 KB；首尾 chunk 略小（末 chunk 7 行）。
- `manifest.json` — schemaVersion `m11-corridor-1.0`：sampling、crossSection、stairSections、counts、bounds、**chunks[]**（fromM/toM/glb/rows/verts/tris/bytes/bounds/elevation）、**heightSampler**、**physics**、profile/qa/kitStub 路径。
- `profile.json`（674 KB）— `arrays: {s,x,y,z,tx,tz,stepIdx,zoneIdx,riser}`（13042 行）；`lats`、`crossSectionDy`、`stairSections`。
  `y[]` = 可行走中线高度（十八盘为量化踏面；`stepIdx>=0`，`riser[i]=1` 表示 i−1→i 之间是竖直踢面）；`x,z` 中线；`tx,tz` 单位切向。
- `qa.json` — 13 checks（rows/chunks/tri-count/verts/tris-per-m/finite/steps-1633/stair-rise/smooth-steep/contiguous/bounds/uv/no-wasted）全 ok。
- `kit-stub.json` — 扩展 kit **schema 占位**（balustrade/stone_rail/retaining_wall/tree/rock 的 lateralM/height/module/estCount + 一个 十八盘栏杆 slot 示例；无资产）。
- `viewer.html` — 本地 three viewer（`/v3/corridor/viewer.html?s0=8251.5&s1=8311.5`；`?all=1` 全览；import `../corridor-demo/three.module.js`）。未接 runtime。
- 生成器：`scripts/v3/build-corridor.mjs`（约 300 行，纯 Node，无依赖新包；`node scripts/v3/build-corridor.mjs` 重建全部）。
- 截图：`docs/v2/screenshots/m11-corridor-60m-man18-start.png`、`m11-corridor-60m-tight18.png`、`m11-corridor-full-overview.png`。

## 3. Height sampler（给 runtime / physics）

`profile.json` 提供精确 1-row 表：
```
row = interp(arrays.s, s); yC = interp(arrays.y, s); x,z = interp(arrays.x/z)
lateral = dot((px−x, pz−z), normal), normal = (−tz, tx)
y(s, lateral) = yC + interp(lats, crossSectionDy, lateral)   // |lateral| ≤ 6.5
```
- 现成「逐行表」：直接按 `s` 找 index 取 `arrays.y[i]` 即精确踏面高度（不用公式）；`riser[i]` 可判竖直面。
- 世界点→(s,lateral)：用 profile 的 x,z 做最近点（同 trail 搜索）；1 m 间距足够。
- 不依赖 46 m DEM（该段 DEM 与中心线 mean|Δ| 11 m）；与地形融合属于 B2 的事。

## 4. Physics 如何建 collider

1. **Trimesh（推荐）**：每 chunk 的 GLB POSITION+indices 直接喂给物理 trimesh（不可背面剔除 / double-sided）。
   66 chunks、**312,984 tris**、共 11.3 MB；按 s 范围流式加载 1–3 个 chunk（每个 4800 tris）即可。
   台阶踢面已是竖直 quad，可行走、可阻挡；路肩 ±6.5 m 外无面（需补 side wall 或直接掉下去）。
2. **Strip/heightfield 快速 clamp**：用 profile.json 的 row → y(s,lateral)（见 §3），适合 walker 贴地：
   每步只需最近 row 查表（O(1) 若按 s 走）；`|lateral|>3.2` 可加「不可离开道路」约束、`>6.5` 视为坠落。
3. **建议 collider 清单**：road walkable trimesh（chunk 级）；两侧 invisible wall（lateral ±3.2）；riser 已含在 mesh 中；
   balustrade/rock/tree 的 collision 只会来自 kit 实例（stub 里给 anchorFrame）。

## 5. 已知限制 / B2 候选

- 台阶仅量化十八盘 3 段（官方 1633）；其余陡段仍平滑坡（最大 1.08 m/m）。
- 肩坡为设计楔形（非 DEM），与真实山体地形未融合（B0 证明 46 m DEM 不够；需 B2 对 M10 terrain hints 做 cut/fill 过渡）。
- 无贴图：只有 TEXCOORD_0 + COLOR_0（顶点色含噪声/riser 变暗）；可后续给 1 张程序化石纹。
- kit 只是 schema（balustrade est 709 / tree 600 / rock 200 等粗估），未实例化。
- 未接 runtime / 未改 M10（lead 要求）；viewer 只是本地验证页。


## 6. r2 physics 复核（grand-world，11:45）

- 曾报 s≈8271.6 连续爬升被挡（groundAt 1182.08 vs feet 1180.36）→ 复核为 **非几何问题**：chunk 41 行数据是正常踏面/踢面
  （riser 0.17–0.18 m；QA max stair row dy 0.175）。该处是急弯：heading 0.624→0.963 @s8272.8、→1.239 @s8273.3；
  fixed yaw .735 会撞到路肩（如 row 8335 lat 4.5 → 1181.30 / row 8341 肩 ≈1182.0）。
- 改为沿切向转向 + 居中后：**s8251.5 → 8320.9（69.4 m，y 1174.5→1196.2）全程 grounded，无跳变**；chunk streaming [40,41,42,43]→[41,42,43,44] ✓。
- 每步重瞄切向会踩到 riser-row 抖动（stall @8269.4）——转向应使用 0.5 s 切向平均或低通。
- 已知缺陷（out of scope）：中心线 s≈7619（朝阳洞）有 ~1.5 m 折返尖点 → 该处 tangent=0（row 7619），相邻 3 行切向 ~180° 翻转；
  B2 可把 tangent 改为 centerAt(s±1.5) 或跳过尖点行（不影响 8271 段/十八盘）。
- 本任务 corridor 资产在复核后 **未改动**。

## 7. M11 r3 — s7619 尖刺修复 + 60 m 慢十八盘环境 kit（task-59）

### 7.1 s7619 切线尖刺修复
- 根因：centerline pts 583→584→585（s 7616.5→7619→7621.5）是 **1.5 m 折返支线**（回到同一 xz），
  导致 1 m 重采样后 row 7619 的 `centerAt(s±0.5)` 切线=0（cross-section 塌缩），邻行切向 ~180° 翻转。
- 修法：生成器新增 `corridorPos(s)`：s∈(7616.5, 7624.5) 用 chord（centerAt(7616.5)→centerAt(7624.5)）直线连接，
  **位置与切向都来自修补后的路径**；其余 s 不变。（另保留 centerline 原数据不动。）
- 结果：全部 13,042 行 `|tangent|=1.0000`（修前 min 0）；spike 内部 heading 变化 0.00 rad（修前 1.23–1.92）；
  边界 2.87 rad = 朝阳洞真实 yaw 急转（发卡弯），非尖刺。`manifest.spikeFix` 记录 7616.5→7624.5 及方法。
- 重建全部 66 chunks（chunk 38 = s 7616.4→7790.5 受影响）→ QA **15/15 ok**（原 13 项 + `tangent-nonzero` + `spike-tangent-fixed`）；
  行数 13,042 / verts 170,391 / tris 312,984 **不变**；台阶 393/767/473 = **1633** 不变。

### 7.2 60 m 慢十八盘环境 kit（s 8251.5 → 8311.5）
- 生成器 `scripts/v3/build-corridor-kit.mjs` → `public/v3/corridor/props-man18-60m.glb` (457 KB, 15,318 verts, 7,374 tris) +
  `props-man18-60m.json`（manifest：93 个 props 的 s/lateral/x/y/z + kit 类型 + 尺寸参数）。
- 内容：**石栏杆 70 件**（两侧各 34 根望柱：0.24×1.02 m 柱身 + 0.30 柱帽 + 0.20 顶饰；2 条通长栏梁 top 0.80–0.98、mid 0.42–0.54，lat=±2.80）；
  **松 6 株**（3 层锥冠 + 干，4.0–5.1 m）、**柏 5 株**（4.4–5.2 m）、**岩石 12 块**（jitter 二十面体 0.35–0.6 m）。全部顶点色（石/树/岩 palette）。
- **road clear**：全体 prop 顶点到中心线最小 |lateral| = **2.39 m > 2.3 m**（路半宽）✓；石栏在 ±2.80（避开路缘 ±2.3）。
- **grounded**：底座按 `profile y(s)+crossSectionDy(lateral)` 放置（柱基下沉 0.12 m，树/岩 −0.08/+r*0.35），
  groundedMaxOffsetM = **0**（props 锚点与地表一致）。
- 查看：`/v3/corridor/viewer.html?s0=8251.5&s1=8311.5&kit=1`（`&zoom=0.5/0.35` 近景；`?all=1` 全览）。**未接 runtime**。
- 截图：`docs/v2/screenshots/m11r3-man18-60m-kit.png`（60 m 全景）、`m11r3-man18-60m-kit-close.png`、`m11r3-man18-60m-kit-close2.png`（近景）。
- 说明：kit 是 **procedural** 占位品质（锥形树、方块栏杆、twenty面体石），用于验证布点/避让/接地；不是 M10 级别写实资产。

## 8. M11 r4 — 全十八盘 638.6 m 环境 kit（task-61）

- 新脚本 `scripts/v3/build-corridor-kit-shibapan.mjs`（从 r3 60m 脚本扩展；**60m 脚本/资产未动**：93 props / 457 KB / QA ok）。
- 范围 **s 8251.5 → 8890.1（638.6 m，慢十八盘+不紧不慢又十八盘+紧十八盘 三段）**。
  输出 `public/v3/corridor/props-shibapan.glb`（4.31 MB，144,534 verts，69,782 tris）+ `props-shibapan.json`（831 props 清单 + QA + skipped + supersedes）。
- 内容：**balustrade 635**（石栏 ±2.80 两侧，望柱 1.82 m 间距 + 两条通长栏梁）、**pine 60**、**cypress 45**、**rock 88**、
  **stele 3**（石牌：慢十八盘 @8252.6 −3.55 / 不紧不慢又十八盘 @8472.4 +3.55 / 紧十八盘 @8736.7 −3.55；0.42×1.35 m 石板 + 柱帽 + 底座）。
- **switchback 自重叠处理**：全程扫描得两处另一支路距中心线 <6 m 的重叠区：s 8584–8602、8854–8884 → 该区跳过石栏
  （skipped.post 71、skipped.railSample 558），避免栏杆压到相邻支路；树/石用 nearestLat 过滤（树 |lat|>4.2，石 >4.0）。
  `skipBalustradeZones` 记于 json。
- QA：**ok**；roadClearMinAbsLateralM **2.31**（> 2.3 路半宽）✓；groundedMaxOffsetM 0.18（= s 取整跨 riser 的 0.175 级差；
  锚点 y 可直接作地面高度，within 0.2 容差）✓。
- Viewer：`/v3/corridor/viewer.html?s0=8251.5&s1=8890.1&kit=1&props=shibapan`（`&zoom=0.45` 近景；`props=shibapan` 选全段 GLB）。
- 截图：`docs/v2/screenshots/m11r4-shibapan-638m-kit.png`（638.6 m 全景）、`m11r4-shibapan-638m-kit-mid.png`（s 8471→8620）、
  `m11r4-shibapan-638m-kit-close.png`（s 8300→8400 近景）。
- 60m kit 仍可用于当前接线；全段 kit 记录 `supersedes: v3/corridor/props-man18-60m.glb`（同一算法；全段含 60m 区，重复内容请勿双载）。

## 9. r4b 整合（grand-world，task-62，commit aaa046a）

- shibapan-corridor 加载路径已从 props-man18-60m.glb 切到 **props-shibapan.glb**（全 638.6 m，不再加载 60m 版）；skipBalustradeZones 已记录。
- 验证：831 props / 69,782 tris → colliders 6，triangles 611,098，ready 4.2 s；simulateFollow 60 m allG，maxLat .43；
  横移在 lateral 2.33 被栏杆挡住。截图 docs/v2/screenshots/m11r4b-shibapan-props.png、m11r4b-shibapan-60m.png；
  完整记录见 docs/v2/M11_WORLD_WALK.md。

## 10. M11 r6 — 全御道剩余路段环境散点 + 云步桥桥例（task-67）

- 新脚本 `scripts/v3/build-corridor-scatter-rest.mjs` → `public/v3/corridor/props-corridor-rest.glb`（7.98 MB，276,984 verts，111,176 tris）
  + `props-corridor-rest.json`（2575 props + counts + skipped + railRuns + bridge + QA）。
- 范围：全御道 **除去 street 1600–1910 与 十八盘 8251.5–8890.1** → [0,1600] ∪ [1910,8251.5] ∪ [8890.1,10412.2]（约 9.46 km）。
- 内容：**pine 651、cypress 448、broadleaf 147、rock 556**（树 |lat|≥4.2，阔叶≥5.6，石 ≥3.6；其它支路 <5 m 则 skip：
  skipped tree 569 / rock 87；朝阳洞 hairpin 7600–7660 整段排除散点），**rail 758** 件（陡坡段两侧低石栏：
  |grade|≥20%/20 m 的 3 个区 5770–6270 / 7530–8270 / 10040–10120 → 安全跨度 `railRuns` 合计 2286 m，栏高 0.90、厚 0.20、柱距 3.2 m、|lat|=2.8）。
- QA：**ok**；roadClearMinAbsLateralM **2.34**（>2.3 路净空）；全部 grounded（surf = profile y + crossSectionDy）。
- **云步桥示例**（s 7356.4–7368.6，中心 7362.5）：官方桥长 **12.2 m**、宽 **4.35 m**、单孔跨度 **11.8 m**；
  桥面直接使用 corridor 网格；新增两侧石栏（柱距 1.82 m + 压顶）、拱券 spandrel 墙、桶拱内弧（intrados）、
  桥台（abutments）；arch springY 888.26 → crownY 891.42（rise 3.16 m）。`manifest.bridge` + `props[kind=bridge]` 记录。
- 查看页：`/v3/corridor/props-rest-viewer.html?kit=1`（默认取 s 7340–7390 云步桥视角；支持 `&s0=&s1=&zoom=` 以及
  focus 参数 `&cx=&cy=&cz=&dist=`）。截图：`docs/v2/screenshots/m11r6-rest-bridge.png`（桥栏近景）、
  `m11r6-rest-rail-scatter.png`（s 5920–6000 陡坡石栏+树石）、`m11r6-rest-scatter-2600.png`（s 2580–2660 散点）。
- 未接 runtime（grand-world 后续接线）；未动 60m/十八盘 props 与 street 文件。

## 11. M11 r6b — 全廊道自重叠 topmost 扫描（task-68，未改几何，等决策）

**数据**（`node .tmp/m11r6b-topmost-scan.mjs`：读 66 chunk mesh，对 13,042 行中心 xz 作精确三角面点内/高度求交，取最高面 vs profile y）：
- **738 / 13,042 行** topmost > profile+0.35 m，**19 个区**：
  1872–1879 (0.95) · 1887–1899 (2.37) · **3464–3800 (69.22)** · 5855–5865 (7.08) · 6260–6268 (2.54) ·
  7536–7549 (8.76) · 7607–7623 (14.14) · 8584.3–8592.3 (2.99) · 8854.5–8867.2 (8.64) · 9123–9126 (0.50) ·
  9236–9246 (1.29) · 9271–9273 (0.44) · 9278–9284 (0.69) · 9445–9455 (0.54) · 9597–9651 (5.37) · 9931–9941 (2.47) ·
  9969–9973 (0.74) · **10012–10073 (25.42)** · 10083–10116 (9.81)。
- 例：s1890 顶面来自 row1909–1910 的 col11–12 (lat 5.5–6.5 肩坡) 与 row1902–1903 col8–9 (lat 2.3–3.2 路缘)；
  s8855.5 来自 rows 11349–11350 col10–11 (lat 4.5–5.5)。s1878←rows1884–1885 road。
- 说明这是**结构性**：不只 1880–1912/8854–8884，还有 69m/25m/14m 级跨支路重叠（3464–3800、3805–4136 经石峪段、9652–9684、10012–10116 等）。

**试过的自动修法（均已回退；baseline 现为 v15 QA 15/15、1633 步）**：
- A. 删除「覆盖了更低行中心点」的三角面（787 tris）→ excess 0，但 **165 行 hole**（3805–4134 最严重，topmost 掉 −2…−69 m）→ 上层路被挖断，不可用。
- B. 冲突列 clamp（横向收缩，trimmedRows 831）→ excess 738→45，但 **487 行 hole**。不可用。
- B2. 只 clamp 肩坡列（|lat|>2.3 才参与）→ excess 738→496，5 hole（1881/1898/6269 整行失去面）→ 主区几乎没修好，也不可用。

**结论**：简单 trim/drop 不能解决；这些区里「上层」常就是同一条路的另一段（或经石峪支路），删/缩会同时挖掉自己的路面。
**候选方向**（需 lead 定）：
1) 碰撞层改为「沿 profile 的 4.6m 路带」而不是整 13m 三角网（grand-world 侧）；或 collider 只收 |lat|≤2.3 的带 → 需再确认 road-col 重叠区（629 行）怎么处理；
2) 把 19 区中真正「上层=别支路」的部分改成隧道/剪桥（需要逐区判断）；3805–4136（经石峪支线）考虑按支线移除/折叠；
3) 仅修两个点名区：把 1902-03 / 1909-10 / 8862 的肩坡（lat≥2.3）裁掉（初步试 trim 肩坡该局部有效但会留 1881/1898 hole，需按行细化）。
**现状**：build-corridor.mjs 回退到 r3/r6 基线；chunks 已按基线重建（QA 15/15，steps 1633）。扫描脚本：`.tmp/m11r6b-topmost-scan.mjs` / 输出 `.tmp/m11r6b-topmost-scan.json`。

**处置（lead 决定，task-68）：documented blocker — 保留基线不做全局 trim；全廊道 walk 已知有阻挡；垂直切片 = street + shibapan-corridor（不受影响）。**

## 12. M11 r7 — strip collider 残余阻塞：skip 规则（task-69）

- **不对称窗口**（B back / F ahead，blockers=±2.3 strip 中 |Δs|∈(4,10]、e>0.35）：**无可行解** — 只有 F=1 时 0 blocked（近邻 |Δs| 2–4 的坡面 blocker 会出现）；F≥2 都有 blocked。→ 维持 ±10 对称窗口。
- **per-row skip 规则**：strip 三角化前排除 **52 行**（13 段）：1884–1885, 1899–1903, 3804–3807, 6272–6274, 7547–7549, 7620–7625, 9744–9755, 11879–11882, 11917–11918, 12085–12086, 12094, 12284–12287, 12748–12751
  → 在 ±10 窗口下 blocked（|Δs|4–10）**47 → 0**；文件 `.tmp/m11r7-strip-skip-rows-S2.json`（rows+ranges；superset 71 行版 `m11r7-strip-skip-rows.json`）。
- 残余「近邻 blocker」154 行（|Δs| 1.5–4，e 0.36–0.9）= 正常上坡弯面（实际 ±10 走 0→1875 没被挡）→ 可忽略。
- 注意跨 gap 桥接坡度：7547–7549→ 106%（与该段 profile 原本坡度相同）、7620–7625→47%、9744–9755（十八盘内）→32%；若 bridge 坡失败需扩 range。
- 已交 grand-world（其 (B,F) 与 skip 列表以 profile row idx 给出）；解析 QA 通过（47→0）。runtime 实测待 grand-world。

## 13. M11 r7b — strip 三角形模型校正 + 104 行 skip 集（task-69 续）

- grand-world 实测 S2 + ±10 窗口：s0 从 1875→**1884 仍被挡**（groundAt 241.6）。查明：**是跳行后的桥接面** 1883→1886 覆盖 1876–79（我先前「47→0」用了 |fwd|≤1.2 的行中心点采样，漏了桥接 quad 的覆盖）。
- 改用真正三角形模型（3 lat/行、相邻保留行组成 quad、point-in-triangle）后：S2 + ±10 窗口仍有 **40 blocked 行 / 11 区**（1876–79←[1883,1886]；3798–3800←[3803,3808]；6265–68←[6271,6275]；7540–44←[7546,7550]；7549←[7551,7552]；7616←[7617,7618]；8588.8–8590.9←[9743,9756]；8858.7←[11345,11346]；9245–46←[11878,11883]；9284←[11916,11919]；10114–16←[12747,12752]）。
- **迭代扩 skip 集**（把每个桥接 blocker 的源行也 skip；40→29→4→0）：最终 **104 行 / 14 段**：
  1881–1888, 1899–1903, 3802–3809, 6268–6277, 7544–7553, 7616–7625, 9738–9757, 11344–11347, 11877–11884, 11916–11919, 12085–12086, 12094, 12284–12287, 12745–12754。
  文件 `.tmp/m11r7b-iter-skip-ranges.json`（rows+ranges+gapSlope）、`.tmp/m11r7b-iter-skip.json`。
- 桥接坡：7544–53 → 7543→7554 **93%**（原 106%）、7616–25→56%、8591.9–8595.0→34%，其余 ≤16%。
- 已发 grand-world；runtime 实测待其确认（其时间盒已到）。模型脚本 `.tmp/m11r7b-strip-tri-model.mjs` / `.tmp/m11r7b-iter-skip.mjs`。

## 14. M11 r7c — 1878/1884 xz 重影 → window 中心不前进（grand-world r6e）

- grand-world 接 104-skip 后：±10 窗口边界落在 skip 内 → 无桥接 quad（已加 bridge-aware hi/lo 扩展至 1889）；从 1870 停在 1876（ahead 1 m 240.29 vs feet 239.8 = 0.49 lip）；strip autostep 1.0 可爬到 240.42（xz −248.56,−1780.22），但 nearestProfileRow 又把 s 读回 1878（1878 与 1884 同 xz）→ window 中心永不前进 → ahead null。
- 建议（已发 grand-world）：(A) 单调 progressS：在 [progressS−4, progressS+12] 局部找最近行并更新 progressS，window 中心用 progressS；(B) nearestProfileRow 平局按 |A.y − feetY| 或靠近上一 s 打破（feet 239.8→1878；240.42→1884）。
- progressS=1884 后窗口 [1874,1894]：保留行 1874–1880 + 1889–1894 → 桥 1880→1889 在窗口内（桥面 1884≈240.50→1889 241.41→接 1890 241.59，16% 坡）→ 三角模型 blocked=0。
- window hi/lo 扩展需在 skip 之后做（hi 延伸到 ≥hi 的首个保留行）。

## 15. M11 r7d — 1896 窗口建模 + 桥接 skip 不收敛（grand-world r6e 续）

- 104-skip + ±10 窗口 + bridge-aware 扩展 → 窗口 [1886,1906] 保留行 1880,1889–1898,1904–1906：
  1896: top 242.75 vs 242.71 (+0.03) 不挡；**1897: top 243.15 vs 242.90 (+0.25) ← 桥 [1898→1904]（skip 1899–1903 造成）** → feet 242.8 时要 0.35 lip（= autostep 上限）→ 停。
- 局部补 1898+1904 → 106-skip，1880–1910 在阈值 0.15 下 clean。
- 但 **bridge-aware 扩展模型下 skip 不收敛**：104+2 skip 后仍 16 行 >0.35（1877–78←1880→1889, 3794–3800←3801→3810, 8620–21←8610→8630, 9728–45←9718→9758…）；再迭代 4 轮 skip=144 仍 12 行（3791–97←3798→3813, 9728–45←9715→9761…）——每加一行桥更大、覆盖更多 → snowball。
- 结论：skip+bridge 无固定点；104-skip 的「0 blocked」只在**不带扩展行**的模型里成立，而扩展正是此前解 1878 边界 null 的手段。建议改向 ceiling clamp（groundAt = min(strip top, profile+0.35)）或接受本轮已知 blocker。

## 16. M11 r7e — 1896 停点续：窗口中心 1894 + 转向「下一保留行」

- grand-world r6g（clamp/bypass 无效，仍停 1896）：coverage 只到 ~1904 ⇒ 窗口中心实际 ~1894（hi=c+10），不是 1896（progressS 停走前最后值）。中心 1896 → [1886,1906] → 覆盖到 1906 ✓（建议 hi=c+12 或 blocked 时取局部最近）。
- 转向：1896–97 heading 31°，**1898 −149°（180° 翻转）**，1900 −97°，1901 −66°，1902 −42°，**1903 24°**，1904–07 24°，1908 −65°。s+3 lookahead 在 1896 落到 1899（身后）→ yaw 打转。
  建议：lookahead 用**下一个保留 strip 行**（跳过 skip 行，即桥接弦）而不是中心线 s+3：1896→1904 chord heading −43°（2.56 m，+1.10）；1897→1904 −67°（2.49 m，+0.91）；到 1904 后 heading 24° 连续到 1907。
- 「1900–1903 strip 比 profile 低 1–1.4 m」是 [1898→1904] 桥接弦不经过中心线回环点所致（正常）；那段不能用中心线 lookahead。
- 仍注意 1897 lip +0.25（feet 242.8 → 0.35 = autostep 上限）：autostep ≥0.4 或补 skip 1898/1904。

## 17. M11 r7f — 3598 窗口建模：strip 干净；经石峪双层同 xz（progressS 陷阱）

- 104-skip + ±10 窗口 + expansion：**3440–3620 无 strip blocker**（excess ≤0.04；3516 top 420.31 / 3598 top 428.45）。
- 该区是 经石峪「双层」：3516–3598（y420–428）正上方是后段支路 4003–4088（y473–481，xz 距离 0.4–0.5 m；3598↔4005/4006，3516↔4088，3540↔4064，3580↔4024）。
  ⇒ 若 progressS/window 中心落到 ~4000（global nearest tie/teleport reset/band jump），窗口 [3990,4010] 的 strip 就会在 3598 处高 +45 m → 挡。
- 中心 3598 时窗口 [3588,3608] 不含 4000 → 模型预测可走至 ≥3620。`call45-47 3474 g=false` 也符合同样原因（progressS 仍 3598、窗口无 3474 的地面）。
- 建议查 progressS/window centre/lo/hi/rowCount；下一 blocker 可能要到 3800 回环处。

## 18. M11 r7g — 4104→10412 模型扫描：clean（附 3794–3800 扩展桥 caveat）

- grand-world 4c65313：fall-check 改为 progressRow（全球 nearestProfileRow 在 3598 同 xz 取到 4005 → 误判 fall → respawn 3474）。修后 3516→3598→3680→3764→3858→3940→4022→4104 通过经石峪双层。
- 我用「104-skip + ±10 窗口 + bridge-aware 扩展」模型扫 4104→10412：**clean**（仅 8251.5–8254.9 7 行 0.15–0.22 = 十八盘起始台阶自然升高，benign）。修了一个扩展代码 bug：阶梯区 s≠index 导致索引错位（曾污染十八盘结果）。
- CAVEAT：该扩展模型仍预测 **3794–3800 blocked (1.85 ← bridge 3801→3810)**。grand-world 的检查点是 3764→3858（没显式测 3794–3800）——若真走过则其扩展行为与模型不同，若只是采样跳过则是下一个 blocker。请先确认 3764→3858 连续。

## 19. M11 r7h — 7554 卡点：不是 skip/桥，是 106–109% 陡坡（>minSlopeSlide 36°）

- 模型（104-skip + ±10 + 扩展）7520–7660：excess 0 → 无碰撞 overhang。
- 坡度：7544–7626 抬升 81.7 m / 82 m = **106–109% (45–47.5°)**，全程最陡（7544 89%, 7616 61%, 7620 52%, 7624 30%）；7544 之前的最大坡度仅 48% (25.6° @7379)。
- 控制器现设 maxSlopeClimb 50°、**minSlopeSlide 36°** → 45–47° 远超 slide 阈值 → 滑落/g=false/s static；每步海拔 +1.07 m > clamp 0.35 → cl/byp 600。
- 快测：strip/corridor-full 下 setMaxSlopeClimbAngle(60°) + setMinSlopeSlideAngle(58°)（两者都要 >47.5°），并把 groundAt clamp 设为 slope-aware（或该段关闭）。
- 内容级修：7544–7626 像十八盘一样阶梯化（0.16 级）——目前 corridor 只量化十八盘。
- 已发 grand-world；lead 同知。

## 20. M11 r7i — 7613–7626 loop-fold：无可行 skip；建议 unskip + 60°/58° 陡坡 + ground=progressRow

- 穷举 7613–7625 内所有 skip 区间（±10 + 扩展模型）：blocked=0 只有超陡桥 [7616,7625] 305%、[7614,7622] 548%、[7615,7625] 659%、[7614,7623] 711%、[7615,7622] 888%；无 <120% 的可爬桥。
- 保 7616–7625（unskip）后 profile 是连续坡 995.7→1001.9 / 11 m（均 ~56%，max ~106%，与刚走通的 7554–7613 同级），在 60°/58° 下可爬。模型只剩 7614–7616 excess 5.97/3.60/1.22（来自 7622–23 / 7620–21 / 7617–18）——是上层回环的 ceiling（高 1–6 m），不是 0.25 lip。
- 建议：unskip 7616–7625；strip 模式 ground 用 progressRow profile y（不用 raycast topmost，否则 +6 m 读坏）；slope 60/58 保留。若仍撞 ceiling 则接受为 known blocker。
- 另：unskip + window half 4–8 也只剩 7615/7616 1–2 行（同 ceiling）。

## 21. M11 r7j — strip 全廊道走通（分段）

- unskip 7616–7625 生效（default skip list 排除该段）：7613→7705→7787→7868→7949→8030；segmented 8030→9559→10412.1 → **到终点 DONE**。
- 全廊道分段覆盖（checkpoint）：0→3516→4104→5002→6413→7554→7613→7705→8030→9559→10412.1（strip + 默认 skip 集（已排除 7616–7625）、±10 窗口、progressS、chord steering 下一保留行、slope 60°/58°、ground=progressRow）。
- 结论：corridor-full 的 strip collider 路线从 0 到 10412.1 可分段走通；垂直切片 street+shibapan-corridor 不受影响（18pan 8320.9、rail 2.38）。
