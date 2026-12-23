# evidence/pano-hlod-batch — task-103 25 站 HLOD / LOD 批量

**Verdict: PASS**（2026-12-20，pano-hlod-batch）

| 指标 | 结果 |
|---|---|
| HLOD 新增 | **25/25** 站（daimiao 已有 task-101 的 1,837-tri HLOD） |
| HLOD 三角面 | **605–1,975**（cap 2,000；25 站合计 41,830 tris / 5,549,604 B；均值 1,673 tris / 222 KB） |
| hlodReady（registry.overview） | 1 → **26** |
| attraction status | ready 1 → **26**（26/26；partial 0） |
| LOD0 超 200k | 仅 bixiaci 252,554 → **196,340** tris（bytes 17,351,400 → 13,099,532；−24.5%） |
| world.v3 restage | 944,536 B，sha256 `e041167cf687e07cd90843b059a4b1fcc230f438bae9bd38cbef22d22fc33d40`；contentHash **a4d255d335514a7f 不变**；attractionsHash 3b77edeebb08b7d3 → `b9aa4b9310279b1b` |
| panorama gate | **PASS 33/33**，0 errors，1 warning（既存 license claimed-not-legally-reviewed） |
| panorama e2e | **PASS 438/438**，console/page errors 0 |
| bixiaci A/B | min SSIM **0.9570**；min foreground IoU **0.9956**；noise floor **0**（像素全同） |
| 残留 budget 违例 | 3 站 texture >2048（jingshiyu 4096 / tangmoya 2552 / wuyueduzun 2304，均为旧源贴图、未改）；daimiao 原 4096 仍在。三角面违例 0。 |

## 文件

- `build-report.json` — 生成器机器报告（25 站 lod0/hlod 前后、cell、bbox、budget；bixiaci per-material/per-node 表；plan；checks）。
- `verification.json` — 独立交叉校验：world 绑定、26 站 HLOD readback、budget 违例集合、gate/e2e 结果、backups；`pass: true`（0 errors）。
- `hlod-cell-plan.json` — 25 站 LOD1 源 HLOD cell 扫描结果（cell/tris/clusters）。
- `hlod-cell-boundary-check.json` — exact 计数校验：chosen cell 的三角面 == manifest；chosen−0.1 m 的三角面全部 >2000；0.1 m 底（8 站）标 smallestPossible。25/25 ok。
- `backup-record.json` / `pre-merge-state.json` — 25 份 manifest 备份 sha + bixiaci lod0 备份 sha；merge 前 world/attractions hashes。
- `panorama-gate-after.json` — restage 后 `validate-panorama-gate.mjs` 报告（PASS 33/33）。
- `panorama-e2e.json` / `panorama-e2e.log` / `panorama-shots/` — 26 站 runtime e2e（438/438 PASS，含 26 站 arrival/hero/extra 截图）。
- `hlod-preview/` — 5 站（bixiaci/shibapan/zhongtianmen/guandimiao/wuyueduzun）把 `hlod.glb` 当 lod0 拦截载入的 massing 预览（1280×800，arrival 机位）；`summary.json` 记 loadedTriangles。
- `ab/` — bixiaci LOD0 A/B：`before/`, `after/`, `before-repeat/`（各含 8 张 PNG + summary.json）、`metrics.json`、`metrics.py`、`contact-sheet-before-after.png`、`plan-iterations.json`（v1 被否 → v2 采纳）。
- `typecheck.log` / `unit-test.log` — 最终合并树 `npm run typecheck` 与 `npm run test:unit` 日志（EXIT 0 / 841 pass 0 fail 2 skip）。
- `README.md` — 本文件。

## HLOD 结果表（25 站）

HLOD = task-101 同款 `hlod-vertex-cluster-massing`，**source 改走 LOD1 顶点色代理**（单材质 + COLOR_0）：因为直接聚类 LOD0（含大量树叶/瓦片碎片）在 ≤2k 下只剩稀疏飘浮三角（先做 preview 实证，见下“为什么用 LOD1 源”）。单材质 + COLOR_0（每面平均顶点色）、0 贴图；`kind/sourceLod/cellM/clusters/vertexColors/textures` 写进 manifest lods.hlod。cell = 从 0.1 m 起逐 0.1 m 扫到的第一个 tris ≤2,000 的 cell（0.1–2.1 m；8 站触底 0.1 m）。

| station | lod0 tris | cell m | hlod tris | hlod bytes | budget violations |
|---|---:|---:|---:|---:|---|
| daizongfang | 29818 | 0.4 | 1668 | 221308 | — |
| guandimiao | 117954 | 1.5 | 1809 | 239920 | — |
| yitianmen | 30100 | 0.1 | 668 | 89304 | — |
| hongmengong | 175170 | 1.5 | 1820 | 241376 | — |
| wanxianlou | 31756 | 0.7 | 1950 | 258512 | — |
| doumugong | 133050 | 0.6 | 1842 | 244264 | — |
| jingshiyu | 77570 | 0.1 | 1602 | 212592 | textureMaxDimension 4096 > 2048 |
| hutian | 42784 | 0.3 | 1972 | 261412 | — |
| huimaling | 60090 | 1.6 | 1688 | 223940 | — |
| zhongtianmen | 87838 | 0.5 | 1921 | 254704 | — |
| kuaihuosanli | 53174 | 0.1 | 658 | 87976 | — |
| yunbuqiao | 60050 | 0.6 | 1829 | 242548 | — |
| wudafusong | 75322 | 0.5 | 1893 | 251004 | — |
| wangrensong | 19648 | 0.1 | 1909 | 253116 | — |
| chaoyangdong | 95994 | 2.1 | 1571 | 208504 | — |
| duisongshan | 86834 | 0.1 | 605 | 80976 | — |
| shibapan | 114595 | 1.7 | 1975 | 261816 | — |
| shengxianfang | 34816 | 0.1 | 1919 | 254440 | — |
| nantianmen | 38501 | 1.1 | 1890 | 250604 | — |
| tianjie | 65192 | 1.6 | 1837 | 243596 | — |
| bixiaci | 196340 | 1.5 | 1814 | 240552 | — |
| tangmoya | 45324 | 0.1 | 1594 | 211516 | textureMaxDimension 2552 > 2048 |
| wuyueduzun | 15706 | 0.7 | 1645 | 218256 | textureMaxDimension 2304 > 2048 |
| yuhuangding | 42266 | 0.1 | 1917 | 254164 | — |
| riguanfeng | 35670 | 0.4 | 1834 | 243204 | — |

- 合计: hlod 41,830 tris（max 1,975 shibapan；min 605 duisongshan），5,549,604 B（均值 222 KB）。加 daimiao（1,837 tris / 96,840 B）后 26 站 43,667 tris / 5,646,444 B。
- 26 站（含 daimiao）HLOD readback 全部通过：triangles == manifest、bytes/sha256 一致、1 material / 0 textures / COLOR_0 存在、≤2000。
- 25 站 manifest: `lods.hlod.state` → ready，`status` → ready，`budget.actual` 填入 hlodTriangles/hlodBytes/textureMaxDimension/imageBytes 并重算 violations；`budget.before` 保存旧值；notes 追加 task-103 记录。
- **其余 24 站 LOD0 未改**（逐站 sha256 === 备份 manifest 中的原 sha，脚本断言）；lod1/collision 也未改。daimiao 未动（hlod/lod0/manifest sha 不变）。
- 8 站 cell 触底 0.1 m → hlod 与 LOD1 很接近（duisongshan 644→605、yitianmen 730→668、kuaihuosanli 668→658、tangmoya 1602→1594、jingshiyu 1652→1602、wangrensong 2000→1909、shengxianfang 2208→1919、yuhuangding 2206→1917）。LOD1 本来 ≤2k + 已经过简化；没有更小可行的 reduce 余量。合法但可后续按需更粗。
- **为什么用 LOD1 源**：用 LOD0 直接聚类得到 25 个 ≤2k hlod（当时 48,508 tris / 2.05 MB，cell 2.0–6.3 m），但 preview 显示多站是稀疏三角碎片（bixiaci/shibapan/zhongtianmen 几乎不可辨）；改用 LOD1 proxy（已被 world-builder 简化、bbox 已收紧）聚类后 preview 成可辨 massing（bixiaci 红墙绿瓦、guandimiao 院落、zhongtianmen 山门），且 bbox 缩水大幅收敛（见下）。daimiao 保留 task-101 原 hlod（LOD0 源）。
- 预扫描/边界证据：`hlod-cell-plan.json`、`hlod-cell-boundary-check.json`。

### HLOD bbox 缩水（比 LOD0 源大幅收敛）

按 `bboxShrinkPct` 最大轴：yunbuqiao 38.44%（y 下沿 880.58→887.35，−6.77 m）、guandimiao 3.38%（−0.36 m）、huimaling 3.04%（−1.76 m）、hongmengong 2.70%（−0.50 m）、chaoyangdong 1.48%、daizongfang 1.18%，其余 ≤0.55%；12/25 站 0 缩水。zhongtianmen 不再缩水（LOD1 保留 y 到 925 的缆车线）。
（LOD0 源时的最大缩水曾达 zhongtianmen 65.45% / duisongshan 32.74% / guandimiao 25.45%——改 LOD1 源后消除。）

## bixiaci：LOD0 252,554 → 196,340（−22.26%）

- 原 LOD0 sha256 `82b692d18c52849ce3ac9ff3009b82ae949f04249bf384fb5d250fab2540a82f`，17,351,400 B，备份在 `world-src/landmarks/bixiaci/backup/lod0.original.glb`（未改）。
- 新 LOD0: 196,340 tris / 246,237 verts / 13,099,532 B / sha256 `18f74dd2568111ac307e4452d452ba3a8e43f74bd5be4f8838e650596f491d93`。
- 6 nodes / 38 materials / 59 textures 保留；bbox 与原点几乎一致（最大 0.0002 m）。
- **方案 v2（采纳）**：68 prims 中 **54 prims / 99,158 tris 原样不动**（包括 interior/雕像/金字/匾额/彩画/窗格/石刻等）。
  只动 14 prims：`paint_teal` 47,616→23,808、`paint_blue` 23,808→11,904（solid quad soup，weld+simplify 0.5）；`roof_grey` 26,092→22,176（0.85）；`roof_yellow` 11,088→9,979（0.9）；`roof_bronze` 8,004→6,803（0.85）；`bark` 32,148→19,264（0.6）；`leaf_pine` 4,640→3,248（0.7）。其余全部 1.0（保护）。welded prims 7。
- **v1（否决）**：uniform 0.765/0.865/0.91 + 植被 0.425/0.525 → 198,728 tris；A/B min SSIM 0.8021 / IoU 0.8502（hall SSIM 0.8744 / IoU 0.9261；shanmen 0.8021 / 0.8502）—— hall 神像袍服/帘幕/格栅与山门前景松枝可见退化。记录于 `ab/plan-iterations.json`，未采纳。
- v2 保护这些 interior/主景材质后，A/B 达到 task-101 同阈值（SSIM≥0.85，fg IoU≥0.99）：**min SSIM 0.9570，min IoU 0.9956**。

### A/B（before 252,554 tris → after 196,340 tris）

| view | SSIM | MAE | PSNR | fg IoU |
|---|---:|---:|---:|---:|
| arrival | 0.9578 | 1.396 | 28.76 | 0.9998 |
| arrival_orbit_l | 0.9992 | 0.022 | 48.01 | 1.0 |
| arrival_orbit_r | 0.9823 | 0.563 | 32.17 | 1.0 |
| arrival_orbit_back | 1.0 | 0 | 138.13 | 1.0 |
| hero | 0.9570 | 1.379 | 28.33 | 0.9988 |
| shanmen | 0.9589 | 1.668 | 28.96 | 0.9956 |
| hall | 0.9999 | 0.005 | 55.25 | 1.0 |
| courtyard | 0.9730 | 0.808 | 31.47 | 0.9980 |
| noise floor (before vs before-repeat) | 1.0 | 0 | — | — |

- 方法同 task-101：Playwright headless Chrome 1280×800，真实 app `?panorama=1&quality=standard` → enterStation('bixiaci') → tour.setView/setOrbit，隐藏 UI；before = 安装前照；after = 新 lod0；before-repeat = 安装后 request interception 回送原 backup lod0（噪声地板，逐像素相同）。`loadedTriangles` = lod0 + lod1（18,436）：before 270,990 → after 214,776。
- `hall` 是室内机位（左上角不是天空）：fg IoU 的 sky-mask 语义不适合室内，应看 SSIM（0.9999）；`shanmen` 是前景松枝遮挡的对外机位（0.9589 / 0.9956）。
- 新 `scripts/pano-hlod-ab-capture.mjs` 对 dev server HMR reload 有重试；最终 before/after/before-repeat 都是稳定窗口重拍。

## 验证

- `verification.json`: pass=true, errors=0。
  - contentHash before/after `a4d255d335514a7f` == sha16(routes)；routes == world.v2.routes；world.v2 sha 未变（`29451dc1...`）。
  - added keys vs world.v2 仅 `attractions,attractionsHash,panorama`；changed=[]。
  - 26/26 status ready；lod0/lod1/hlod/collision state ready 26；registry.overview: total 26, visitable 26, hlodReady 26, views 52。
  - 26 站 HLOD GLB readback 全部通过（同 manifest、≤2000、单材质无贴图、COLOR_0）。
  - budget: 26 站中 22 零违例；4 条 texture violation = 3 新登记（jingshiyu/tangmoya/wuyueduzun）+ daimiao 旧违例；三角面违例 0。
  - backups: 25 份 `world-src/landmarks/<id>/backup/manifest.original.json`；bixiaci `backup/lod0.original.glb` sha 82b692d1…；daimiao manifest sha 未变（12313d98…，task-101 记录）。
- `panorama-gate-after.json`: PASS 33/33, 0 errors, 1 warning（inventory license claim）。同时刷新了 canonical `evidence/p0-panorama-contract/panorama-gate-report.json`（现为 world sha e041… / byStatus ready 26，PASS 33/33）；旧报告备份于 `.tmp/pano-hlod-batch/panorama-gate-report.pre-task-103.json`。
- `panorama-e2e.json`: PASS 438/438；26 站 enter→arrival→hero→extras→LOD 切换→walk→exit 全过；console/page errors 0。
- 单测（targeted）：`node --experimental-strip-types --test tests/unit/attractionContract.test.mjs tests/unit/panoramaRuntime.test.mjs` → 26/26 PASS（已把 byStatus/ready、hlod counts 及两个 negative 断言更新到 task-103 状态）。
- 全量（最终合并树，pano-scenery-fx 最终编辑后）：`npm run typecheck` EXIT 0（`typecheck.log`）；`npm run test:unit` 843 tests → **841 pass / 0 fail / 2 skip**（`unit-test.log`）。

## 复现

```powershell
# 1) 生成 HLOD（LOD1 源）+ bixiaci LOD0（从 backup 原文件出发，幂等）
node scripts/pano-hlod-batch.mjs
# 2) merge：bixiaci 必须先 merge（它的 lod0 文件已变）；若一次性重跑全部 25 站，
#    先暂时移走 world.v3 让 merge 跳过 in-memory validate，最后 stage 会统一校验。
node scripts/merge-landmark-manifest.mjs bixiaci
$ids = 'daizongfang','guandimiao','yitianmen','hongmengong','wanxianlou','doumugong','jingshiyu','hutian','huimaling','zhongtianmen','kuaihuosanli','yunbuqiao','wudafusong','wangrensong','chaoyangdong','duisongshan','shibapan','shengxianfang','nantianmen','tianjie','tangmoya','wuyueduzun','yuhuangding','riguanfeng'
foreach ($id in $ids) { node scripts/merge-landmark-manifest.mjs $id }
# 3) restage + gate
node scripts/stage-world-v3.mjs
node scripts/validate-panorama-gate.mjs --report evidence/pano-hlod-batch/panorama-gate-after.json
# 4) e2e（输出到本 evidence 目录，避免覆盖既有 p1 evidence）
$env:PANORAMA_E2E_OUT = (Resolve-Path evidence/pano-hlod-batch).Path + '\panorama-e2e.json'
$env:PANORAMA_E2E_SHOTS = (Resolve-Path evidence/pano-hlod-batch).Path + '\panorama-shots'
node tests/panorama-e2e.mjs
# 5) A/B 重拍（before 需在安装新 LOD0 前）
node scripts/pano-hlod-ab-capture.mjs evidence/pano-hlod-batch/ab/before --id bixiaci
node scripts/pano-hlod-ab-capture.mjs evidence/pano-hlod-batch/ab/after --id bixiaci
node scripts/pano-hlod-ab-capture.mjs evidence/pano-hlod-batch/ab/before-repeat world-src/landmarks/bixiaci/backup/lod0.original.glb --id bixiaci
python evidence/pano-hlod-batch/ab/metrics.py
```

**回滚**：逐站把 `world-src/landmarks/<id>/backup/manifest.original.json` 拷回 `manifest.json`、删 `public/data/landmarks/<id>/hlod.glb`；bixiaci 再把 `backup/lod0.original.glb` 拷回 `public/data/landmarks/bixiaci/lod0.glb`；然后重走 merge（bixiaci 先）→ stage → gate/e2e。备份清单见 `evidence/pano-hlod-batch/backup-record.json`。

## 残留 / 限制

1. **HLOD 未接 runtime**：`landmarkRuntime` 只加载 lod0/lod1（task-101 已记录）；`hlodReady` 是 `attractionRegistry.overview()` 从 `lods.hlod.state==='ready'` 动态算出的（不是 manifest 字段）。本轮把 hlod 合同/预算补全并让 hlodReady 由 1→26，但运行时还不会加载 hlod。
2. **HLOD 是 massing**（单材质顶点色、无贴图），仅适合远距；已做 5 站 HLOD-as-LOD0 preview（可辨建筑体量），未逐站视觉对照。其源是 LOD1，而不是 task-101 的 LOD0（原因见上）。
3. **3 站 textureMaxDimension >2048 仍违例**：jingshiyu 4096（inscr_jingshiyu_base 3328×4096）、tangmoya 2552（1024×2552）、wuyueduzun 2304（720×2304 ×2）；本轮未改贴图（沿用「simplify」范围），只在 budget.actual/violations 如实登记。daimiao 原 4096 违例仍在。
4. **inventory 未改**：`world-src/panorama/landmark-inventory.json` 仍是 task-102 的 state（ready 12 / fix 12 / rebuild 2）；bixiaci 的 `lod0-over-200k-budget` flag 仍是旧值（尽管 LOD0 已 196,340），`attraction.source.inventoryState` 仍等于 inventory（gate 的 stateMatch 需要）。这与 task-101 对 daimiao 的做法一致（task-101 后 daimiao inventory 仍 fix）。要清理需单独 inventory 重标任务。
5. **ready 的语义**：按 `deriveAttractionStatus` = lod0/lod1/hlod/collision 全 ready + bounds + arrival/hero views；不代表 license 已法律审查（仍 claimed-not-legally-reviewed）、也不代表 texture budget 清零。
6. 未改 app/runtime；未 git；未 gate rebind（未跑/未动 B1/D 等 gate 证据；只跑 panorama gate/e2e）。
7. `world-src/panorama/attractions.json` inputs/counts 被 merge 更新（attractionsHash b9aa4b93…，mergedManifests 26 条）；`public/data/world.v3.json` 重 stage。其它 evidence 未动，除了 `evidence/p0-panorama-contract/`（stage-world-v3 标准输出：world-v3-validation.json / panorama-gate-contract-only.json / world-v3-stage.json 时间戳更新）。
