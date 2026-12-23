# PANORAMA P1 批量 batch2 · 其余 21 景全部接入（万仙楼 → 日观峰）

> 2026-12-20 · pano-batch1（task-102）· 用 batch1 的 pipeline 把 contract-only 的 21 站全部导入；world.v3 additive only，**contentHash `a4d255d335514a7f` 未变**。
> 结论：**26/26 站可 enterStation / 可 tour（arrival+hero+精选旧站机位）；26/26 collision 就绪（估算障碍，1828 proxies）；26/26 LOD0/LOD1 ready；panorama-e2e 扩到 26 站（见 §9），unit 843/841 pass，gate 33/33 PASS，validate-world PASS，batch check 219/219 PASS。**

## 0. TL;DR

| 项 | 值 |
|---|---|
| 新接入站（21） | wanxianlou, doumugong, jingshiyu, hutian, huimaling, zhongtianmen, kuaihuosanli, yunbuqiao, wudafusong, wangrensong, chaoyangdong, duisongshan, shibapan, shengxianfang, nantianmen, tianjie, bixiaci, tangmoya, wuyueduzun, yuhuangding, riguanfeng |
| world.v3 | **891,509 B** / sha256 `b623c0a892dc6e0ffa793d5c73254a7be20fb0f866f4c7c1e1e1b321c139ef75` / contentHash **`a4d255d335514a7f`（未变）** / attractionsHash `3b77edeebb08b7d3` |
| attractions | `{ready:1, partial:25}`；**visitable 26**；views 52（arrival 26 / hero 26）；lod0 ready 26；lod1 ready 26；hlod ready 1（daimiao）/ missing 25；**collision ready 26** |
| collision | 26 站 1828 proxies = daimiao 298 + batch1 82 + **batch2 1448**（2m 栅格 + route carve 估算障碍盒） |
| LOD | 18 站 legacy world-baked LOD0/LOD1 逐字节拷贝；shengxianfang/nantianmen（旧 aliasOf=shibapan）自烘自有 LOD；shibapan 用 M9-warped legacy LOD |
| 运行时 | 26 站全部可 `enterStation` → guided/arrival；每站 arrival LOD0；LOD far→LOD1→near→LOD0；`tour.exit()` 后可沿路线走 3 m（riguanfeng 是 sMax，反向走 3 m）；0 fall |
| 新运行时改动 | `landmarkRuntime.ts`：per-attraction `lod0DistanceM` floor（8 站 wide/long 站，见 §6）；其余 enterStation/index 已是通用（batch1 已改） |
| 测试 | unit **843 tests / 841 pass / 0 fail / 2 skipped**；attractionContract 14/14；panoramaRuntime 12/12；**panorama-e2e 438/438 PASS（26 站全量，0 console/page errors，85 截图）**；gate 33/33；batch2 check 219/219 |
| 回归 | d-mainline 450/450 · pano-config-ui 53/53 · avatar-app 52/52 · c-slice 308/308 全 PASS（§9.1） |
| 未做 | 21 站 hlod 仍 missing → partial；collision 估算（无地坪/围墙）；bixiaci lod0 252,554 tris >200k 预算（旧资产原样）；jingshiyu 4096 贴图（旧资产原样）；未 gate 重绑、未 git |

## 1. 新增 / 修改文件

| 路径 | 说明 |
|---|---|
| `world-src/landmarks/<21个>/source.glb` + `manifest.json` | 旧站 source 逐字节拷贝 + P1 batch2 manifest |
| `public/data/landmarks/<21个>/lod0.glb` `lod1.glb` `collision.json` | world-baked LOD（18 拷贝 + 2 自烘 + shibapan warped 拷贝）+ 估算障碍 collision |
| `scripts/landmark-import-batch2.mjs` | batch2 import：audit / `--write` / `--check`（21 站；含 alias 自烘、warp 处理、curated views、lod0DistanceM override） |
| `scripts/landmark-collision-batch2.mjs` | batch2 估算障碍生成（2m 栅格 + 按「网格内全部 route 样本」carve；修正了 batch1 用固定 ±35 m 窗口会漏 carve 的问题） |
| `evidence/panorama-p1-batch2-audit.json` | 21 站审计（21×16 checks 全 PASS） |
| `evidence/panorama-p1-batch2-check.json` | `--check` 219/219 PASS（合并后 world 绑定） |
| `evidence/panorama-p1-batch2/collision-report.json` | 21 站障碍栅格统计 |
| `evidence/panorama-p1-batch2/panorama-e2e.json` + `shots/` | 26 站 e2e + 截图（见 §9） |
| `docs/plans/PANORAMA-P1-BATCH2.md` | 本文 |
| `src/attractions/landmarkRuntime.ts` | **per-attraction LOD0 floor**：`LandmarkStationView.lod0DistanceM = max(全局设置, attraction.lod0DistanceM)`；`applyLod`/`setLod0DistanceM` 使用它 |
| `src/attractions/attractionRegistry.ts` / `tourDirector.ts` / `game/app.ts` | 未改（batch1 的 `tourExtraViewIds` / `currentView->tourViews` / 多站 collision 已通用） |
| `world-src/panorama/attractions.json` → `public/data/world.v3.json` | 21 manifest merge + restage；attractionsHash `0e4800ec… → 3b77edeebb08b7d3`，contentHash 不变 |
| `tests/unit/attractionContract.test.mjs` | 26 全 merged：byStatus `{ready:1,partial:25}`、views 52、collision 26；负例改用 merged 站（无 contract-only 了） |
| `tests/unit/panoramaRuntime.test.mjs` | 26/26 visitable；batch2 21 站 tour views 循环；per-attraction threshold 断言；合成 views=[] registry 的 not-visitable 负例 |
| `tests/panorama-e2e.mjs` | 26 站全量：M 段 batch2 21 站 × 14 项（enter/arrival/hero/extras/wrap/walk/LOD switch）；计数 5→26；contract-only 负例 → unknown-station 负例 |
| `evidence/p0-panorama-contract/*` | stage-world-v3 自动重写 |

未改：world.v2、route-stations、full-profile、旧站、daimiao manifest（pano-lod-hlod final 已在手）、batch1 的 4 站数据（除统一 restage）。

## 2. 21 站一览（post-P2 s；views / LOD / collision / lod0 override）

| id | s | anchor (x,y,z) | arrival | hero | tour extras | lod0 / lod1 tris | collision proxies | lod0DistanceM override |
|---|---:|---|---|---|---|---:|---:|---:|
| wanxianlou | 2304.79 | -399.77, 295, -2143.89 | aerial | 万仙楼·西南仰望 | detail, north | 31756 / 11784 | 9 | — |
| doumugong | 3180.75 | -735.25, 380, -2923.02 | overview | 斗母宫·西山门与香炉（人视） | detail, mainhall, northcourt | 133050 / 6636 | 104 | 71 |
| jingshiyu | 3744.53 | -623.44, 452, -3363.72 | valley | 经石峪·石坪《金刚经》全景（东南俯瞰） | sutra, pavilion, approach | 77570 / 1652 | 130 | — |
| hutian | 5453.97 | -1401, 665, -4395.02 | aerial | 壶天阁·盘道仰望（略俯） | detail, oblique, yuanjun | 42784 / 3912 | 53 | — |
| huimaling | 5600.58 | -1515.97, 669, -4511.92 | arch_front | 回马岭石坊 · 自南来盘道仰看 | plaque, lookback, poem | 60090 / 5798 | 51 | — |
| zhongtianmen | 6025.56 | -1441.45, 843, -4891.01 | arch_front | 中天门广场全景 | plaque, cien, cableway | 87838 / 5424 | 77 | — |
| kuaihuosanli | 6584.40 | -1525.54, 840, -5279.13 | overview | 快活三里缓坡盘道 · 南望北 | zhanyunjian, yuyequan, cliff | 53174 / 668 | 194 | 84 |
| yunbuqiao | 7050.76 | -1609.62, 892, -5667.26 | overview | 云步桥 · 云桥飞瀑（东南望西北） | waterfall, bridge_detail, zhuoquan | 60050 / 2848 | 66 | — |
| wudafusong | 7089.86 | -1624.58, 914, -5710.39 | overview | 五大夫松 · 石坊与五松亭 | gate_detail, pines, hall | 75322 / 3402 | 42 | — |
| wangrensong | 7210.10 | -1690.01, 920, -5736.16 | path | 望人松 · 招手枝与华盖 | wide, arm_detail, overview | 19648 / 2000 | 46 | — |
| chaoyangdong | 7288.46 | -1757.41, 1000, -5741.63 | cave_front | 朝阳洞 · 御风崖与万丈碑 | interior, stele | 95994 / 9180 | 39 | — |
| duisongshan | 7734.41 | -1887.12, 1110.3, -6135.26 | pines | 对松山 · 谷口侧望 | inscriptions, hero, overlook | 86834 / 644 | 261 | 86→**null** |
| shibapan | 8103.05 | -2186.4, 1165.8, -6468.8 | kaishan | 不紧不慢又十八 | slow18, longmen, tight18, overview, lookback, nantianmen | 114595 / 13680 | 73 | 267 |
| shengxianfang | 8387.91 | -2262.2, 1342.5, -6651.3 | lookback | 升仙坊 · 盘道仰望 | detail_plaque, detail_roof, tianmen_yunti | 34816 / 2208 | 43 | — |
| nantianmen | 8536.26 | -2359.8, 1416, -6740.7 | three_quarter | 南天门 · 紧十八仰望 | detail_plaque, detail_mokongge, overview | 38501 / 5548 | 35 | — |
| tianjie | 8826.51 | -2168.13, 1450, -6734.48 | aerial | 天街 · 天街坊与崖边街肆 | street, sea, fang | 65192 / 4544 | 53 | 71 |
| bixiaci | 9182.86 | -1937.64, 1477, -6754.47 | aerial | 碧霞祠 · 自南俯瞰中轴 | shanmen, hall, courtyard | 252554 / 18436 | 26 | 75 |
| tangmoya | 9382.70 | -1900.32, 1490, -6809.97 | context | 唐摩崖·大观峰南向崖壁 | side, detail, title | 45324 / 1602 | 12 | — |
| wuyueduzun | 9544.84 | -1897.8, 1511, -6884.29 | aerial | 五岳独尊 · 正面人视 | detail, group, clouds | 15706 / 7184 | 23 | 71 |
| yuhuangding | 9616.76 | -1935.38, 1532.7, -6914.75 | approach | 玉皇顶 · 玉皇庙全景 | gate, courtyard, panorama | 42266 / 2206 | 63 | — |
| riguanfeng | 9903.32 | -1697.49, 1534, -6827.6 | overview | 日观峰 · 拱北石 | detail, sunrise, corridor | 35670 / 2812 | 48 | — |

（`—` = 无 override，用全局 60 m；表中的 `duisongshan 86→null` 是修正：早先 arrival=overlook（75 m）需要 86 的 floor，后来 arrival 改为 pines（31.6 m）后 ≤60，override 已清为 null。）

## 3. s / anchor / stationAnchor

- 全部用 **post-P2** `route-stations.json` 的 s；`stationAnchor` 由 `sampleFullProfile(profile, s)` 重采样；`elevationM` = route-stations.altitudeM；`navigation` 沿用 placeholder 的 gate-valid 值（重算结果一致）。
- anchor = legacy manifest anchor（== inventory.anchor）。18 个非 warp 站 anchor 与 placement anchor 相同；**M9 warp 的 3 站**（shibapan, shengxianfang, nantianmen）的 manifest anchor 是 **post-warp** 锚点（placement anchor 是 pre-warp），`anchorDecision.anchorMatchesPlacement=false` 如实记录。
- `stationAnchor.insideWorldBounds` 对 5 站为 false（jingshiyu 的 y 低 0.74 m；kuaihuosanli x 超出 29 m；chaoyangdong y−18 m/z−3.7 m；bixiaci y 低 0.63 m；wuyueduzun y 高 13.7 m）——仅信息字段：这些站点的 stationAnchor 是 route 采样点，本来就可能落在模型 bbox 之外；arrival 用 curated 机位，不依赖它。
- `mission`/`anchorDecision` 里对 3 个 warp 站写明 M9 shibapan path-level non-rigid warp 适用（legacy world-baked LOD + camerasWorld 已 warp）。

## 4. Views（curated 旧站机位；26 站一致）

- 每站 `views = [arrival, hero]`；`legacyViews` = 旧站全部机位；`tourExtraViewIds` = 导览附加机位；`tourViews` = arrival, hero + (dedupe) tourExtraViewIds。
- **arrival 全部为 curated 旧站机位**（batch1 的结论：stationAnchor+1.65 m 眼点在这类站点被挡/在墙内/太高；batch2 统一采用 curated arrival 策略，`derivation.stationDerivedEye` 仍记录站点派生值，但不作为 arrival 相机）。
- 18 个非 warp 站：camerasWorld == layout.cameras 经 anchor+yaw（18/18 max err **0**）。
- 注：duisongshan 的 `tourExtraViewIds` 含原 `hero`（双峰松海）机位，与 contract 的 `hero` id 同名 → registry 按 id 去重，实际 tourViews = `arrival,hero,inscriptions,overlook`（4）；e2e/单测按去重后的列表。
- **shibapan**：用 legacy manifest 的 **14 个 M9-warped camerasWorld** 直接作为 legacyViews（layout 未经 warp 不可直接用）。先试了 batch1 式选择（arrival=kaishan, hero=overview），截图发现 overview 723 m 外几乎空白、tight18/lookback 也差 → 改成 **hero=mid18**，extras=slow18,longmen,tight18,overview,lookback,nantianmen。
- **shengxianfang / nantianmen**（alias+warp，自烘 own LOD）：用**自己的 layout cameras 经 anchor 变换**（5 个机位/站）作为 views；因为自烘 LOD 是 anchor 刚体变换的，比 legacy 那 2 个 warped 子集机位更一致。legacy 的 camerasWorld 子集留在 audit 的 legacyManifestStop 里。
- **截图修正**（首轮 contact sheet 发现并已改）：
  - chaoyangdong：overview 是暗崖壁 → arrival=cave_front（洞门+神龛）；extras=interior,stele。
  - duisongshan：overlook 稀疏 → arrival=pines（对松亭）；hero=hero_valley（弃用 94 m 外几乎空白的 hero=双峰松海）；extras=inscriptions,hero,overlook。
  - wangrensong：overview 稀疏 → arrival=path（望人松+盘路）；extras=wide,arm_detail,overview。
  - yuhuangding：panorama 太远 → arrival=approach（御道登山门）；extras=gate,courtyard,panorama。
  - shibapan：见上。

## 5. LOD：copy / alias bake / warp / M10

- **18 站**：legacy source + world-baked LOD0/LOD1 逐字节拷贝；source@anchor（仅 `stats.lod0Nodes` keep 子集）→ LOD0 bbox 校验：18 站最大 **1.0e-3 m**（阈值 0.01）。camerasWorld：18/18 精确一致（0 err）。
- **duisongshan**：legacy LOD0 含 M10 pine reground（`Duisongshan_Pines`/`Vegetation_Needles` 的 y 被旧 world builder 压缩 0.4 倍），所以全 bbox 差 ~13 m 属预期；**非 pine 子集 bbox err 2.344e-4 m**；manifest notes 记录。
- **shibapan**（M9 warp）：legacy world-baked LOD0/LOD1 已是 warp 后坐标 → 原样拷贝（114,595 tris / 13,680 tris）；anchor 变换校验不适用（non-rigid）；legacy `lod0ExcludedNodes` 5 个（Vegetation_Needles, Vegetation_Pines, Vegetation_Shrubs, Boulders_Outcrops, Inscriptions_Cliff）已由旧 builder 排除。
- **shengxianfang / nantianmen**（aliasOf=shibapan，warp 站）：旧 world 无自有 LOD → 用**自身 source** 经 legacy world-builder 自烘：
  - shengxianfang：keep 8 节点（drop Cube / clip `Shengxianfang_Terrain`）→ **LOD0 34,816 tris / 5,936,200 B**；LOD1 2,208 tris（lod1Keep 6, sourceTris 25,536, target 700, err 0.0384）。
  - nantianmen：keep 8 节点（drop Cube / clip `Nantianmen_Terrain`）→ **LOD0 38,501 tris / 6,772,188 B**；LOD1 5,548 tris（sourceTris 29,317, err 0.0383）。
  - 用 manifest anchor（post-warp：shengxianfang -2262.2,1342.5,-6651.3；nantianmen -2359.8,1416,-6740.7）做**刚体** world-bake；与 shibapan warped 的 Shengxianfang_Archway bbox（中心 ≈ -2262.3,-6651.35）一致。
  - `anchorMatchesPlacement=false`（pre-warp placement anchor 不同）已在 manifest 记录；inventory P0 state 仍 fix（alias-no-own-lod）。
- 17 站 lod0 < 200k；**bixiaci lod0 252,554 tris > 200k**（旧资产原样，budget.violations 记录）；jingshiyu 4096 贴图（inventory flag `texture-over-2k-budget`）原样。

## 6. 新运行时改动：per-attraction `lod0DistanceM` floor

**问题**：`landmarkRuntime` 用「相机到 anchor 距离 ≤ 60 m → LOD0」。21 站里一些站点 anchor 是整片场地中心，curated arrival 机位离 anchor 远超 60 m（shibapan 256 m、kuaihuosanli 74 m、duisongshan 75 m、bixiaci 64 m、doumugong/tianjie 60.8 m、wuyueduzun 的站点 60.6 m、yuhuangding 52 m），首轮截图显示 arrival 落到 **LOD1 顶点色代理**（shibapan 一片碎三角、bixiaci 线框状、duisongshan 浮石、kuaihuosanli 几乎空白）→ 不可接受。

**方案**：manifest attraction 级 `lod0DistanceM`（number | null）。`landmarkRuntime.ts`：
- `LandmarkStationView.lod0DistanceM = max(全局 landmarkLodDistanceM 设置, attraction.lod0DistanceM ?? 0)`；
- `applyLod` 的阈值与迟滞都用该站自己的 threshold；`setLod0DistanceM()` 会重算所有站的 effective threshold 再 `updateCamera`；
- 全局默认仍 60（daimiao/batch1 行为不变：daimiao hero 377 m → LOD1；arrival LOD0；batch1 的 far/near 测试照旧）。

`lod0DistanceM = ceil(max(arrival→anchor 距离, stationAnchor→anchor 3D 距离) + 10)`，>60 时写 manifest（否则 `null`）。最终 6 站有 override：
**doumugong 71 · kuaihuosanli 84 · shibapan 267 · tianjie 71 · bixiaci 75 · wuyueduzun 71**（audit 的 `views.lod0ThresholdCoversArrival` 对 21 站确认 threshold ≥ arrival/station + 4 m 迟滞）。

（duisongshan 曾因 arrival=overlook 需要 86、yuhuangding 63；后来换 arrival 距离变小，override 变 null。**注意** `merge-landmark-manifest` 是 overlay，不会删除旧字段 —— 故 manifest 现在总是显式写 `lod0DistanceM: null`（及 `lod0DistanceReason: null`），避免旧 override 残留；曾发现 duisongshan/yuhuangding 残留 86/63 并已修正。）

**结果**：26/26 站 arrival 全部 `activeLod='lod0'`（e2e 全量断言 `lod0Arrival` + `lod0DistanceM === threshold`）；far 点（profile 上离 anchor 最远的 s，多为 s=0）→ LOD1；回站点 → LOD0。

## 7. Collision（21 站估算障碍）

`scripts/landmark-collision-batch2.mjs`：沿用 batch1 规则（world-baked LOD0 非植被三角 → 2 m top raster；`top > anchor.elevationM + 0.8` → blocked（`distPointTriXZ(center) ≤ 0.5`）；3 m route carve；贪心合并 solid box；`bottom=min(anchor, minRouteY)−2`）。

| id | blockedRaw | carved | after | boxes | | id | blockedRaw | carved | after | boxes |
|---|---:|---:|---:|---:|---|---|---|---:|---:|---:|---:|
| wanxianlou | 87 | 36 | 51 | 9 | | shengxianfang | 163 | 8 | 155 | 43 |
| doumugong | 927 | 105 | 822 | 104 | | nantianmen | 183 | 12 | 171 | 35 |
| jingshiyu | 1304 | 250 | 1054 | 130 | | tianjie | 604 | 78 | 526 | 53 |
| hutian | 353 | 80 | 273 | 53 | | bixiaci | 615 | 150 | 465 | 26 |
| huimaling | 177 | 0 | 177 | 51 | | tangmoya | 96 | 34 | 62 | 12 |
| zhongtianmen | 353 | 64 | 289 | 77 | | wuyueduzun | 132 | 41 | 91 | 23 |
| kuaihuosanli | 661 | 0 | 661 | 194 | | yuhuangding | 301 | 75 | 226 | 63 |
| yunbuqiao | 508 | 101 | 407 | 66 | | riguanfeng | 246 | 28 | 218 | 48 |
| wudafusong | 536 | 76 | 460 | 42 | | duisongshan | 725 | 45 | 680 | 261 |
| wangrensong | 272 | 53 | 219 | 46 | | shibapan | 1294 | 763 | 531 | 73 |
| chaoyangdong | 603 | 107 | 496 | 39 | | | | | | |

- **carve 修正**：batch1 用 station ±35 m 的 route 样本 carve；batch2 发现大站点（bixiaci、shibapan 等）沿路线跨度远超 70 m → batch2 改为 **所有落在 collision 网格 bbox(+5 m) 内的 route 样本**都参与 carve。例：shibapan carved 128→763、jingshiyu 119→250、bixiaci 121→150。
- **off-route 站**：`kuaihuosanli` 的网格内没有 route 样本（anchor 离 station 点 56 m），`huimaling` carve=0（route 附近没有 blocked cell）→ 不 carve / 不阻挡；合法。
- 21 份 collision.json 全过 `validateColliderProxyDocument`（21/21 ok, 0 errors/warnings）；cellId/routeId=`landmark:<id>`，estimated。
- **限制**：仍无 ground slab / perimeter（坡地/台地，沿用 batch1 结论）；离开路线仍 fall→回起点；yitianmen 的先例：thin geometry 的 box 很少（这是估算障碍，不是完整碰撞体）。

## 8. world.v3 合入

`landmark-import-batch2 --write` → `landmark-collision-batch2 --write` → 21× `merge-landmark-manifest` → `stage-world-v3`。

| 项 | 值 |
|---|---|
| world.v3 | 891,509 B / sha256 `b623c0a892dc6e0ffa793d5c73254a7be20fb0f866f4c7c1e1e1b321c139ef75` |
| contentHash | **`a4d255d335514a7f`**（== world.v2；routes 逐字节相等；additive 检查 PASS） |
| attractionsHash | `3b77edeebb08b7d3` |
| attractions.json | 442,889 B / sha256 `6d106665167b5aa6…` |
| 状态 | `{ready:1, partial:25}`；visitable 26；views 52；lod0/lod1 ready 26；collision ready 26；hlod ready 1 |
| P0 gate | **33/33 PASS**；validate-world PASS 0 errors / 240 warnings；batch2 check **219/219 PASS** |

## 9. 验证（实际跑过）

| 项 | 结果 |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run test:unit` | **843 tests / 841 pass / 0 fail / 2 skipped** |
| `attractionContract.test.mjs` | 14/14 |
| `panoramaRuntime.test.mjs` | 12/12 |
| `node scripts/validate-world.mjs --world public/data/world.v3.json` | PASS |
| `node scripts/validate-panorama-gate.mjs` | **PASS 33/33** |
| `node scripts/landmark-import-batch2.mjs --check` | **219/219 PASS** |
| `node scripts/landmark-import-batch2.mjs --write` (audit) | 21/21 站 × 16/16 checks PASS |
| collision validate (`validateColliderProxyDocument`) | 21/21 ok, 0 errors/warnings |
| `node tests/panorama-e2e.mjs` | **PASS 438/438**（26 站全量；0 console/page errors；85 截图） |
| regression e2e（d-mainline / pano-config-ui / avatar-app / c-slice） | 见 §9.1 |

**panorama-e2e 26 站全量 = 438/438 PASS**（`summary`：total 438 / pass 438 / fail 0 / consoleErrors 0 / pageErrors 0）：daimiao + batch1（4）+ batch2（21）所有站的 enterStation → guided/arrival → hero → 全部 curated extras → next 环回 arrival → exit → 沿路线走 3 m（riguanfeng 反向）→ far LOD1 → near LOD0。新增 batch2 段 = 21 站 × 14 项 = **294 项**（batch1 56 项 + 其余 88）。85 张截图（shots/）。e2e inputs：world sha `b623c0a8…` / attractionsHash `3b77edeebb08b7d3` / contentHash `a4d255d3…` / app.ts `ce30fc44…`。

**e2e 关键实测**：26 站 arrival 全部 `activeLod='lod0'`（每站 `lm.lod0DistanceM === threshold`：6 站 override，其余 60；doumugong 71 / kuaihuosanli 84 / shibapan 267 / tianjie 71 / bixiaci 75 / wuyueduzun 71）；26 站 collision 全部 loaded（1828 proxies）；21 站 walk：0 stuck / 0 fall，grounded ticks 63–110；far 点（profile 最远 s，几乎全为 s=0）→ LOD1（距离 1000–7300 m），回站 → LOD0；`bixiaci` 253k tris LOD0 能加载（270,990 = 252,554+18,436）；batch2 enterStation 152–497 ms；多次切换无错误。

**证据**：`evidence/panorama-p1-batch2/panorama-e2e.json` + `shots/`（26 站 arrival/hero/extra 截图）、`collision-report.json`、`../panorama-p1-batch2-audit.json` / `…-check.json`。

### 9.1 回归 e2e（batch2 后，4195 静态 preview）

| e2e | 结果 |
|---|---|
| `node tests/d-mainline-e2e.mjs` | **450/450 PASS** |
| `node tests/pano-config-ui-e2e.mjs` | **53/53 PASS**（0 console/page errors） |
| `node tests/avatar-app-e2e.mjs` | **52/52 PASS**（0 console/page errors） |
| `node tests/c-slice-e2e.mjs` | **308/308 PASS** |

evidence：`evidence/panorama-p1-batch2/regression-{d-mainline-e2e,pano-config-ui-e2e,avatar-app-e2e,c-slice-e2e}.json`（另有 `shots-config/`、`shots-avatar/`）。

## 10. 复现

```bash
cd openworld
node scripts/landmark-import-batch2.mjs --write
node scripts/landmark-collision-batch2.mjs --write
foreach ($id in 'wanxianlou','doumugong', ... 21 ids) { node scripts/merge-landmark-manifest.mjs $id }
node scripts/stage-world-v3.mjs
node scripts/validate-panorama-gate.mjs
node scripts/landmark-import-batch2.mjs --check
npm run typecheck; npm run test:unit
npm run build:e2e
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4195 --strictPort --bypass-lock &
$env:OPENWORLD_URL='http://127.0.0.1:4195'
$env:PANORAMA_E2E_OUT='evidence/panorama-p1-batch2/panorama-e2e.json'
$env:PANORAMA_E2E_SHOTS='evidence/panorama-p1-batch2/shots'
node tests/panorama-e2e.mjs
```

## 11. 未做 / 限制（如实）

- 21 站 hlod 仍 missing（只有 daimiao 有 hlod）→ 全部 partial；未做 LOD0 减面（除 shengxianfang/nantianmen 是自烘）。
- collision 是估算障碍：无地坪、无围墙、无 navmesh；不算「可逛院落」。
- 部分房间/远景机位质量一般（legacy 资产决定）：shibapan 的 arrival 是台阶仰视（雾感偏灰）；`shibapan` 的 nantianmen/tight18/lookback 机位因 M9 warp 后几何裁切而不好看（已从 tour 里挪到 extras 的后段；`hero=mid18`）。
- bixiaci lod0 252,554 tris 超 200k 预算；jingshiyu/tangmoya/wuyueduzun 有 texture>2k flag（inventory）；未处理。
- 5 站 stationAnchor 不在模型 bbox 内（见 §3）——只是信息；arrival 为 curated。
- 3 个 warp 站 anchor 与 placement anchor 不同（post-warp）→ `anchorMatchesPlacement=false`；`anchor` 仍 == inventory.anchor（gate anchor 绑定）。
- 未重绑 B1/C/D/E/F gate；未 git。
