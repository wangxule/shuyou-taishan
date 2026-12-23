# evidence · pano-backdrop（task-106）

泰山大背景（DEM 分级大网格 + 卫星影像）+ 沿途植被（thin-instanced 松/阔叶/古柏/灌木/草丛/山石/石灯）
的真实浏览器证据。所有数字来自最后一次完整 e2e 运行（world contentHash 78c79133d6ec94a1，
world.v2.json 为 P2 B 岱庙去主路化后的 courtyard-exemption 版本；boot 已恢复正常）。

## 产物

| 文件 | 说明 |
|---|---|
| `pano-landscape-e2e.json` | e2e 报告：44/44 PASS 的逐项 checks + samples（stops / diffs / walk / runs） |
| `shots/01..10-*.png` | full 路线 10 个 s 点的 1280×800 截图（岱庙 → 玉皇顶） |
| `shots/11-diff-s4800-*.png` | s=4800 同机位：on / off / on-2 / terrain-only（像素证据） |
| `shots/12-standard-s1683.png` | standard tier 截图（1024 贴图 / 65% 植被） |
| `shots/13-panorama-haze-fallback.png` | ?panorama=1 无 weatherVisual 时的 haze fallback |
| `contact-sheet.png` | 8 格拼图（02,04,05,06,07,09,10,12） |
| `landscape-build.json` | build-landscape.mjs 的烘焙报告：tier 计数、植被计数、文件大小、源 hash |

## 关键结果（e2e 44/44 PASS，`tests/pano-landscape-e2e.mjs`）

- **A street 默认**：`landscape()` enabled:false，0 个 `landscape:*` mesh，cameraClip 1400（原样）→ 既有 street 基线不动。
- **B `?zone=full&mainline=1&quality=high`**
  - terrain：6 mesh（1 main + 5 zone）/ **85,564 v / 165,666 tri** / 贴图 2048 ready / 1 mat / cameraClip **10000** /
    haze owner `weather-visual`（不碰天气雾）。
  - scene census：20 个 landscape mesh（6 地形 + 14 植被 = 2 active zones × 7 kinds），全部 enabled；
    `isPickable=0, checkCollisions=0, physicsBody=0`。
  - 植被初始 vz-0,vz-1 已加载：**1,860** 可见实例 / 54,356 tris（pine 153, broadleaf 147, cypress 15,
    shrub 500, grass 914, rock 114, lantern 17）。
  - 10 个 s 点逐站截图 + active-zone 窗口平移：
    `3181: vz-1|2|3` → `4800: vz-2|3|4` → `6026: vz-3|4|5` → `8103: vz-5|6|7` → `9200: vz-6|7`；
    最终 **8/8 zones loaded**；可见实例数随 s 变化：1860 → 3069 → 3726 → 3659 → 3653 → 2026 → 823。
  - **像素证据**（s=4800 同机位 1280×800）：on vs off `meanAbs 29.546 / changedRatio 0.318`；
    on vs on-2（时间漂移）`meanAbs 0.728 / 0.0011` → on/off 是漂移的 40×。
    只隐藏植被（terrain-only）`meanAbs 2.456 / changedRatio 0.0664` → 植被本身也被真实渲染。
    `landscapeSet({enabled:false})` 后 enabled landscape mesh = 0、visibleInstances = 0；重新 enabled 还原
    （enabled = 6 + visibleMeshCount，总 mesh 不变）。
  - **纯视觉**：在 s=8103 `simulate(1.2, {speedTier:'walk'})` → endS 8104.57 / 72 ticks，landscape 可见与隐藏**完全一致**；
    地形/植被 mesh 无 physicsBody、无 checkCollisions、不可 pick。
  - 0 console / page / API error。
- **C `?zone=full&mainline=1&quality=standard`**：tier standard，**78,834 v / 152,264 tri**，贴图 1024，
  effectiveDensity 0.65；s=1683 可见实例 1,228（high 同点 3,069 → ~40%? 因不同 window；标准档 < high ✓）。
- **D 开关**：`?landscape=0`（full 全关：enabled false / mesh 0 / cameraClip 1400）；
  `?landscape=1`（street 强制开：standard tier，26 个 landscape mesh，vz-0..2 已载）；
  `?landscapeDensity=0.5`（effectiveDensity 0.5，可见 936 vs 1860）；
  `?panorama=1&quality=standard`（无 weatherVisual → haze **owner=landscape-fallback**，fogMode 2，
  density 0.00028，applied=true；地形+植被正常）。
- 首启（含 landscape await）：full+mainline high **~3.7 s**（此前 2.4–3.0 s）；street ~1.6 s。
  `initLandscape` buildMs ≈ 200–250 ms（含贴图 wait）。

## 单元 / 回归

- `node --experimental-strip-types --test tests/unit/landscapeBackdropVeg.test.mjs` → **17/17 PASS**
  （配置 / manifest / 网格数组 / 法线 / 冲突区洞 / **走廊净空** / 7 类几何 / 植被廊道&禁区&贴地 /
  NullEngine 的 RoadsideVegetation s 区加载 / app 接线守卫）。
- `npm run test:unit` → **843 tests, 841 pass, 0 fail, 2 skipped**（与基线一致；中间曾因
  panoramaConfigUi 的源码字面量守卫 `this.camera.maxZ = s.viewDistanceM` 失败，已把该赋值保留在
  `applyLandscapeCameraClip()` 里：先 base 视距，再按 landscape 扩展 far clip）。
- `npx tsc --noEmit` → 0 错。
- 回归：`tests/scenery-fx-e2e.mjs` → **60/60 PASS**；`tests/d-mainline-e2e.mjs` → **450/450 PASS**
  （均用临时 OUT 路径，未覆盖各自 evidence）；本次运行重新生成了 evidence/d-mainline-*.png 截图（同机位）。
- 净空（烘焙高度场，3261 sample × 5 lateral，与 mesh 同款 bilinear）：
  high & standard 均 **worst at route +0.27 m @s282 / |lat|≤3 +0.57 m @s7795 / ≤6 +0.91 m /
  >0.75 m 越界 0/3261**（≤10 m 的 +26.67 m @s3473 是 switchback 崖壁，预期）。

## 期间事件（不影响最终证据）

- e2e 首次运行时 full-000 的 visual/collision 层为 null（P2 B 岱庙去主路化 + 当时 worldDatabase 尚未加
  courtyard exemption）→ boot 失败。pano-daimiao-routefix 修了 `loadWorldDatabase` 并重建 dist 后恢复；
  本目录所有 e2e 结果均是恢复后（world contentHash 78c79133d6ec94a1）的最终运行。

## 复现

```
cd openworld
node scripts/build-landscape.mjs
node --experimental-strip-types --test tests/unit/landscapeBackdropVeg.test.mjs
node tests/pano-landscape-e2e.mjs          # dev server 4180
```

源文件 hash（sha256 前 16）：
landscapeBackdrop.ts 76c3bab6f38218b9 · roadsideVegetation.ts cff53be47d5b1e58 ·
app.ts 49581c75863a9bc5 · build-landscape.mjs 655cde94beee4ba5 ·
unit test 15828bf1a517e2a4 · e2e c0397062fe870603 ·
landscape.json a2d6c217d8b9c15e · terrain-high.json 66fd797b5326c137 ·
terrain-standard.json 0dee53587a5ec4f0 · vegetation/manifest.json b74cab951ae6edc2。


## W47 terrain cap 后植被重烘（2026-12-21）

- W47 封顶 `terrain-high.json`（s3600–3760，main 2 + cz-0 155 顶点，maxDrop 16.58 m）→ 新
  **terrain-high sha256 `66a22fe4c59f6f7d…`（923,620 B，FINAL）**；本目录旧的 `landscape-build.json`
  是 12:49（W9 fusion）的 build 报告，不含 W47 cap。
- 用 `node scripts/build-landscape.mjs --vegetation-only` 重烘植被（新增的 vegetation-only 模式
  **不写 terrain / 贴图 / landscape.json**；跑完 terrain-high 仍为 66a22fe4，terrain-standard 80f3c493，
  landscape.json d583be61，均未变）。
- 结果：unit `landscapeBackdropVeg.test` **18/18 PASS**（重烘前 offTerrain=10）；全量 unit 1,138 pass / 0 fail。
  新植被 7,047：pine 886 / broadleaf 458 / cypress 50 / shrub 1788 / grass 3311 / rock 491 / lantern 63；
  per-zone 412,1048,1189,1242,1142,1222,568,224。
- 新 vegetation manifest sha256 `5b82dbe6e9d029a3…`；zone sha16: 00 50938220 · 01 b37b7ad5 · 02 5961d0ae ·
  03 1107535f · 04 e7100cda · 05 86940b64 · 06 f75df97d · 07 09cb218e。
- 报告：`evidence/pano-backdrop/vegetation-rebake-w47.json`（terrainSource hashes + 新 totals + file hashes）。
- 旧的 `shots/`、`contact-sheet.png`、`pano-landscape-e2e.json` 是 12-20/10:14 的截图证据，未随 W47 重拍
  （场景已是 W9/W18/W26/W47 之后的状态；最终 e2e 由 W41 统一重绑）。


## W49 P1b FINAL 后植被重烘（2026-12-22）

- W49 P1b FINAL：world.v3 `d23e93b0c5e1394a` / contentHash `2933e1e9751910ba` / attractionsHash
  `fce248130a950738`；landmark bounds 位移 → 旧植被 28 个实例在新 landmark bounds 内。terrain 未变
  （terrain-high `66a22fe4…`、terrain-standard `80f3c493…`、landscape.json `d583be61…`）。
- 重烘：`node scripts/build-landscape.mjs --vegetation-only --rebake-label=w49 --rebake-reason="…"`；
  报告 `vegetation-rebake-w49.json`（含 worldSource + terrainSource + 新 hashes）。
- 新 vegetation manifest sha256 **`0ad25df8351a02b3…`**（3179→3388 B，新增 `rules.ancientPineExclusionAlign`）；
  zone sha16: 00 1176b4ca · 01 706cdcd9 · 02 e67223ac · 03 25a9a059 · 04 f8e86a94 · 05 262c5679 ·
  06 d36d001a · 07 0c0d935e。植被 7,144（pine 932 / broadleaf 474 / cypress 53 / shrub 1825 /
  grass 3324 / rock 471 / lantern 65）；per-zone 413,1159,1234,1213,1107,1229,558,231。
- **trees/manifest.json 保持被钉住的 `99aaf466cf3c43b5`（26660 B）不变**：7 个 gameplay-cell 的
  contentSources 钉它，重跑 build-ancient-pines（9/5）会改 hash 并让 validate-world/w39Layers 失败。
  改为在 build-landscape 加 ancient-pine exclusion alignment：按 trees manifest 目标 9 pine / 2 broadleaf
  删除圈内多出的 3 个 broadleaf（runtime 本来就过滤）；`manifest.rules.ancientPineExclusionAlign` 记录
  `hitBefore {pine:9,broadleaf:5} → dropped {broadleaf:3}`。另修：add() 在取整后的 x,z 重采样 terrainH
  （原 2 个 rock 差 0.06/0.07 m 卡阈值）。
- 复跑：`landscapeBackdropVeg.test` **18/18**、`ancientPines.test` **9/9**、`npm run test:unit`
  **1146 tests / 1138 pass / 0 fail / 8 skip**。world `2933e1e9` 未变（W41 可直接沿用）。
- 注：`evidence/pano-w11/pines-build.json` 经一次 build-ancient-pines 重跑后 excluded 数字为 9/2（一致）；
  shots/contact-sheet/pano-landscape-e2e 仍为旧版（未重拍）。
