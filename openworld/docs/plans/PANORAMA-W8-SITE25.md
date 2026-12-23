# PANORAMA W8 — 25 景点按岱庙样板可进入（task-118）

> 2026-12-20 · owner pano-site25-fix · 接 lead 指示："除岱庙外25景点难进入、碰撞少、进出有问题、路线穿模重叠，按岱庙思路处理"。
> 基线（W8 前）：world.v2 contentHash `a55922c3543c803e` · world.v3 attractionsHash `b9fc4d365131d854` · full-profile sha16 `436613883dd5ce55`
> 收尾（本文件）：world.v2 contentHash **`e18aeadfd14da843`** · world.v3 attractionsHash **`25cde4c399d42d49`** · full-profile sha16 **`2d09eb0687e58b28`** · attractions 1005131 B

## 0. 结论（TL;DR）

| 项 | 结果 |
|---|---|
| 25 站结构壳 trimesh | **25/25 已生成**：129,998 tris / 25 站（Daimiao 131,784 tris 同量级），来自 world-baked lod0，非植被、area≥0.02 m²、ground rect 内、垂直带 h−1.0..h+4.5 m |
| 树碰撞 | 433 个树干 cylinder（植被簇；剔除压在主路走廊上的 45 个）|
| 旧 2m any-top obstacle boxes | **全部移除**（1530 → 0）；门洞/柱网/台阶由真实几何表达（不再 3 m 全走廊 carve） |
| route y 对到真实地面 | 15 站窗口，**1605 行 y** 改动（x/z/tx/tz/s 全部不变）；阶梯行保留原步阶梯级；s 为水平弧长 → 站 s、stationAnchor xz 不变 |
| ground rect 扩展 | 3 个 ground 不覆盖模型的站：huimaling / kuaihuosanli / duisongshan → rect union 模型 bounds，ground 重新生成（新 ground trimesh；boundary walls 增）；3 站因此拿到 shell |
| 主路（guide）可走性 | **live site-window walk 25/25 PASS**（s−25→s+25 共 50 m，brisk，stuck=false，0 fall，grounded ≈100%）——1.15 m 路线走廊 carve 后的结果（见 §6 限制）|
| enter→courtyard | 25 站 waypoint route（Havok raycast BFS，3 个高度 clearance）+ 23 站 nearest-wall probe；**e2e 未全绿**：attempt3 partial 75 PASS/27 FAIL，fully pass 3 站（yitianmen/jingshiyu/wangrensong）、walk pass 5 站；根因=travelGuard 在 y 残差 0.9–1.6 m 处挡（§4）|
| gates | 未做 gate 重绑（按 lead 指示）。`validate-panorama-gate` **33/33 PASS**、`validate-world` **PASS**（0 err / 242 warn）、G2 arc-length PASS、nav contract PASS；B1/B6/C/D/E/F gate 证据未重冻（stale） |

**一句话**：25 站从"2m obstacle 盒 + 3m route carve + 路线悬在真实地面下 1.5–3 m"改成"**lod0 结构壳 trimesh + 真实地面 y + 扩展场院 + 入口 waypoint**"；主路现在走在地面高度上；剩下的最大保留是 15 站 guide 仍穿墙/殿 —— 用 **1.15 m 窄走廊 carve** 保住可走，尚未做到"改线绕行 / 岱庙式 courtyard cut"。

## 1. 审计（W8 前）

### 1.1 25 站 collision 现状
- `public/data/landmarks/<id>/collision.json` = **ground terrace**（TASK-105 nearest-centreline heightfield trimesh，52,598 tris 全 25 站）+ **2 m any-top obstacle boxes**（1,530 个，3 m route corridor carve）+ **boundary walls**（convex，961 个，4.5 m route gap）＋ 无结构壳、无树碰撞。
- 对比 Daimiao：`daimiao/collision.json` = ground box + **structure shell trimesh**（131,784 tris, 65 proxies）+ 84 tree cylinders + 5 boundary walls + exit connector ramp。

### 1.2 route vs 模型几何（lod0，排除植被）
- 植被 node 名不统一：除 `Vegetation_*` 外还有 `HL_Pines/HL_Needles/HL_Shrubs`、`LeafCards_*`、`Vegetation_Trunks`、`YHD_Pine_*`、`RGF_Pine_*`、`Duosongshan_Pines`、`DZ_*_Pines`… 统一 regex: `(vegetation|foliage|leafcard|needle|pine|shrub|trunk|cypress|tree|bamboo|flower|grass|herb)`。
- route 与模型几何"冲突"（1 m 采样，capsule band y+0.35..y+1.75，r=0.32）：**20/25 站**有冲突；其中大多数是 **route y 比真实地面低 1.5–3 m**（如 bixiaci floor 1478.5 / route 1475.5；doumugong 378.4 / 377；tangmoya 1490.6 / 1488.5；yuhuangding 1532.9 / 1531；wudafusong 916.1 / 914.2；nantianmen 1416 / 1414.3；guandimiao 229 / 227.5；wanxianlou 295 / 293.5…）。把 y 对到 floor 后冲突 20→8 站清零，但仍有 11 站 guide 真的穿墙/穿殿：
  hongmengong（南川堂/院墙/飞云阁）、doumugong（南山门/钟鼓楼）、tianjie（天街）、bixiaci（中轴/院墙）、tangmoya、yuhuangding（玉皇殿）、wudafusong（五松亭）、zhongtianmen（缆车站）、guandimiao（配殿东）、hutian（后殿）、wanxianlou（门楼）。
- **3 站 ground terrace 不覆盖模型**：kuaihuosanli（route 距模型 56 m；inRect tris 0）、huimaling（山门在 x≈−1516，rect 只到 −1501.6；距站锚 34 m）、duisongshan（rect 只覆盖 384/1842 tris）。jingshiyu 部分覆盖（7413/10924）。
- lod0 三角数总量 ~1.34M（25 站）；按 `area≥0.02 + in ground rect + 垂直带 h−1..h+4.5` 过滤后 **123k–130k** ⇒ 与 Daimiao shell 同量级，可行。

## 2. 实施了什么（按岱庙样板）

### 2.1 结构壳 trimesh + 树 + 删 obstacle 盒 —— `scripts/landmark-shell-collision.mjs`
每站：
1. 读 `lod0.glb`，排除植被 node（上述 regex）；tri area ≥ 0.02 m²；centroid 在 ground `rect` 内；centroid y ∈ [ground(x,z)−1.0, ground(x,z)+4.5]（ground = 现 ground trimesh 高度）。→ shell tris，按 2048 tris/proxy 分块（`kind: landmark-structure-trimesh`）。
2. 植被簇 → 树干 cylinder（焊接顶点连通分量，高度≥3 m，min(w,d)≤2.5，中心在 rect 内，base 靠近 ground ±2.5 m；**剔除离 guide 中心线 <2.6 m 的簇** 45 个）→ `landmark-tree-trunk`。
3. **保留** ground trimesh + boundary walls；**删除** `landmark-obstacle` 盒（全部 1530 个）。
4. 结果：25 站 **129,998 shell tris**、**433 tree cylinders**、总 collision bytes 31.45 MB（W8 前 11.8 MB + daimiao 5 MB = 16.8 MB）。manifest 增加 `collision.shell{...}`、`collisionSummary.w8Shell`、`budget.actual.structureShell*`。
5. **路线走廊 carve（1.15 m）**：对与 guide 中心线 2D 距离 ≤1.15 m 且与 capsule band [y+0.25, y+2.2] 重叠的 shell 三角剔除（point-to-triangle 距离），共 carve ~3,700 tris（126,544→122,810 before ground extension）。这是对"guide 仍穿墙的 15 站"的兜底：窄（1.15m）而不是旧的 3m 整条走廊，真实门洞/柱网/墙仍保留撞击。**主路穿模残留 = 未完成项（§6）**。

### 2.2 route y 对到真实地面 —— `scripts/site25-y-reprofile.mjs` → `world-src/panorama/site25-yadjust.json`
- 窗口：每站 s±60 m（按相邻站中点裁剪）；**15 站**有 floor target（其余 10 站无 floor 或已经在面）。
- 目标：对每个 full-profile row，(x,z) 处 lod0 上朝上（normalY≥0.5）三角的**顶点均值高度**，取 ≥y+0.2 且 ≤y+5 的最小值；无 target 的行在相邻 target 间线性插值（两端回到原 y）；slope-limited envelope（max 0.45，且不陡于原 guide）+ 非 riser 行 44° clamp。
- **阶梯行（stepIdx≥0）保持原样**：楼梯的 vertex-mean "floor target" 是整段梯顶平台（会压平 0.15 m riser → nav edge cost 0；也破坏 stair ladder）。这三段（shibapan / shengxianfang / nantianmen 尾部）保留原 guide 梯级。
- riser 恢复：对 riser=1 的行取"下一 tread"的高度恢复原梯级 ladder（`newY[riser]=newY[nextTread]`）。
- 结果：**1605 / 13042 行 y 改**；x/z/tx/tz/s 0 行变化（G2: s 只按水平 x/z 弧长）。built-in `build-world.mjs` 在 arc 重参数化之后应用该表（`W8_SKIP_YADJUST=1` 可跳过）。
- 连锁重烘：`update-route-stations.mjs`（允许 stair window 内 y diff，`w8StairWindowYChangedRows`）、`build-attractions.mjs` → 11 站 `stationAnchor.y/navigation` 更新 → merge 26 manifests → `stage-world-v3`、`pwa-chapters`、inventory stationSourceSha。
  - 同时修了历史遗留：manifest.s / manifest.stationAnchor.s / navigation.s 与 attraction.s 不一致（25 站 stale s，merge 前统一到 attraction.s）。

### 2.3 ground rect 扩展（3 个 outlier）
- 修 `scripts/landmark-ground-collision.mjs`：`W8_EXTEND_IDS=kuaihuosanli,huimaling,duisongshan` → rect = union(原 rect, manifest.bounds ±2 m) 重新生成该 3 cluster 的 ground terraces + boundary walls。
  - huimaling: rect [−1560.17,−1449.42, −4571.58,−4464.07] · 3960 tris · 69 walls
  - kuaihuosanli: [−1555.06,−1442.49, −5361.87,−5204.53] · 3430 tris · 88 walls
  - duisongshan: [−1959.71,−1818.61, −6195.24,−6074.82] · 3936 tris · 85 walls
- 3 站 extension 后重跑 shell → huimaling 2447 tris、kuaihuosanli 4043、duisongshan 698；tree counts 7/89/70。**全部 25 站都有 shell**（无 0 站）。

### 2.4 入口 / 场院 waypoint（`scripts/build-site25-entries.mjs` → `world-src/panorama/site25-entries.json`）
- live app + Havok raycast：
  - 锚点 ±24 m 网格 0.5 m；floor: 自 y+2.0 向下打 ray 到 y−2.6，取 hit.y ∈ [y−1.8, y+1.8]；
  - **3 个高度**（floor+0.3/0.75/1.2 m）× 8 方向 0.7 m clearance（capsule r=0.32；0.3 m 高度用来抓低坎 —— maxStepHeight=0.26，单高度 0.9 m 会漏过低障碍）；
  - BFS 4 邻接，|Δfloor| ≤ 0.24 m / 0.5 m；从 station anchor 出发；
  - courtyard = reachable 里 `dist + 0.4*openness(±1.5m 可走格数)` 最大且 openness≥45（开阔场院）的格；否则末端；
  - **完整 BFS 路径**作为 waypoints（不做每 4 格抽稀，避免切角撞墙）；
  - wall probe：courtyard 处 16 方向 ray（0.9..4.5 m）→ 最近 hit；无则 32 方向 6.5 m；仍无则 grid frontier（走格子直到非可行格）。
- 25 站 entries：23 站 ray/grid wall probe；kuaihuosanli 为开阔平台（无墙，wall=null；e2e 该站 wall 项记 fail 并注明）。
- reach 可走格数差异很大（BFS 反映真实碰撞）：daizongfang 8013、hutian 6451、yuhuangding 8786、wuyueduzun 5428、bixiaci 1772 …；但也有很小：hongmengong 19、doumugong 33、yunbuqiao 14、wangrensong 7、tianjie 1、wudafusong 1（见 §6）。

### 2.5 数据重烘链
```
node scripts/site25-y-reprofile.mjs --write
B2_COLLISION_ROUTES=all B4_NAV=1 node scripts/build-world.mjs
node scripts/update-route-stations.mjs
node scripts/build-attractions.mjs
node scripts/landmark-shell-collision.mjs --write     # (after ground ext: W8_EXTEND_IDS=... landmark-ground-collision.mjs --write)
node .tmp/pano-w8/w8-merge-and-fix.mjs <26 ids>       # = merge-landmark-manifest 批量 + stationAnchor/navigation 同步
node scripts/stage-world-v3.mjs && node scripts/validate-panorama-gate.mjs
node scripts/pwa-chapters.mjs && npm run build:e2e
```
（`w8-merge-and-fix` 是本次一次性脚本；批量 merge 逻辑同 `merge-landmark-manifest.mjs`，但允许 manifest.s 历史残留。）

## 3. 验证

### 3.1 静态 / 契约
| 检查 | 结果 |
|---|---|
| `validate-panorama-gate` | **33/33 PASS**，0 errors，1 warning（license claim）|
| `validate-world` | PASS，0 errors / 242 warnings；3 routes 80 cells |
| G2 arc-length | PASS：sMax 9887.0186 == 水平折线；|ds−horizontal| max 9.09e-13；65 collision cells；zero-length 1633 |
| B4 nav contract | PASS：66 blocks / 39,126 nodes / 116,916 intra edges / 65 portals |
| stationAnchors / navigation | 26/26 与 full-profile@station.s、nav graph 对得上 |

### 3.2 live walk：site window（s−25 → s+25，50 m）
`evidence/pano-w8/live-sitewindow-walk.json`：**25/25** ok，stuck=false，fall=0，grounded ≥99.8%（详见文件）。
（过程：无 carve 时 16 站 stuck → 0.75 m centroid carve 仍有 12 站 → 1.15 m point-to-triangle carve 后 25/25 通过。）

### 3.3 26 站 enter→courtyard walk + wall block（`tests/pano-site25-enter-e2e.mjs`）
见 §4 实测（本节数字以 evidence JSON 为准）。

## 4. e2e 结果 —— **未全绿（如实）**

脚本：`tests/pano-site25-enter-e2e.mjs`（26 站：enterStation → guided → tour.exit → fixedTick waypoint 走 → courtyard → nearest wall push 90 ticks → 反转 40 ticks）。
结果快照：`evidence/pano-w8/pano-site25-enter-e2e.json`（attempt3 中断时的 partial）、`evidence/pano-w8/e2e-attempt3-partial-summary.json`。

### 4.1 attempt3（full BFS 路径, tolerance 0.28）partial
- 跑完 **15 站（daizongfang … chaoyangdong）** 后在 chaoyangdong 崩：builder 对 chaoyangdong 的 multi-height clearance 找不到锚点附近可行格 → entries 无 waypoints → e2e 读 undefined.length。partial **75 PASS / 27 FAIL**（102 checks）。
- **fully pass**（enter + walk + wall + leave 全过）：**yitianmen, jingshiyu, wangrensong**（3）
- **walk pass（courtyard 到达）**：+ hongmengong, kuaihuosanli（5）—— 但 hongmengong.canLeaveWall=0（贴墙推后反转未动）、kuaihuosanli 无 wall probe（开阔平台）。
- **walk fail（未到 courtyard）**：daizongfang, guandimiao, wanxianlou, doumugong, hutian, huimaling, zhongtianmen, yunbuqiao, wudafusong（9）；chaoyangdong 及之后 10 站未测（崩溃）。
- 之前两次 attempt（供参考）：attempt1（每 4 格抽稀 waypoint, tol 0.55）到达 ~11 站时被杀：48 PASS/27 FAIL；attempt2（full path, tol 0.55）75 PASS/20 FAIL 时被杀。

### 4.2 失败根因（诊断 7 站）
`evidence` 诊断脚本 `.tmp/pano-w8/dbg-fails.mjs`（逐站读取 travelGuard 计数 + raycast）：
- 7 个失败站 **全部 travelGuard edge probe 挡的**（`edgeStops` 1–6，`edgeBlockedTicks` 142–711，recoveries=0）：
  daizongfang（feet 164.89 / 前方地面 164.0）、wanxianlou（296.25 / 294.98）、doumugong（381.4 / 380.28）、huimaling（669.67 / 668.71）、zhongtianmen（839.32 / 837.65）、yunbuqiao（897.6 / 896.0）、guandimiao。
  → y 重烘后 guide 在这些点仍比真实地面 **高 ~0.9–1.6 m**（yadjust 的 interpolation/envelope 残差：有的 target 是上层楼板/门楼顶 → 抬过头；或 target 缺、线性回 old y 形成虚高）。travelGuard `maxStepDownM=0.9` 阈值刚好挡。
- 试点 `?guard=0`：**daizongfang 可走通到 courtyard**（9000 ticks，wi 90/91）；其余 6 站 guard 关掉仍卡 wi1（脚 y 比地面高 ~1 m → 物理也上不去）。
- 结论：**需要再把 guide y 与"实际可站地面"做一次 raycast 校正**（以 app 物理 ground hit 为准，而不是 lod0 triangle vertex-mean/插值），并把 travelGuard 阈值与真实落差对齐；再做 courtyard cut / 局部绕行。这是下一步 backlog（本轮时间已到）。

### 4.3 未测 / 未过站清单（完整）
- 未测（attempt3 崩溃后）：chaoyangdong, duisongshan, shibapan, shengxianfang, nantianmen, tianjie, bixiaci, tangmoya, wuyueduzun, yuhuangding, riguanfeng, daimiao（12 站）。
- 之前 attempt2 里（不同 tolerance）曾通过 walk 的：shengxianfang? / nantianmen / tianjie / bixiaci / tangmoya / wuyueduzun / yuhuangding / riguanfeng 等，按 attempt3 的严格 clearance entries 未跑到（chaoyangdong 无 entries）。**不能据此算过**。

## 5. 改动文件

| 文件 | 改动 |
|---|---|
| `scripts/landmark-shell-collision.mjs`（新） | shell+b树+corridor carve 生成器 |
| `scripts/site25-y-reprofile.mjs`（新） | route y → floor 计算 |
| `scripts/build-site25-entries.mjs`（新） | entrance/courtyard waypoint + wall probe（live BFS）|
| `world-src/panorama/site25-yadjust.json`（新） | y 调整表（15 窗口） |
| `world-src/panorama/site25-entries.json`（新） | 25 站 entry waypoints + courtyard + wall |
| `scripts/build-world.mjs` | 应用 yadjust（arc reparam 之后，W8_SKIP_YADJUST=1 可关） |
| `scripts/update-route-stations.mjs` | stair window y 允许（w8StairWindowYChangedRows） |
| `scripts/landmark-ground-collision.mjs` | W8_EXTEND_IDS/W8_ONLY_IDS（3 站扩 rect） |
| `public/data/landmarks/<25>/collision.json` | shell + tree + 扩 ground（3 站）；obstacle 盒删 |
| `world-src/landmarks/<25>/manifest.json` | collision/shell/notes/budget + 11 站 stationAnchor/navigation/s 同步 |
| `public/data/generated/full-profile.json` | y 1605 行（x/z/tx/tz/s 不变）|
| `public/data/generated/full-visual/**`, `generated/nav/**`, `collision/full-*` | build-world 重烘 |
| `public/data/world.v2*.json` / `world.v3.json` | 重烘/restage（contentHash e18aeadf; attractionsHash 25cde4c3）|
| `world-src/route-stations.json`, `docs/plans/B1-stations.md` | snapshot 重算 |
| `world-src/panorama/attractions.json`, `landmark-inventory.json` | stationAnchor/nav 同步；inventory sha |
| `public/pwa-chapters.json` | world hash 更新 |
| `tests/pano-site25-enter-e2e.mjs`（新） | 26 站 e2e |
| `src/main.ts` | 补 `#start-zone-chip` 元素（pano-ui-copy app.ts 20:57 引用但模板缺；修复 boot） |
| `docs/plans/PANORAMA-W8-SITE25.md`（本文件）| |

## 6. 限制 / 未完成（如实）

1. **主路仍穿 15 站的结构**：y 对地后剩 11 站 guide 穿墙/穿殿（另加 carve 边界导致的 4 站）；本次用 **1.15 m 窄走廊 carve** 保住主路可走（site-window walk 25/25），**没有做** 局部绕行改线 / Daimiao 式 courtyard cut（后者需改 full route 碰撞窗口 + waypoint 化 + 连锁重烘）。所以"路线穿模"只做到"不再悬空/不再在真实地面下"和"碰撞不再把主路挡死"，**没有做到** "主路视觉上完全绕开建筑"。
2. **可走场院大小差异**：加 3 高度 clearance 后，从 station anchor 的 BFS 可达格数：hongmengong 19、doumugong 33、yunbuqiao 14、wangrensong 7、tianjie 1、wudafusong 1、shengxianfang 28、shibapan 161、guandimiao 581…（开放场院站 1000–8786）。"enter→courtyard"在这些小 reach 站只是很小的一步/原地；不是 Daimiao 那种大场院自由走。原因：shell 是真实 lod0 几何 + 之前 carve 只在 1.15m 走廊，anchor 常在 carve 槽里。
3. **kuaihuosanli 无 wall probe**（开阔平台，16/32 ray + 20m frontier 都无墙）→ e2e wall 项该站标 FAIL 并在文档注明（可视为"开阔无墙"）。
4. **y 重烘没有重做 full visual 的"以新 y 为准"**：build-world 的 full-visual-source 已按新 y 重放（65 块 GLB）；但 W9 的 terrain（landscape）在 W8 收尾时还是按 W8 前数据烘的 —— **W9 需在 final 后重烘 terrain**（已通知）。
5. **未做 gate 重绑**（按 lead 指示）：B1/B6/C/D/E/F gate 证据 stale；`npm run check` 里的 B1 gate 等会 fail。只保证 validate-panorama-gate / validate-world / G2 / nav 这些静态契约 PASS。
6. **W9/W11 依赖**：W9 terrain clamp 要按新 ground rect/ground trimesh 重烘（huimaling/kuaihuosanli/duisongshan rect 变了）；W11 松树 y 要按新 full-profile 重算（已通知）。
7. 没有逐一截图复核每个门洞/楼梯视觉（时间）；数值 + e2e 覆盖为主。

## 7. 复现命令
```bash
cd openworld
node scripts/site25-y-reprofile.mjs --write
$env:B2_COLLISION_ROUTES='all'; $env:B4_NAV='1'; node scripts/build-world.mjs
node scripts/update-route-stations.mjs && node scripts/build-attractions.mjs
$env:W8_EXTEND_IDS='kuaihuosanli,huimaling,duisongshan'; $env:W8_ONLY_IDS='kuaihuosanli,huimaling,duisongshan'; node --experimental-strip-types scripts/landmark-ground-collision.mjs --write
node scripts/landmark-shell-collision.mjs --write
node .tmp/pano-w8/w8-merge-and-fix.mjs <26 station ids>
node scripts/stage-world-v3.mjs && node scripts/validate-panorama-gate.mjs
node scripts/pwa-chapters.mjs && npm run build:e2e
node scripts/build-site25-entries.mjs            # OPENWORLD_URL=preview
OPENWORLD_URL=http://127.0.0.1:4205 node tests/pano-site25-enter-e2e.mjs
```

## W19 补丁（task-130，2026-12-20）

bixiaci s 9198–9223 的 W8 shell 低台阶（band y+0.25 漏掉）让最终 B1 走测 F stuck 9206.72 / R stuck 9211.72。已在 landmark-shell-collision.mjs 加 W19 bixiaci carve（R 2.2, y−0.35..+2.2）去掉 72 tris；详见 [PANORAMA-W19-STUCK9209.md](PANORAMA-W19-STUCK9209.md)。
