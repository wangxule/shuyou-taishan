# M8-1 世界资产：清理站点几何 / LOD1 远景代理 / 贴地山路

> 状态：**已交付**（23 个自属几何站点的 LOD0 + LOD1、3 个别名站点、统一山路、运行清单与 QA 报告）。
> 生成器：`scripts/v2/build-world-assets.mjs`；校验器：`node scripts/v2/world-assets/validate.mjs`（**28,281 checks / 0 fail**）。
> 唯一放置依据：`data/v2/world-placement.json`（M8-0，26 站，含 anchor / yaw / keep / drop / clip / ownerZones）。

## 1. 交付物（`public/v2/world/`）

| 文件 | 内容 |
|---|---|
| `<id>.lod0.glb` × 23 | 清理后的核心几何：保留 placement `geometry.keep`，丢弃 `drop` 与全部 `clip` 地形壳；**世界坐标已烘焙**（anchor x/z + baseElevationM + yawDeg），根节点恒等变换。保留原材质/内嵌贴图/节点名。 |
| `<id>.lod1.glb` × 23 | 远景代理：单 mesh + 单材质 + 顶点色（COLOR_0）+ 法线，世界坐标，无贴图。**只含结构/台阶/岩石/题刻/栏杆/水，不含 ground pads 与植被**；由 meshoptimizer quadric simplify（`LockBorder,Prune`，target 1.6% 源 tris，上限 7000）生成。 |
| `trail.glb` | 红门御道贴地山路：沿 873 点中心线重采样 2,707 行 × 5 顶点截面（3.0 m 路面 + 2.2 m 路肩），21,648 tris，顶点色石面+路缘，**顶点高度取自统一混合地形（DEM + terrain-anchor blend hints，与运行时同一公式）**。 |
| `trail.json` | 山路 QA、`centerlineWorld`（873 点）、`rowDistances`、26 站 `stopSamples`（trail 与 anchor/控制点海拔对照）。 |
| `manifest.json` | 运行时清单（26 站数组，见 §8）：anchor、lod0/lod1 path+triangles+bytes、bounds、focus、camerasWorld、labelAnchor、aliasOf/zoneAnchor、terrainBlend 等。 |
| `qa-report.json` | QA 证据：15 项 clip 接缝分析、26 站 base−DEM 差、每站统计、trail QA、checks。 |
| `terrain-anchors.json` | 每站 anchor 的 `demAtAnchorM` / `baseMinusDemM` / `radiusHintM`，供运行时做地形混合。 |
| `manifest.pilot.json` | 5 站样板子集（daimiao / shibapan / tianjie / kuaihuosanli / bixiaci，`partial:true`），保留作样板测试。 |

合计：`public/v2/world/` 52 个文件 ≈ 276.5 MB；其中 LOD0 263.3 MB（源 26 GLB ≈ 301 MB，另 3 个别名站点不单独出 GLB）、LOD1 12.18 MB（158,382 tris）、trail 0.86 MB。
计数以 `manifest.counts` 为准：LOD0 2,185,440 tris；LOD1 158,382 tris。

### 复现 / 校验

```sh
node scripts/v2/build-world-assets.mjs                    # 全量重建（26 stop + trail + manifest + QA）
node scripts/v2/build-world-assets.mjs --only daimiao,shibapan,tianjie,kuaihuosanli,bixiaci
node scripts/v2/world-assets/validate.mjs                 # 只读校验（28,281 checks）
python scripts/v2/world-assets/material-colors.py . scripts/v2/world-assets/material-colors.json  # LOD1 顶点色原料
```

依赖：Node 24（`node:fs`/`structuredClone`）、工作区已有 `meshoptimizer`（three 的传递依赖，`meshoptimizer/simplifier`）、系统 Python + Pillow + NumPy（仅重算 LOD1 色板时需要；结果已缓存为 `scripts/v2/world-assets/material-colors.json`）。**未使用 Blender**，全流程在 Node 内完成（GLB 容器读写、subset 纹理/材质重映射、世界坐标烘焙、简化、山路网格）。
新增 npm script 未改 `package.json`（不在本任务写范围），建议 lead 添加：`"validate:world": "node scripts/v2/world-assets/validate.mjs"`。

## 2. 坐标与变换（与 placement conventions 完全一致）

```
xw = ax + xl·cos(yaw) + zl·sin(yaw)
zw = az − xl·sin(yaw) + zl·cos(yaw)
yw = baseElevationM + yl
```

等价 three.js `rotation.y = yawDeg·π/180`（正 yaw 把 local −Z 转向西）。世界系：x 东、y 海拔（m，向上）、z 南，右手系。
**所有 GLB（LOD0 / LOD1 / trail）已把该变换烘焙进 POSITION，并把 NORMAL 用旋转矩阵旋转**（节点无缩放）；场景根恒等，运行时 `scene.position` 保持 (0,0,0) 即可。每个 mesh 节点都不带 translation/rotation/scale；非 mesh 的 Portal/POI 标记节点被烘焙为**世界坐标点**（仅 `translation`，用于可选 marker；不参与渲染）。
`manifest.stops[i].anchor` 与 `world-placement.json` **逐字段相等**（validator 断言）；`camerasWorld` 是各站 layout cameras 经同一变换后的世界相机（含 `position/target/fov`），`focus` 为 `defaultCamera`（缺省 hero/overview/首台）。

## 3. LOD0：清理规则与结果

对每个自属站点：`included = geometry.keep`，**`geometry.clip` 全部走 fallback 丢弃**（§4），`geometry.drop` 丢弃。
构建时校验：`keep ∪ drop ∪ clip = 源 GLB 全部节点名`（不重不漏，错名直接构建失败）。LOD0 节点集合 == `keep`（validator 断言），因此 LOD0 中不含 `Terrain_*`、`Backdrop_*`、`*_Terrain`、`Terrain_*_Skirt` 等地形/背景壳（清单见 qa-report.perStop.droppedNodes）。

| 站 | 处理 | 源 tris | LOD0 tris | LOD0 MB |
|---|---|---|---|---|
| daimiao 岱庙 | global | 467,081 | 467,081 | 29.9 |
| daizongfang 岱宗坊 | global | 29,818 | 29,818 | 5.7 |
| guandimiao 关帝庙 | global | 117,954 | 117,954 | 13.3 |
| hongmengong 红门宫 | global（drop Site_Hillside） | 176,938 | 175,170 | 21.5 |
| wanxianlou 万仙楼 | global | 31,756 | 31,756 | 7.5 |
| doumugong 斗母宫 | global（drop Terrain_Doumugong） | 140,302 | 133,050 | 17.5 |
| jingshiyu 经石峪 | clip→fallback（drop Terrain_Jingshiyu） | 83,510 | 77,570 | 25.5 |
| hutian 壶天阁 | clip→fallback（drop Terrain_Hutian） | 47,936 | 42,784 | 11.1 |
| huimaling 回马岭 | clip→fallback（drop HL_Terrain + skirt + backdrop） | 89,870 | 60,090 | 8.1 |
| zhongtianmen 中天门 | clip→fallback（drop ZT_Terrain + backdrop） | 133,580 | 87,838 | 10.9 |
| kuaihuosanli 快活三里 | clip→fallback（drop KH_Terrain + skirt + backdrop） | 82,250 | 53,174 | 7.5 |
| yunbuqiao 云步桥 | clip→fallback（drop Terrain_Yunbuqiao_Gorge） | 71,742 | 60,050 | 9.6 |
| wudafusong 五大夫松 | clip→fallback（drop Terrain_Wudafusong_Slope） | 86,122 | 75,322 | 9.9 |
| wangrensong 望人松 | clip→fallback（drop Terrain_Wangrensong_Slope + Backdrop_FarRidge） | 30,368 | 19,648 | 5.6 |
| chaoyangdong 朝阳洞 | clip→fallback（drop Terrain_Chaoyangdong_Foreground） | 99,648 | 95,994 | 10.8 |
| duisongshan 对松山 | clip→fallback（drop Duisongshan_Terrain + Cube） | 95,508 | 86,834 | 9.3 |
| shibapan 十八盘 | clip→fallback（drop Terrain_Gorge_Shibapan + skirt + backdrop；**LOD0 再 drop 5 个悬空 debris 节点**） | 324,673 | 114,595 | 10.5 |
| tianjie 天街 | clip→fallback（drop Ground_天街） | 65,924 | 65,192 | 5.2 |
| bixiaci 碧霞祠 | global | 252,554 | 252,554 | 16.5 |
| tangmoya 唐摩崖 | global | 45,324 | 45,324 | 5.1 |
| wuyueduzun 五岳独尊 | clip→fallback（drop Terrain_Daiding_Summit + cloud + mist） | 37,616 | 15,706 | 6.1 |
| yuhuangding 玉皇顶 | clip→fallback（drop Terrain_Tianzhu_Peak + cloud + mist） | 68,556 | 42,266 | 8.9 |
| riguanfeng 日观峰 | clip→fallback（drop Terrain_Riguan_Peak + cloud + mist + sun） | 62,604 | 35,670 | 7.2 |

别名站点（`ownerZones[0] ≠ id`，**不单独出 GLB**，见 §5）：`yitianmen→hongmengong`、`shengxianfang→shibapan`、`nantianmen→shibapan`。

### 3.1 2026-12-19 QA 追加：shibapan 悬空 debris（LOD0 override）

tour QA 截图 `docs/v2/screenshots/m8-tour-1440-full-shibapan.png` 显示：clip 地形 `Terrain_Gorge_Shibapan` 被 fallback drop 后，原挂在 240×800 m 局部峡谷上的 `Vegetation_Needles`（y 7–376 m）、`Vegetation_Pines`（5.3–373.7）、`Vegetation_Shrubs`、`Boulders_Outcrops`（6.7–278.9）、`Inscriptions_Cliff`（70.8–214.7）全部悬空（树 / 岩板 / 题刻崖）。

处理：`scripts/v2/build-world-assets.mjs` → `LOD0_DROP_OVERRIDES.shibapan`（**不改 placement**，只作 QA override）。shibapan LOD0/LOD1 只保留 9 个节点：`Balustrade_Handrail`, `Balustrade_Stone`, `Landings_and_Terraces`, `Nantianmen_GateTower`, `Nantianmen_Terrace`, `Shengxianfang_Archway`, `Stairs_Man18`, `Stairs_Mid18`, `Stairs_Tight18`。

结果：shibapan LOD0 248,057 → **114,595 tris / 10.5 MB**（−133,462 tris）；LOD1 13,680 tris（9 节点，bbox 保留 94.5%）。别名 `nantianmen` / `shengxianfang` 共用 shibapan 几何，自动一并修复。manifest：`lod0Policy.overrides`、`stops[i].stats.lod0ExcludedNodes`、`lod0Nodes`、`keptNodes`/`droppedNodes` 已反映；QA 新增 `shibapan-lod0-debris-dropped`、`lod0-override-names-valid`（14 项全过）。

其他站快速扫描（kept 节点 minY>4 m）：除建筑顶部 / 牌匾 / 角楼等正常构件，仅剩 `chaoyangdong Cliff_Top_Hilltop`（21.4–30.8 m，terrain 材质，接 Cliff_Yufengya_Facade −1–21.3 崖壁）与 `duisongshan Duisongshan_Boulders`（7.9–80.4）、`Duisongshan_Duisongting`（8.7–14.4）为可疑地形附着件（**本次未改**，待 QA 目检确认）；其余站没有 shibapan 级别（70–376 m）的悬空高度。

### 3.2 2026-12-19 QA 追加 #2：tight18 天空 U 形 = trail 浮空 + 地形混合塌陷（未删 LOD0 节点）\n\n证据：(a) 把 shibapan LOD0 的 9 个节点全部顶点投到 tight18 layout 相机（pos [-12.95,227.57,-295.41]，tgt [0.77,275,-388.55]，fov 46，aspect 1.857）：0 个顶点落在天空带（sy<0.42，sx 0.25–0.72）；Nantianmen 屋顶约 sy=0.45（与截图吻合）→ 不是任何 LOD0 节点，也不是 Balustrade_Handrail。(b) trail.glb 顶点投影在天空带形成 V/U 折返（world bbox [-2370,1426,-6796]→[-2317,1435,-6723]；218 顶点在 top band；3m 带宽@52m≈35px，与截图笔画一致）。\n\n根因：terrain-anchors 的 shibapan hint（base 1146 @ path-centre anchor，r300）+ shengxianfang hint（1341 @ seed anchor，r164.5）+ nantianmen 1416 权重求和 → 把南天门山脊从 DEM 1430 拉到 1302（tianjie 1447→1312，bixiaci 1475→1368）→ 山体消失、trail 在 1430 悬空 128 m。\n\n修复（不删节点）：\n- TERRAIN_BLEND_EXCLUDE = {shibapan, shengxianfang} 从 terrain-anchors.json 排除（现 24 条 hint，excluded 字段列出；manifest.stops[i].terrainBlend={radiusHintM:0,blendExcluded:true,reason}）。Nantianmen band：raw DEM 1429.62 → blended 1416（= 南天门城台 base 1416，门落在山上）；tianjie 1450；bixiaci 1482；shibapan anchor 1275=DEM；shibapan stop 1226=DEM。\n- trail 改为从同一统一混合地形采样（terrain.mjs → makeBlendSampler 复刻 src/v2/grand/terrain.ts 的权重求和公式；trail.glb 重建，21,648 tris 不变）：band 处 trail y = 1416.0–1416.3 → 与地形一致，天空 U 消失。QA 873 点 max|Δ|=0.2803 m；新增 terrain-blend-no-nantianmen-collapse（1416 vs 1429.62，≤20 m）等，16/16 全过；validator 28,281 checks 0 fail。\n- LOD0 / LOD1 全部未变（Balustrade_Handrail、stairs 等保留）。runtime 重载 terrain-anchors.json + manifest.json + trail.glb 即生效。\n\n### 3.3 2026-12-19 QA 追加 #3：shibapan fitted 小半径表面 hint（恢复十八盘梯段可见）\n\n§3.2 去掉 shibapan hint 后，南天门山脊恢复（band 1416）但 anchor 处地形回到 DEM（采样 1274.7 / mesh ~1282），而 LOD0 梯段表面在 anchor 0–120 m 环内均值 ≈1249 → 十八盘 focus view 又见不到楼梯。lead 批准：不恢复旧的 300m/1146 hint，改为 fitted 小 hint：\n\n- `terrain-anchors.json` → `{id:'shibapan', x:-2189.646, z:-6472.635, baseElevationM:1249, anchorBaseElevationM:1146, radiusHintM:120, fitted:true}`（现 25 条 hint；excluded:['shengxianfang']）。2r=240 < anchor→Nantianmen band 324 m → 山脊仍 1416。\n- `manifest.stops.shibapan.terrainBlend = {radiusHintM:120, blendExcluded:false, fitted:true, hintBaseElevationM:1249}`。\n- trail 用新统一地形重建：anchor 120 m 内 trail y=1249；band 1416.0–1416.3（sky-U 不回）；873 点 max|Δ| 0.2805 m（≤0.3）。blended at anchor=1249，band=1416，shibapan stop=1249。\n- 暴露度（LOD0 采样点 y ≥ blended terrain−0.2m）：46% → **57%**；QA **17/17**（新增 `terrain-blend-shibapan-fitted`），validator 28,281 checks 0 fail。LOD0/LOD1 未改。\n\n### 3.4 【已回退】2026-12-19 目标轮：shibapan `walkPath` 密集表面链（替代单点 1249/r120）\n\n目标：提高 LOD0 台阶露出（>70–75%），同时南天门 band ≥1410。\n\n- 方案：从 `layout.route.walkPath`（127 点 / 861.5 m 3D；y=台阶面）按 **2 m step** 插值 → **371 条 hint**，`baseElevationM = 1146 + local y`（= 世界 y），`radiusHintM = 3`，**s ≤ 740 m** 截止；world xz 由 placement 变换（yaw 27.909°）。`terrain-anchors.json` 现 **395 条 anchors**（371 chain + 24 普通 hint），`shibapanSurfaceChain` 记录参数；`shengxianfang` 仍 excluded。shibapan 单点 `1249/r120` 已移除。\n- 结果：`stats.lod0ExposurePct` **57% → 72.8%**（采样 LOD0 顶点 y ≥ blended terrain−0.2m）；分节点：Stairs_Man18 92%、Stairs_Mid18 71%、Balustrade_Handrail 76%、Balustrade_Stone 71%、Landings 79%、Nantianmen_GateTower 99%、Nantianmen_Terrace 43%；**Stairs_Tight18 0%、Shengxianfang_Archway 0%**（仍被 nantianmen hint r67/base1416 覆盖，保持原状）。\n- 安全性：Nantianmen band probe (−2340,−6760) = **1416**（raw DEM 1429.62，共 254 个 band 探针 min 1416，0 个 <1410）；gate (−2370.84,−6816.35) = 1416.4；anchor blended = 1240.6。**s=750 时 band 会掉到 1398**（r3），所以截止取 740；r4/r5@740 时 exposure 72%/70%，r3 最佳（73%）。\n- trail 从新 blended terrain 重建：band 1416.0–1416.3（sky-U 不回），873 点 max|Δ|=0.2822 m；`QA 18/18`（新增 `shibapan-lod0-exposure>=70`、`terrain-blend-shibapan-chain`），validator 28,281 checks 0 fail。LOD0/LOD1 未改。\n\n### 3.5 【已回退】2026-12-19 目标轮 #2：用 zoneAnchor 门台 hint（r40）替换 nantianmen r67 hint → exposure 85.5%\n\n- 变更：删除 nantianmen seed-anchor hint（1416，r67；2r=134 覆盖 shengxianfang 88 m 与 tight18），改为门台 hint `shibapan-gate` @ `placement.stops.nantianmen.zoneAnchor` (−2370.84,−6816.35)，base 1416，**radius 40**。chain 不变（walkPath，2 m step，r3，s≤740，371 hints）。`terrain-anchors.json` 395 anchors = 371 chain + 1 gate + 23 其他；`shengxianfang` 仍 excluded；`manifest.stops.nantianmen.terrainBlend = {mode:'gate-platform', radiusHintM:40, hintBaseElevationM:1416, hintXZ:[-2370.84,-6816.35], fitted:true}`。\n- 结果：`stats.lod0ExposurePct` **72.8% → 85.5%**。分节点：Bal_Handrail 88%、Bal_Stone 82%、Landings 86%、Nantianmen_GateTower 100%、Nantianmen_Terrace 100%、Shengxianfang_Archway 95%、Stairs_Man18 92%、Stairs_Mid18 86%、Stairs_Tight18 33%。gate+terrace 采样 3033/3033 在 terrain 之上。\n- 安全：Nantianmen band center = 1424.94（raw DEM 1429.62）；**trail-band probe min = 1416**（254 个旧 sky-U band 的 trail 顶点，0 个 <1410）；gate = 1416.0；anchor = 1240.6。\n- 尝试：chain 延到 s=750 → band probe min 1390（3 个 <1410）；760 → 1371；full 861.5 → exposure 91% 但 band min 1371。**86% 是满足 band≥1410 的最佳安全值；≥90% 需牺牲 band**。另：9×9 网格（含偏离 trail 的角点）min 1363.6 —— 那是 chain 沿模型台阶经过的位置，非 trail band 探针集；band 判据用 254 个 trail 顶点 + center。\n- trail 从新 blended terrain 重建：873 点 max|Δ|=0.2822 m；QA **20/20**（新增 terrain-blend-gate-platform、terrain-blend-nantianmen-r67-replaced；exposure 阈值 85），validator 28,281 checks 0 fail。LOD0/LOD1 未改。\n\n### 3.6 【已回退】2026-12-19 回退到 72.8% 链配置（85.5% gate-hint 配置在 tight18 视角地质穿模）\n\n- 85.5% 配置（`shibapan-gate` r40 + 无 nantianmen r67 hint）导致 tight18 相机位于/低于地形内（画面为空白绿坡），**已回退**。\n- 最终配置 = §3.4 的 72.8% 状态：shibapan `walkPath` 链 371 hints（2 m step，r3，s≤740）；**nantianmen seed-anchor hint 恢复为 1416/r67**；无 gate hint。`terrain-anchors.json` 395 anchors（371 chain + 24 regular），`excluded:['shengxianfang']`。\n- 复核：exposure **72.8%**；band center 1416.0；gate 1416.4；anchor 1240.6；trail 873 点 max|Δ|=0.2822 m；QA **18/18**（18 项 = §3.4 版本，无 gate 检查）；validator 28,281 checks 0 fail。\n- 不再继续尝试；这是最终选择。\n\n### 3.7 2026-12-19 最终冻结：恢复 25-hint fitted 1249/r120 配置（path-chain 已移除）\n\n- 72.8% path-chain (r3) 配置在 tight18 视角仍把相机置于地形内（blank green wall）→ 按 lead 决定**完全移除 path chain**，恢复 08:40 验证过的 25-hint 状态。\n- 最终：`terrain-anchors.json` **25 anchors**（24 普通 + shibapan fitted）；shibapan = `{x:-2189.646,z:-6472.635, baseElevationM:1249, anchorBaseElevationM:1146, radiusHintM:120, fitted:true}`；`excluded:['shengxianfang']`；nantianmen r67（1416）保留；无 gate hint；无 chain。\n- 数值：exposure 57%；band center 1416.0；gate 1416.4；anchor 1249.0；trail 873 点 max|Δ|=0.2805 m；QA **18/18**（fitted 检查 + exposure≥55）；validator 28,281 checks 0 fail。\n- tight18 复验（Playwright，`http://127.0.0.1:4174/#/tour?stop=shibapan`，等待 shot=tight18 + 2.5s，lod0=shibapan ready）：截图见 `docs/v2/world-shots/m8-shibapan-tight18-fitted-1249.png`（1440×900）——**台阶、南天门、蓝天均在，非空白绿墙，无 sky-U**。\n- 不再尝试 chain；最终冻结。\n\n## 4. clip-corridor 接缝检查 → 全部 fallback 到 global terrain

placement 声明 17 个 `clip-corridor` 站点，要求 `geometry.clip` 的局部地形按 footprint 裁剪并与全局 DEM 缝合、通过「边界高差/无洞/无穿插」检查后才启用；不通过则 drop→global。

**做法**（`scripts/v2/world-assets/seam.mjs`）：把 clip 节点按 placement 变换烘焙到世界坐标 → 按 xz 0.02 m 网格焊接重合顶点 → 取只出现一次的边得到开口边界 → 边界顶点高度与统一 DEM 采样比较。
**阈值**：boundary mean|Δ| ≤ 2 m、p50 ≤ 2 m、max ≤ 5 m 才判 pass。

**结果：15 个自属站点的 clip 地形节点全部 fail（0 pass）；2 个属别名（shengxianfang/nantianmen）的 clip 节点从不加载，无需检查。全部 fallback：drop clip → 保留核心几何 + 全局 DEM。**

| 站 | clip 节点 | 边界顶点 | 边界 mean|Δ| m | 边界 p50 | 边界 max | 全顶点 p50 | 全顶点 p90 | ≤3m 占比 |
|---|---|---|---|---|---|---|---|---|
| jingshiyu | Terrain_Jingshiyu | 218 | 4.95 | 5.16 | 10.63 | 6.5 | 9.97 | 18.5% |
| hutian | Terrain_Hutian | 204 | 8.58 | 7.21 | 21.81 | 7.91 | 14.5 | 1.1% |
| huimaling | HL_Terrain | 450 | 87.29 | 84.72 | 131.96 | 71.21 | 111.37 | 0% |
| zhongtianmen | ZT_Terrain | 576 | 12.05 | 7.02 | 45.27 | 7.07 | 18.91 | 16.2% |
| kuaihuosanli | KH_Terrain | 510 | 27.71 | 26.64 | 48.22 | 17.8 | 33.1 | 7% |
| yunbuqiao | Terrain_Yunbuqiao_Gorge | 608 | 27.92 | 30.06 | 38.68 | 32.01 | 37.16 | 0% |
| wudafusong | Terrain_Wudafusong_Slope | 584 | 17.25 | 22.26 | 26.65 | 22.11 | 26.16 | 0% |
| wangrensong | Terrain_Wangrensong_Slope | 540 | 52.01 | 51.37 | 59.95 | 53.01 | 57.7 | 0% |
| chaoyangdong | Terrain_Chaoyangdong_Foreground | 364 | 19.98 | 20.94 | 29.21 | 15.61 | 24.03 | 0% |
| duisongshan | Duisongshan_Terrain | 264 | 20.36 | 24.6 | 34.16 | 25.99 | 44.31 | 4.3% |
| shibapan | Terrain_Gorge_Shibapan | 908 | 49.0 | 37.27 | 182.5 | 32.77 | 84.44 | 4% |
| tianjie | Ground_天街 | 28 | 17.74 | 8.31 | 121.12 | 86.98 | 134.19 | 7.6% |
| wuyueduzun | Terrain_Daiding_Summit | 418 | 32.27 | 33.51 | 123.21 | 20.94 | 39.42 | 8.8% |
| yuhuangding | Terrain_Tianzhu_Peak | 458 | 46.72 | 44.0 | 148.56 | 14.19 | 62.51 | 13.8% |
| riguanfeng | Terrain_Riguan_Peak | 462 | 80.1 | 90.45 | 184.2 | 13.18 | 81.45 | 15.5% |

结论：clip 局部地形与统一 DEM 的边界差 4.95–87.29 m（最大 184.2 m），远超接缝阈值。**没有采用「裁剪后强缝」**：局部地形本身是按各自基准高度做的示意地形，和 512² DEM 在基准面上就不一致（见 §6），硬缝会产生高墙/空洞。按 M8 方案 fallback：全部 `clip` 节点丢弃，站点核心几何落在 global terrain 上。证据见 `qa-report.json#clipSeamAnalysis`。

**后续若要启用 clip-corridor**：需要先在统一地形上重做站点周边高程（body 级 DEM 融合），再以更小 corridor（沿中心线/场地核心）裁剪并做过渡裙边；当前资产不含局部地形。

## 5. ownerZones / 别名站点（面积共享，避免重复几何）

placement 指定：`shengxianfang` 与 `nantianmen` 归 `shibapan` zone（十八盘 GLB 已内嵌 Shengxianfang_Archway / Nantianmen_GateTower+Terrace）；`yitianmen` 归 `hongmengong` zone（红门宫 GLB 已内嵌一天门/孔子登临处/天阶坊）。

- 3 站 **不输出** `<id>.lod0.glb` / `<id>.lod1.glb`；manifest 中 `aliasOf = owner`、`lod0 = null`、`lod1 = null`，**不要按 id 再加载独立 GLB**（否则重复叠加）。
- 提供 `zoneAnchor`（来自 placement：owner 变换后的实际几何位置，例如 shengxianfang (−2321.64, −6673.69, 1341)、nantianmen (−2370.84, −6816.35, 1416)、yitianmen (−259.45, −1736.27, 240.55)）。
- `focus` / `camerasWorld` 取 owner layout 中对应机位并已按 owner anchor/yaw 变换到世界：shengxianfang → `shengxianfang`/…_close；nantianmen → `nantianmen`/…_close；yitianmen → `archways`。
- `bounds` 以 zoneAnchor 为中心的包围盒（半径 = footprint 长边一半），`labelAnchor` 在 zoneAnchor 上方。
- 运行时标记（marker）仍用 placement 的 canonical anchor（与 `anchor` 字段一致）；`snapAnchor` 给出 zoneAnchor 的地面点。

## 6. 基准高度 vs DEM：运行时必须做地形混合

`anchor.baseElevationM` 是模型 y=0 的**真实海拔**（来自 originNote/layout/控制点），**不是** 512² DEM 在该 xz 的采样值。placement report：26 站全部存在差（20 站 >5 m，mean |Δ| 16.92 m，max |Δ| 78.57 m —— 注：该报告用 26 站；本资产用 512² DEM 采样得 shibapan −128.67 m 因 anchor 由 Procrustes 校准到 (−2189.646,−6472.635)）。若运行时把站体放在 `baseElevationM` 而地形仍用纯 DEM，就会出现埋入/悬空。
**因此提供 `terrain-anchors.json`**（每站 `x,z,baseElevationM,demAtAnchorM,baseMinusDemM,radiusHintM`，其中 radiusHint = clamp(40 + 2.5·|Δ|, 40, 300) m；**2026-12-19 QA 后排除 `shibapan`、`shengxianfang` 两条**，见 §3.2）：
运行时在 `radiusHintM` 内把渲染地形平滑混合到 `baseElevationM`（w=1；smoothstep 到 2×半径），多条 hint 权重求和取加权均值（同 `src/v2/grand/terrain.ts`）。
较大的差：shibapan −128.67、wangrensong −55.01、shengxianfang −49.79、huimaling −47.68、yunbuqiao −32.23、wudafusong −22.34、yitianmen −15.35、hongmengong −14.15、nantianmen −10.78；正值：riguanfeng +17.09、yuhuangding +15.36、kuaihuosanli +11.56、chaoyangdong +8.90、hutian +7.42、tianjie +5.12、wanxianlou +5.20。
`qa-report.baseElevationVsDem` 有 26 行全表；`manifest.stops[i].demAtAnchorM / baseMinusDemM / terrainBlend.radiusHintM / terrainBlend.blendExcluded` 同值；被排除站 `radiusHintM:0, blendExcluded:true`。

**未做（超出资产范围）**：重算/修正 heightmap 或生成新的 DEM 补丁。地形混合由运行时（grand-world）完成。
**shibapan 校准注意**：placement 的 Procrustes 校准 RMS 79.19 m（模型步道 799.1 m vs 中心线片段 638.6 m），anchor 在 (−2189.646,−6472.635)，yaw 27.909°；中心线上的 shibapan stop 在 (−2146.23,−6391.49)，两者差 ~100 m。这是 M8-0 已 flag 的 registration 局限；资产按 placement 原值执行，不改 anchor。

## 7. LOD1 远景代理

> **2026-12-19 修订（grand-world 反馈）**：v1 的 LOD1 把 `Ground_*` 草皮/铺地平面和 `Vegetation_*` 叶卡也简化进了单 mesh；单顶点色没有 alpha/贴图，在步行相机（~250 m）下变成亮绿方块与悬空绿团。**现已把 ground pads 和全部植被从所有 23 个 LOD1 的源节点中剔除**；LOD0 不变（继续保留 Ground_*/Vegetation_*）。以下为修订后结果。

- **输入**：LOD0 `keep` 中除去下列 LOD1 排除节点（`scripts/v2/world-assets/lod1.mjs` → `LOD1_EXCLUDED_PATTERNS` / `isLod1ExcludedNode`）：
  - 地面/铺地/平台：`^Ground_*`、`*Ground`、`^Site_.*(Ground|Platform|Courtyard|Paving|Path|Steps|Landing)`、`Site_Courtyards`、`YHD_Courtyard`、`ZT_Plaza_Paving`、`KH_Path_Ribbon`、`KH_Path_Curbs`、`Duisongshan_Trail`；
  - 植被：`Vegetation*`、`LeafCards*`、`Foliage*`、`*Needles*`、`*Pines*`、`Pine_*`、`*Shrubs*`、`Autumn*`、`*Trunks*`、`*_Trees`、`Cypress*`、`Wisteria*`；
  - 保留：structures / stairs / archways / rocks / inscriptions / steles / statues / railings / water / terraces（`*_Terrace`、`Landings*` 等保留）。**LOD0 不改**：`Ground_*`、`Vegetation_*` 仍在 LOD0；`stats.lod1ExcludedNodes` 记录每站被剔除的精确节点名（每站 1–10 个；23 站共剔除 96 万 tris 源）。
  - 说明：daimiao 的 `Structure_天贶殿_Exterior` 等「院落结构」节点内部自带少量 `leaf_cypress/leaf_huai` 材质（原建模把院内树并入结构节点），节点级过滤无法拆分，体量较小；`chaoyangdong` 的 Cliff_* 是 brownish `terrain` 材质（非草皮），保留其崖壁轮廓。
- **合并**：所有 primitive 转世界坐标 → 单顶点数组；顶点色来自 `scripts/v2/world-assets/material-colors.json`（Pillow 读每个材质 baseColorTexture，alpha 加权平均 sRGB → linear，再乘 baseColorFactor；无贴图用 factor）。→ 单材质 `lod1_vertex_color`（roughness 0.92, doubleSided）。跳过 `alphaMode=BLEND` 与 cloud/mist/glow/halo/smoke/flame/sun 等 FX primitive。
- **简化**：`MeshoptSimplifier.simplify(..., target_index_count = targetTris*3, target_error=0.04, flags=['LockBorder','Prune'])`；若锁定边界结果 >1.7×target，试一次无 LockBorder 版本（tris <0.9× 且 bbox ≥88% 才采用；本轮未采用）。
- **目标**：targetTris = clamp(1.6% × **过滤后源 tris**, 700, 7000)。bbox 对角线保留 <88% 时依次以 3×target、6000、12000、20000 重试（≤22k tris 且 ≥88% 即采用）。实际 23 个 LOD1 共 **158,382 tris / 12.18 MB**（平均 6,886 tris、约 530 KB/站；过滤后源 ~1.31M tris 的约 12.1%）。
- 简化后 compact 顶点、面积加权顶点法线；bbox 记录在 `manifest.stops[i].stats.lod1BboxWorld`。

**保留度（LOD1 bbox 对角线 / LOD0 bbox 对角线）**：全部 ≥88%（最低 `wangrensong 88.1%`、`doumugong 88.3%`，其余 92–100%）。重试生效 4 站：`daizongfang 6000→5474/100%`、`wanxianlou 12000→11784/100%`、`huimaling 6000→5798/99%`、`zhongtianmen 6000→5424/93%`（`stats.lod1Flags` 带 `bbox-retry`）。较大 LOD1：`guandimiao 27136`、`bixiaci 18436`、`hongmengong 16304`、`shibapan 13680`、`wanxianlou 11784`、`chaoyangdong 9180`、`wuyueduzun 7184`、`doumugong 6636`。总预算 158,382 tris / 12.18 MB 仍低于 200k tris / 16 MB QA 上限。
LOD1 顶点色为材质平均色，不保留细节纹理；是「远看有结构轮廓」的代理，不是近景替代。近景请用 LOD0；LOD1 不含 LOD0 的贴图/题刻细节，也不含地面铺装与树木（由 LOD0/global terrain/trail 提供）。

## 8. manifest.json 字段（运行时契约，grand-world 已确认）

顶层：`schemaVersion` (`m8-world-assets-1.0`)、`generatedAt`、`placementSource`、`coordinateSystem`、`assetBase:'v2/world/'`、`complete:true`、`stops:[26 按 order]`、`trail{...}`、`terrain{...}`、`counts{...}`、`aliasStops`、`clipPolicy`、`lod1Policy{summary,excludedPatterns,perStopExcludedNodes}`、`qa{path}`。

`stops[i]`：
- `id/order/name/chapter/type/pilot`
- `anchor{x,z,baseElevationM,yawDeg}`（= placement 原值）
- `footprintM`、`terrainPolicy`（**有效值，全部 global**）、`terrainPolicyDeclared`、`clipFallback`（declared clip 站点：`{nodes, seam[], threshold, decision:'drop-fallback-global'}`）
- `ownerZone`、`aliasOf:null|owner`、`zoneAnchor{x,z,elevationM}|null`
- `lod0{path,triangles,bytes}|null`、`lod1{path,triangles,bytes}|null`（path 为 public 根相对，如 `v2/world/shibapan.lod0.glb`）
- `bounds{center:[x,y,z], radiusM, min, max}`（世界坐标，来自 LOD0 bbox）
- `focus{position,target,fov,cameraId}`（世界相机 = layout 默认机位变换）
- `camerasWorld[{id,name,position,target,fov}]`（该站 layout 全部机位变换；可直接用于导览/镜头）
- `labelAnchor:[x,y,z]`（默认 = [anchor.x, max(bbox.maxY, base)+8, anchor.z]；alias 用 zoneAnchor）
- `snapAnchor:[x,y,z]`（anchor 地面点 / alias zoneAnchor 地面点）
- `demAtAnchorM`、`baseMinusDemM`、`terrainBlend{radiusHintM, blendExcluded, reason?}`
- `stats{sourceTris, sourceBytes, lod0Tris, lod0Verts, lod0Prims, lod1Tris, lod1Verts, lod1SourceTris, lod1SkippedPrims, lod1Error, lod1Flags, lod1BboxWorld, lod1BboxKeep, lod1Nodes, lod1ExcludedNodes[], lod1SourceTrisFiltered, keptNodes[], droppedNodes[], defaultCameraId}`

运行时用法（grand-world 约定）：LOD1 全山常显（按扇区/距离）→ 近/选中时换 LOD0；二者均世界烘焙，直接 `scene.root.add(gltf.scene)` 不加 transform。alias 站（`aliasOf` 非空）不加载自己的 GLB，镜头用其 `focus/camerasWorld`（已来自 owner 几何）。`bounds` 可用作 LOD0 近景半径与镜头飞行。`camerasWorld` 供导览镜头路径（原 layout 机位一次全部转世界）。

## 9. 贴地山路 trail

- 源：`data/v2/geo/hongmen-centerline.json`（873 点，10,412.2 m）。在相邻中心线点间按 ≤4.5 m 线性细分（**保留全部 873 个原始点**，共 2,707 行）。
- 截面 5 顶点：`[-2.2, -1.5, 0, +1.5, +2.2]` m（路肩 2.2 m、路面 3.0 m），抬升 `[0.03, 0.22, 0.28, 0.22, 0.03]` m；每顶点高度 = **统一混合地形**（= 与 `src/v2/grand/terrain.ts` 相同的 inverse-bilinear 四角映射 + 三角剖分采样 + **terrain-anchor blend hints**，`terrain.mjs` 的 `makeBlendSampler` 复刻其权重求和公式）。没有 +18 m 线、没有 0.75 m 相机相对 ribbon。
- 顶点色：石面暖灰 `(0.46,0.39,0.28)` linear、路缘 `(0.30,0.255,0.18)`、路肩压暗 `(0.11,0.095,0.07)`；顶点法线面积加权；双面材质。`TEXCOORD_0` = (横向偏移 m, 里程 m) 备用。
- **QA**：873 个中心线点 `|trail中心y − 统一混合terrain(x,z)| = 0.2798–0.2803 m`（max 0.2803 ≤ 0.3）；全部 13,535 顶点 max 0.2803、min 0.0297。`trail.json.centerlineSamples.pass=true`。
- **caveat（重要）**：`hongmen-centerline` 的 `y` 是控制点线性插值+0.2 DEM 残差得到的「官方剖面」；与**统一混合地形**仍有差（`centerline官方y − blended`：mean +7.93，mean|Δ| 15.43，p50 7.08，p90 42.68，max 123.14 m — 含 shibapan 去混合后 128m 差）。trail 贴的是渲染/统一混合地形（不是官方剖面）；若要 trail 同时贴合官方高程，需按中心线高程重采样地形（本轮未做）。
- 与站点关系：`trail.json.stopSamples` 26 行给出中心线 stop 位置处的 trail xz / terrainY / trailY / 官方高程 / stop anchor；可用于把 trail 接到站门口。由于 anchor 与 trail 中心线 xz 有差（如 daimiao anchor 0,0 vs centerline 26.56,−4.3；shibapan anchor −2189.65,−6472.63 vs centerline stop −2146.23,−6391.49），**trail 与站点地面的接缝不在本资产内自动闭合**，运行时需按 terrainBlend 或站点铺地处理。

## 10. 已知限制与后续

1. **clip-corridor 未启用**：15 个 clip 节点全部 fail → drop → global。要「近景边缘是同一山体」，需要下一步做 DEM 融合/地形修整（或重建局部地形）。这不是 LOD/简化问题。
2. **base−DEM 差需要运行时混合**：`terrain-anchors.json` 给了 hint；若运行时不 blend，站体会相对 DEM 悬空/埋入（shibapan 最严重 −128.67 m）。资产侧无法在不改 `data/terrain` 的前提下修正。
3. **LOD1 开销与取舍**：剔除 ground/veg + bbox 重试后 LOD1 共 158,382 tris / 12.18 MB；`guandimiao 27.1k`、`bixiaci 18.4k` 较高（LockBorder 保留边界多）。若首屏压力大，可把 `lod1Flags` 带 `bbox-retry` 的站回退首轮结果，或把 target 系数降回 1%、换 cluster 简化。LOD1 不含植被/铺地（§7），靠树成景的站（duisongshan、kuaihuosanli 等）远景只剩岩石/建筑/题刻轮廓。
4. **trail 贴 DEM 而非官方剖面**：见 §9 caveat；trail 不生成挖填/台阶，不会自动接到站点铺地。
5. **LOD0 体积仍大**（263 MB，daimiao 31 MB、jingshiyu 26.7 MB、hongmengong 22.5 MB、bixiaci 16.5 MB；shibapan 经 debris 修剪后 10.5 MB）：应「按需/附近」加载，不能首屏全载；LOD1 全量仅 12.18 MB。未对 LOD0 做贴图压缩/KTX2/网格 opt（保持源素材质量与题刻）。
6. **shibapan placement RMS 79 m**（模型路径 799 m vs 中心线 638.6 m）：按 placement 原 anchor/yaw 执行，未二次校准；trail 与十八盘步道在平面上不会完全重合（anchor 差 ~100 m）。
7. 3 个 alias 站如运行时按 id 直接加载 `<id>.lod0.glb` 会 404 → 必须先看 `aliasOf` 或 `lod0 === null`。
8. `manifest.pilot.json` 为 5 站样板子集（`partial:true`），正式运行请用 `manifest.json`（complete:true）。

## 11. 证据索引

- `public/v2/world/qa-report.json`：`checks[]`（14 项全过，含 `lod1-excludes-ground-and-vegetation`、`lod1-bbox-retention>=0.88`、`shibapan-lod0-debris-dropped`、`lod0-override-names-valid`）、`clipSeamAnalysis[]`（15）、`clipDecision`、`baseElevationVsDem[]`（26）、`perStop[]`（26）、`trail`。
- `public/v2/world/trail.json`：873 点 `centerlineWorld`、`rowDistances`、`stopSamples`。
- `public/v2/world/terrain-anchors.json`：地形混合 hint。
- `data/v2/world-placement.json`（placement-auditor）+ `docs/v2/M8_PLACEMENT.md`。
- `scripts/v2/world-assets/`：`glb.mjs`（GLB subset/world bake）、`terrain.mjs`（DEM 采样）、`lod1.mjs`（简化）、`trail.mjs`、`seam.mjs`、`validate.mjs`、`material-colors.py`、`material-colors.json`。
- 校验命令：`node scripts/v2/world-assets/validate.mjs` → `ok:true, checks:28281, fails:[]`（stops 26, self 23, alias 3, lod0 23 个/2,185,440 tris, lod1 23 个/158,382 tris, trail 21,648 tris, trailMaxDev 0.2802 m）。
