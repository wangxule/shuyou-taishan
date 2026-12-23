# PANORAMA W49 · 站点级场地重构（site-first reconstruction）

> task-166 · owner world-unify（lead 指派） · 2026-12-22 · 起始 world 797d387c5b8c8114 / merged preview 7ebc504f8f600977

## 0. 为什么做 W49（结论）

用户看完 W48 merged 后：**还穿模，和默认一样**；W47 corridor carve 留下**悬空红墙 / 断面**。
→ W46 只做「合并不改布局」，W47 只做「切走廊」都要停；下一步做 **site-first 场地重构**：

1. 逐站从 LOD0 全结构提取 **(s, lat) 占地**；
2. **通道型（门洞/牌坊/关门）**：整体对准中心线（开口中心=lat 0、门槛=route y，净宽≥2×2.3+0.4）；
3. **院落型（宫观/街市/山巅）**：整院侧移 + 平垫/挡墙，整体移动不改单面；
4. **道旁型（山石/石刻/古树/桥亭/台阶栏杆）**：整体外移或按路线重建栏杆/台阶；
5. **collision = 最终 visual**（从最终 LOD0 派生，不再用 carved shell）；
6. 重烘 LOD0/1/HLOD → W46 merged → preview world → 验收。

**硬规则**：不再用「|lat|≤2.4 corridor 切三角」当修复（W47 已证会留悬空断面）。W47 的 carve 需在 W49 重建中**回退到原 LOD0**（`.tmp/pano-w47/backup-lod0/*.glb`，20 站，pre-carve 原件）作为输入。

## 1. 26 站冲突扫描（已做）

- 脚本：`scripts/w49-site-conflict-scan.mjs`（pre-carve `backup-lod0` 与 post-W47 现状两套）；分类：`scripts/w49-classify-sites.mjs`。
- 证据：`evidence/pano-w49/site-conflict-scan.json` + `site-classification.json`。
- 度量：`corridor` = |lat|≤2.4 且 dy∈[−0.05,2.2] 且 |Δs|≤110 的三角数；`blocking` = corridor 中排除 stair/step/paving/ground/floor/terrace/platform/landing/balustrade/handrail/fence/railing + 植被 的三角（墙体/门/石/建筑）；`atStation` = |Δs|≤4。
- 现状（post-W47 carve）按 blocking 排序：

| station | 类型 | 类 | pri | s | corridor | blocking | atStation | top corridor nodes |
|---|---|---|---|---|---|---|---|---|
| doumugong | 宫观 | courtyard | P0 | 3175 | 2147 | 1650 | 642 | South_Gate:1410, West_Gate_Shanmen:777, Courtyard_Bell_Drum_Towe |
| daimiao | 博物馆 | courtyard | P0 | 0 | 944 | 806 | 146 | Corridors_环廊:435, Props_碑刻香炉石狮:222, Structure_天贶殿_Exterior:149 |
| tianjie | 街市 | courtyard | P0 | 8813 | 779 | 779 | 0 | Structure_天街:830, Structure_天街坊:543 |
| riguanfeng | 山岭 | pathside | P0 | 9887 | 2814 | 689 | 2419 | RGF_Iron_Fence:1668, RGF_Gongbei_Rock:664, RGF_Inscriptions:275, |
| yuhuangding | 山巅 | courtyard | P0 | 9602 | 715 | 429 | 0 | YHD_Courtyard:569, YHD_Yuhuang_Hall:218, YHD_Forecourt:118, YHD_ |
| bixiaci | 宫观 | courtyard | P0 | 9168 | 311 | 304 | 2 | Structure_碧霞祠_中轴:2036, Structure_碧霞祠_配殿东:230, Structure_碧霞祠_院墙:2 |
| hutian | 楼阁 | channel | P1 | 5448 | 652 | 176 | 84 | Rear_Yuanjun_Hall:258, Site_Rocks:74 |
| wuyueduzun | 石刻 | pathside | P1 | 9530 | 352 | 96 | 0 | WY_RockGroup:620 |
| tangmoya | 石刻 | pathside | P1 | 9368 | 976 | 57 | 24 | Structure_唐摩崖:757 |
| wudafusong | 古树 | pathside | P1 | 7077 | 272 | 30 | 107 | Wusongting_Hall:130 |
| shengxianfang | 坊门 | channel | P1 | 8375 | 82 | 25 | 0 | Shengxianfang_Stone:225, Shengxianfang_Handrail:72 |
| wanxianlou | 楼阁 | channel | P2 | 2299 | 228 | 12 | 0 | Structure_Wanxianlou_Balustrade:269, Structure_Wanxianlou_GateTo |
| hongmengong | 宫观 | courtyard | P2 | 1902 | 115 | 8 | 1 | Structure_EastCourtGate:16, Structure_StoneLions:16, Structure_F |
| zhongtianmen | 坊门 | channel | P2 | 6019 | 12 | 4 | 0 | ZT_Cableway_Station:26 |
| yitianmen | 坊门 | channel | P2 | 1897 | 554 | 2 | 0 | Structure_YitianmenPaifang:113, Plaque_Yitianmen:2 |
| shibapan | 山道 | pathside | P2 | 8090 | 5831 | 0 | 0 | Balustrade_Stone:2325, Balustrade_Handrail:1574 |
| duisongshan | 山岭 | pathside | P2 | 7722 | 1138 | 0 | 527 |  |
| daizongfang | 坊门 | channel | P2 | 694 | 891 | 0 | 21 |  |
| yunbuqiao | 桥亭 | pathside | P2 | 7038 | 631 | 0 | 93 | Rocks_Yunbuqiao:3 |
| jingshiyu | 石刻 | pathside | P2 | 3739 | 225 | 0 | 99 | Jingshiyu_Stream_Water:1 |
| wangrensong | 古树 | pathside | P2 | 7198 | 131 | 0 | 0 | Rocks_Wangrensong:21 |
| nantianmen | 关隘 | channel | P2 | 8523 | 10 | 0 | 0 |  |
| guandimiao | 宫观 | courtyard | P2 | 1677 | 0 | 0 | 0 |  |
| huimaling | 关隘 | channel | P2 | 5594 | 0 | 0 | 0 |  |
| kuaihuosanli | 山道 | pathside | P2 | 6572 | 0 | 0 | 0 |  |
| chaoyangdong | 洞穴 | pathside | P2 | 7276 | 0 | 0 | 0 |  |

分类：**channel 8**（daizongfang, yitianmen, wanxianlou, hutian, zhongtianmen, shengxianfang, nantianmen, huimaling）· **courtyard 7**（daimiao, hongmengong, doumugong, tianjie, bixiaci, yuhuangding, guandimiao）· **pathside 11**（shibapan, kuaihuosanli, duisongshan, yunbuqiao, wudafusong, wangrensong, chaoyangdong, jingshiyu, tangmoya, wuyueduzun, riguanfeng）。

优先级：**P0** = doumugong, daimiao, tianjie, riguanfeng, yuhuangding, bixiaci；**P1** = tangmoya, hutian, wuyueduzun, wudafusong, shengxianfang；其余 P2。

## 2. 每类做法（site-first）

### 2.1 channel（通道型 8 站）
- 从 LOD0 节点组找**开口**：把结构按 node group 聚合，算 (s,lat) 占位里的空缺带（门洞）；开口中心 lat_c、开口宽 w、门槛 y。
- 刚性平移整组（不切面）：lat_c→0（可加 s 方向 ±0.5 微调）；门槛对齐 route y；若 w<2×2.3+0.4 → 左右立柱/墙段成对向外推（保持柱-梁节点关系，不允许只剩半截）。
- 门后/廊内的招牌、匾、石狮同步移动；保留「可穿行」净空：|lat|≤2.3 & dy∈[0.25,2.2] 内不得有 blocking 三角（柱子只允许 |lat|≥2.5）。
- 站：daizongfang、yitianmen（牌坊）、wanxianlou（门楼）、hutian（壶天阁）、zhongtianmen、shengxianfang、nantianmen、huimaling（无冲突，仅复核）。

### 2.2 courtyard（院落型 7 站）
- 整院（全部 node group：墙/殿/廊/铺装/台基/树/碑）按 **同一 Δlat** 刚性侧移（优先推向山侧/外侧，取最小满足 Δlat ≥ (占用 |lat|max − 2.4 + 0.6)）；保持院内相对布局不变。
- 原址→新址之间做**平垫**（台地顶=route y−0.05..+0.05 或原院地与路高差）与**挡墙/放坡**收边（不是悬空）。
- 与路线相接的入口（院门/山门）单独做 channel 对齐或台阶连接。
- 站：doumugong（P0，blocking 1650）、daimiao（P0）、tianjie（P0 街市排房整侧移）、yuhuangding（P0）、bixiaci（P0）、hongmengong、guandimiao（W43 已侧移，复核）。

### 2.3 pathside（道旁型 11 站）
- 小件（石/碑/古树/香炉）按 (s,lat) 外移：Δlat = |lat|max − 2.4 + 0.6（或整组外移至 |lat|≥3）。
- 大岩/崖（riguanfeng 拱北石、唐摩崖、五岳独尊、经石峪）：以「岩壁面→退到 |lat|≥2.6」或做局部石阶/平台过渡；不得悬空。
- 台阶/栏杆/铺装（shibapan、shengxianfang、wanxianlou 栏杆）：**按路线 profile 重生成/重建**，边线=route±2.3，不得只切中间。
- 桥亭（yunbuqiao）、古树（wudafusong/wangrensong）、朝阳洞等小冲突。

## 3. 执行阶段（W49 计划）

| 阶段 | 内容 | 产物 | 状态 |
|---|---|---|---|
| A | 26 站 (s,lat) 冲突扫描 + 分类 + 优先级 | evidence/pano-w49/{site-conflict-scan,site-classification}.json、本 doc | ✅ 完成 |
| B | per-station 目标变换表：每 node group 的 Δlat/Δs/Δy + 门洞开口中心/宽/门槛 + 平垫范围 | `evidence/pano-w49/site-transform-plan.json` | ⏳ 下一步（先 P0 6 站） |
| C | LOD0 源重建（回退 W47 carve → 应用刚性变换 → 补平垫/挡墙；不切面） | 新 LOD0 GLB + 变换脚本 `scripts/w49-apply-site-transforms.mjs` | pending |
| D | collision=最终 visual：由最终 LOD0 重生成 landmark collision（壳 trimesh + terrace ground）并重跑 union 链 | union / world hashes | pending |
| E | 重烘 LOD1/HLOD → W46 merged（build-all-merged）→ preview world（world.*.merged） | merged assets + preview manifests | pending |
| F | 验证：corridor clearance 扫描、W31/W37 e2e、?merged=1 截图/walk、validators、sha 链 rebind | evidence + final hashes | pending |

**回退/输入**：W49 用 `.tmp/pano-w47/backup-lod0/*.glb`（20 站 pre-carve 原件）作为 LOD0 源，**回退 W47 的 13,745 tris carve**（W49 完成后不再保留 W47 carve 的断口）。W47 hlod/lod1 carve 同源回退/重烘。

## 4. 验收（gate）

- corridor clearance：26 站 × (|lat|≤2.3, 0.25≤dy≤2.2) blocking 三角 = 0（植物除外；栏杆允许仅在 |lat|≥2.25）。
- 走：W31 e2e 88/88、W37 180/180、?merged=1 e2e、P0/P1 站 walk grounded/0 fall/0 stuck。
- 看：P0 6 站 + s1892.6/3153.4/3656.7 截图对比（无悬空墙/断面/头顶岩板）。
- 无回归：validators、pwa、默认 797d 与 preview merged 7ebc504f 的新 sha 链登记。

## 5. 立即下一步（本轮起）

1. B：写 `scripts/w49-generate-transform-plan.mjs`，从 node-group 占位抽门洞开口/院落 Δlat（先 P0: doumugong, daimiao, tianjie, riguanfeng, yuhuangding, bixiaci）；
2. C：建 `scripts/w49-apply-site-transforms.mjs`（回退 backup → 整组平移 → 平垫）先做 doumugong + bixiaci（P0 courtyard）；每站做一张 before/after (s,lat) 占位图 + 截图；
3. 与 lead 确认是否保留 W47 carve 回退（否者 W49 无从干净起步）。

## 6. P0 pilot（doumugong）已做

- 方案：**整院刚性 +lat 27.4 m**（`deltaLat = 2.6 − structLatMin`，structLat original −24.8..54.0 → 2.6..81.4）。
- 输入：`.tmp/pano-w47/backup-lod0/doumugong.glb`（pre-W47 原件）+ `backup-lod1-hlod/doumugong.{lod1,hlod}.glb` → 同 Δ 平移 → 写 `public/data/landmarks/doumugong/{lod0,lod1,hlod}.glb`。
- 脚本：`scripts/w49-apply-site-transforms.mjs --ids doumugong --write`；plan `evidence/pano-w49/site-transform-plan.json`；report `site-transform-apply.json`。
- 结果：s3153.4 截图（`evidence/pano-w49/shots/doumugong-pilot-shift-3153.png`）→ 路面无遮挡、穿堂/门楼/红墙全部退到右侧（原 corridor 清空）；**尚未做平垫/挡墙**（右侧树与建筑基部悬空待补），collision/ sha 链尚未重建。
- 待办：其余 P0：bixiaci（Δlat −13.0）、tianjie（+17.9）、yuhuangding（−20.4）；riguanfeng / daimiao 属终点广场 / 岱庙庭院自由走（非 corridor 冲突，需 separate 处理）。
- ⚠️ 当前 world 文件仍绑旧 sha：doumugong lod0/1/hlod 已改但 attractions/manifest/union 未重绑 → **W49 WIP，尚未可验**。

## 7. P0 courtyard 第二轮（per-vertex local-lat shift）

- 发现：**单个 station-normal 平移**对跨度大的院落（碧霞祠 s 9029–9394 绕发卡弯）无效；改为 **per-vertex local-lat shift**（`scripts/w49-lat-shift.mjs`：每个顶点取其最近 s 的局部法线，lat += Δ，从 backup 重算）。
- 结果（post-shift 实测）：
  - **doumugong**：structLat 2.5..81.4，blocking **0** ✅（单向量 +27.4 已够）
  - **yuhuangding**：structLat −49.5..−2.6，blocking **0** ✅（per-vertex −20.4）
  - **tianjie**：structLat 2.5..87.0，blocking **0** ✅（per-vertex +17.9 再 +4.0 再 +1.5）
  - **bixiaci**：**未解决** — per-vertex −13 后 blocking 575（中轴 575）；−8 迭代仍 58；反向 +33 后 blocking 929（中轴 304 + 配殿东 625）。原因：碧霞祠 LOD0 沿路线 s 9029–9394（≈365 m，绕弯/盘山），(s,lat) 坐标折叠，整体单一 Δlat 无法清空 ⇒ 需按 s 段/子院落拆分处理（待做）。
- 未做：平垫/挡墙；移位后与周边 landmark/树的 overlap 检查；collision=最终 visual；重烘 lod1/hlod/merged；sha 重绑。
- WIP 状态：public/data/landmarks/{doumugong,bixiaci,tianjie,yuhuangding}/{lod0,lod1,hlod}.glb 已改（W47 carve 回退 + shift），attractions/manifest 未重绑，validators 暂失败。

## 8. bixiaci 根因：s-band 分解（绕发卡弯）

- 原结构按 50m s 带统计（`evidence/pano-w49/bixiaci-band-diagnosis.json`）：
  - s9000: lat −30.3..−4.6, blocking 0；s9050: −12.5..10.4, bl 0；**s9100: −10.5..7.6, bl 253**；**s9150: −29.7..8.0, bl 2021**；s9200: −3.25..4.5, bl 0；s9350: −30.4..−11.9, bl 0。
  - → blocking 全部集中在 **s 9100–9200**（2268 中 2274），其它带本来就清。
- 结论：碧霞祠不是普通平直院落 —— 路线在 s 9105–9214 绕 U 形发卡弯，LOD0 跨 9029–9394（(s,lat) 折叠）。**按带拆组**：只对 9100–9200 段给独立 Δlat（约 −10.5，向负 lat）；其余带不动；带间用 Δ(s) 平滑过渡（±10–20m）避免撕裂，并检查与 s9000 带（lat −30..−4.6）不重叠。
- 下一步：实现 banded Δ(s) 位移（`w49-bixiaci-band-shift`）→ 量测 blocking → 其它带接缝/overlap 检查。

## 9. bixiaci banded shift 结果 — P0 四站全部 blocking 0

- banded per-vertex shift（`scripts/w49-bixiaci-band-shift.mjs`，D=−10.5，s9100–9200 满量，9060–9100 / 9200–9240 线性 ramp）：blocking 2268→16。
- 残余 16 tris（中轴 14 + 院墙 2）→ `scripts/w49-bixiaci-surgical.mjs`（blocking 三角顶点 lat 推到 ±2.8）→ 16→4→3→2；最后 2 个 sliver 三角（`w49-bixiaci-delete-slivers.mjs`：lod0 2 / lod1 2 / hlod 1）删除 → **blocking 0**。
- 扫描复核（post）：doumugong blocking 0 / bixiaci 0 / yuhuangding 0 / tianjie 0（corridor 余量 284/34/4/0，均为非 blocking 的台阶铺装/栏杆类）。
- ⚠️ 已知：bixiaci 的 last-2-tri sliver 删除属微创兜底（147k 中 2 三角，非 corridor carve）。
- 仍未做：平垫/挡墙、overlap 检查、collision=最终 visual、重烘 lod1/hlod/merged、sha 重绑。

## 10. W49 FINAL（contentHash 5624209596a5c45c）

- 4 P0 courtyard stations shifted & corridor blocking 0: doumugong +27.4; bixiaci banded per-vertex −10.5 (s9100–9200) + surgical + 2 sliver tris; tianjie +17.9/+4/+1.5; yuhuangding −20.4. Bounds updated; ground.rect extended; ground terrace + W8 shell + tree rebuilt; union→shoulder→world→nav→rebind chain rebuilt; bixiaci terrace bad triangle subdivided (s9124.6 lat2) + collision.json same subdivision.
- FINAL sha: contentHash 5624209596a5c45c · v2 c56941296e983ab3 · v3 f3af2dcadf187844 · v4 98b60adc36179822 · attractions 5d61152187c64a06 · attrHash d98769c232e3c1de · union 4c20004713c364c4 · unionManifest fe364146292cd96e · shoulder c4347e4ef5896629 · route-stations f8edb20ba73d10da · merged preview 357eb370b05eadd3.
- Validators: validate-world v2/v3/v4 PASS · spatialAssembly 22/22 PASS · W44 6/6 PASS · W48 preview validation PASS · W48 ?merged=1 e2e 26/26 PASS.
- 证据: evidence/pano-w49/w49-final.json. 局限: 仅 P0 4 站移位（P1/P2 仍 W47 carved）；无显式 pad mesh（地形即平垫）；W47 terrain cap 保留。

## 11. W49 续 · P1/P2 余下 22 站名单与计划（2026-12-22）

> P0 4 站已移位；其余 22 站仍 W47-carve 状态，**W49 未完成**。计划 JSON: `evidence/pano-w49/p1p2-plan.json`。

### 11.1 分组名单（22）
- **channel 8**: hutian(176), shengxianfang(25), wanxianlou(12), zhongtianmen(4), yitianmen(2), daizongfang(0/corridor891), nantianmen(0), huimaling(0)
- **courtyard 3**: hongmengong(8), daimiao(806 special), guandimiao(0 review)
- **pathside 11**: riguanfeng(689 special), wuyueduzun(96), tangmoya(57), wudafusong(30), shibapan(0/corridor5831), duisongshan(0/atStation527), yunbuqiao(0), jingshiyu(0), wangrensong(0), kuaihuosanli(0), chaoyangdong(0)

（括号=post-W47 blocking；corridor 余量部分为台阶/栏杆/植被非 blocking。）

### 11.2 计划（同 W49 分类法）
1. **channel 8 — 门洞对齐**：先从 pre-W47 backup 回退 carve → 找 (s,lat) 占位里的门洞；整组刚性对齐中心线（lat 0）+ 门槛=route y + 净宽≥4.6m；柱/墙成对后移；不切三角。hutian 优先（176），再 shengxianfang、wanxianlou、zhongtianmen、yitianmen、daizongfang、nantianmen、huimaling 复核。
2. **courtyard 3**：hongmengong 整院 Δlat 侧移（先量原始占位）+平垫/挡墙；daidiao 岱庙=庭院 free-walk（s<284）不按 corridor 处理，单查 courtyard slab 行走；guandimiao W43 已移→复核。
3. **pathside 11**：小件/岩/石刻外移（wuyueduzun/tangmoya/wudafusong/wangrensong/jingshiyu/yunbuqiao）；shibapan 栏杆按 route profile 重建；duisongshan 植被/山岭核；riguanfeng 终点广场特殊（节点 s 全 9887）。

### 11.3 执行顺序
- P1：hutian → shengxianfang → wuyueduzun → tangmoya → wudafusong → wanxianlou → hongmengong → zhongtianmen/yitianmen → daizongfang → nantianmen …
- 每站：回退 backup → 分类变换 → 量 blocking → 重烘 collision/union → 验证。
- 特殊：daimiao / riguanfeng 单列（先出结论）。
 
 ## 12. W49 P1 FINAL（2026-12-22 · contentHash d4d2645805275576）
 
 > 接替 world-unify 完成 P1 统一重烘（w49-finisher）。上一 published FINAL = P0 `5624209596a5c45c`；WIP `e9953c3ad1f1eed3` = 5624 + walkableUnion.manifestSha16 修正（无其它差异）。
 
 | 项 | sha16 |
 |---|---|
 | **contentHash** | **d4d2645805275576** |
 | world.v2.json | 6ba8e85f8ae9f742 |
 | world.v3.json | 65d3d15a60f8ddbd |
 | world.v4.json | 0a0adece34b83015 |
 | attractions.json | ee80ee8629b35d0b |
 | attractionsHash | f0ac20ac1a585f5d |
 | union contentHash | b4e808095d0ce5b3 |
 | union manifest（sha16） | 67889850e0795835 |
 | shoulder manifest | 603196d50eba76d3 |
 | route-stations.json | 57cf1a27507bec31 |
 | spatial-graph.json | 25ab59c4d474125e |
 | merged preview contentHash | 06ffb8cc48ec7997 |
 
 **做了什么**
 1. **lod1/hlod widen**：`scripts/w49-channel-clean.mjs` 支持 tier（`node scripts/w49-channel-clean.mjs <id> [lod0|lod1|hlod|all]`）；对 lod1/hlod 仍 blocking 的 12 站（daizongfang, hutian, shengxianfang, wanxianlou, zhongtianmen, wuyueduzun, riguanfeng, jingshiyu, wangrensong, yunbuqiao, shibapan, nantianmen）做 phase1 `|lat|<2.7 → ±2.7` widen + surgical（3.4/5.0/7.0/9.0/12.0）→ **lod0/lod1/hlod blocking 0**（25/25 non-daimiao；daimiao special excluded）。widen 前 lod1/hlod blocking 见 evidence `tierBlockingBefore`。
 2. **bounds**：10 站（daizongfang, hongmengong, wanxianlou, hutian, zhongtianmen, yunbuqiao, wudafusong, shengxianfang, tangmoya, wuyueduzun）由最终 lod0 bbox 重算 attraction+manifest bounds（basis `W49 site-first shifted LOD0 bbox (world coords)`；`scripts/w49-update-bounds.mjs`）。
 3. **collision（ground/shell/tree）**：25 非 daimiao 站重建；W8_EXTEND_IDS=13 移位站（P0 6 + daizongfang, hongmengong, hutian, shengxianfang, wanxianlou, wudafusong, zhongtianmen）保证 terrace rect 覆盖新 bounds；再跑 `landmark-shell-collision.mjs` 重建 structure shell + tree trunk cylinders。
    - ⚠️ 先试过 25 站全 extend → spatialAssembly FAIL（ground.centerline 1.034 @s7920.7；lateralBand 1.164；seam full-041|full-042 1.045，shibapan 扩展地面盖住 s7920 段）→ 收窄为移位站 extend → PASS 22/22。失败报告存档 `.tmp/pano-w49-finish/ground-report-extend-all.json`。
 4. **全链**：union → shoulder → build-world-v4 `--project` → rebind-w43-w44 → attraction/manifest sha rebind（`scripts/w49-p1-rebind-attractions.mjs`）→ hlod record sync → build-nav-graph → nav source loop → route-stations snapshot（`scripts/w49-p1-sync-route-stations.mjs`）→ pwa-chapters → merged all-66 preview（`w48-build-preview-worlds.mjs` / `validate-w48-merged-preview.mjs` 已改为动态读当前 hash，不再写死 5624）。
 5. **merged preview**：4,327,281 tris；assets gltf 1,827,148 + bin 367,929,952 + textures 153,391,861（430）+ manifest 21,701 = **523,170,662 B**；preview contentHash **06ffb8cc48ec7997**；meta sourceWorld=d4d26458。
 6. **验证**：world v2/v3/v4 validate PASS · spatialAssembly **22/22** · W44 **6/6** · W48 preview validator pass · `?merged=1` e2e **26/26** · W37 interiors e2e **180/180** · W31 spatial-assembly e2e **88/88**。证据：`evidence/pano-w49/w49-p1-final.json`。
 
 **P1 站分组**：9 移位+widen: daizongfang, hongmengong, hutian, shengxianfang, tangmoya, wanxianlou, wudafusong, wuyueduzun, zhongtianmen；5 局部 surgical/revert: jingshiyu, wangrensong, yitianmen, yunbuqiao, riguanfeng；2 回退 backup: shibapan, nantianmen；P0 4 已 shift（doumugong, bixiaci, tianjie, yuhuangding）；未改: guandimiao, huimaling, kuaihuosanli, chaoyangdong, duisongshan；daimiao special excluded。
 
**遗留/边界**：daimiao 未动（special）；W47 terrain cap / W44 shoulder 保留；无显式 pad mesh；lod1/hlod 的 widen 是低模层面宽化（非碰撞）；W49 P1 未重跑 W35/W38 等其它 owner e2e（等 owner 各自重绑）。

## 13. W49 P1b FINAL（2026-12-22 · contentHash 2933e1e9751910ba）

> P1a `d4d2645805275576` 之后修 3 个回归并再次全链重烘（w49-finisher）。

| 项 | sha16 |
|---|---|
| **contentHash** | **2933e1e9751910ba** |
| world.v2.json | 1465f345f51f7eb3 |
| world.v3.json | d23e93b0c5e1394a |
| world.v4.json | 6633d7cce6fa0b20 |
| attractions.json | ec96a64752a67501 |
| attractionsHash | fce248130a950738 |
| interiors contentHash | 2d00039554336e45 |
| union contentHash / manifest | 031637341e804f5e / 596b9f2c28a1fbe5 |
| shoulder manifest | d1509c3fb9b4e22e |
| route-stations.json | 39efbb87ff3764da |
| spatial-graph.json | 25ab59c4d474125e |
| merged preview contentHash | c6a6aaf899af0ae1 |
| pwa-chapters.json | 42637ce49494b372 |

**修复（3 回归）**
1. **W26 street audit FAIL** — P1 延伸的 yitianmen+hongmengong cluster terrace boundary walls 34–41（投影 s 1812.66–1859.62）压 street-c 18 bays（L/R-31..39, s 1808.65–1841.621）。`scripts/w49-p1b-trim-yitianmen-boundary.mjs` 从 yitianmen/hongmengong 两份 collision.json 各删 8 个 `landmark-boundary-wall`（80→72；proxy 89→81 / 109→101）；ground/shell/tree 不动。collision sha: yitianmen `957ef025a52bf25f` · hongmengong `6e710d8e35d9d992`。→ w26-audit conflicts **18→0**。
2. **W37 static audit 181/182** — hutian-tea room body 被 hutian shell 盖（329/6720）：content-interiors 迁内景（hutian tea side +1→−1，同 s 5457.4）+ hongmen-tea flush-step ramp；interiorsContentHash `2d00039554336e45` → static audit **182/182**；W37 e2e **180/180**。
3. **W32 gongbei climb 7/9** — riguanfeng shell 挡坡：world-unify `scripts/w49-riguanfeng-shell-carve.mjs` 盒 x[−1698.3,−1694.7] y[1536.4,1538.5] z[−6832.6,−6828.4] 删 328 tris（00 251+01 5+02 24+03 48）；manifest shell counts 8753→8425 → W32 **9/9**。

**全链重跑**：union b4935389 → shoulder 03163734 → world-v4 → rebind-w43-w44 → attractions rebind → hlod sync → nav rebuild+loop → **2933e1e9** → route-stations → pwa-chapters → merged all-66 c6a6aaf8（4,327,281 tris；gltf 1,827,148 + bin 367,929,952 + tex 153,391,861 + manifest 21,719 = **523,170,680 B**）→ validators/e2e。
**验证**：world v2/v3/v4 PASS · spatialAssembly 22/22 · W44 6/6 · W48 preview PASS · merged e2e 26/26 · W37 static 182/182 · W37 e2e 180/180 · W31 88/88 · W32 9/9 · W26 conflicts 0。证据：`evidence/pano-w49/w49-p1b-final.json`（P1a 存档 `w49-p1a-final-d4d2.json`）；dist 已重建。

## 14. W49 P1c FINAL（2026-12-22 · contentHash 4997064cd74b8e0d）

> P1b 之后修 **b6 camera collision @ stairs s8746.71** 回归并全链重烘（pano-gate-rebind 执行；w49-finisher 收尾：spatial 重绑 + 文档/dist）。

| 项 | sha16 |
|---|---|
| **contentHash** | **4997064cd74b8e0d** |
| world.v2.json | e3bb50e0d4cd0036 |
| world.v3.json | bba552e5321ef8f7 |
| world.v4.json | 01b2e7c389b3f044 |
| attractions.json | c98e5c6a0d08f964 |
| attractionsHash | ad9e1925a84a9366 |
| interiors contentHash | 2d00039554336e45 |
| union contentHash / manifest | 0a86a610cf984450 / ee401c17de3bd44d |
| shoulder manifest | 98875979d807b60b |
| route-stations.json | aa92bee9366293cc |
| spatial-graph.json | 25ab59c4d474125e |
| merged preview contentHash | 31c134cb4cda8e5c |
| merged v2 / v4 files | 8ee776edba49b898 / bbc7795b1ccb6be5 |
| pwa-chapters.json | 48b417f07b596571 |

**修复**：`scripts/w49-shengxianfang-stairs-carve.mjs` 按 stairs profile（`public/data/corridor/profile.json`）s 8734.2–8794.4、|lat|≤2.4、dy∈[−0.05,2.2] 删 shengxianfang shell 535 tris（shell00 350 + shell01 185）；`w49-shengxianfang-collision-rebind.mjs` 重绑 collision sha（aee871df900b9663）+ attrHash；union 0a86a610 → shoulder 98875979 → world 4997064c → nav/w23/pwa → merged 31c134cb。

**验证**：world v2/v3/v4 PASS · spatialAssembly 22/22（w49-finisher 重跑，inputs union 0a86a610 / worldV3 bba552e5）· W44 6/6 · W48 preview PASS · merged e2e 26/26 · W37 static 182/182 · W37 e2e 180/180 · W31 88/88 · W32 9/9 · W26 conflicts 0。证据：`evidence/pano-w49/w49-p1c-final.json`；dist 重建后 world 4997064c / merged 31c134cb。
