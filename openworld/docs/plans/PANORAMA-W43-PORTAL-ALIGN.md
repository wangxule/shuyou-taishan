# PANORAMA W43 · portal alignment + 关帝庙侧移（task-160 · world-unify）

> 2026-12-21 · owner **world-unify** · 用户反馈：景点与路不衔接；红门/孔子登临处/岱宗坊要路从门洞/牌坊下过；关帝庙可移到路左侧；其他没洞景点放路侧做平垫。
> 最终（本 task 后）：world contentHash **4c379caa9a1961fb** · world.v2 `6f4e59fe55e79612` (822,308B) · v3 `bc01687e642b78be` (1,557,687B) · v4 `3bc18dec62abe2dd` (1,296,592B) · union **58aed72b75d9fc0d** (manifest sha16 c6870a339dfcc52d) · spatial-graph `25ab59c4d474125e` · profile `2ad6f730da7c47ac`。
> 证据：`evidence/pano-w43/`、`evidence/pano-w44/`、`evidence/pano-w31/`。

## 1. 诊断

### 1.1 street portal 用的是旧 street 域的 s

`public/data/spatial/walkable-union.json` 的 4 个 `street-portal` mask 保留 `source-s`（street.normalized 域，不可与 full arc s 比较）。投影到当前 full-profile（最近折线段）后：

| portal | name | 旧 s | 最近 full arc s | center→route dxz | oldCenter→新 ground dy | 原 sRange |
|---|---|---|---|---|---|---|
| yitianmen-fang | 一天门坊 | 1827 | **1847.631** | 0.001 m | +0.437 m | 1825.075..1828.925 |
| kongzi-denglinchu-fang | 孔子登临处坊 | 1844 | **1864.617** | 0.003 m | +1.144 m | 1841.85..1846.15 |
| tianjie-fang | 天阶坊 | 1861 | **1881.604** | 0.006 m | +1.880 m | 1859.15..1862.85 |
| hongmen-arch | 红门拱洞 | 1898 | **1903.686** | 6.770 m | +0.898 m | 1892.5..1897.5 |

- 前 3 个 portal 的 center 就在当前 full route 中心线上（dxz≈0）→ 只是 s 域标错；hongmen-arch center 6.77m 偏（模型 portal 节点 `Portal_HongmenArch` = [−259.45,244.3,−1780.47]，旧 street 对齐遗物）。
- 10 个 W27 gate masks center == stationAnchor（0.00m），s 与 anchor 差 ≤0.5m → 保持。
- 截图实证：s=1677.3 关帝庙段相机在模型内部（灰屏）；s1896–1902 红门段在红墙内/贴墙；s=1881.6 天阶坊下有暗顶；s=694 岱宗坊前有树干挡中线。
- 关帝庙：collision shell 横向范围 lat −27.2..+6.78（s 1676–1692 横跨路中），ground terrace lat −22.5..+20.7 → 路直接穿过建筑（corridor carve 2.4m 隧道）。

### 1.2 26 站分类（`world-src/spatial/portal-alignment.json` → stationClassification）

| class | n | 站 | 依据 / 动作 |
|---|---|---|---|
| on-route-portal | 11 | daizongfang, hongmengong, wanxianlou, hutian, zhongtianmen, chaoyangdong, shengxianfang, nantianmen, bixiaci, yuhuangding（10 W27 gate）+ yitianmen（3 relocated portal） | route 从门洞/牌坊下通过；portal mask 净空由 validator 门 |
| courtyard | 1 | daimiao | s<284 courtyard cut，landmark slab 是可走地面 |
| side | 14 | guandimiao, doumugong, jingshiyu, huimaling, kuaihuosanli, yunbuqiao, wudafusong, wangrensong, duisongshan, shibapan, tianjie, tangmoya, wuyueduzun, riguanfeng | 无 on-route 门洞/牌坊 → 移到路侧 + 平垫（W43-b 先做 guandimiao；其余 13 站列 worklist） |

## 2. 实施

### 2.1 portal relocation（W43-a）

`scripts/build-w43-portal-alignment.mjs` → `world-src/spatial/portal-alignment.json`（sha16 d2f453186765d2a0） + evidence 副本。对每个 portal：
- s = center 到 full-profile 折线的最近点弧长（精确段投影，不取整行）；sRange = 原跨度居中平移到新 s；center = [投影点 x, 新 ground y, 投影点 z]；baseY = profile.y + crossSectionDy(0)=+0.035；yawRad = atan2(tx,tz)（full tangent）。
- `relocation: {sourceS, sourceCenter, dxzM, dyM}` 留档。

`scripts/build-walkable-union.mjs`：
- 旧 street-domain portal masks（kind `street-portal`）**退役**；改为 `onroute-portal`（zone full，id 仍 `street:<id>`，保证 W39 gameplay contentRef `portals/street:...` 仍解析）。
- `portalMasks` = 4 onroute-portal + 10 gate-corridor-mask = 14；full 区 union doc 的 `portals` 数组带上落入 chunk 的 portal 记录（full-009 带 4 条，s/center/baseY/yaw/clearWidth/clearHeight/passable/notes）。
- portal mask cut：对 portal 净空体内 blocking solid 三角剔除（本轮 cut 3 个 tianjie-fang 三角）；`structure.partitionLandmark` 改为 `union + maskCut = source`（342,635 + 3 = 342,638）。

`scripts/validate-spatial-assembly.mjs`：F1 由 street 域改 `portal.onrouteRelocated`（4/4：center 在 full 中心线 ≤0.25m（nearest row 距离；精确投影 ≤0.01）、center y=ground、s 与 nearest row ≤0.15、has relocation sourceS、clear volume 0 blocked（1,743 samples）、沿轴地面连续（台阶 step≤0.9，hongmen-arch 是台阶段））；新增 `portal.noLegacyStreetS`。共 **22 checks**。

### 2.2 关帝庙整庙侧移（W43-b）

`scripts/build-w43-shift-guandimiao.mjs --write` → `evidence/pano-w43/guandimiao-shift.json`；备份 `.tmp/pano-w43/backup-pre-guandimiao-shift/`。

- 方向：station.s 的 tangent (0.167, −0.986) 的左法线 (tz, −tx) = (−0.986, −0.1668)，D=**10.5 m** → delta = (−10.3529, −1.7513)。
- 一起搬：lod0/lod1/hlod GLB POSITION x/z（gltf-transform）、collision.json 全部 54 proxies（trimesh/box/cylinder 等）、attraction anchor/anchorDecision/anchorProvenance/bounds/views/legacyViews、landmark manifest、landmark-inventory（anchor/placementAnchor/lods bbox）、collision.ground.rect；更新 lods/collision bytes+sha、attractionsHash → **c7eecebed5e8dcd4**。
- 结果：shell 横向范围 +6.78 → **−3.72**（road edge −2.3 → 1.42m 净距）；road 中心线/±2.3 内无建筑。原 ground terrace 变成平垫：移后 lat −2.3..−4 与路面齐平（0.00），−5..−10 缓降到 −0.54，−20 回到 0；右侧 lat +2.3..+10 仍是原 terrace（−0.0..−0.15）。
- GLB：lod0 13,906,072B / f52d9751…；lod1 2,261,368B / f171da2c…；hlod 239,916B / 02551078…；collision 844,713B（紧凑写）/ fa80e4cf…；hlod 层记录已重绑（239,920→239,916，layers.hlod.bytes & stats.hlodBytes −4）。
- 因 hlod/collision/attraction 变化触发的 derived 重绑脚本：`scripts/rebind-w43-w44.mjs`（见 §3）。

## 3. 派生数据重绑（W43/W44 后）

`scripts/rebind-w43-w44.mjs --write`：
- world.sources 去重（W44 源条目）并按盘上 sha/bytes 刷新；
- guandimiao hlod record 更新（只有 full-008 一条）；
- gameplay cell docs 的 contentSources（spatial-graph 等）按盘刷新 → layer record sha/bytes → stats.gameplayBytes → cell.contentHash → contentHash（30 docs / 84 fields → 29 docs / 55 fields 两次，因 panorama sync 更新 attractions 后再次刷新）；
- w44Shoulder 顶层字段同步到 w2/w3（nav-source projection v2↔v3 一致的关键）。

随后依次：`.tmp/pano-w31/rebind-nav-loop.mjs`（nav projection fixed point）→ `.tmp/pano-w31/rebind-min.mjs`（route-stations.snapshot.worldV2、terrain-collision worldContentHash）→ `scripts/w23-sync-panorama.mjs`（attractions inputs、inventory stationSourceSha、world.v3.panorama）→ `scripts/pwa-chapters.mjs`（worldHash d38126de…）。

## 4. 验收（4c379caa9a1961fb）

| 项 | 结果 |
|---|---|
| spatialAssembly | **PASS 22/22**（`evidence/pano-w43/spatial-assembly.json`）；portal.onrouteRelocated 4/4、noLegacyStreetS |
| W44 shoulder validator | **PASS 6/6**（`evidence/pano-w44/shoulder-validation.json`） |
| validate-world v2 / v3 / v4 | 全 **PASS**（0 errors；six-layer 80/80） |
| W31 e2e（默认 union） | **PASS 87/87**，worldContentHash d38126de…，union ff9096d9…，0 console/page errors（`evidence/pano-w31/pano-w31-spatial-assembly-e2e.json`） |
| 26 站 anchor | 26/26 inBounds、grounded、capsule clear（validator） |
| portal | 4 onroute + 10 gate masks blocked 0；relocated centre 全部在中心线 |
| 关帝庙 | 路段清空；anchor grounded、capsule clear；PASS |

## 5. 限制 / 遗留

1. **hongmen-arch 视觉模型仍 6.77m 偏**：数据 portal 已 relocated 到 full arc s 1903.686（路中心线、净空 0 blocked），但 hongmengong 的 `Portal_HongmenArch` 模型节点仍在旧位置；要路真正从『红门拱洞』下过，需搬 hongmengong 模型/门洞几何（整庙移动会牵动 shell/terrace/corridor，本轮未做）。同轮截图：s 1896–1902 红墙贴路（corridor carve 出的隧道）仍存在。
2. **其余 13 个 side 站的侧移/平垫未做**：只完成了 guandimiao；classification + worklist 在 portal-alignment.json。
3. **旧 W28 断言**：`stationAnchor in attraction bounds` 对 guandimiao 变为 false（整庙移左后 station 落在路边），W28 audit/gate 需按新语义重绑；validator 的 inBounds 是 chunk bounds，仍然 PASS。
4. 26 站里 on-route-portal 的判定沿用 W27 gate mask 列表（10）+ yitianmen；`tianjie`(天街 s8813) 等归为 side，未在本轮侧移。
5. 旧 evidence/e2e 仍绑旧 hash；需按 `4c379caa9a1961fb` 重绑（W41 等）。
6. W36 的 `world-src/route-audit/portal-clearance.json` 里 4 条 street portal 的 s（1850.628/1861.621/1873.605/1905.158）是 W36 时点由旧 layoutWorldXZ 推导的、已被 W43 `portal-alignment.json` 的 s 取代；W36 未改 bound 数据，只做了 evidence-only recheck（`scripts/audit-portal-clearance.mjs --recheck` → `evidence/pano-w36/w43-recheck-portal-clearance.json`，20/20 pass）。runtime 以 union portalMasks（W43）为准。

## 6. 复现 / 文件

```powershell
node scripts/build-w43-portal-alignment.mjs       # portal-alignment.json
node scripts/build-w43-shift-guandimiao.mjs --write  # 关帝庙左移（一次性；已应用）
node scripts/build-walkable-union.mjs
node scripts/build-w44-shoulder.mjs --write
node scripts/build-spatial-graph.mjs
node scripts/build-world-v4.mjs --project
node scripts/rebind-w43-w44.mjs --write
node .tmp/pano-w31/rebind-nav-loop.mjs; node .tmp/pano-w31/rebind-min.mjs
node scripts/w23-sync-panorama.mjs; node scripts/pwa-chapters.mjs
node scripts/validate-spatial-assembly.mjs --report evidence/pano-w43/spatial-assembly.json
node scripts/validate-w44-shoulder.mjs
node scripts/validate-world.mjs --world public/data/world.v4.json
```

- 新脚本：`scripts/build-w43-portal-alignment.mjs`、`scripts/build-w43-shift-guandimiao.mjs`、`scripts/rebind-w43-w44.mjs`。
- 新数据：`world-src/spatial/portal-alignment.json`。
- 改：`scripts/build-walkable-union.mjs`（relocated portals/masks）、`scripts/validate-spatial-assembly.mjs`（F1 重写 + maskCut 计入 partition）。
- 改数据：guandimiao lod0/1/hlod+collision+manifest、attractions/inventory/route-stations/terrain-collision/pwa、world v2/v3/v4、union/graph。
## 7. FINAL addendum（4c379caa9a1961fb · W37 回归修复 / W26 / nav 修）

d381 后 review-gates 复核发现 1 个真回归 + 2 个 W41 问题；修复后 **FINAL = 4c379caa9a1961fb**（v2 6f4e59fe55e79612 818,559B · v3 bc01687e642b78be 1,552,755B · v4 3bc18dec62abe2dd 1,292,843B · union 58aed72b75d9fc0d · manifest c6870a339dfcc52d · graph 25ab59c4d474125e · attr c7eecebed5e8dcd4）。

### 7.1 W37 内景回归（W44 13 列 ramp 覆盖 interior footprint） → 修

- 现象：W37 e2e 180/180 → 160/198 FAIL；w37-hongmen-tea walkIn 卡在 local b −1.17 / y 240.33（floorY 240.44，step 240.29）。W44 宽 ramp 使 hongmen 室内 top 从旧 terrace 239.7–239.9 升到 240.17–240.23。
- 修（lead 定 A，不改 W37 数据）：`build-walkable-union.mjs` 对 6 个 W37 interior chunk（**full-009, full-027, full-036, full-059, full-062, full-063**）不再用 13 列 wide ramp，**回退为 pre-W44 的 3 列 route-ground ramp**（lats [−2.3,0,2.3], dys [0,0.035,0]）且**不生成 shoulder** → 回到 b96 旧行为。其余 59 full chunks 仍 13 列+shoulder。
- 先试过「按 roomLocal 削 wide ramp trimesh」两版（b≥0.30 / b≥−0.95）：前者 ground 已回到旧值但 e2e 仍 160/198（说明 step-up 仍受宽 ramp 三角剖分影响）；后者还削进 lat<2 → `ground.lateralBand` FAIL。最终整体回退 6 chunk 3 列 → **W37 e2e 180/180 PASS**。
- 影响：这 6 个 chunk 的 W44 wide-ramp/shoulder 收益放弃（pre-W44 状态）；W44 validator 对这 6 chunk 显式豁免（w37ProtectedChunks）。

### 7.2 W26 审计（关帝庙左移后 boundary wall 跨 street-c bay）→ 修

- 现象：W26 audit throw `L-11/R-11 s 1723.745..1727.732 [guandimiao:collision-wall]`。根因：左移 10.5m 后 `guandimiao:boundary:wall:03/04/05` 的 s-span 到 1723.75。这些是 **W25 已退役 boundary wall**，不在 union collider 内（skipped boundaryWall 1378→1375）。
- 修：`scripts/w43-w26-boundary-retire.mjs --write` 从 guandimiao collision.json **退让移除** 这 3 段 boundary wall（proxies 54→51，collision 842,437B / sha 92975524afbee401）→ 更新 attraction collision sha + attractionsHash c7eecebed5e8dcd4 → W26 audit PASS；**不恢复压路**（union 无 boundary wall）。

### 7.3 nav corridorHalfWidthM 2.3 保持（W41 裁定）→ 修

- 现象：W44 后 nav builder 从 ramp lats 推导 gets 6.5（原 2.3）→ manifest sha 变、attach 不可复现。
- 修：`build-nav-graph.mjs` 用 **nav 配置常量** `NAV_CORRIDOR_HALF_WIDTH_M = {full:2.3, stairs:2.3, street:2.7}`（lane-following corridor 限值，不跟 collision 6.5 走）；并放宽 full route 的 ground cross-section 一致性（mixed 13/3 col 合法，full nav 用 guide.crossSectionDy）。重建 nav 后 `build-nav-graph --check` OK。

### 7.4 FINAL 验收（7f3e…）

- `validate-world` v2/v3/v4 → PASS；`validate-spatial-assembly` → **22/22 PASS**；`validate-w44-shoulder` → **6/6 PASS**（59 chunks / 145,866 tris / 4,159,324 B；lateral 2.5–6.3 void 0，p0.1 −0.232；6.6–8 void 1.454%；p99 step 0.191m；gap 550/12,498=4.40%）；`build-nav-graph --check` OK；**W37 e2e 180/180 PASS**；**W31 e2e 88/88 PASS**。
- union: 80 chunks / 2,818 proxies / 780,170 tris（含 6 chunk 回退后）/ 20,043,055 B（w44 后含 59 shoulder 的最终 union tri 见 manifest）。boundaryWall skipped 1375（−3）。
### FINAL 修订（4c379caa9a1961fb）

- 7f3e 冻结后 W41 指出：6 个 W37 protected chunk 的 `cell.layers.visual.records` 仍残留上一轮 `road-shoulder` record（65 records vs manifest 59）。
- 修：`build-world-v4.mjs` 的 shoulder 处理改为遍历全部 cell —— manifest 外的 chunk 剥离 `road-shoulder` 记录并重算 `visual.bytes/triangles`、`stats.visualBytes/triangles`、`cell.contentHash`；6 个 stale GLB 移出 `public/data/spatial/shoulder/`（`.tmp/pano-w43/stale-shoulder-glb/`）→ 现在 **world visual records = manifest = 59**。
- 该步后 world contentHash → **4c379caa9a1961fb**（v2 6f4e59fe55e79612 818,559B · v3 bc01687e642b78be 1,552,755B · v4 3bc18dec62abe2dd 1,292,843B）；union 58aed72b75d9fc0d / graph 25ab59c4d474125e / attr c7eecebed5e8dcd4 不变。**lead 裁决 f6e 为唯一 FINAL（不回滚 7f3e）**。
- 复验：validate-world v2/v3/v4 PASS；spatialAssembly 22/22；W44 6/6；W31 e2e 88/88；W37 e2e 180/180（均绑 f6e）。
### FINAL #3（4c379caa9a1961fb）— W44 switchback guard（full-061 回退 3 列）

- W41 after-bypass：4 flagged / 1 zone，s 9116.6–9119.6 lat 0.75 top 1489.8 vs expected 1473.6（excess 15.6–16.2m）。根因：full-061 hairpin 上层支路 s 9223.7–9232.6 (y1490.5) 距下层走廊 s 9116.6 (y1473.5) 仅 6.9–9.8m，13 列 wide ramp (±6.5) 盖住下层。
- 修：**full-061 整 chunk 回退 pre-W44 3 列 ramp（lats ±2.3）+ 无 shoulder**（same as W37-protected）→ protected 7 chunks（6 W37 + full-061）：wide 58 + 3-col 7 + noRamp 1；shoulder **58 chunks / 143,106 tris / 4,080,608 B**。
- 结果：after-bypass **0 flagged / 0 zones / maxEx 0**；validate-world v2/v3 PASS · spatialAssembly 22/22 · W44 6/6（58 chunk: lateral 2.5–6.3 void 0 / p0.1 −0.232；6.6–8 void 1.257%；p99 0.184m；gap 496/12239=4.05%）· W31 e2e 88/88 · W37 e2e 180/180（首轮 179/180 为 yunbu audio clear 时序 flake，重跑 180/180）· nav --check OK。
- FINAL hashes：contentHash **4c379caa9a1961fb** · v2 6f4e59fe55e79612 (818,559B) · v3 bc01687e642b78be (1,552,755B) · v4 3bc18dec62abe2dd (1,292,843B) · union 58aed72b75d9fc0d · manifest c6870a339dfcc52d · graph 25ab59c4d474125e · attr c7eecebed5e8dcd4 · shoulder 82e1825a3d2bd9ca。
> **post-FINAL#3 stationSource sync（18:52）**：route-stations.json 在 10:43Z 被 W41/W45 追加 w41/w45 字段（91802B, sha 085f24d49d2b4130）后重跑 `w23-sync-panorama`：world.v3 sha → **bc01687e642b78be**、attractions.json → **41e6cac48ca26e56**、inventory → **22665e731f415c24**；contentHash **4c379caa9a1961fb 不变**（v2 6f4e59fe / v4 3bc18dec / union 58aed72b / graph 25ab59c4 / attrHash c7eecebe 不变）；panorama gate 33/33 PASS。引用旧 w3/attract sha 的 evidence 请改绑新值。
