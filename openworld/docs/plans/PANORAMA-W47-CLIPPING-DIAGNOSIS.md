# PANORAMA W47 · 截图穿模排查（s1892.6 / 3153.4 / 3656.7）

> 2026-12-21 · owner world-unify · current world 4c379caa9a1961fb · union 58aed72b75d9fc0d
> 证据：`evidence/pano-w47/diagnosis.json` · 截图 `.tmp/pano-w47/shots/`

## 1. 复现（4c379caa）

playwright 载入 4180 dev server，teleportAtS + 路线切线 yaw 截图；D 盘截图：
- `fwd-1892.6.png`: 红墙在路左/右夹路，前方石牌坊（YitianmenPaifang）顶在路中，树冠/古树伸入路上，路面是大块石铺面。
- `fwd-3153.4.png`: 斗母宫：左亭/台基 + 右红殿，前方南穿堂建筑视觉压进路。
- `fwd-3656.7.png` / `lookUp-3656.7.png`: 头顶一整块巨大灰色岩板 + 石槛边，路从其下穿过（约 s 3656–3680）。

## 2. 诊断（collider vs visual）

**三处 collider 都为空**：对 union doc 做 SolidSampler 网格（lat −4..4, h 0.4..4.4）→ 全部 `..`（无一 blocked）；GroundSampler 走廊正常（−0.4..+0.2 内）。即：**碰撞层被走廊 carve 挖开，可走；是视觉几何仍压在走廊里** → 视觉与碰撞不一致（visual penetration）。

lod0 GLB 三角 × 走廊（|lat|<3, dy 0.1..3.0, |Δs|<6）统计：

### 1892.6（full-009，y 241.74）
| landmark/node | tris in corridor |
|---|---|
| hongmengong/Structure_StoneLions | 180 |
| hongmengong/Vegetation_AncientTrees | 166 |
| yitianmen/Structure_YitianmenPaifang | 103 |
| hongmengong/Structure_Nanchuantang | 78 |
| hongmengong/Structure_EastCourtGate | 65 |
| hongmengong/Site_EastCourt_Paving | 30 |
| hongmengong/Site_EastGateSteps | 14 |
| hongmengong/Structure_EastCourt_Walls | 3 |
| hongmengong/Vegetation_LeafCards_cypress | 3 |
| yitianmen/Plaque_Yitianmen | 2 |
| hongmengong/Site_Path_Steps_Plazas | 1 |

### 3153.4（full-015，y 380.29）
| doumugong/South_Chuantang | 528 |
| doumugong/LeafCards_cypress | 7 |

### 3656.7（full-018，y 440.88）
- 无 landmark LOD0 相交（|lat|<3 空）。
- 候选视觉: `terrain-fusion:bench:bench-jingshiyu` bbox [−676,440,−3420]..[−600,483,−3354]（311 verts > y447）；`landscape:terrain-zone:cz-0`；`landscape:terrain`。`w23stair_005`(Yudao_W23Stair_5) 仅 s>=3680 命中中心线（台阶）。
- bench 在中心线 s3669+ 为 route−1.7..−3.6（贴地），但 bench bbox 顶 483 → 其上方结构覆盖了 s~3655 的前上方 → “头顶岩板”（待定归属：bench / cz-0）。

## 3. 根因

**W8 的 landmark shell corridor carve 只作用于 collision 层（landmark collision.json 的 trimesh），没有作用于 visual LOD0 GLB。** 因此路廊在 collision 里是空的（可走），但视觉墙/牌坊/树/穿堂仍占据走廊 → 视觉穿模、行者可穿过。
- 不是 W44 引入：W44 只改 collision；W44 后 full-009 已回退 3-col ramp，地面没变。
- 不是 W43 引入：W43 只重定位 portal 数据/关帝庙；yitianmen/hongmengong/doumugong 的模型未动。
- 3656.7 属 W9 terrain-fusion bench（地形融合平台）与路线过渡段的重叠，同样只有视觉/无 collider。

## 4. 修复方向（待与 W46 对接 / 下一步）

1. **视觉走廊 carve**：对上述 node 的 LOD0 三角做与 collision carve 同一走廊判据的裁剪（去掉压进 |lat|≤2.3 走廊的三角）→ visual==collider；同步 lod1/hlod 与 sha 链（landmark lods sha → attractions → world contentHash）。
2. **3656.7**：trim bench-jingshiyu / cz-0 在走廊上的三角（或在 build-landscape 的 bench/zone 生成里把走廊带设为 route drop），重建 terrain-high/terrain visual。
3. **W46 merged static world（collision=visual）**：W46 的 merged geometry 派生 collider 后，visual==collision 天然一致；W47 先把三处视觉清理作为 merged 的输入（否则 merged collider 会把走廊堵死）。
4. 验证：修后 screenshot 对比 + W31 e2e 88/88 + 这三段中心线 walk 不卡；W46 pilot full-009。

## 5. 待确认

- 3656.7 岩板归属（bench 还是 cz-0）用一个 picking 再确认。
- 视觉 carve 范围：仅三处，还是全 26 站统一做（建议统一，避免更多用户截图）。
## 6. W47 visual carve 执行结果（contentHash 仍 4c379caa9a1961fb）

`scripts/build-w47-visual-carve.mjs --write`：按 W8 shell carve 判据（structure shell 子集：非 veg、area≥0.02、ground rect、band [ground−1.0,+4.5]）∩ corridor（dTri≤2.4, [ry−0.05, ry+2.2], station±110m）裁 visual LOD0。20 个 landmark 共 cut **13,745 tris**。

top cuts: doumugong 2083 (South_Gate 815, West_Gate_Shanmen 591, Bell_Drum_Towers 415, South_Chuantang 127…); shibapan 2097; bixiaci 3002; yuhuangding 1026; tianjie 1010; tangmoya 984; riguanfeng 816; shengxianfang 755; wuyueduzun 609; yitianmen 122 (YitianmenPaifang 120, Plaque 2); hongmengong 321; wanxianlou 218 …

- sha 链：lod0 sha 更新（attractions.lods.lod0 bytes/sha/triangles + world-src/landmarks/<id>/manifest.json）→ attractionsHash **3fa3cd7a9b0cb2f1**；w23 sync → attractions.json `6f108af7c72d66f8`；**v3 sha `50351566c02bc9f9`**、**v4 sha `7d5a3eb95cc974d0`**；v2 `6f4e59fe55e79612` 不变；**contentHash 4c379caa9a1961fb 不变**（routes 未动）。lod1/hlod 未改（未 carve）。

- 复验：validate-world v3/v4 PASS；spatialAssembly 22/22；W44 6/6；W31 e2e 88/88；W37 e2e 180/180。
- 截图：`after-1892.6.png`（牌坊/墙部分清理）；`after-3153.4.png`（斗母宫穿堂中央被打开，视觉出现断面，需 W46 merged 或后续美化）。
- 仍未做：**s3656.7 bench/zone 岩板** 未归属确定未修；lod1/hlod 未 carve。
## 7. s3656.7 岩板归属（hide-both 结论）

- 逐个隐藏 `landscape:terrain` / `landscape:terrain-zone:cz-0` / bench / rim / HLOD / broadleaf / colmesh 都仍在（colmesh isVisible=false，非可见）。
- **同时隐藏 `landscape:terrain` + `landscape:terrain-zone:cz-0` → 岩板消失（只剩天空）** → 岩板是 **terrain-high 生成的地形网格**（main 与 cz-0 zone 二者重叠，所以单独隐藏不消失）。
- 但 terrain-high 在中心线采样为 route−1.6..−4（cz-0 同样 −1.6..−4）→ 说明是**粗网格 (30m) 三角形插值**在走廊上方形成斜坡/overhead（或 zone/main 的接缝三角），需在 build-landscape 的 terrain fusion 里把走廊带上限（≤ route−1.15）重烘。
- 待做：terrain carve（build-landscape 重建 terrain-high + visual） + lod1/hlod carve。
## 8. W47 FINAL（contentHash 797d387c5b8c8114）

- LOD0 carve (20 landmark, 13,745 tris) → step1；**lod1/hlod carve**（19 landmark，38 文件，同 corridor 判据）→ 更新 a.lods + manifest lod1/hlod + **hlod layer landmark-hlod records**（16 cells triangles/bytes/sha, hlod.bytes/triangles, stats.hlod*）+ cell.contentHash → contentHash；**terrain cap**（s3600–3760, R45, route−1.15：main 2 + cz-0 155 verts, max 16.58m；terrain-high sha 66a22fe4c59f6f7d）。
- FINAL sha: contentHash **797d387c5b8c8114** · v2 c8f479e9d193eb41 · v3 f5a7a735ba0b19ce · v4 52f5e3b2b56c836e · union 58aed72b75d9fc0d (manifest c6870a33) · graph 25ab59c4d474125e · attractions 14b43e27bb07f958 · attractionsHash 4c1fafefb2bf40aa · route-stations da8ed2918a92bf00 · shoulder 82e1825a · profile 2ad6f730。
- 验证：validate-world v3/v4 PASS · spatialAssembly 22/22 · W44 6/6 · W31 e2e 88/88 · W37 e2e 180/180。
- 遗留：3656 地形 cap 半径 45m 造成山体削平（观感）；1892.6 牌坊残件 / 3153.4 断面未再修；W46 merged 用最终源重跑。
