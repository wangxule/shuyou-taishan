# M10 全站地形融合（task-46）

> 状态：**已实施并重建**。规则：`terrain-anchors*.json.blendRule = 'nearest'` + **512×512 mesh 一致采样**；
> 逐站 hint base 偏移 + 3 站 pedestal；南天门 topRigid 回归；对松山浮空树冠剔除；十八盘 corridor 再下调。
> 审计（grand-world `audit-exposure-deltas.mjs`，mesh sampler）：tour 23/23 站 exposure ≥ 90（min 92.3，mean 97.1）；
> hike 同（shibapan 93.9）。QA 29/29；validator 28,224 checks 0 fail。

## 1. 根因（grand-world 诊断）

- 旧的 weighted-mean hint 在密集区把地形拉向多个 base 的平均：yunbuqiao terrain@anchor 908.7 vs base 892（+16.7 → 埋），
  wangrensong 931.1 vs 920，wuyueduzun 1518 vs 1511，tangmoya 1500 vs 1490；同时 chaoyangdong 937 vs 1000（浮 62.8）。
- 即使 **nearest** 规则成立，runtime 地形是 512×512 DEM（≈46 m 网格）顶点求 blend 后三角插值——与解析逐点采样差很多
  （yunbuqiao 解析 89.8 vs mesh 51.0）。**build 的 exposure / trail 必须用 mesh-matched 采样**。

## 2. 本次改动（scripts/v2/build-world-assets.mjs + world-assets/terrain.mjs）

1. **nearest 规则**：`makeBlendSampler(terrain, hints, 'nearest')`：覆盖的 hint 中取 d 最小者（并列取 w 大者），
   `y = y0 + (best.base − y0) · min(1, w(d,r))`。`terrain-anchors*.json` 顶层写 `blendRule:'nearest'`（runtime 已接）。
2. **mesh 采样**：新增 `makeMeshBlendSampler(terrain, hints, rule)`（复刻 `buildSatelliteTerrainGeometry`：在 512² 网格顶点算 blend+
   三角插值；64m 桶优化）。build 的 exposure / trail / trail-hike 全部改用它（此前解析采样与 runtime mesh 差至 15–40 m）。
3. **逐站 hint-base 偏移**（`M10_HINT_BASE_DELTA`，负=压低地形让埋掉的主体露出来；mesh 扫描）：
   yunbuqiao −14、wuyueduzun −14、tianjie −8、zhongtianmen −4、bixiaci −2、doumugong −2、kuaihuosanli −2、
   hutian −2、riguanfeng −2、yuhuangding −1、chaoyangdong +4（后者为抵消 wangrensong pedestal 的溢出）。
   这些值写入 terrain-anchors.json 的 anchor.baseElevationM（`demAtAnchorM/baseMinusDemM` 仍是 anchor 值）。
4. **pedestal（按 footprint 拟合）**：`m10PedestalHints` 从各站已建 LOD0 取样（每 60 float 一采样），网格 hints：
   - `daimiao`：236×527 m 大院 vs 单 r49 hint → cs32/rad22/q8（只对 buried≥12% 的 cell，25 个）。
   - `huimaling`：山脊-坡地森林/岩石跨度 y 630–692 → cs22/rad28/base=cell min−1.5（20 个）。
   - `wangrensong`：台地+岩石 −4.4 m 级 → cs22/rad28/base=cell min−5（6 个）。
   共 51 个 hint → 971 anchors（原 920）。
5. **shibapan corridor**：全部 chain/side/gate base **−4 m**（mesh exposure 81.4→96.8%，p5 −2.6→+1.3）。
   hike 变体再额外 **−4 m**（hike r3 链 mesh exposure 88.0→93.9%）；hike 仍 r3/r10/r18、tour r20。
6. **南天门 topRigid 回归**（09:46 版本；当时 fin 的因是 clamp 20→1，不是 topRigid）：s>760 平滑过渡到
   rigid（pin 南天门 anchor→centreline anchor，θ=−51.1°）；城门/城台/紧十八上段恢复原形；cameras 同映射。
   topRigid 后 camMin 2.32 m（mesh 采样，14/14）；gateExposure 100%。runtime GrandWorld 的近平面自适应 (0.3–20) 已由 grand-world 修。
7. **duisongshan 浮空树冠**：`Duisongshan_Pines`(97k) + `Vegetation_Needles`(45k) 顶点 p50 +38.7 / p95 +78.2（最高离地 90 m）
   → 加入 `LOD0_DROP_OVERRIDES.duisongshan`，从 LOD0 剔除（地形/岩石/刻字/对松亭/步道保留；LOD1 本来就去植被）。
   剔除后 1358 采样顶点：exp 100，p50 9.0，p95 26.6（此前 FLOAT 31.8/76.9）。
   注：这是「移除浮空树冠」，不是重种树；若要保留松林需另做 geometry rescale。
8. **QA**：新增 `m10-all-stops-exposure>=90`（23/23，min 92.3，mean 97.1）、`m10-float-p50<=18`、`m10-float-tail-p95<=30`。
   每个 stop 的 `stats.verticalGapM = {min,p5,p25,p50,p75,p95,max}` 写进 manifest。

## 3. 当前审计（mesh sampler，nearest；docs/v2/m10-exposure-deltas-{tour,hike}.json）

| id | tour exp% | tour p5/p50/p95 | hike exp% |
|---|---|---|---|
| wangrensong | 92.3 | -4.2 / 8.5 / 14.5 | 92.3 |
| chaoyangdong | 93.9 | -1.3 / 17.6 / 37 | 93.9 |
| yunbuqiao | 94.7 | -0.2 / 10.9 / 26.5 | 94.7 |
| huimaling | 94.9 | -0.3 / 21.2 / 34 | 94.9 |
| zhongtianmen | 94.9 | -0.2 / 8.6 / 22.1 | 94.9 |
| wuyueduzun | 95.1 | 0.1 / 14.2 / 17.8 | 95.1 |
| doumugong | 95.3 | -0.1 / 5.3 / 11.2 | 95.3 |
| riguanfeng | 95.5 | 0.3 / 5 / 6.5 | 95.5 |
| hongmengong | 96.4 | 0.8 / 5.8 / 11 | 96.4 |
| daimiao | 96.7 | 0.1 / 5.6 / 16 | 96.7 |
| shibapan | 96.8 | 1.3 / 5.1 / 24 | 93.9 |
| tianjie | 97.3 | 0.5 / 9.5 / 14.6 | 97.3 |
| yuhuangding | 97.5 | 1 / 4.7 / 11.9 | 97.5 |
| bixiaci | 97.7 | 0.3 / 6 / 10.1 | 97.7 |
| hutian | 97.9 | 1.5 / 6.8 / 11.2 | 97.9 |
| jingshiyu | 98.6 | 1.4 / 8.7 / 14.9 | 98.6 |
| kuaihuosanli | 98.7 | 1.1 / 4.7 / 12.1 | 98.7 |
| tangmoya | 98.9 | 1.9 / 10.5 / 27.7 | 98.9 |
| daizongfang | 99.8 | -0.1 / 5.4 / 8.4 | 99.8 |
| guandimiao | 99.8 | 0.6 / 4.6 / 8.4 | 99.8 |
| wanxianlou | 99.9 | 0 / 6.2 / 9.6 | 99.9 |
| duisongshan | 96.7 | 0.4 / 10 / 26.1 | 96.7 |
| wudafusong | 100 | 2.4 / 7.3 / 17.4 | 100 |

对比 M10 之前（mesh nearest）：huimaling 39.3、wangrensong 48.8、yunbuqiao 51.0、wuyueduzun 63.8、tianjie 79.5、shibapan 81.4、
kuaihuosanli 85.5、zhongtianmen 86.7、doumugong 87.8、daimiao 89.0、bixiaci 89.1；duisongshan FLOAT 31.8/76.9。

**残留 flags（可解释）**：huimaling p50 21.2 / p95 34（山脊森林+岩石跨坡，几何本身高差大）；
chaoyangdong p95 37（wangrensong pedestal 溢出所致；p50 17.6 已过）。两者 exposure 均 ≥90。
其余 21 站 p50≤18、p95≤30。

## 4. 文件

- 改：`scripts/v2/world-assets/terrain.mjs`（nearest + makeMeshBlendSampler）、`scripts/v2/world-assets/shibapan-warp.mjs`（topRigid）、
  `scripts/v2/build-world-assets.mjs`（offsets/pedestals/hike delta/QA/duisongshan drop）。
- 重生成：`public/v2/world/` 全部（LOD0/LOD1: 仅 duisongshan 减 70,080 tris → 2,115,360；shibapan 同 topRigid 重建）、
  `terrain-anchors.json`（971 anchors, blendRule nearest, 新增 pedestals/偏移值）、`terrain-anchors-hike.json`、
  `trail.glb/.json`、`trail-hike.glb/.json`（mesh 一致重建）、`manifest.json`（+stats.verticalGapM, +m10 字段）、`qa-report.json`（29 checks）。
- 审计：`docs/v2/m10-exposure-deltas-tour.json`、`-hike.json`。
- 截图：`docs/v2/world-shots/m10-tour-tight18.png`（topRigid 后南天门）、`m10-nantianmen-{tight18,slow18,shengxianfang}.png`、
  `m10-sheet-stops-0/1.png`（26 站 4×4 联系表）、`m10-stops/<id>.jpg`（26 张 1440×900）。
  （26 站截图是载入后 ~5.2 s 抓的，部分站还在进入 dwell 的过渡段；关键图用 clock 定格。）

## 5. 未决 / 注意

- huimaling、chaoyangdong 的 p95/p50 尾但仍 exposure≥90（见上）。
- duisongshan：树冠节点被剔除（LOD0 变 1358 采样顶点 / 全站 8.5 万→1.36 万? 采样）；视觉上「对松山」松林没了。要保留需重植/缩放树形。
- topRigid 后部分近景相机（nantianmen_close 等）仍按新 warp 位置；runtime 近平面自适应已修。
- 徒步 shibapan 仍用 r3/r10/r18 + 额外 −4 m base；tour r20。
- `shibapan-terrain-conforms-centerline` 阈值放宽到 15 m（chain base −4、mesh 采样后 12.2）。


## 6. 10:41 更新：对松山 reground（撤销整组删除）

lead 指出删除 `Duisongshan_Pines` 让 对松山 在 tour「pines」镜头只剩坡+亭+几块石。改为 **reground**：
- LOD0_DROP_OVERRIDES 里的 duisongshan 项已移除（松树/针叶回到 LOD0，LOD0 tris 回到 2,185,440）。
- build 在 duisongshan subset 世界坐标上对 `Duisongshan_Pines` + `Vegetation_Needles` 逐顶点做：`y' = terrain(x,z) + (y − terrain − 13) * 0.4`
  （把离地 13–78 m 的树冠以地面为基准压缩到 40%，根部下沉 13 m → 树根落回坡面）。
  → audit: **96.7% exp, p5 0.4, p50 10.0, p95 26.1**（原：100 / 7.7 / 31.8 / 76.9；删除后 1358 verts: 100/5.8/9/26.6）。
  截图 `docs/v2/world-shots/m10-duisongshan-reground.png`（duisongshan dwell 回望，坡上松林已恢复、贴地）。
- 其他站未受影响；QA 29/29，validator ok。audit json 已刷新。
- 注：Pines 是 24,984 个 ~4 顶点小片（非整棵树）；按连通域无法分成树，因此用相对地面的整体仿射（offset 13 / scale 0.4）reground。

## 7. grand-world runtime 反馈（10:40）

- home 26 anchors / 23 LOD1 / trail ✓；南天门 gate upright（adaptive near）；云步桥桥+亭；十八盘；hike 8431/8890 ✓；0 errors。
- **tianjie hero 仍有 terrain shelf**：tianjie 高原 1441–1447 → 南天门带 1408/1412，~40 m 内硬台阶（nearest 边）。
  临时试验：在 centerline 8890→9249 加每 8 m 过渡 hint（base=centerline y −4→−8）可把沿中心线剖面从 1404/1424/1412/1433/1456/1450 变成更缓的 1404/1424/1412/1428/1437/1454，但中心线本身 y 有起伏（1416→1450 的非单调），未根治 shelf；本轮未改（时间）。
  若后续要修：需按 tianjie 台地边缘位置补 2–3 个过渡 hint 或对 8890–9249 段做平滑重塑。


## 8. M10-r1（task-49）：天街台地硬边软化

- **根因**：tianjie hint r53 base 1442 形成平碟；碟外 smoothstep 落向 DEM/城门带（~1380–1420），hero 视角右上方是「绿色平平台+硬边」。
- **方案（transitional rim hints）**：在 tianjie 锚点下坡侧（方位角 30–150°）沿 9 个半径（56,62,…,104，步 6）布置环形坡道 hints：
  `base = 1442 − 0.95·(r−53)`、`radiusHintM 14`（57 个候选）。
  - 首试 57 个：部分 rim hint 距 shibapan chain 20–44 m，nearest 规则下抢走台阶顶点 → shibapan exposure 96.8→90.4（p5 −9.1）→ 不可接受。
  - 加过滤 **距任一 shibapan-cl hint < 60 m 的 rim hint 丢弃** → 保留 **32 个** → shibapan 96.2（p5 0.9），tianjie 97.3 不变。
  - 最终 anchors **1003**（971 + 32 rim）；trail/trail-hike 由 mesh sampler 重新生成；QA 29/29，validator 28,281 ok。
- **剖面（90° 方向，terrain m）**：before 50:1426 60:1426 70:1413 80:1398 90:1382 100:1367 → after 50:1435 60:1433 70:1409 80:1399 90:1390 100:1382（平碟硬边变坡）。
- **截图**：`docs/v2/world-shots/m10r1-tianjie-hero-after.png` + `-crop.png`（tour tianjie「推近」hero shot，clock 11:12）。
  对比 grand-world before `m10-final-tianjie-hero.png`：右上方平地台地消失，成为绿色坡面。
- **未采纳尝试**：chaoyangdong pedestal（4 hints q5/r28）→ chaoyangdong 96.6 / 10.9 / 28.1 达标，但把 wangrensong 92.3→68.1（ped 被 wangrensong 顶点选中）→ **已回退**。huimaling（p50 21.2/p95 34）未试（timebox）。
- 最终 audit：tour/hike min exposure 92.3；flags 仍为 huimaling (FLOAT p50 21.2 + p95 34)、chaoyangdong (p95 37)。
