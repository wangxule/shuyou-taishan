# W32 — 拱北石可登顶 collider + 走/跳上石顶 e2e（task-149）

> 2026-12-21 · owner pano-travel-guard · 基于 world 2012082d / app 06bc3ff6（W31 world-unify 为唯一 world writer）

## 1. 问题
- riguanfeng LOD0 有 **RGF_Gongbei_Rock**（9,452 v / 13,284 i，bbox x −1711.37…−1671.46，y 1530.32…1538.40，z −6840.04…−6804.65）
- 现 riguanfeng collision（57）只有 ground/shell/boundary/tree，**没有可登上石面的 collider** → 走不上去，也会穿石。
- 日观峰 platform 地面 y ≈ 1533.78（锚点 x −1697.66, z −6826.87, y 1534；anchor xz 无 rock topAt=−1）；rock 顶最高 1538.4（x −1697.5, z −6833.3 一带 plateau y≥1537.5：x −1698.9…−1696.2，z −6834.6…−6831.4）。

## 2. 设计（W32 collider patch；W31 集成）
交付 world-src/spatial/patches/w32-gongbei-climb.json（collider-proxy-v1 doc：cellId w32:gongbei-climb / routeId landmark:riguanfeng / s [9885,9888] / 2 proxies）：
1. **w32:gongbei:rock:trimesh**（kind w32-gongbei-rock, semantic solid, layer2, mask3840）
   - RGF_Gongbei_Rock **原网格** 9452v/13284i = **4428 tris**（world 坐标，node 无 transform）→ 实心，不能穿石。
2. **w32:gongbei:climb-ramp:trimesh**（kind w32-gongbei-climb-tread, semantic ground, layer1, mask3840）
   - **可走踏面 ribbon**：x −1697.2…−1695.8（宽 1.4 m），polyline knots：
     z−6825.0 → y1533.78（platform 地面）→ z−6829.0 → 1536.87（直坡 37.7°，< maxSlope 50°）→ 贴石面 0.25 m knots → z−6832.0 → 1537.95（top shoulder）
   - 28 v / 26 tris；对 rock 表面最小净空 **0.009 m**（不穿石面）；上段贴 rock top shoulder（x−1696.5 的 plateau 边缘 1537.9；最高点 1538.4 在其西 0.5 m）。
   - **东移以避开 stationAnchor**：原 x−1697.5 路线（0.056 净空）会盖住 anchor（x−1697.66, z−6826.87），故 ramp 移到 x−1697.2…−1695.8（anchor 在 ramp 外 0.36 m，≥胶囊半径 .32）。注入后 anchor down-ray = riguanfeng ground terrace **1533.78**（未被 rock/ramp 挡）。anchor 数据未改。

生成器：scripts/build-gongbei-climb-w32.mjs（读 lod0.glb 的 RGF_Gongbei_Rock node；产出 patch + evidence report + clearance/slope 校验）。**未改任何现有 landmark collision / world 数据**（只写 patch + evidence；W31 负责并进 union/full-065）。

## 3. 验证（browser 注入 patch，pre-W31）
tests/pano-w32-gongbei-climb-e2e.mjs（W32_INJECT_PATCH=1 时动态 import physicsWorld 注入 patch；默认 0 期望 W31 world 已集成）：
- rock collider present：top down-ray → 1538.4 一带（不是旧 ground 1533.78）
- ramp collider present：中段 down-ray → ramp 面（>ground+0.3）
- anchor clear：anchor xz down-ray → 1533.78
- **climb from platform**：teleportAtPoint(−1696.5,−6824.5,1533.83)，fixedTick forward (yaw π) → 280 tick 到 y 1537.98 / z −6831.9（0 fallRespawns）
- **stand 120 tick grounded**：zero intent 120 tick → grounded **120/120**，y 稳定 1537.98
- **solid**：从 front (−1699.0,−6828.0) / side (−1695.0,−6827.5) 朝岩走 240 tick → maxY < 1535（没爬上/没穿过）
- 结果：evidence/pano-w32/gongbei-climb-e2e.json

## 4. 文件与哈希
- patch world-src/spatial/patches/w32-gongbei-climb.json sha16 **d36213d2f2a566a6**（364,933 B，2026-12-21 12:29）
- 生成器 scripts/build-gongbei-climb-w32.mjs
- e2e tests/pano-w32-gongbei-climb-e2e.mjs
- evidence: evidence/pano-w32/gongbei-climb-patch.json, evidence/pano-w32/gongbei-climb-e2e.json
- W31 集成：union 把 patch 归 full-065（riguanfeng）；union budget 不沿用旧 2048/4096 硬限（W31 确认原样并入）。旧 validator 只报 budget/vertices-count 错（expected，union 自有 budget）+ trimesh_present warning。
- 未改 app.ts、landmark collision、world.v2/v3。

## 5. 集成状态（2026-12-21 12:32）
- **注入模式 e2e：9/9 PASS**（W32_INJECT_PATCH=1, injected:true）— evidence/pano-w32/gongbei-climb-e2e.json。
- W31 union 2026-12-21 12:28:30 已产出（public/data/spatial/walkable-union.json），早于本 patch 落盘（12:29）→ 尚未含 w32；W31 已确认会按 collider-proxy-v1 patch 归 full-065 重烘。
- 等 W31 重烘后：node tests/pano-w32-gongbei-climb-e2e.mjs（无注入，默认 W32_INJECT_PATCH=0）→ 期望同样 9/9 PASS（injected:false）。
## 6. W31 union 集成 FINAL
- union contentHash **e12cb304bc400824**（12:37 读，W31 报 195b83b5 后又重烘过）；full-065.collider-proxy.json sha16 **38d7551e89f1f490**（806,116 B，28 proxies）。
- full-065 内 w32 proxies：u:patch-w32-gongbei-climb:w32:gongbei:rock:trimesh（9452v/4428 tris, solid）+ u:patch-w32-gongbei-climb:w32:gongbei:climb-ramp:trimesh（28v/26 tris, ground）。
- **union 注入 e2e 9/9 PASS**（W32_INJECT_UNION=1 注入 union full-065 doc；evidence/pano-w32/gongbei-climb-e2e-union.json）：rock 1538.28、ramp 1535.71、anchorClear 1533.78、climb 280 tick→1537.98、stand 120/120 grounded、solid maxY<1535、0 fall。
- 注：默认 app 仍加载旧 world.v2 collision（union seam 未接，W31 说待 W34 释放 app 窗口）；默认无注入 e2e 需等 seam 生效。静态核对：evidence/pano-w32/gongbei-climb-union-check.json。

## 7. W31 static FAIL 修复：anchor capsule carve（12:40）
- W31 报告：riguanfeng stationAnchor 的 capsule (r0.32,h1.72) 被 rock 侵入（33 tris 在 anchor@h0.8 0.8m 内，最近 0.0m）。
- 修：生成器在 anchor 竖轴 y∈[1533.8,1536.3] 距离 <0.8m 的 rock 三角全部删掉 → carved **47 tris**，rock 4428→**4381 tris**；ramp 不变。
- 挖后 anchor 胶囊轴 (y1534..1535.72) 到剩余 rock 最小距 **0.81m**（r0.32 → margin 0.49m，≥0.15）；0 tris <0.8m。
- **新 patch sha16 e6f879db7ce46c7c**（364,134 B）；e2e 注入 9/9 PASS；evidence/pano-w32/gongbei-climb-anchor-carve.json。
- W31 重烘 union 后 full-065 rock = 4381 tris。
## 8. anchor carve 并 union FINAL（12:40）
- W31 重烘后 union contentHash **8781ced627b48c38**；full-065 sha16 **9ba7680a85ef7e65**（805,317 B，28 proxies，16,785 tris），w32 rock **4381 tris**（carved 47） + tread 28v/26 tris。
- W31 静态 spatialAssembly **PASS 21/21**（anchor.capsuleClear 26/26；walkBand minClearSpan 2.0m @s9886.918）。
- **union 注入 e2e 9/9 PASS**（anchor-carved union doc；evidence/pano-w32/gongbei-climb-e2e-union.json）。
- evidence/pano-w32/gongbei-climb-union-check.json 已更新。
## 9. W33 baseline 后 union + seam（12:51）
- W33 baseline profile 2ad6f730；union contentHash **4226ec4b4664900e**；full-065 doc sha16 9ba7680a85ef7e65（同）— w32 rock 4381 tris / tread 26 tris 保留。
- **`?union=1` seam 无注入 e2e 9/9 PASS**（evidence/pano-w32/gongbei-climb-e2e-seam.json，injected:false）：真正走 world.v4 union collider（hit name col:full-065:u:patch-w32-gongbei-climb:...）；climb 280tick→1537.98、stand 120/120、solid front 1534.54/side 1534.03 <1535、anchor 1533.78。
- seam 模式注意：enterStation 后 streamer 停在 full-000；需先 `zone.ensureCoverage(state.s)` 才载入 full-065（e2e pre 已加）。
- union 注入 e2e 仍 9/9 PASS（更新至 4226ec4b union）。world.v4 contentHash 0c0dd7382ec4fbe6（未切默认；`?union=1` seam 可用）。

## 10. 默认 world.v4 union 切默认后 FINAL（13:05）
- W31 切默认：world.v4 contentHash **927bf18a66c7ea64**（world.v2 sha16 dd5958e8e8e6a2a0 / world.v3 c4c97ec460cc31b5 / world.v4 7c7da953f80a6b70）；union contentHash **790d038a56d15c2f**；full-065 9ba7680a85ef7e65（rock 4381t + tread 26t）；profile 2ad6f730。默认 URL 直接 union，无需 ?union=1 / 注入。
- **默认无注入 e2e 9/9 PASS**（evidence/pano-w32/gongbei-climb-e2e.json，injected:false）：hit col:full-065:u:patch-w32-gongbei-climb:...rock、ramp 1535.71、anchorClear 1533.78、climb 280tick→1537.98、stand120=120/120、solid 1534.26/1534.03<1535、0 fall。
- 备份：injection 旧 evidence → gongbei-climb-e2e-injectpatch.json；seam → gongbei-climb-e2e-seam.json；union 注入 → gongbei-climb-e2e-union.json。union-check v4 记录默认 world 数据。

## 11. W31 FINAL FREEZE 重绑（13:11）
- world contentHash **b377130bda375cf6**（w2 699aed92c4e57c64 / w3 a9921463a5a62f59 / w4 7d64f49aacc985ef）；union 790d038a56d15c2f；profile 2ad6f730da7c47ac；attractionsHash da98cbedbec3af26。
- 默认无注入 W32 e2e 在 frozen world 重跑 **9/9 PASS**（evidence/pano-w32/gongbei-climb-e2e.json；world b377130bda375cf6；generatedAt 2026-12-21T05:11:20Z；injected:false）。
- union-check v5 已绑定 frozen hash。

## 12. W39 FINAL 重绑（13:36）
- world contentHash **4b4daf39ae2ba9f6**（v2 995c82b8eda867b3 / v3 85e15d7e0359701a / v4 1f4359bf1c0c696a）；union 790d038a56d15c2f 不变（sha f1969be5757e2231）；profile 2ad6f730。
- 默认无注入 W32 e2e 在 W39 world 重跑 **9/9 PASS**（evidence/pano-w32/gongbei-climb-e2e.json；world 4b4daf39ae2ba9f6；generatedAt 2026-12-21T05:36:34Z；injected:false）。
- union-check v6 绑定 W39 hash。

## 13. W45 FINAL f6e2015b 重绑（18:13）
- world contentHash **f6e2015b946a7019**（v2 b497cd842ed6efd1 / v3 4abe160361ffa590 / v4 01bb61fdc1c42264）；union a574dcb593ac1459（sha bf21c8c1ed493af5）；profile 2ad6f730。W44 后 W37 内景回退 3-col ramp + 删 stale shoulder 等修复都在。
- **W32 默认无注入 e2e 9/9 PASS**（evidence/pano-w32/gongbei-climb-e2e.json；world f6e2015b946a7019；generatedAt 2026-12-21T10:13:13Z；injected:false）。
- union-check v7 绑定 W45 final。

## 14. FINAL #3 4c379caa 重绑（18:58）
- world contentHash **4c379caa9a1961fb**（v2 6f4e59fe55e79612 / v3 bc01687e642b78be (post stationSource sync) / v4 3bc18dec62abe2dd）；union **58aed72b75d9fc0d**（manifest c6870a339dfcc52d）；profile 2ad6f730；attrHash c7eecebe。W44 switchback guard：full-061 回退 3 列 ramp。
- W32 默认无注入 e2e **9/9 PASS**（world 4c379caa；generatedAt 2026-12-21T10:46:36Z）。union-check v8 + w46-final-rebind.json。
- 同轮：guard 58/58、corner 272/272、site25 207/209（2 wallBlocks flake，见 site25-wall-flake-w45.json）。

## 15. W47 visual carve 后重绑（20:01）
- W47 裁 20 个 landmark lod0 (13,745 tris)；contentHash 仍 **4c379caa9a1961fb**（routes/collision union 不变），新 hash：attractions 6f108af7c72d66f8 / attrHash **3fa3cd7a9b0cb2f1** / v3 **50351566c02bc9f9** / v4 **7d5a3eb95cc974d0**；v2 6f4e59fe 不变。
- W32 默认 e2e 在 carve 后重跑 **9/9 PASS**（world 4c379caa，generatedAt 2026-12-21T12:01:24Z）。guard 58/58、corner 272/272、site25 207/209（2 wallBlocks flake）沿用（绑 contentHash 未变）。
- union-check v9 + evidence/pano-w25/w47-rebind.json 已更新。

## 16. W47 FINAL 797d387c 重绑（21:05）
- contentHash **797d387c5b8c8114**；v2 c8f479e9d193eb41 / v3 f5a7a735ba0b19ce / v4 52f5e3b2b56c836e；union 58aed72b75d9fc0d（manifest c6870a33 未变）；attrHash 4c1fafefb2bf40aa；attractions 14b43e27bb07f958；profile 2ad6f730。
- W47 = LOD0/lod1/hlod carve + terrain cap(3656) → 碰撞 union 未变，e2e 重跑结果与 4c37 相同：guard 58/58、corner 272/272、W32 9/9、site25 207/209（2 wallBlocks flake）。
- union-check v10 + evidence/pano-w25/w47final-rebind.json 已更新。

## 17. W49 P1c FINAL 4997064c 重绑（19:52）
- contentHash **4997064cd74b8e0d**；v2 e3bb50e0d4cd0036 / v3 bba552e5321ef8f7 / v4 01b2e7c389b3f044；union 0a86a610cf984450（manifest ee401c17de3bd44d）；attractions c98e5c6a0d08f964 / attrHash ad9e1925a84a9366；full-065 2288f3982c7b6150。
- W49 移位 5 站（doumugong,bixiaci,tianjie,yuhuangding,hutian）+ P1b riguanfeng shell carve + P1c shengxianfang shell carve → full 26 站 W22 entries 全量重建。
- **site25 209/209 PASS**（11:30:15Z，full green；此前 2 wallBlocks flake 随重建消失）、**W32 9/9 PASS**（11:52:32Z）、guard 58/58、corner 272/272。
- union-check v11 + evidence/pano-w25/w49p1c-rebind.json。
