# M8-0 世界放置审计 · `data/v2/world-placement.json`

> 生成 2026-12-19 · placement-auditor (task-39) · schema 1.0 · 26 站 / 255 项校验通过 / 0 失败。
> 本文件是 26 站模型「放哪里、抬高到哪、朝向多少、自带地形怎么处理、哪些节点留/删」的唯一人工审核清单。
> 运行时与构建只读 `data/v2/world-placement.json`；本文件记录推导与证据。

## 1. 交付物与复跑

| 文件 | 作用 |
|---|---|
| `data/v2/world-placement.json` | canonical 26 站放置清单（`stops` 为 **id → 记录的对象**，不是数组） |
| `scripts/v2/build-world-placement.mjs` | 读取 seed / 26 layouts / centerline / terrain 角点 / heightmap / 26 个 GLB 的 JSON chunk，推导并写出清单；`--check` 重新推导并对比磁盘 + 全量校验是否过期 |
| `docs/v2/M8_PLACEMENT.md` | 本审计报告 |

复跑：`node scripts/v2/build-world-placement.mjs` → 写盘 + 校验；`node scripts/v2/build-world-placement.mjs --check` → 仅比对（`stale=no` 才通过）。

数据源：`data/v2/landmarks.seed.json`、`public/v2/layout/*.json` 的 `originNote`/`elevationM`/`anchors`/`bbox`/`dimensionsM`/`coreBBox`、`data/v2/geo/hongmen-centerline.json`、`data/v2/geo/terrain-corners.json` + `data/terrain/heightmap.bin`（DEM 采样与 `src/v2/grand/terrain.ts` 的 `sampleGrandTerrainHeight` 完全相同口径；复算 shibapan 旧 anchor y = 1224.57，与 M8 计划里的 ~1224.6 一致）、`public/v2/models/**/*.glb` 的 JSON chunk 节点名。

## 2. 坐标变换约定（消费方必读）

世界系与 `world.json` 一致：`x=东`、`y=海拔(米)`、`z=南`（北=−z），y 向上。

```
xw = anchor.x + xl*cos(yaw) + zl*sin(yaw)
zw = anchor.z − xl*sin(yaw) + zl*cos(yaw)
yw = anchor.baseElevationM + yl
=> THREE.Object3D.position.set(anchor.x, anchor.baseElevationM, anchor.z); rotation.y = yawDeg * Math.PI/180
```

- `anchor.x/z` = 模型局部原点 (0,0) 的世界 XZ。
- `anchor.baseElevationM` = 模型局部 `y=0` 的绝对海拔（不是 DEM，也不是种子站心的 elevationM）。
- `anchor.yawDeg` = 局部→世界的绕 +Y 旋转；正 yaw 把局部 −Z（北）转向西（例如 +7.2° 即主轴指向 N7.2°W）。其旋转矩阵与 three.js `rotation.y` 完全一致。
- 26 条 `anchor` 全部是数字；`terrainPolicy` ∈ `global|clip-corridor|no-terrain`。

## 3. 26 站放置总表（old → new）

`old anchor y` = 现 `src/v2/grand/anchors.ts` 的 `buildGrandAnchors` 做法：在 **seed local xz** 处采 DEM 三角网高度（`anchor.y`）。
`new base` = 模型 `y=0` 的绝对海拔 `anchor.baseElevationM`。`Δ = new − old`。
x/z、base、yaw 都是 `world-placement.json` 的 `stops[id].anchor` 原值。

| # | id | anchor.x | anchor.z | baseElevationM | yawDeg | old anchor y (DEM@seed xz) | Δ (new−old) | terrainPolicy | ownerZones |
|---:|---|---:|---:|---:|---:|---:|---:|---|---|
| 1 | daimiao | 0 | 0 | 154 | 7.2 | 157.44 | -3.44 | global | daimiao |
| 2 | daizongfang | -0.79 | -619.26 | 164 | 0 | 170.84 | -6.84 | global | daizongfang |
| 3 | guandimiao | -211.82 | -1571 | 229 | 0 | 227.01 | +1.99 | global | guandimiao |
| 4 | yitianmen | -246.96 | -1783.59 | 240 | 0 | 255.35 | -15.35 | global | hongmengong |
| 5 | hongmengong | -259.45 | -1780.47 | 243 | 0 | 257.15 | -14.15 | global | hongmengong |
| 6 | wanxianlou | -399.77 | -2143.89 | 295 | 0 | 289.8 | +5.2 | global | wanxianlou |
| 7 | doumugong | -735.25 | -2923.02 | 380 | 0 | 385.98 | -5.98 | global | doumugong |
| 8 | jingshiyu | -623.44 | -3363.72 | 452 | 0 | 459.09 | -7.09 | clip-corridor | jingshiyu |
| 9 | hutian | -1401 | -4395.02 | 665 | 0 | 657.58 | +7.42 | clip-corridor | hutian |
| 10 | huimaling | -1515.97 | -4511.92 | 669 | 0 | 716.68 | -47.68 | clip-corridor | huimaling |
| 11 | zhongtianmen | -1441.45 | -4891.01 | 843 | 0 | 839.08 | +3.92 | clip-corridor | zhongtianmen |
| 12 | kuaihuosanli | -1525.54 | -5279.13 | 840 | 0 | 828.44 | +11.56 | clip-corridor | kuaihuosanli |
| 13 | yunbuqiao | -1609.62 | -5667.26 | 892 | 0 | 924.23 | -32.23 | clip-corridor | yunbuqiao |
| 14 | wudafusong | -1624.58 | -5710.39 | 914 | 0 | 936.34 | -22.34 | clip-corridor | wudafusong |
| 15 | wangrensong | -1690.01 | -5736.16 | 920 | 0 | 975.01 | -55.01 | clip-corridor | wangrensong |
| 16 | chaoyangdong | -1757.41 | -5741.63 | 1000 | 0 | 991.1 | +8.9 | clip-corridor | chaoyangdong |
| 17 | duisongshan | -1887.12 | -6135.26 | 1110.3 | 0 | 1116.21 | -5.91 | clip-corridor | duisongshan |
| 18 | shibapan | -2189.646 | -6472.635 | 1146 | 27.909 | 1224.57 | -78.57 | clip-corridor | shibapan |
| 19 | shengxianfang | -2259.5 | -6649.76 | 1341 | 0 | 1390.79 | -49.79 | clip-corridor | shibapan |
| 20 | nantianmen | -2359.4 | -6741.72 | 1416 | 0 | 1426.78 | -10.78 | clip-corridor | shibapan |
| 21 | tianjie | -2168.13 | -6734.48 | 1450 | 0 | 1444.88 | +5.12 | clip-corridor | tianjie |
| 22 | bixiaci | -1937.64 | -6754.47 | 1477 | 0 | 1474.03 | +2.97 | global | bixiaci |
| 23 | tangmoya | -1900.32 | -6809.97 | 1490 | 0 | 1492.1 | -2.1 | global | tangmoya |
| 24 | wuyueduzun | -1897.8 | -6884.29 | 1511 | 0 | 1507.87 | +3.13 | clip-corridor | wuyueduzun |
| 25 | yuhuangding | -1935.38 | -6914.75 | 1532.7 | 0 | 1517.34 | +15.36 | clip-corridor | yuhuangding |
| 26 | riguanfeng | -1697.49 | -6827.6 | 1534 | 0 | 1516.91 | +17.09 | clip-corridor | riguanfeng |

**旧 anchor y 错在哪**：`anchors.ts` 把 `anchor.y` 设为「seed x/z 处的 DEM 三角面高度」，没有用模型 `y=0` 的基准海拔。26/26 都有差（mean |Δ| 16.92 m，20 站 |Δ|>5 m，最大 78.57 m）。最典型：

- **十八盘**：旧 anchor y = 1224.57（seed 1228 的 DEM）→ 新 base **1146**（`layout.elevationM.base`，开山第一级台阶脚下）→ **−78.57 m**。模型 y 延伸到 270=南天门 1416，若按旧 anchor 会整体高 78.6 m，顶端到 ~1494 m。
- 望人松 −55.01、升仙坊 −49.79、回马岭 −47.68、云步桥 −32.23、五大夫松 −22.34、日观峰 +17.09、玉皇顶 +15.36、一天门 −15.35、红门宫 −14.15。完整 26 行在 JSON `report.baseMismatches`（按 |Δ| 降序）。

**重要**：`baseElevationM` 与「新 anchor xz 处的 DEM」也不同（例如 shibapan 新 anchor 处 DEM 1274.67，base 1146 → −128.67 m）。`global` 站要在 footprint 内把全局 DEM 压/填到 base（见 §7）；`clip-corridor` 站用站点自带的裁剪地形。每条 `stops[id].registration` 同时给出 `legacyAnchor{yDem}`、`newAnchorDemM`、`baseMinusLegacyAnchorDemM`、`baseMinusNewAnchorDemM`。

## 4. `baseElevationM` 的来源（95% 是显式声明，1 个推导）

1. **layout 显式声明（13 站，high）** — `layout.elevationM`（number）或 `layout.elevationM.base`：chaoyangdong 1000、huimaling 669、kuaihuosanli 840、nantianmen 1416、riguanfeng 1534、shengxianfang 1341、wangrensong 920、wudafusong 914、wuyueduzun 1511、yunbuqiao 892、yuhuangding 1532.7、zhongtianmen 843、shibapan 1146。
2. **以 seed 站控高程采用到 originNote 指定的 y=0 点（12 站，medium；jingshiyu 为 low）** — 这些 layout 没有 `elevationM`，但 originNote 明确 y=0 就是该站的控制点/场地地坪：daimiao 154（同时是 `world.json origin.elevationM=154`）、daizongfang 164、guandimiao 229、yitianmen 240、hongmengong 243、wanxianlou 295、doumugong 380、jingshiyu 452、hutian 665、tianjie 1450、bixiaci 1477、tangmoya 1490。**不是**拿 seed 当「站心 DEM」：旧做法是 DEM，这里是 seed 官方/方志控制点 + originNote 的 y=0 语义。jingshiyu 的 y=0 是「南坡脚基准面」不是实测点（y(slab) 0.82→5.0），452 取站控值，标 low（±2–4 m）。
3. **duisongshan（1 站，derived）** — originNote: 原点是 **谷底盘道南段起点 z=+45，y=0**（不是站点中心；seed 1120 是 stop 中心控制点）。用模型自带路径剖面 `y=clip((45−z)*0.20,0,18)` 对中心线在 anchor xz 处的海拔剖面做最小二乘平移：mean = **1110.28 m** → 取 **1110.3**（±~2 m，标 uncertain）。若直接用 seed 1120，模型北端会到 1138 而中心线只有 ~1126（+12 m 浮空），故不采用；若团队坚持「seed 控制点=原点高度」口径，备选 1120。

## 5. `yawDeg` 审计

- **daimiao = +7.2°（high）**：`originNote` / `research/v2/daimiao-model.md` 量测「主轴线相对真北偏西约 7.2°」，模型为对齐合同轴已把中轴对齐 local −Z。按上式 `rotation.y=+7.2°` 使 local −Z → N7.2°W，正好还原。这是唯一 originNote 明说场地旋转的站。
- **shibapan = +27.909°（medium，校准）**：见 §6。
- **其余 24 站 = 0**：layout.originNote 均声明「+X 东、+Y 上、+Z 南（北=−Z）」且无场地旋转记录；`zhongtianmen` 的「石坊面向东南偏东 25°」是**模型内几何**（build 里 `Fr(0,0,25°)`，其余建筑仍正南向），**不是整站 yaw**，不要把它写入 yawDeg。
- **hongmengong：flagged candidate = +20.9°，未采用（yaw=0，yawConf low）**。`research/v2/hongmengong-model.md` 的 image-02 是「以盘道走向 N20.9°W 旋正」的航拍，模型盘道沿 ±Z；若该站是 path-aligned 而非真北对齐，应取 yaw 20.9。originNote 只声明 +X 东/+Z 南、未提旋转 → 按规则写 0，候选值放在 `registration.yawCandidateDeg` 和 `uncertain[]`，请主审确认。
- 除 daimiao/shibapan 外，没有任何站做过测绘级方位核对（坐标系声明来自建模合同）；这是已知剩余风险。`registration.centerlineStop` 另给出该站中心线里程/坐标/高程供参考（中心线局部 heading 受折返影响，没有当作 yaw 依据）。

## 6. 十八盘校准（`stops.shibapan.registration.calibration`）

`layout.anchors` 4 个锚点（局部 xz）↔ `centerline.anchors` 4 个世界锚点（开山=shibapan-start、龙门坊、升仙坊、南天门），做**2D 刚体最小二乘（仅旋转+平移，不缩放，保持 1:1）**：

| anchor | local xz | centerline anchor xz | predicted world xz | error m |
|---|---|---|---|---:|
| kaishan | [0.77, 388.55] | [-2067.63, -6237.04] | [-2007.1, -6129.6] | 123.3 |
| longmen | [8.16, 51.98] | [-2166.53, -6425.74] | [-2158.1, -6430.5] | 9.7 |
| shengxianfang | [-22.4, -240.82] | [-2264.64, -6646.97] | [-2322.2, -6675] | 64 |
| nantianmen | [0.77, -388.55] | [-2359.4, -6741.72] | [-2370.8, -6816.4] | 75.5 |

- 拟合：yaw = **+27.909°**，anchor = (**-2189.646**, **-6472.635**)（原 seed anchor 为 −2135.44, −6392.44 → 移动 ~96.8 m）。RMS **79.19 m**，max **123.29 m**。
- **为什么残差这么大**：模型 `layout.route.walkPath` 平面长 **799.1 m**（设计 799.85 m），而中心线 `十八盘` 段（shibapan-start 8251.5 → nantianmen 8890.1）只有 **638.6 m**（OSM 2D 路径 635.4 m）→ 差 ~25%，**不存在**一个刚体变换能同时对齐 4 个锚点。
- **高程也冲突**：中心线在开山(dist 8251.5) 为 **1174.3 m**，模型 base 1146 → 28.3 m 的缝；升仙坊 1342.5 vs 1341（+1.5）；南天门 1416=1416。中心线 y 是用 seed 控制点插值的，模型是 1146→1416 的 270 m 设计剖面。
- **备选拟合**（都在 `calibration.alternatives`）：
  - `icpPathFit`：yaw 26.2°，anchor (−2199.5, −6501.3)，模型 walkPath→中心线 mean 23.4 m / 反向 13.4 m；4 锚点误差 93/33/85/112 m。
  - `topPairFit`：yaw 53.92°，anchor (−2051.3, −6517.7)，只对齐升仙坊+南天门（9/11 m），但开山 335 m、龙门 176 m 偏差 —— 慢十八段全飘。
  - `chordCenter`：yaw 30.03°，anchor (−2213.52, −6489.38)，锚点误差 97/27/96/100 m。
  - `seedUnrotated`（现网）：yaw 0，anchor (−2135.44,−6392.44)，锚点误差 243/94/108/229 m（=根因证据）。
- **决定**：`anchor.x/z/yawDeg` 采用锚点 Procrustes 拟合（按 M8 计划「用 anchors 拟合平移与 yaw」）；**world-builder 必须在走廊内用 `layout.route.walkPath` 当台阶中心线**，中心线 873 点路线不能指望穿过所有锚点。`clip-corridor` 的走廊按 `layout.stairBBox`（x −27.3..28.5, z −388.9..389.7, y 0..271.2）+ `coreBBox` 裁剪，并与全局 DEM 做边界缝合；若缝合失败则退回 global + 保留楼梯/建筑/题刻。
- `uncertain` 已写进 `stops.shibapan.uncertain[]`（5 条）。

## 7. `terrainPolicy` 与 keep/drop/clip

**语义**（同时写在 JSON `conventions.terrainPolicy`）：

- `global`（9 站）：删掉站点自带的大地形壳，靠全局 DEM；站点铺地/台基（Ground_*/Site_*）保留；在 footprint 内把 DEM 平滑 clamp 到 `baseElevationM`。
- `clip-corridor`（17 站）：`geometry.clip` 中的地形节点**必须按站点走廊裁剪、与全局 DEM 边界缝合**后才能显示；边界高差/悬空不过 → 丢弃 clip 节点，退回 `global`。
- `no-terrain`（0 站，本版未用）：站点没有任何地形几何。

**`geometry`**：`keep` / `drop` / `clip` 都是 **GLB 节点精确名**（不是 glob），三者两两不交且并集 = GLB 全部节点（校验逐站检查）。`drop` 优先；`clip` 未实现裁剪时按 drop 处理 → global。26 站共 493 个节点全部归类（keep 455 / drop 21 / clip 17）。

统一 drop 规则：`^Cube$`（3 个模型 duisongshan/shengxianfang/nantianmen 的默认立方体占位）、`*Backdrop*`、`*CloudSea*` / `*Mist*` / `RGF_Sun`（天街氛围面片）、`*Terrain_Skirt*` / `Terrain_Block_Skirt`（外圈裙边）、`Terrain_*`/`HL_Terrain`/`KH_Terrain`/`ZT_Terrain`/`Duisongshan_Terrain`（16 站 → clip；doumugong `Terrain_Doumugong`、yitianmen `Site_Yitianmen_Terrain` → drop）、`Ground_天街`（天街的街面+崖壁混合体 → clip）。

需 clip / 额外 drop 的站（其余 9 站 global：daimiao、daizongfang、guandimiao、yitianmen、hongmengong、wanxianlou、doumugong、bixiaci、tangmoya；其中 hongmengong 显式 drop `Site_Hillside`、doumugong 显式 drop `Terrain_Doumugong`、yitianmen 显式 drop `Site_Yitianmen_Terrain`）：

| id | geometry.clip（裁剪走廊/地形） | geometry.drop（删） |
|---|---|---|
| yitianmen | — | Site_Yitianmen_Terrain |
| hongmengong | — | Site_Hillside |
| doumugong | — | Terrain_Doumugong |
| jingshiyu | Terrain_Jingshiyu | — |
| hutian | Terrain_Hutian | — |
| huimaling | HL_Terrain | HL_Terrain_Skirt, HL_Backdrop_Ridges |
| zhongtianmen | ZT_Terrain | ZT_Backdrop_Ridges |
| kuaihuosanli | KH_Terrain | KH_Terrain_Skirt, KH_Backdrop_Ridges |
| yunbuqiao | Terrain_Yunbuqiao_Gorge | — |
| wudafusong | Terrain_Wudafusong_Slope | — |
| wangrensong | Terrain_Wangrensong_Slope | Backdrop_FarRidge |
| chaoyangdong | Terrain_Chaoyangdong_Foreground | — |
| duisongshan | Duisongshan_Terrain | Cube |
| shibapan | Terrain_Gorge_Shibapan | Terrain_Block_Skirt, Backdrop_Foothills |
| shengxianfang | Shengxianfang_Terrain | Cube |
| nantianmen | Nantianmen_Terrain | Cube |
| tianjie | Ground_天街 | — |
| wuyueduzun | Terrain_Daiding_Summit | WY_CloudSea, WY_Mist |
| yuhuangding | Terrain_Tianzhu_Peak | YHD_CloudSea, YHD_Mist |
| riguanfeng | Terrain_Riguan_Peak | RGF_CloudSea, RGF_Mist, RGF_Sun |

要点：
- **shibapan**：clip `Terrain_Gorge_Shibapan`，drop `Terrain_Block_Skirt`+`Backdrop_Foothills`；keep 3 段 `Stairs_*`、`Balustrade_*`、`Landings_and_Terraces`、`Inscriptions_Cliff`、`Boulders_Outcrops`、`Vegetation_*`，以及 **`Shengxianfang_Archway`、`Nantianmen_GateTower`、`Nantianmen_Terrace`**（跨站归属，见 §8）。
- **tianjie**：`Ground_天街` 含街面 + 崖壁 + cloud_sea（233×66×217 m），整块保留会盖住邻站；建议按 Structure_天街 的街段走廊（x −13..105, z −25..16）裁剪，其余丢 → 失败退 global。
- **kuaihuosanli / huimaling**：clip 本地 `KH_Terrain` / `HL_Terrain`，drop `*_Skirt` / `*Backdrop_Ridges`（远山 378×414 m 之类）。
- **riguanfeng / wuyueduzun / yuhuangding**：clip 440 m 见方的 summit terrain，drop cloud sea/mist/sun。
- **jingshiyu**：clip `Terrain_Jingshiyu`；石坪本体 `Jingshiyu_Slab_Top`/`Slab_Skirt` 属核心（keep）。
- **duisongshan**：clip `Duisongshan_Terrain`；drop `Cube`。
- **chaoyangdong**：clip `Terrain_Chaoyangdong_Foreground`（崖体 `Cliff_*` / `Cave_*` 全 keep）。
- **wangrensong**：clip `Terrain_Wangrensong_Slope`，drop `Backdrop_FarRidge`。

## 8. `ownerZones`（跨站重复几何）与 `zoneAnchor`

`ownerZones[0]` = 该站所用地形/楼梯/建筑的 owner stop id；默认 `[自己]`。共享 zone 时**不要加载独立 GLB**，用 owner 的几何 + `zoneAnchor` 做该站停靠/机位中心。

| stop | ownerZones | 证据 / zoneAnchor |
|---|---|---|
| shengxianfang | ['shibapan'] | shibapan GLB 自带 `Shengxianfang_Archway`（local archCenter [−22.53,195,−239.45]）→ 世界 **(−2321.45, −6673.29)**，海拔 1341。距 seed anchor (−2259.5,−6649.76) 62.8 m（path-length 口径差）。 |
| nantianmen | ['shibapan'] | shibapan GLB 自带 `Nantianmen_GateTower`+`Nantianmen_Terrace`（local [0.77,270,−388.55]）→ 世界 **(−2370.68, −6815.94)**，海拔 1416；portal center [0.77,271.6,−391.68] → (−2372.15,−6818.70)/1417.6。距 seed anchor 78.9 m。 |
| yitianmen | ['hongmengong'] | hongmengong GLB 自带 `Structure_YitianmenPaifang` / `Structure_KongziDenglinPaifang` / `Structure_TianjiePaifang` 等一天门-孔子登临处-天阶坊 cluster（Portal_KongziPaifang local z=44.2）；zoneAnchor (**−259.45, −1736.27**)，海拔 240.55。 |

- **`zones` 汇总**（JSON 顶层）：`shibapan` 覆盖 {shibapan, shengxianfang, nantianmen}；`hongmengong` 覆盖 {yitianmen, hongmengong}；其余 21 个 zone 各自单站。
- **全部标 uncertain（待主审拍板）**：如果更想用独立 `shengxianfang.glb` / `nantianmen.glb` / `yitianmen.glb`（它们的独立 GLB 也做得很细），就要：把这些站 ownerZones 改回自己，并从 shibapan/hongmengong 的 keep 里删掉同名内嵌节点（shibapan: `Shengxianfang_Archway`, `Nantianmen_GateTower`, `Nantianmen_Terrace`；hongmengong: `Structure_YitianmenPaifang`, `Structure_KongziDenglinPaifang`, `Structure_TianjiePaifang`, `Structure_Yitianmen_Steles`, `Portal_*Paifang`, `Plaque_*`, `Couplet_*`, `Stele_*` 等 clique 节点）。**本清单按 M8 计划取「shibapan 主段覆盖、避免叠整块独立 GLB」**。
- **anchor 字段仍是该站自己的 seed xz**（按 lead 指示：无证据不改为准）；共享 zone 的相机停靠点请用 `zoneAnchor`。两套坐标都保留、含义在字段名和 `registration.ownerZones`/`zoneAnchorSource` 里写明。
- ⚠ 冲突数据：seed 的 yitianmen↔hongmengong anchor 只差 12.6 m，但 hongmengong 模型把孔子登临处放在飞云阁南 44.2 m（aerial 实测+合同）= 世界 −1736.27，一天门在 z≈56 → −1724.5。中心线 stop 只差 16.3 m（1881.2→1897.5）。一天门 cluster 的落地位置以 owner 模型为准（zoneAnchor），不要把 yitianmen 的 seed anchor 当相机点。

## 9. footprint 重叠报告（核心 bbox，含 coreBBox 的站用 core）

| pair | overlap m | area m² | kind | 处理建议 |
|---|---:|---:|---|---|
| yitianmen × hongmengong | 34.8×56.3 | 1960 | duplicate | duplicate geometry — ownerZones yitianmen→hongmengong (both embed 一天门/孔子登临处/天阶坊); do not load both |
| yunbuqiao × wudafusong | 45.3×12.8 | 579 | adjacent | adjacent natural sites — clip both terrain corridors to local stair bbox; expected overlap of terrain envelopes |
| yunbuqiao × wangrensong | 14.8×21.1 | 313 | adjacent | adjacent natural sites — same |
| wudafusong × wangrensong | 27.6×53.7 | 1483 | adjacent | adjacent natural sites — same |
| wangrensong × chaoyangdong | 24.7×55.5 | 1371 | adjacent | adjacent natural sites — same |
| shibapan × shengxianfang | 59.4×75.4 | 4478 | duplicate | duplicate geometry — ownerZones shengxianfang→shibapan (shibapan embeds Shengxianfang_Archway); zoneAnchor (-2321.45,-6673.29) |
| shibapan × tianjie | 215.2×236 | 50774 | adjacent | adjacent zones — shibapan core z up to −6922 overlaps tianjie; clip shibapan corridor to stairBBox & tianjie Ground_天街 to street corridor |
| shengxianfang × tianjie | 55×70.9 | 3904 | adjacent | adjacent — due to tianjie full bbox; resolved by tianjie clip corridor |
| bixiaci × tangmoya | 68.7×44.6 | 3061 | adjacent | adjacent summit sites (51 m apart) — neighbour footprint overlap is expected; clip/keep only paving; no duplicate structures |

（共 9 对；其余 26 站核心 footprint 不相交。`report.footprintOverlaps` 里逐条还有 `resolution`。）

## 10. 校验（`report.checks`，255/255 通过；失败数组为空）

逐站：anchor 四值有限、footprint 正、terrainPolicy 枚举、clip↔clip-corridor 一致、ownerZones 非空、lod 0/1 存在、anchor 在 terrain bbox 内、base 在合理区间、keep/drop/clip 与 GLB 节点完全划分（每站）、layout.elevationM(.base) 声明时 base 必须等于声明值。全局：26 条、seed 顺序、daimiao yaw=7.2、shibapan base=1146/yaw 拟合/anchor 已移动、非零 yaw 仅 daimiao+shibapan、overlap 全部有分类、all-checks-pass。

`--check` 还会比对磁盘 JSON 与重新推导（除 generatedAt/report）是否一致 → `stale=no`。最近一次：`world-placement --check: OK (255 checks, 0 failures); 26 stops; stale=no`。

**报告告警（原样写入 `report.warnings`）**：

- shibapan: anchor xz/yaw is a LS compromise across 4 anchors; per-anchor error up to 123 m (model path 799.1 m vs centerline 638.6 m). See stops.shibapan.registration.calibration.
- shibapan/centerline elevation conflict: centerline 开山 1174.3 m vs model base 1146 (+28.3 m); top (南天门 1416) matches. World-builder must splice walkPath and/or re-elevate.
- duisongshan baseElevationM=1110.3 is derived (centerline profile LS), not layout-declared; seed 1120 is stop control at mid-site.
- hongmengong yaw 0 (originNote) but trail-aligned candidate +20.9° not applied; see uncertain.
- ownerZones proposals for shibapan→{shengxianfang,nantianmen} and hongmengong→{yitianmen} are flagged uncertain; standalone GLBs duplicate embedded geometry.
- clip-corridor terrain nodes must be clipped to their owner footprint + seam-checked against global DEM; on failure drop them and fall back to global.
- global terrainPolicy: DEM at anchor differs from baseElevationM by −15.8..+19.3 m (see baseMismatches) → local cut/fill blend to base required at every footprint.

## 11. 未决 / 不确定（`stops[id].uncertain[]` 全量）

1. **shibapan 的 anchor/yaw 是折中**（RMSE 79.2 m，逐锚 123.3/9.7/62.6/78.0 m；模型 799 m vs 中心线 638.6 m）→ 必须用 `walkPath` 作走廊内中心线，或主审改选 top-pair（升仙坊+南天门对齐）。**这是本轮最大的未决项。**
2. **shibapan 高程缝**：中心线开山 1174.3 vs base 1146（+28.3 m）→ 入口处需重采样/抬坡，或改中心线该段为 model walkPath 的高程。
3. **ownerZones**（shengxianfang/nantianmen→shibapan；yitianmen→hongmengong）是提案；独立 GLB 与内嵌重复节点并存，需主审选边；不选则出现 2 份升仙坊/南天门/一天门。
4. **hongmengong yaw** 候选 +20.9°（盘道走向旋正证据）未采用；当前 0。
5. **duisongshan base 1110.3**：derived（非 layout 声明）；seed 1120 是 stop 中心控制点。
6. **jingshiyu base 452**：seed 站控值 + 南坡脚基准，非实测点高（low）。
7. **clip-corridor 的 17 个站**均为提案：需要实际裁剪 + 边界高差/无洞/无穿插检查，未过则 drop → global。tianjie 的 `Ground_天街` 尤其需要裁（街面+崖壁+云海混在一个节点）。
8. **微小的地物/植被与地形**在 clip 节点外的保留范围是设计判断（例如 shibapan 的 `Vegetation_*` 940×790 m 全留会撑大 bbox）——可再裁。

## 12. 消费方 recipe

```ts
const w = await loadWorldPlacement()            // data/v2/world-placement.json（stops 是 id→record 对象）
const p = w.stops[id]
root.position.set(p.anchor.x, p.anchor.baseElevationM, p.anchor.z)
root.rotation.y = p.anchor.yawDeg * Math.PI / 180
// cleanup: from GLB clone remove nodes in geometry.drop; for geometry.clip: clip to corridor (else drop); keep rest
// don't load standalone GLB when ownerZones[0] !== id → use owner GLB + zoneAnchor
// lod: p.lod['0'] / p.lod['1'] are relative to public/v2/models/ (to be written by world-builder; not generated yet)
```

对全局 DEM 的规则：`baseElevationM` 是权威；在 footprint 内把 `sampleUnifiedTerrainHeight` 平滑过渡到 `baseElevationM`（参考 `registration.baseMinusLegacyAnchorDemM` 与 `baseMinusNewAnchorDemM` 判断压/填量）。不要再用 DEM 当 anchor.y。

`lod` 是建议路径约定（`world/<id>.lod0.glb`、`world/<id>.lod1.glb`，相对 `public/v2/models/`）；**本轮不生成 LOD 文件**，由 world-builder 生产；`world-builder` 的 `public/v2/world/manifest.json` 可与本清单的 anchor 字段合并（该 manifest 复制本清单 anchor/base/yaw 即可）。

## 13. 一句话结论

现行 anchor 的 y 是 DEM，不是模型 y=0 海拔：**26/26 站都错，十八盘 −78.57 m 最重**；yaw 只有岱庙 7.2° 有据、十八盘校准得 27.909°（折中）、红门宫有 20.9° 候选未采用；地形要按 17 clip / 9 global 处理；跨站重复（升仙坊/南天门→十八盘，一天门→红门宫）需按 ownerZones 只留一份；十八盘模型 799 m 与中心线 638.6 m 的长度/高程冲突是必须由 world-builder/主审解决的非平凡事项。

