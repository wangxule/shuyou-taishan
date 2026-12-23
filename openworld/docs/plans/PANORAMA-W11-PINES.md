# W11：泰山古松精模（6 个 high-poly 古松 + 名松点/沿路布置）

> task-121 · owner **pano-pines-hires** · 2026-12-20（W23 重烘 2026-12-21）
> 新模块：`src/game/ancientPines.ts` · `scripts/build-ancient-pines.mjs` · `tests/unit/ancientPines.test.mjs` · `tests/pano-pines-e2e.mjs`
> 数据：`public/data/trees/`（6 assets × 2 tiers，16.3 MB high + 2.7 MB standard）
> 接线：`src/game/roadsideVegetation.ts` + `src/game/ancientPines.ts`；W18 风摆、W24 legacy-pine hide 分别由 pano-street-city / pano-p1-runtime 接入 app.ts / landmarkRuntime（W11 未改 app.ts / world / gate / 未 git）
> 证据：`evidence/pano-w11/`（pines-build.json · pano-pines-e2e.json · shots/ · contact-sheet.png · before-after.png · README.md）
>
> **状态：FINAL（W23 阶梯化 + W28 ground + W9 terrain 重烘后，2026-12-21 09:15）**：full-profile `e73bd7d4…`（22,246 行 / 6,249 阶 / 15 stairSections）· terrain-high `b5ae555d…`（924,340 B）· world.v3 `544f88cb…`（contentHash `2012082d…` / attractionsHash `33740da9…`）· trees manifest `99aaf466…`（build 01:12:42Z；e2e 01:15:03Z）。
> **unit 9/9 · e2e 48/48 · landscapeBackdropVeg 18/18 · tsc 0 error**（W23 重烘后；W18 风摆 / W24 legacy-pine hide 已并入；**当前布局/数字以 §13 为准**，§5–§12 的坐标与数字为 12-20 版）。
>
## 1. 目标与结论

用户反馈「路边树/松太假，泰山松粗壮高大、数百年」→ W11 用 **6 个程序化 high-poly 古松**（trunk / 板根 / 树皮纵脊 / 主枝 / 次级枝 /
3D 针叶簇）替换名松点与沿路的 46-tri 锥形低模松。**不是 billboard、不是贴图卡片、不是视频/照片**：
全部是真几何（high 档 42,632–83,920 triangles / 株），顶点色 + 2 个 StandardMaterial，thin-instance。

- **6 个资产**：望人松 · 五大夫松南株 · 五大夫松北株 · 对松山云端高松 · 对松山崖畔卧松 · 岱宗古松。
- **15 株布置 / 7 个点**：五大夫松（3）· 望人松（2）· 对松山（6）· 快活三里 / 中天门 / 云步桥 / 十八盘（各 1）。
- **尺寸/树龄依据公开资料**（见 §2 来源）：望人松 7.52 m / 冠幅 14.8×15 m / 约 500 年；五大夫松两株 5.2 / 6.2 m、相距 9 m、约 300 年；对松山油松 6–12 m。
- **s 窗口流式**（±80 m）：走到名松点附近才 fetch 对应 .bin 并建 mesh；离开即隐藏（数据缓存）；峰值 298,220 tri（5 株）/ 279,924 tri（对松山 6 株）。
- **取代假树**：古松周围按半径剔除低模 pine / broadleaf（26 / 30 / 18 / 17 / 20 m）→ 共 **17 株 low-poly pine + 4 株 broadleaf** 不再绘制（望人松窗：可见 low-poly pine 467→450、可见 instance 2941→2920）。
- **纯 visual**：`isPickable=false / checkCollisions=false / physicsBody=null`；对走测无影响（simulate 同 endS 同 ticks）。
- **app.ts 零改动**：`createRoadsideVegetation` 内嵌创建 `AncientPines`，`landscape().vegetation.ancientPines` 是新增字段；
  `landscapeSet({vegetation:false})` 同时隐藏古松；`?pines=0` 可关（A/B 对比 / 回退）。

## 2. 六个古松资产与公开依据

| asset id | 名称 | 树龄* | 公开树高/冠幅* | 模型实测 H × Wx × Wz (m) | high tri | std tri | high 文件 |
|---|---|---:|---|---|---:|---:|---:|
| `wangren-song` | 望人松（迎客松） | 500 | 7.52 m；EW 14.8 × NS 15 m；胸径 77.1 cm / 基径 88.2 cm；三主枝，招手枝微下垂 | 7.90 × 13.75 × 13.69 | **83,920** | 14,013 | 4.44 MB |
| `wudaifu-song-a` | 五大夫松·南株 | 300 | 5.2 m；胸围 1.5 m；3 m 处分三枝，一枝平伸；冠幅 15 × 10.3 m | 6.04 × 14.99 × 10.52 | **58,754** | 9,824 | 3.02 MB |
| `wudaifu-song-b` | 五大夫松·北株 | 300 | 6.2 m；胸围 1.52 m；3.2 m 处分三枝（南/东/西北）；与南株并列相距 9 m | 6.55 × 12.20 × 11.86 | **46,526** | 7,820 | 2.32 MB |
| `duisong-song-tall` | 对松山·云端高松 | 260 | 对松山油松林 6–12 m、胸径 30–80 cm、树干多弯曲 | 11.42 × 8.94 × 8.67 | **50,676** | 8,790 | 2.49 MB |
| `duisong-song-spread` | 对松山·崖畔卧松 | 380 | 同上；树冠四面开展 | 8.38 × 11.69 × 10.64 | **42,632** | 7,220 | 2.09 MB |
| `ancient-pine` | 岱宗古松（通用） | 600 | 艺术化百年古松（不对应某一株实名古树）：粗干、板根、虬枝 | 9.17 × 13.07 × 10.69 | **54,510** | 9,204 | 2.74 MB |
| **合计** | | | | | **337,018** | **56,871** | **16.31 MB** |

\* 公开来源：
- 望人松：[泰山风景名胜区管理委员会 · 古树名木 · 泰山望人松](https://tsgw.taian.gov.cn/art/2026/1/21/art_363606_10320228.html) — 「树高 7.52 米，胸径 77.1 厘米，胸围 242 厘米，基径 88.2 厘米…冠幅东西 14.8 米，南北 15 米；树冠呈华盖状，伞形，三个主枝，冠茂密，招手枝微下垂」。
- 五大夫松：[泰安市林业局 · 泰山五大夫松](http://lyj.taian.gov.cn/art/2016/12/23/art_47485_3423545.html)、[泰山风景名胜区管理委员会 · 泰山古松](http://tsgw.taian.gov.cn/art/2021/6/17/art_162237_10286454.html) — 两株南北并列相距 9 m；南株高 5.2 m、胸围 1.5 m、3 m 处分三枝；北株高 6.2 m、胸围 1.52 m、3.2 m 处分三枝；近 300 年。
- 对松山：[对松山 · 自然资源](https://wapbaike.baidu.com/item/%E5%AF%B9%E6%9D%BE%E5%B1%B1/1976369) — 天然油松林，树高 6–12 m，胸径 30–80 cm，树干多弯曲，树冠向四面开展，树龄 100–500 年。

> 说明：公开数据是**造型目标**，不是测绘级扫描；几何为程序化艺术重建（方位相对路线做了调整，让主枝/招手枝朝向路面）。
> 实测为 high 档顶点的 AABB；树高误差 −8%…+17%，最大冠幅误差 −17%…+13%（见上表）。`manifest.assets[].heightM/crownEWM/crownNSM` 记的是公开目标值，
> 实测值在 `tiers.high.height / widthX / widthZ`（`pines-build.json.assets[]` 同）。

## 3. 几何做法（真的「精模」）

`scripts/build-ancient-pines.mjs`（纯 Node，无外部几何库，确定性 mulberry32）：

| 部位 | 做法 | high | standard |
|---|---|---|---|
| 主干 | 沿 S 形中心线 swept tube；半径 profile（基径→胸径→梢径）+ 扁鼓瘤节；**树皮纵脊**：5/9/14 瓣 sin + 2 层 value-noise 乘到半径上（±~18%），螺旋 twist；顶点色 = 沟槽暗 / 脊顶亮 + 地衣斑 + 根部苔绿 | 32 边 × 88 环 (6,000+ tri) | 14 边 × 30 环 |
| 板根 | 5–7 条外露根：从树干基部 y≈0.5–0.9 起，沿 sin 摆动曲线探出 1.5–3 m、末端扎到地形以下 0.95 m；鼓包 + 根脊 | 10 边 × 20 环 / 根 | 6 边 × 8 环 |
| 主枝 | 指定 az/elev/length + curl/azWave 的弯曲枝干；按资产设计 3 主枝（望人松「招手枝」= 5.25 m 横伸 + 末端 3 个上翘指枝）；三级次级枝 | 12 边、5.5 段/m | 6 边、2.4 段/m |
| 针叶簇 | 每 pad = 深绿 lumpy 核心（icosphere）+ `area × 26 shoots/m²` 个「针束」；每针束沿枝轴排 12 根**真三角针叶**（宽 2.5 cm、长 0.25–0.55 m，带尖端亮绿/黄绿渐变）；另有 20% 的下垂叶帘盖住核心背面 | 12 针/束，双面光照 | 7 针/束，0.84 倍长 |
| 枝上瘤/断枝 | `ancient-pine` 带 1 根 dead snag（枯枝 stub） | — | — |

- 针叶材质：`StandardMaterial`，`backFaceCulling=false` + `twoSidedLighting=true`，顶点色；**无贴图、无 alpha、无 billboard**。
  针叶法线 = 几何面法线；这样每一根针叶的受光不同，近看有明暗层次。
- 树皮材质：`backFaceCulling=true`，`specularPower 14`，顶点色（沟槽 0.058 → 脊顶 0.46 的明暗对比 + 地衣/苔）。
- 顶点色用 uint8（4 通道）存盘，运行时转 Float32 并 `VertexData.ComputeNormals`。
- 几何没有共享 UV/贴图，因此每个资产为 2 个 Mesh（`bark` + `needles`），各用 1 个共享材质；thin-instance 每株一个 matrix。

## 4. 数据管线

```bash
node scripts/build-ancient-pines.mjs      # 幂等；读 terrain-high/full-profile/world.v3 + collision.json 校验
```

- 输出 `public/data/trees/manifest.json`（schema `taishan-ancient-pines-1`）：6 assets（tiers/high|standard，含 layout/parts/bounds/sha256）、15 placements、7 spots、15 个 low-poly 剔除圈、sources。
- `public/data/trees/assets/<asset>.<tier>.bin`：`[Float32 positions (v×3)] [Uint8 colours (v×4)] [Uint32 indices (t×3)]`，
  manifest 里给 `layout.{positionByte,colorByte,indexByte}` 与 `parts[]`（bark / needles 的 vertexStart/vertexCount/indexStart/indexCount）。
- 同一套 spec 同时烘 `high` 与 `standard` 两档（不是 re-mesh：低档减少环/边/针束/针数、针更长，tier 比 ≈0.17）。
- 构建报告 `evidence/pano-w11/pines-build.json`：per-asset 计数/哈希/尺寸、placement 审计（corridor min 10.3 m / slope max 0.30 / obstacle / spacing）、
  剔除统计（pine 12 / broadleaf 5）、`checks.auditOk=true`。
- 确定性：所有随机来自 seed（`mulberry32(seedOf(...))`），无 `Math.random` / 时间；重复 build 字节一致（sha256 已写入 manifest）。

## 5. 布置（名松点 + 沿路）

| 点 | s (station) | 布置 | 说明 |
|---|---:|---|---|
| **五大夫松** | 7077.48 | `wudafusong-south` (wudaifu-song-a, lat +13) · `wudafusong-north` (wudaifu-song-b, lat +11.5) · `wudafusong-old` (ancient-pine, lat −12.5, 0.9×) | 两株相距 **9.47 m**（官方 9 m），在石坊/五松亭后的上行路右侧；对面配一株古松 |
| **望人松** | 7197.69 | `wangrensong-hero` (wangren-song, lat −11.5) · `wangrensong-old` (ancient-pine, lat +12, 0.78×) | 招手枝朝向路面（yaw 122.8°）；道旁古松在另一侧 |
| **对松山** | 7721.94 | 6 株：`duisong-tall-01/02/03` + `duisong-spread-01/02/03` 左右交错（s 7709–7769，lat −13.5…+16.5） | 松海：3 高松 + 3 卧松，同资产 3 株 thin-instance |
| **快活三里** | 6572.49 | `kuaihuosanli-pine` (duisong-song-tall, 0.95×) | 平路旁高松 |
| **中天门** | 6018.70 | `zhongtianmen-pine` (duisong-song-spread, 0.92×) | 站前古松 |
| **云步桥** | 7038.38 | `yunbuqiao-pine` (ancient-pine, 0.82×) | 桥畔古松 |
| **十八盘** | 8090.27 | `shibapan-pine` (ancient-pine, 0.85×) | 盘道边古松 |

布置约束（build 时逐点断言 + 单测复验）：
- 距 full 路线中心（最近 route 样本）**≥ 8.8 m**（实测 min 10.3 m）→ 不占铺装。
- 地面 `y = terrainH(x,z) − 0.28`（`sinkM`，树基埋 0.28 m；根到 −0.95 m）→ 用 `terrain-high.json` 与渲染地形同款采样（6 m conflict zone 优先）。
- 坡度 ≤0.42（实测最大 0.30）；不落在任何 `landmark-obstacle`（collision.json，pad 1.2 m）内；任意两株 ≥5.5 m。
- **terrainH 采样顺序 = W9 bench → 6 m conflict zone → main graded grid**（同 `landscapeBackdrop` / `terrain-fusion-lib.sampleTerrainTier`）。
  bench 是可见地形（ground−1.15 m）；若忽略 bench 会取到被侵蚀的 hidden DEM（本次实测低 0.19–3.31 m），树会半埋。
  按 bench-first 修正后，原 `duisong-spread-02`（slope 0.45）/ `duisong-tall-03`（slope 0.63）两点移到 bench 平台上更平的位置：
  `duisong-spread-02` s 7729→**7737**, lat −9.5→**−13.5**；`duisong-tall-03` s 7757→**7753**, lat −11→**+16.5**（slope 0.30 max；两者仍在 ±80 m 窗口内）。
- 低模替换圈：`exclusions`（半径 26 m 望人松、30 m 五大夫松、20 m 古松、18 m 高松、17 m 卧松，乘 placement.scale）；
  `roadsideVegetation.buildZoneMeshes` 在 `pine` / `broadleaf` 上按圈剔除 → 当前数据实测 **17 株 low-poly pine + 4 株 broadleaf** 被替换（`manifest.totals.excludedLowPolyPines/Broadleaf`）。

## 6. 运行时（`ancientPines.ts` ↔ `roadsideVegetation.ts`）

```
landscape().vegetation.ancientPines → AncientPineSnapshot
  { active, enabled, tier, s, windowM, placementCount, activePlacements, activeSpots, loadedAssets, loadingAssets,
    failedAssets, meshCount, visibleMeshCount, instances, visibleInstances, visibleTriangles, plannedTriangles,
    totalTriangles, trianglesByAsset, loadMs, fetchCount, fetchBytes, errors, exclusionCount, lowPolyExcluded,
    placements[], assets[] }
```

- `createRoadsideVegetation(scene, {tier,density,baseUrl})` 现在也会：
  1) `await createAncientPines(scene, {tier, baseUrl:'./data/trees/'})`（**failed 时记 `ancientPineError`，不拖垮植被**）；
  2) 把它存为 `RoadsideVegetation.ancientPines`；`tick(s)` 每帧轻量转发（只在窗口变化时动 mesh）；
  3) `activateForS(s)` await 古松窗口加载；`setEnabled(enabled)` 同步；`snapshot()` 加 `ancientPines` / `ancientPineError`；`dispose()` 释放。
- `AncientPines.tick(s)`：`|placement.s − s| ≤ 80` 的 placements 为 active；进入窗口的 asset 才 `fetch` `.bin` → `decodeAncientPineTier` →
  2 个 Mesh（`ancientPine:<assetId>:bark|needles`）+ `thinInstanceSetBuffer('matrix', …)`（`Matrix.Compose(scale, yaw, [x,y,z])`）；
  离开窗口的 asset mesh `setEnabled(false)`，数据保留（再进窗口不重复 fetch）。
- `?pines=0|off|false`（`createRoadsideVegetation` 读 `location.search`）→ 不建 AncientPines、不剔除低模（A/B 对比基准）。
- `landscapeSet({vegetation:false})` / `landscapeSet({enabled:false})` → `roadside.setEnabled(false)` → `ancientPines.setEnabled(false)`；恢复同理。
- `ancientPine:*` 不叫 `landscape:*`：原 `pano-landscape-e2e` 的 `landscape:*` census 断言不受影响；scene 里额外 +2 mesh / active asset。
- **未改 app.ts / landmarkRuntime / world / gate**。`window.__openworld.landscape()` 自动带上新字段。

## 7. 性能

| 项 | high | standard |
|---|---:|---:|
| 6 资产三角形合计 | 337,018 | 56,871 (≈17%) |
| 数据（全部资产 .bin） | 16.31 MB | 2.65 MB |
| 5 株窗口（五大夫松+望人松同窗, s 7106–7182） | **298,220 tri** / 8 mesh / 5 instances | 50,065 tri |
| 对松山 6 株窗口 (s 7709–7769) | **279,924 tri** / 4 mesh / 6 instances | 48,030 tri |
| 沿路单株 | 42,632–54,510 tri / 2 mesh | 7,220–9,204 tri |
| 首次加载 4 资产 (high, localhost) `loadMs` | ~1.3–1.7 s（fetch+decode+ComputeNormals+mesh） | — |
| 走测纯视觉 | `simulate(1.2s, walk)` 同 endS / 同 ticks | — |

e2e 实测（headless Chrome / WebGL2 high，1280×800；`pano-pines-e2e.json.samples.Bperf`）：

| 指标 | 古松 ON（5 株 / 298,220 tri） | 古松 OFF | 备注 |
|---|---:|---:|---|
| 望人松机位 rAF 采样（scenery FX off） | avg 104.1 fps / p95 10.1 ms | 103.2 / 10.2 | W18 风摆并入后 FINAL run（13:54:31Z）；共享 headless 机有抖动 |
| 同机位 gameplay 采样（scenery FX on） | 103.8 fps / p95 10.1 ms | 103.8 / 10.2 | 同 run（更早的 run 曾 86.5 vs 113.3 / 120 vs 120） |
| `__openworld.perf()`（开机以来，含加载） | avg 78.3 fps / p95 11.2 ms / p99 69.0 ms | — | 含首次加载尖峰 max 250 ms |
| 首次 4 资产 load（high, 12.5 MB, localhost） | 0.60 s（`loadMs` 598.1；多次 run 0.58–1.09 s） | — | fetch + decode + ComputeNormals + mesh |
| 走测 `simulate(1.2 s, walk)` | endS 7723.83 / 72 ticks | 7723.83 / 72 ticks | 完全一致（纯 visual） |
| 像素开关（pines on→off，同机位） | meanAbs 3.133 / changedRatio 0.0784 | — | 只隐藏古松（低模已被剔除） |
| 像素 A/B（?pines=0 → W11，同机位） | meanAbs 3.922 / changedRatio 0.0863（望人松）；2.986 / 0.0809（五大夫松） | — | `before-after.png` |
- 12 个资产 .bin 全量 16.31 MB high / 2.65 MB standard，但按 ±80 m 窗口**懒加载**（走到五大夫松/望人松才拉 4 个 = 12.5 MB；到对松山才再拉 2 个 = 4.6 MB）。
- draw call：每个 **active asset** 2 个（bark + needles）→ 峰值窗 8（五大夫松+望人松）/ 4（对松山）。
- 注：多次 candidate run 的 FPS 受共享机器上其它 agent e2e 影响波动大；诚实结论是「5 株 298k tri 峰值时仍有 86+ fps（p95 ≤25 ms），相对 OFF 110–120 fps 属可接受；最终数字见 final 版 e2e JSON」。

## 8. 验证与证据

- 单测 `tests/unit/ancientPines.test.mjs` → **9/9 PASS**（FINAL）：manifest/schema、binary sha/layout/index/normals/colours、非 billboard 尺寸、
  placement 审计（terrain/corridor/slope/obstacle/spacing）、低模剔除圈计数、NullEngine 流式/薄实例/开关/dispose、standard LOD、
  RoadsideVegetation 集成（过滤后 low-poly 数量下降）、wiring 静态守卫。
- e2e `tests/pano-pines-e2e.mjs` → **48/48 PASS**（FINAL；真实 app + headless Chrome，5 个场景：street / full high / ?pines=0 / standard / ?landscape=0）；
  报告 `evidence/pano-w11/pano-pines-e2e.json`（`samples.inputs` 绑定四个输入 sha256）；对比图 `before-after.png`。
- 既有 `tests/unit/landscapeBackdropVeg.test.mjs` → **18/18 PASS**（W9 terrain 重烘后复跑；W11 接入未破坏）。
- `npx tsc --noEmit` 0 error（W11 改动后多次复跑）。
- 数据漂移说明：W8 在 20:44 改 `full-profile.json` 的 y / world.v3，W9 会按新 profile 重烘 terrain。**W11 最终 build/e2e 在 W8→W9 final 之后重跑**；
  中间态运行（terrain 还是旧 profile）的 `pano-pines-e2e` 会有 `landmark-collision: … bytes mismatch` 的 API errors（非 W11 造成，W8 写 world 时必然出现）。
  最终证据快照的 input hashes 记在 `pano-pines-e2e.json.samples.inputs`（fullProfile / terrainHigh / worldV3 / trees manifest sha256）。

## 9. 已知边界 / 后续建议

- **?panorama=1 导览与 legacy 松共存**：`?panorama=1` 的 `enterStation` 会加载 legacy 景点模型（`Wangrensong_HeroPine` / `Foliage_Cards` / `Vegetation_Trunks` /
  `Duisongshan_Pines` / `Vegetation_Needles` 等，距今仍是卡片树）。W11 的古松也会在 mainline/panorama 的 landscape 中显示 → 导览里可能出现「双树」（望人松/对松山）。
  按 lead 指示**本轮不隐藏 legacy**（landmarkRuntime / app.ts 不在 W11 scope，且 W8 正在改景点）。后续建议：`tourEnterStation(stationId)` 时对上述 mesh 组 `setEnabled(false)`，
  或给 `LandmarkRuntime` 加 `hideLegacyPines?: boolean`；mainline 自由行走里 legacy 不加载（只有 daimiao），无重复问题。
- **high 档没有距离 LOD**：high 用 high 几何、standard 用 standard 几何；离得远的同窗株仍按 high 计。若要低端机更稳，可加「>60 m 用 standard 几何」或窗口缩到 60 m。
- 无风摆动画、无 shadow、无碰撞体（同原 roadside vegetation 的纯 visual 约定）；树干/板根可能被 W9 的地形裁切边缘部分遮住（依赖 terrain 重烘）。
- 几何为艺术化程序重建：冠幅/树高与公开数字 ±~17% 内；树皮为几何纵脊 + 顶点色（无贴图）；近看针叶是 1 三角/根的真几何针叶，不是 alpha 卡。
- `?pines=0` 可作为回退；`ancientPines: false` 选项也可用于单测或其它调用方。

## 10. 复现

```bash
node scripts/build-ancient-pines.mjs
npm run pano:pines:unit
npx tsc --noEmit
node tests/pano-pines-e2e.mjs        # 需要 dev server 127.0.0.1:4180
# 手看：?zone=full&mainline=1&quality=high → 开始 → window.__openworld.teleportAtS(7182)
#       window.__openworld.landscape().vegetation.ancientPines
#       关：window.__openworldApp.roadside.ancientPines.setEnabled(false) 或 ?pines=0
```

## 11. 文件清单

- 新：`src/game/ancientPines.ts` · `scripts/build-ancient-pines.mjs` · `tests/unit/ancientPines.test.mjs` · `tests/pano-pines-e2e.mjs`
- 改：`src/game/roadsideVegetation.ts`（import / options / 字段 / exclusion / tick / activateForS / setEnabled / snapshot / dispose / create）
- 改：`package.json`（`pano:pines:unit` / `pano:pines:e2e`；`test:unit` 追加 ancientPines）
- 数据：`public/data/trees/manifest.json` · `public/data/trees/assets/*.bin`（12 个：6 assets × high/standard）
- 证据：`evidence/pano-w11/` → `pines-build.json` · `pano-pines-e2e.json` · `shots/*.png` · `contact-sheet.png` · `before-after.png` · `README.md`
- 文档：`docs/plans/PANORAMA-W11-PINES.md`

## 12. FINAL 状态 / 数据版本

- **此版为 FINAL**（2026-12-20 21:40–21:44）：W8 已宣布输入冻结（`full-profile` sha `2d09eb06…`；s/x/z 未动；其后的 world 改动来自 W16 的 `w16StairsVisual`，`attractionsHash 25cde4c3…` 不变）；
  W9 21:39:54 已按 final 重烘 terrain；之后 `node scripts/build-ancient-pines.mjs` → unit 9/9 → e2e 48/48 → 重生成 contact-sheet / before-after。
  - FINAL inputs：full-profile `2d09eb06…` · terrain-high `8bd326c9…` · world.v3 `3f433e44…`（contentHash `7e4c5242…`）· trees manifest `a2a293c3…`。
- 若之后其它 task 再改 `full-profile` / terrain / world/collision 或 `src/game/app.ts` 的渲染路径：重跑 `node scripts/build-ancient-pines.mjs`（会重算 y 并做 corridor/slope/obstacle 审计）→ `npm run pano:pines:unit` → `node tests/pano-pines-e2e.mjs`。
- **bench-first 修正（21:45–21:49）**：W9 final 提示 terrain 现有 20 个 site bench（可见地形 = bench = ground−1.15，DEM 已侵蚀到 bench 下）→ 修 `terrainH`/单测 helper 加 **bench → zone → main** 采样；重烘后 2 个 duisong 点坡度超阈（0.45/0.63）→ 移到 bench 平台更平处（见 §5）；重跑 unit 9/9 + e2e 48/48（13:49:07Z）。
- **W18（pano-street-city）风摆已并入（21:50:44）**：`AncientPines.tickWind(dt, wind01)` + `windSnapshot()`（root-fixed；thin-instance matrix 叠 ≤1.2° yaw、≤0.6° tilt；wind=0 恢复 base；不改 schema/snapshot）；`roadsideVegetation.tickWind(dt, wind01)` 转发；`app.ts` 的 `tickLandscape()` 加两行调用（dt + timeWeather ambient wind ?? 0.2；W11 自身仍不改 app.ts 逻辑）。W18 改动后复跑：**tsc 0 · unit 9/9 · e2e 48/48**（13:54:31Z；inputs 与 FINAL-2 相同）。
- 过程备注：candidate 期间其它 agent 正在改 `src/**`（Vite HMR 整页 reload）→ e2e 偶发 `window.__openworld undefined` / active 窗口未加载的竞态；已把 wait 改成 s-aware + activeLoaded，FINAL 48/48 一次通过。

## 13. 2026-12-21 W23 重烘（当前 FINAL）

- **输入变更**：W23 山路全线阶梯化 → full-profile `e73bd7d4…`（22,246 行 / 6,249 阶 / 15 stairSections；y 重排）。
  W28 按 W23 profile 重烘 25 站 ground terrace + shell；W9 按新 ground 重烘 terrain（terrain-high `b5ae555d…` 924,340 B；benches 30,065 verts / 57,046 tris；采样仍 bench → zone → main）；
  W28 FINAL 上移 wangrensong / wuyueduzun 模型；W24 siteStream 在 mainline 加载 legacy 站点模型，并加 `LandmarkRuntime.setMeshSuppressor` + `app.tickLegacyPineMask`：
  W11 古松 active 的 spot（active placements 的 spotId）→ 隐藏该站名字匹配 `/pine|needle|foliage_cards|vegetation_trunks/i` 的 legacy mesh（实测 wangrensong / duisongshan active 5/6 时 legacy 全 disabled、`ancientPine:*` 不动）；W24 的 e2e 也已复跑。
- **重烘**：`node scripts/build-ancient-pines.mjs` → 6 assets 不变（337,018 tri / 16.31 MB high；56,871 standard）。
  W23 新 terrain 下 7 个原位坡度超阈（wudafu-old 3.49 / wangren hero .44 / wangren-old .45 / duisong-tall-02 .45 / spread-02 .44 / spread-03 .45 / kuaihuosanli .50）→ 改位；最终 corridorMin 10.3 m / slopeMax 0.40 / auditOk=true。
- **当前 15 株**（`public/data/trees/manifest.json` 为准）：

| id | spot | s | lat | groundY | slope | asset |
|---|---|---:|---:|---:|---:|---|
| wudafusong-south | wudafusong | 7106 | 13 | 926.17 | 0.40 | wudaifu-song-a |
| wudafusong-north | wudafusong | 7114 | 11.5 | 929.77 | 0.33 | wudaifu-song-b |
| wudafusong-old | wudafusong | **7138** | **−12** | 939.72 | 0.04 | ancient-pine |
| wangrensong-hero | wangrensong | **7196** | **−12** | 966.25 | 0.28 | wangren-song |
| wangrensong-old | wangrensong | **7152** | 12 | 946.72 | 0.22 | ancient-pine |
| duisong-tall-01 | duisongshan | 7709 | −11 | 1119.11 | 0 | duisong-song-tall |
| duisong-spread-01 | duisongshan | 7713 | 10.3 | 1119.11 | 0 | duisong-song-spread |
| duisong-tall-02 | duisongshan | **7693** | **13.5** | 1119.11 | 0 | duisong-song-tall |
| duisong-spread-02 | duisongshan | **7693** | **−12** | 1119.11 | 0 | duisong-song-spread |
| duisong-tall-03 | duisongshan | **7753** | 16.5 | 1132.42 | 0.20 | duisong-song-tall |
| duisong-spread-03 | duisongshan | **7718** | **19.5** | 1119.11 | 0 | duisong-song-spread |
| kuaihuosanli-pine | kuaihuosanli | **6574** | 13.5 | 838.85 | 0.09 | duisong-song-tall |
| zhongtianmen-pine | zhongtianmen | 6021 | 14.8 | 838.41 | 0.17 | duisong-song-spread |
| yunbuqiao-pine | yunbuqiao | 7011 | 12.5 | 896.28 | 0 | ancient-pine |
| shibapan-pine | shibapan | 8098 | 13.3 | 1231.87 | 0.27 | ancient-pine |

- **低模替换**：`excluded` 现 **9 pine + 2 broadleaf**（15 circles；W23/W9 重烘后 vegetation zone 落在圈内的低模变少；此前 17+4）。望人松 7170 窗 low-poly pine 424（C 基准 433 → on 时由 W11 exclusion 去掉 9）。
- **e2e 已按 W23 布局更新相机与期望**（48/48）：04 从 s 7120 回看 north；01/12 从 7190 看 hero；06 从 7695 前行；07 从 7700 看 tall-02；13 从 7132 看 old；08 从 6564。
  7106 窗现在 4 株 / 3 assets / 6 mesh / 214,300 tri（hero 在 7196 后不再落在 7106 窗）；7170 窗仍 5 株 / 8 mesh / 298,220 tri。
  数字：loadMs 545.8；pines on→off 2.290 / 0.0634；?pines=0→W11 7.045 / 0.2133（7190 望人松 view）；五大夫松 4.007 / 0.1191；gameplay 120 vs 120 fps；`perf()` avg 84.3 / p95 23.6 / p99 76.4；walk simulate(1.2 s) 同 endS 7724.18 / 72 ticks。
  `?pines=0` 基准里 legacy 松仍可见（无 W11 active → mask off），所以 before 图里是 legacy 树；W11 on 时 legacy 被 W24 隐藏。
- **已知**：`09-zhongtianmen-high.png` 上方被 **W9 bench 的 switchback 上层平地**遮挡（W9 复核：不是 rim；bench-zhongtianmen y 818.5–842.3，s6012 路 y 837.04、眼 838.9，s6051–6061 支路 y 843.44 距 bench 点 6.6 m → 仰视 ~14° 看成「岩板」；这是 W28 ground terrace 的 nearest-centreline 在 switchback 两层的形状，W9 已报 lead+W28）。非 W11 问题，树可见性不受影响；`04` 视角为 7120 回看，pair+灯笼居中。
- 复跑命令：`node scripts/build-ancient-pines.mjs` → `npm run pano:pines:unit` → `node tests/pano-pines-e2e.mjs`。
