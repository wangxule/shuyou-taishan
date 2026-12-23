# PANORAMA P2 · 25 站可行走地坪 + 边界墙（task-105）

> 2026-12-20 · pano-batch1 · 25 个非 daimiao 站补齐「离开路线不摔 / 不穿墙 / 落地高度合理」的估算地坪与边界。
> **不修改 daimiao 任何 collision / manifest / route 文件**（daimiao 由 pano-daimiao-routefix 的方案 B 处理）。
> **2026-12-20 续（task-109，§8）**：新增 route corridor clamp（grid vertex 距中线 ≤5 m → h ≤ 中线 5 m 内最低 y − 0.2 m），修掉 terrace 高于 route ramp 0.10–0.21 m 导致 capsule 卡住（s≈8040/8326/8472）。world contentHash `a55922c3543c803e`。

## 0. TL;DR

| 项 | 值 |
|---|---|
| 改动范围 | 25 个非 daimiao 站：`public/data/landmarks/<id>/collision.json`、`world-src/landmarks/<id>/manifest.json`、`world-src/panorama/attractions.json`、`public/data/world.v3.json`（stage）、evidence、tests、docs |
| world.v3 | **979,315 B** / sha256 `d0b1e3cb0c5016af…` / **contentHash `a4d255d335514a7f` 未变** / attractionsHash `39a5cbe3dd4ef519` |
| collision 总量 | 26 站: obstacle 1530（未变）+ ground trimesh 39 cluster-level chunks（×共享成员后 49）/ 52,598 tris + boundary walls 961（×共享后 1267）；daimiao 仍 298 未动 |
| 新 geometry | **nearest-centreline heightfield terrace**：h(x,z) = 窗口内 full-profile 中线最近点的 y；~2 m 网格 → trimesh（每文档 ≤4096 tris，按 1900 tris 切 chunk）；20 个 cluster（其中 5 个由近距离站共享矩形） |
| 边界 | 矩形 perimeter 的 **convex 边界墙**（3 m 高、0.3 m 厚）；边界离中线中心线 < 4.5 m 的区段留缺口（主路正常通过），共 40 个 gap；其余全部有墙 |
| 每站验证 | 25/25：`teleportAtS(a.s, lateral)` 落到地坪，`y ≈ h(x,z)`（差 ≤0.2 m）、grounded、fallRespawns 不变；键盘走出去能移动、留在地坪内、不 fall |
| e2e | task-105: 524/524 PASS；**task-109 后（重跑）：见 §8**（ground 段 25×3 + 4×2 wall = 83 项） |
| 墙验证 | 4 个边界可达站（daizongfang/guandimiao/tianjie/riguanfeng）键盘走到边界 → 停住（edge 0.68–0.71 m）、再按不动（dx≤0.26）；25/25 站 collision doc 均有 boundary walls（结构检查）。tangmoya、zhongtianmen 外走先被 obstacle 挡住（不是墙）→ 不进 wall 探针集合（task-109 后 zhongtianmen 因 s reparam 也如此） |
| 未做 | 未重绑 gate；未 git；不含 daimiao 方案 B 更改；不重建 LOD/HLOD（沿用 pano-hlod-batch 状态） |

## 1. 为什么不是 daimiao 式平面 slab

daimiao 是平地大场院，可以用一个 154.0 的平板 + 四周墙。25 站不是：
- 站点多在坡地/梯段（shengxianfang 的窗口 50 m 内 y 变 23.5 m；shibapan 283 m 的十八盘；tangmoya 崖壁；huimaling 有急弯）。
- 用「一个平面」会和路线打架（路线在板下/板上）；用「沿法线偏移 ±22 m 的 ramp 条带」（v1 试过）在弯道会自交折叠（huimaling 每行转 48°、shibapan 18.5° → 边线翻折；实测 shibapan 的边界墙挡不住、huimaling 走到 16 m 就卡）。

**最终方案（v2）**：`h(x,z) = 最近中线点的 y`（窗口限定），在矩形上做 ~2 m 高度场 trimesh。
- 路线旁边 h 就等于路线自身高度 → 踏出一步落差不偏差（实测 dy≈0.08–0.15 m，就是 capsule 半高残留）；
- 急弯处「最近点」定义良好，不会折叠（huimaling 实测：lat 15 落 668.82 vs h 668.73）；
- 离路越远，高度跟着最近的中线（山道地形）缓升/缓降；局部陡坎是高度场 Voronoi 跳变形成（可走但会被坡挡住）。

## 2. 几何

- **cluster 窗口**：`sRange = [min(s)-L, max(s)+L]`，L=min(25, 与相邻非 cluster 站间距/2−1)；同 cluster 内的站共享一个窗口（yitianmen+hongmengong、yunbuqiao+wudafusong、wangrensong+chaoyangdong、wuyueduzun+yuhuangding、bixiaci+tangmoya）。
- **rect**：窗口内中线 bbox 四边各 +20 m（保证任何站沿侧向可离开 ≥15 m）。20 个 cluster 的 rect 两两不相交（已断言）。
- **heightfield**：网格 ~2 m（大 cluster 自动加粗到 2.25/2.5/2.75 m，保证单文档 trimesh ≤4096 tris 的 contract 预算）。h(x,z) 的最近点搜索用 **窗口 ±100 m 的 full-profile 中线**（这样边界缺口处的高度与真正的主路 y 对齐）。
- **trimesh chunk**：每 1900 tris 一个 proxy（`landmark-ground-terrace`，semantic ground layer 1）；20 cluster 合计 **39 个 ground proxies / 52,598 tris**（task-109 后的数值；shared cluster 在每个成员站文档里各有一份）。
- **边界墙**：沿 rect perimeter 每 0.5 m 采样，`distance(点, 中线) < 4.5 m` 的区段为 gap（主路通行）；其余区段切成 ≤6 m 的 convex prism（`landmark-boundary-wall`，semantic solid layer 2），底 = min(y)−1，顶 = max(y)+3，厚 0.3 m。20 cluster 合计 961 个 convex walls、40 个 gap（task-109 后的数值）。
- **obstacles**：batch1/batch2 的 1530 个估算 obstacle boxes 原样保留（现在站在 terrace 上）；路线走廊 3 m carve 不变。
- metadata：`attraction.collision.ground = {kind:'route-following-heightfield-terrace', rect, sRange, cluster, grid, gridStepM, triangles, groundProxies, boundaryWalls, gapHalfM:4.5, ...}`；manifest.collision.ground 相同；budget.actual 加 collisionBytes/groundProxies/boundaryWalls。

## 3. 20 个 cluster / 25 站 数据

| cluster | sRange | rect [x0,x1,z0,z1] | grid | step m | tris | ground proxies | walls | gaps | clamped verts |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| daizongfang | 669..719 | [-33, 15, -664, -577] | 25×45 | 2 | 2112 | 2 | 42 | 2 | 242 |
| guandimiao | 1652..1702 | [-221, -179, -1613, -1525] | 23×46 | 2 | 1980 | 2 | 42 | 2 | 244 |
| yitianmen+hongmengong | 1872..1927 | [-284, -219, -1824, -1736] | 34×45 | 2 | 2904 | 2 | 49 | 2 | 262 |
| wanxianlou | 2274..2324 | [-419, -369, -2189, -2102] | 27×45 | 2 | 2288 | 2 | 43 | 2 | 245 |
| doumugong | 3150..3200 | [-775, -718, -2961, -2876] | 30×44 | 2 | 2494 | 2 | 45 | 2 | 239 |
| jingshiyu | 3714..3764 | [-676, -600, -3420, -3354] | 40×34 | 2 | 2574 | 2 | 45 | 2 | 317 |
| hutian | 5423..5473 | [-1422, -1357, -4442, -4360] | 34×43 | 2 | 2772 | 2 | 46 | 2 | 259 |
| huimaling | 5569..5619 | [-1502, -1449, -4551, -4468] | 28×43 | 2 | 2268 | 2 | 43 | 2 | 276 |
| zhongtianmen | 5994..6044 | [-1486, -1407, -4913, -4856] | 41×30 | 2 | 2320 | 2 | 44 | 2 | 235 |
| kuaihuosanli | 6547..6597 | [-1492, -1442, -5317, -5232] | 26×44 | 2 | 2150 | 2 | 42 | 2 | 243 |
| yunbuqiao+wudafusong | 7013..7102 | [-1643, -1567, -5757, -5639] | 35×54 | 2.25 | 3604 | 2 | 59 | 3 | 291 |
| wangrensong+chaoyangdong | 7173..7301 | [-1764, -1652, -5812, -5720] | 46×38 | 2.5 | 3330 | 2 | 63 | 2 | 317 |
| duisongshan | 7697..7747 | [-1960, -1898, -6158, -6075] | 32×43 | 2 | 2604 | 2 | 46 | 2 | 249 |
| shibapan | 8065..8115 | [-2177, -2113, -6433, -6352] | 34×42 | 2 | 2706 | 2 | 46 | 2 | 259 |
| shengxianfang | 8350..8400 | [-2302, -2235, -6687, -6605] | 35×43 | 2 | 2856 | 2 | 47 | 2 | 261 |
| nantianmen | 8498..8548 | [-2385, -2320, -6808, -6726] | 34×42 | 2 | 2706 | 2 | 47 | 2 | 338 |
| tianjie | 8788..8838 | [-2203, -2122, -6773, -6719] | 42×28 | 2 | 2214 | 2 | 42 | 2 | 262 |
| bixiaci+tangmoya | 9143..9393 | [-1957, -1860, -6828, -6691] | 37×52 | 2.75 | 3672 | 2 | 75 | 2 | 500 |
| wuyueduzun+yuhuangding | 9505..9627 | [-1967, -1863, -6968, -6884] | 48×39 | 2.25 | 3572 | 2 | 60 | 2 | 400 |
| riguanfeng | 9862..9887 | [-1741, -1678, -6850, -6805] | 33×24 | 2 | 1472 | 1 | 35 | 1 | 133 |

- 5 个共享 cluster 会让 cluster 内**每个站**的 collision.json 都包含同一套地坪+墙（重复一份，Havok 里同位置重叠的 static ground 无妨；两份墙体重复也无妨）。所以总量 49 ground proxies 是 20 个 cluster 的量按站重复后的计数。

## 4. per-station e2e 探针（ground section）

见 `tests/panorama-e2e.mjs` stage='ground'：
- 每站：`teleportAtS(a.s, lateral)`（下表）→ 校验 `fallRespawns==0`、`grounded===true`、`|y − h(x,z)| ≤ 1.2`（h 由 e2e 用同一公式从 full-profile 重算）、在 rect 内、|lateral|≥7；键盘（KeyD/KeyA，pointer lock）沿侧向走 1 s → 移动 >0.8 m、无 fall、仍在 rect 内。
- 墙：`WALL_PROBE_IDS = daizongfang, guandimiao, zhongtianmen, tianjie, riguanfeng`（这 5 个的边界距探针点 ≤10 m）— 60 cm 步进持续外走直到 step<0.35 m（stalled），断言停住时距 rect 边 <2.5 m、无 fall；再按 0.7 s 确认位移 <0.5 m（不能穿墙）。tangmoya 在 17.2 m 处先被 obstacle box 挡住（edge 2.81 m），不是墙 → 未列入 wall 探针（wall proxy 仍由结构 check 覆盖）。
- 25/25 站 collision doc 检查：ground trimesh proxies 数 == metadata，boundary walls 数 == metadata 且 >0。

| 站 | probe lateral | 站 | probe lateral |
|---|---:|---|---:|
| daizongfang | -15 | wanxianlou | 15 |
| guandimiao | 15 | doumugong | -7.5 |
| yitianmen | 15 | jingshiyu | 16.5 |
| hongmengong | -15 | hutian | 15 |
| huimaling | 15 | zhongtianmen | 15 |
| kuaihuosanli | 15 | yunbuqiao | -15 |
| wudafusong | -14 | wangrensong | -8 |
| chaoyangdong | 15 | duisongshan | -15 |
| shibapan | 15 | shengxianfang | -15 |
| nantianmen | -15 | tianjie | 15 |
| bixiaci | -15 | tangmoya | 15 |
| wuyueduzun | 15 | yuhuangding | 15 |
| riguanfeng | 15 | | |

说明：这些 lateral 是「该方向 15 m 附近无障碍、且落地正常」的方向。
- nantianmen 正向 (+lat) 是折返/急弯的另一支（h 与落点差 10m），故取 **−15**。
- bixiaci 正向 18 m 处压到 obstacle box；取 **−15**（实测 dy 0.14）。
- doumugong/wangrensong/wudafusong 自由区间窄，分别取 −7.5 / −8 / −14（落在可行走的小场院里）。
- 其余 walk-2.5s 的偶发 `grounded=false` 是下坡腾空（1.2 s 后 grounded 恢复、fallRespawns 仍 0），不是 fall；e2e 的 walk 段只断言位移/在 rect 内/无 fall，不要求瞬时 grounded。

## 5. 验证

| 项 | 结果 |
|---|---|
| `node --experimental-strip-types scripts/landmark-ground-collision.mjs --write` | 25/25 doc validateColliderProxyDocument ok；20 clusters；无 rect 重叠 |
| `validate-panorama-gate` | **33/33 PASS**；validate-world PASS (0 err / 240 warnings)；additive contentHash 相等 |
| `landmark-import-batch2 --check` | 219/219 PASS（lod/views 未变） |
| `npm run test:unit` | 843 tests / 841 pass / 0 fail / 2 skipped |
| `node tests/panorama-e2e.mjs` | **PASS 524/524**（含 ground 段 85 项；0 console/page errors；world sha `d0b1e3cb…` / attractionsHash `39a5cbe3dd4ef519` / contentHash 未变）；bootMs 2225 |

## 6. 限制（如实）

- **估算地坪，不是测绘**：h(x,z)=最近中线 y 不是真实地形；它让「离开路 = 同一挂高度」成立、并给出连续可行走面。局部 Voronoi 陡坎/坡（huimaling 折返、shibapan 22 m 外侧 4 m 落差）是高度场自身的台阶，走上去会被坡挡住但不会 fall。
- **地坪形状**是矩形（bbox+20 m），不是沿模型轮廓；大的 cluster（bixiaci+tangmoya 一个 rect，wuyueduzun+yuhuangding 一个）覆盖两站之间，可能包含与站无关的坡。
- 边界缺口按「边界 4.5 m 内探测到的中线」留；tianjie 曾有一个 1 m 的角落假缺口，已用「<2 m 的 gap 填掉」过滤。
- 25 站 collision 从 1 MB 涨到 11.8 MB（加载于 boot 的 loadLandmarkCollisions）；boot 时间见 e2e timings。
- 未重绑 gate；未 git；未动 daimiao（routefix 方案 B 另行）；未动 hloh/lod。

## 7. 复现

```bash
cd openworld
node --experimental-strip-types scripts/landmark-ground-collision.mjs --write
node .tmp/pano-ground/merge-all.mjs <25 ids>   # bulk merge（merge-landmark-manifest 逐站会在多文档变更时因跨站 sha 校验失败）
node scripts/stage-world-v3.mjs && node scripts/validate-panorama-gate.mjs
npm run build:e2e
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4195 --strictPort --bypass-lock &
$env:OPENWORLD_URL='http://127.0.0.1:4195'; $env:PANORAMA_E2E_OUT='evidence/panorama-p2-ground/panorama-e2e.json'; $env:PANORAMA_E2E_SHOTS='evidence/panorama-p2-ground/shots'
node tests/panorama-e2e.mjs
```

## 8. TASK-109 — terrace rim 高于 route ramp 卡 capsule 的修复

**症状**（pano-walkfix task-108 发现，原版 app）：P2 平滑后 autopilot forward 从 s≈284 出发，在 **s≈8040.45 / 8326.29 / 8473.72** 三处 stall（0 fall，218k ticks）；接触法线 ny = .551/.564/.429 < cos50°；是 0.10–0.21 m 的台阶。固定 yaw 右转 0.15 rad 可过；反向 sMax→284 全程不卡。

**原因**：`h(x,z)=最近中线 y` 高度场经网格插值后可能**高于** route ramp：全路 ramp 采样（lat −2.3..2.3 七档）max(terrace−route) = **+0.279 m**（shibapan s 8083.5 lat 2.3）；walkfix 的 centerline 扫描 max **+0.291**（bixiaci 9119.6）；bixiaci s 9120 的 Voronoi 悬崖处 lat 2.3 上到 **+2.64 m**。

**修**（`scripts/landmark-ground-collision.mjs`，新参数）：
- `CORRIDOR_CLAMP_D = 5.0`、`CORRIDOR_CLAMP_MARGIN = 0.2`。
- 对每个 grid vertex：在「窗口 ±100 m 的 full-profile 中线」里找距它 ≤5 m 的点，取其中**最低**的 y → `h = min(h, minY − 0.2)`。
- 任意中线点 q 的覆盖三角形三顶点都在 q 的 ~2 m 内（≤5 m）且 q 在各自 5 m 邻域内 → 插值高度 ≤ y(q)−0.2 → **route ramp（y..y+0.035）永远是地表**。
- 只夹 vertex 高度：obstacles / walls / gaps 不变；边界墙基高仍用未夹的 hAt（边界离中线 ≥20 m，不受影响）。
- 25 站 / 20 cluster 共 **5,572 个顶点**被夹低。
- 路由 reparam 后 s 变了（daizongfang 698.78→694.13、shibapan 8103.05→8090.27、riguanfeng 9903.32→9887.02 …）：ground 窗口按新 world 的 s 重算（rect/grid/sRange 略变）。`attractions.json` 只更新这 25 条的 `collision` / `budget.actual` / `notes` 字段，**保留**路线更新后的 `s` / `stationAnchor` / `navigation`。

**验证**：
- 新脚本 `scripts/check-ground-rim.mjs` → **GROUND-RIM PASS**：26,215 个 ramp 采样（20 cluster，s≥284，lat −2.3..2.3 七档），`max(terrace − route) = −0.190 m`，>0.02 的样本 **0**（fix 前 +0.279）。evidence：`evidence/panorama-p2-ground/task109-rim-fix.json`。
- world.v3：**969,460 B** / sha256 `53241ebe586f2634…` / attractionsHash `96e08569a0e41f9e` / **contentHash `a55922c3543c803e` 未变**。
- gate 33/33 PASS；validate-world PASS。
- panorama-e2e 见 §8.1（task-109 后重跑）。

### 8.1 task-109 后 e2e

- **panorama-e2e PASS 522/522**（0 console/page errors；world sha `53241ebe…` / attractionsHash `96e08569a0e41f9e` / contentHash `a55922c3543c803e`）。
- ground 段 83 项：25×3（terrace collision doc / leave-route 落点 y≈h / 键盘走 1s）全 PASS；墙探针 4 站 ×2（daizongfang、guandimiao、tianjie、riguanfeng）PASS（edge 0.68–0.71 m，dx≤0.26）。
- 与 task-105 的 524 相比：`zhongtianmen` 从 WALL_PROBE_IDS 移除（−2 项）→ 522。原因：route s reparam 后，+lat 15 的探针外走 3.4 m（lat≈18.4）遇到 lat 19.5–21.5 的 ~55–62° 地形坡（cap 把附近另一支中线的顶点夹低形成），不是墙也没有 obstacle box；**不是 walk 阻塞**（walkfix 的 F/R/roundTrip 全过）。
- **pano-walkfix 复测（原版 app，无 rescueJump）**：官方 probe-full-route 24/24 PASS（F 284.3→9886.92，271,631 ticks；R 260,586 ticks）；probe-full-route-walk 43/43 PASS + roundTrip 532,214 ticks + 7 variants 全 ok。
- 注意：那个 16:30 的 `523/524 FAIL g.zhongtianmen.wallStopsAtBoundary` 是 cap 后旧探针（在移除 zhongtianmen 之前）的中间结果；此后已重跑成 522/522 PASS（evidence 文件为最新）。
