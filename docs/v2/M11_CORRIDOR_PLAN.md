# M11-B0 高精度御道走廊：数据可行性 / spike（task-52）

> 状态：B0 可行性评估 + 小 spike 完成（timebox 30 min）。**未改 M10 资产**（public/v2、data/v2、scripts/v2 全部未动）。
> 产物：本文档、`public/v3/corridor-demo/`（60 m 御道走廊 demo GLB + 本地查看页）、`scripts/v3/build-corridor-demo.mjs`、
> `docs/v2/screenshots/m11-corridor-demo-60m.png`、`docs/v2/m11-corridor-demo-stats.json`。

## 0. TL;DR

- **「46 m DEM → 1–2 m 高精度地形」用仓库现有数据做不到**：512² DEM（46.29×46.09 m/格，Terrarium z12=SRTM 30 m 派生的面积均值）
  是远场背景；在 60 m 走廊 demo 段，DEM 与中心线高程 mean|Δ| **11.08 m**、max **13.43 m** —— 它连楼梯的起点都不对，更谈不上 1–2 m 细节。
- **但「1–2 m 程序化走廊网格」可行**：以中心线高程剖面为纵断面 + 4–6 m 石路断面 + 台阶（rise 0.16 m）由剖面量化生成，
  60 m spike 产出 **241 行 × 11 列 → 2,651 verts / 4,800 tris**，112 级台阶、17.93 m 爬升、29.9% 平均坡度；1 次构建 <1 s。
  它是**设计级**（procedural）而非测绘级；要有 1–2 m 真地形需外购/采集 LiDAR/DSM。
- **Kit 盘点**（23 个自营 LOD0 GLB，按 node 名分类）：总 2,185,440 tris；石阶 18 nodes/55,664 tris（十八盘 3 段 39,390）；
  栏杆 6 nodes/49,760；墙 9/17,526；桥 2/2,144（云步桥 1,896）；拱门/石坊 31/131,871；建筑 95/753,746；
  植被 55/799,121；岩 26/88,742；铺地 18/21,220。官方台阶：全线 7,863 级，十八盘 **1,633**（393+767+473）。
- **关帝庙→红门宫 244.9 m 街段**：中心线 22 点，229→243 m（+14 m，均坡 5.7%）；已有模型覆盖 guandimiao 1632–1682（50 m）、
  hongmengong 1801–1946（145 m），**空白 1682→1801 = 119 m（49%）**。按 4.2 m 开间 → **28 个街面开间**（双侧则 56 面）；
  需穿 3 座石坊（一天门坊 s1827、孔子登临处坊 s1844、天阶坊 s1861）+ 红门拱洞（s1898，2.95×2.60 m）等 7 个 portal。
- 现有数据缺口/许可见 §2/§6：OSM ODbL 1.0（有署名要求）、DEM open（Mapzen/Tilezen，含 SRTM）、Esri 影像非商用；
  **无** 1–2 m DEM/LiDAR、无横断面/路宽/栏杆走线实测、无台阶 rise/run 逐段数据、无 244.9 m 街面建筑清单。

## 1. 数据审计（仓库现状）

| 数据 | 位置 | 规格 / 覆盖 | 许可 | 对 1–2 m 走廊的适用性 |
|---|---|---|---|---|
| DEM | `data/terrain/heightmap.bin` + meta | 512×512 uint16；**46.29×46.09 m/格**；23.7×23.6 km；Terrarium z12（SRTM 30 m 面积均值） | open（Mapzen/Tilezen via AWS Open Data；SRTM/NASA）需署名 | ❌ 远场背景；垂向 RMSE 5–10 m；55 m 峰被削 11.7 m；60 m 段 DEM−中心线 meanAbs 11.08 / max 13.43 m |
| 中心线 | `data/v2/geo/hongmen-centerline.json` | 873 点，**median 12.8 m**（min 1.2 / max 17.9）；10,412.2 m；`elevation.method`=控制点线性(0.2 DEM 残差)+单调包络；官方 9,500 m（差 +9.6%）；官方台阶 7,863 | OSM ODbL 1.0（署名） + 项目原创 | ⚠️ 1–2 m 需插值；纵断面是「合成剖面」非实测；比官方长 9.6% |
| 站点 layout ×26 | `public/v2/layout/*.json` | 尺寸/相机/portal/feature/notes（部分 estimated ±2–3 m） | 项目 MIT + 引用志书 | ⚠️ 只有站点级，不是线性走廊 |
| LOD0 GLB ×23 | `public/v2/world/*.lod0.glb` | 2,185,440 tris，26 站（18 个非 alias 站 + shibapan 9 节点） | 项目 MIT | 可拆 kit 组件；非沿线系统化 |
| OSM 原始 | `data/v2/geo/source/osm-*.json` | 597 walkway + 506 road 元素（有 highway/width/bridge/tunnel 等 tag）；**无 building** | ODbL 1.0 | 有 way 级几何，无建筑/街面 |
| 卫星影像 | `media/terrain/satellite.jpg` | 1536²（~15 m/px），Esri World Imagery | 非商用，需署名，不可再授权 | ❌ 分辨率不足 |
| 官方台阶 | `centerline.sections[]` | 十八盘 stepsOfficial 1633（393+767+473），stairIndex 5089→6912 与官方不一致（1823 vs 1633） | 官方公开口径（2026-04-29） | 可做总量，**缺逐段 rise/run** |

**缺口**：无 LiDAR/DSM/1–2 m DEM；无走廊横断面（路宽、路缘、栏杆/挡墙位置）；无逐段台阶 rise/run；无逐段路宽；
无 244.9 m 街面建筑/开间清单；OSM 台阶编号与官方矛盾只能作锚点；centerline 长度与官方差 9.6%。

## 2. 可行性结论

- **A. 把 46 m DEM 插值成 1–2 m** — ❌ 无意义（不增加信息；会造出不存在的微地形）。
- **B. 中心线纵断面 + 设计断面 → 程序化走廊（推荐，spike 已验证）** — ✅ 可行：
  - 纵断面：s→(x,z,y) 按 cumulativeM 线性插值（如需平滑可用 Catmull-Rom，但会偏离官方控制点）；
  - 横断面：路宽 4–6 m（demo 4.6）、路缘、肩坡（DEM clamp ±2.5 m）、台阶由 `floor((y−y0)/rise)` 量化；
  - 1 m 采样即可；demo 甚至 0.25 m 采样（241 行）→ 2,651 verts / 4,800 tris（60 m）。
  - 全 10.4 km 估算（1 m×11 列）≈ 115k verts / 230k tris —— 体量可接受；无 DEM 依赖。
  - 精度声明：**设计级（procedural）**，非测绘；官方控制点海拔 ±（来源未给）；长度/台阶口径需注明。
- **C. 真 1–2 m 地形** — 需采购/采集（LiDAR/DSM/无人机摄影测量），许可与成本另议（本仓库无）。

## 3. Spike 结果（60 m 十八盘起点 corridor demo）

- 段：`s 8251.5 → 8311.5`（慢十八盘起点/十八盘起点铁石碑），60 m。
- 方法（`scripts/v3/build-corridor-demo.mjs`）：0.25 m 步长 241 行；11 列横断面 [±5.5,±4.5,±3.2,±2.3,±1.6,0]；
  路 4.6 m（路面微拱 +0.03）；±2.3–3.2 路缘；±3.2–5.5 肩坡 = DEM clamp 到 road±2.5；
  `y = y0 + floor((cy(s)−y0)/0.16)·0.16` 台阶量化（112 级），flat shading。
- 输出：`public/v3/corridor-demo/corridor-man18-start-60m.glb`（122 KB）；stats：`…/corridor-man18-start-60m.json`：
  rows 241、verts 2,651、tris 4,800、y 1174.28→1192.21（+17.93 m、均坡 29.9%）、112 台阶、
  DEM−centerline **mean|Δ| 11.08 m / max 13.43 m**。
- 查看页：`public/v3/corridor-demo/index.html`（本地 three.module.js，无 CDN；**不接 runtime**），
  Playwright 截图 `docs/v2/screenshots/m11-corridor-demo-60m.png`。
- 局限：台阶为 0.25 m 采样下的量化锯齿（未做独立踏面/立面几何）；肩坡对 DEM 简单 clamp；无栏杆/纹理/UV；未接入任何页面。

## 4. Kit 盘点（23 个自营 LOD0 GLB，node 名分类）

| kit | nodes | tris | 关键节点 |
|---|---|---|---|
| stairs 台阶 | 18 | 55,664 | shibapan Stairs_Mid18 18,408 / Man18 11,898 / Tight18 9,084；hongmengong 3,816；zhongtianmen 4,126；hutian 1,764；yunbuqiao 1,452；huimaling 1,700 |
| balustrade 栏杆 | 6 | 49,760 | shibapan 2 (Handrail 15,368 + Stone 29,080)；zhongtianmen 1；duisongshan 1；jingshiyu 1；wanxianlou 1 |
| wall 墙/城台 | 9 | 17,526 | hongmengong 3；daimiao 1；guandimiao 1；doumugong 1；hutian 1；bixiaci 1；yuhuangding 1 |
| bridge 桥 | 2 | 2,144 | yunbuqiao `Yunbu_Bridge_StoneArch` 1,896；jingshiyu `Shuyu_Bridge` 248 |
| arch/gate 拱门/石坊 | 31 | 131,871 | hongmengong 12 nodes 22,800；shibapan 2 nodes 27,441；zhongtianmen 1；huimaling 1；各站门楼/牌坊 |
| building 建筑 | 95 | 753,746 | daimiao / bixiaci / tianjie 等殿宇 |
| vegetation 植被 | 55 | 799,121 | duisongshan 2 nodes 70,080；zhongtianmen 3 nodes 58,628；huimaling 3 nodes 34,960；其余站（shibapan 无植被 node） |
| rock 岩/石 | 26 | 88,742 | huimaling Rocks_Outcrops 7,644；chaoyangdong 313；… |
| ground/paving 铺地 | 18 | 21,220 | hongmengong 780；shibapan Landings 1,720 等 |
| other | 127 | 265,646 | |
| **合计** | | **2,185,440** | 与 manifest counts.lod0Triangles 一致 |

目标走廊 kit 对应：石路 4–6 m（现 trail 3.0 m 路面 + 2.2 m 肩，总 5.4 m，21,648 tris / 2,707 行）；台阶 **1,633 级（十八盘）/ 7,863 全线**；
栏杆、挡墙、桥、树石即上表。**缺口**：无「式样库」——上述都是 26 站各自定制，不是可复用的 kit 组件；需要抽样式/模块化。

## 5. 关帝庙 → 红门宫 244.9 m 街段（bay / collision）

- 中心线：`guandimiao s=1652.6 (229 m) → hongmengong s=1897.5 (243 m)`：**244.9 m**，22 个中心线点、+14 m（均坡 5.7%）。
- 已建模型覆盖（LOD0 顶点投影到中心线）：guandimiao **1632–1682（~50 m）**、hongmengong **1801–1946（~145 m）**
  → **未覆盖 1682→1801 = 119 m（占 49%）**（只有 7 个中心线点：1698…1801，高程 231→236）。
- **街面开间数**（119 m 空档，按开间 module）：4.2 m → **28 开间**；4.6 m → 26；5.0 m → 24。双侧（左右各一排）→ 56 面。
  整段 244.9 m 若全部按 4.2 m 排 → 58 开间（含已有部分做替换时）。
- **Collision / 必须避让**（`hongmengong.layout.portals` 世界坐标 → 中心线 s）：
  `一天门坊 s=1827`、`孔子登临处坊 s=1844`、`天阶坊 s=1861`（石坊开口 2.5–3.1 m 宽 × 2.8–3.1 m 高）、
  `红门拱洞 s=1898`（2.95×2.60 m，深 11 m）、东西院门/元君殿门等 7 portal（s≈1878–1898）。
  另有 yitianmen anchor s=1881.2。
  设计约束：中央通行净宽 ≥3.0 m（现 trail 3.0 m）；开间前檐退线 ≥2.5–3.0 m；石坊柱/门洞开口需与走廊中心对齐；
  台阶/门槛高差需与 profile 一致。
- 结论：街段目前**中段 119 m 完全空**（无模型）→ 需 ~28 开间 street-bay kit 才能把 关帝庙→一天门→红门宫 连起来；
  3 座石坊 + 7 portal 是硬 collision 约束。

## 6. 建议下一步（B1 候选）

1. **数据**：向用户申请/采购 1–2 m 级 DEM 或 LiDAR；否则明确「procedural corridor」为设计级补充而非测绘。
2. **走廊生成器**：`scripts/v3/corridor-gen.mjs`：中心线 1 m 重采样（线性，保留官方控制点）+ 断面参数（路宽/台阶/路缘/肩坡）；
   可分段配置（十八盘 1633 阶；平缓段斜坡）；与 M10 terrain hints 的 cut/fill 叠加（不能直接套 46 m DEM）。
3. **Kit 化**：把 18 类 stairs、6 栏杆等抽出 4–6 个可复用模块（台阶段/栏杆段/挡墙段/桥）；统一 UV/占地图。
4. **街段**：119 m 空档 → 28 开间（4.2 m module）方案；3 石坊 + 7 portal collision。
5. 验证：静态 GLB + 本地 viewer（不接 runtime）→ 过了再谈接入；M10 资产保持不动。

## 7. 复现 / 文件

- `node scripts/v3/build-corridor-demo.mjs` → 写 `public/v3/corridor-demo/corridor-man18-start-60m.glb` + json。
- 查看：dev server 起在 4174 时打开 `/v3/corridor-demo/index.html`（three.module.js 本地拷贝）；Playwright 截图见
  `docs/v2/screenshots/m11-corridor-demo-60m.png`。
- 本任务改动：`scripts/v3/build-corridor-demo.mjs`、`public/v3/corridor-demo/*`、`docs/v2/M11_CORRIDOR_PLAN.md`、
  `docs/v2/screenshots/m11-corridor-demo-60m.png`、`docs/v2/m11-corridor-demo-stats.json`。**M10 未改**。
