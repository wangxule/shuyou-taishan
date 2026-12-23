# W18 / task-127 — 关帝庙→红门 原街景回主线 + 沿街自然动态

> **2026-12-21 W26 更新：** 本文件为 W18 历史记录（98 bays / 1677.7–1891.6 / W16 stairs）。W23 profile 变更 + W24 landmark 自动加载后，已按新 profile 重烘并裁掉 关帝庙 / 红门宫·一天门 重叠段 → **58 bays / 1723.745–1841.621**；见 `docs/plans/PANORAMA-W26-STREET-REBAKE-LANDMARK.md`。 **本文件的 W18 e2e/证据已 retire**（`evidence/pano-w18/RETIRED.md`；旧路径现 forward 到 W26 e2e 68/68；旧 source 在 `tests/archive/pano-w18-roadside-e2e.W18-historical.mjs`）。

日期：2026-12-20 · owner: pano-street-city · 范围：full mainline s≈1677.7–1891.6（原 street C）+ 两条街 W4/W18 的动态层。

## 1. 审计（先答两个问题）

> 原 street C slice/cityStreet 是否在 full mainline 显示？s 范围是否包含 关帝庙→红门？

**否。** W18 之前 full 主线在 s 1670–1910 只有两块 13 列石板路：`full-008`(1624.7–1824.0) + `full-009`(1824.0–1993.8)，
各 4,800 tris / 1 个 ground proxy / **0 个 solid**。原 M11-C1 街景（104 铺面、123,868 tris、457 colliders）只存在于
legacy `street` route（`street-a` 1652.6–1733、`street-b` 1733–1846.15、`street-c` 1846.15–1897.5），既不在 full 的流式/碰撞里，
也没有被 full 渲染（本目录 `before/` 的 9 张截图：只有石板路+低模树/草）。

旧街与 current full-profile 的对齐（`scripts/audit-w18-roadside.mjs` → `evidence/pano-w18/w18-audit.json`）：

| 项目 | 结果 |
|---|---|
| 旧街 bay 中心 ↔ full 弧长 | 映射到 full s 1679.7–1900.6（关帝庙站 1677.31、一天门 1896.82、红门宫 1902.46）|
| xz 偏差 | mean 0.49 m，最大 6.40 m（hairpin 尾段）|
| 竖向偏差 old groundY − current full y | −2.99 … +0.05 m（旧街是旧 profile 烘的，直接套会埋入/悬空）|
| 尾段（old s ≥1871.3，R-49..R-53/L-53）| 旧 r5 发卡弯往东北绕，离 current full 中心线最多 6.4 m；full 已改走西南直上红门宫 |

结论：不能原封不动叠旧 GLB，也不能沿用旧碰撞 s 域。→ **用原资产重铺（re-loft）到 current full-profile**，裁掉发卡尾段。

## 2. street-c-mainline（原 street C 回主线）

`scripts/build-street-c-mainline.mjs` → `public/data/street-c-mainline/`：

- **原资产**：`scripts/street-c-kit.mjs` = `../scripts/v3/street-kit.mjs` 的原样拷贝（M11-C1：`m11_paving/wood/plaster/roof_tile/sign_atlas/lattice_window/flat_vertex/cloth/lantern_emissive`），
  6 张原纹理与旧 `signs-atlas.png`（743 KB）byte-identical（unit test 校验 sha）；8 个原铺型：茶肆、客栈、煎饼铺、山货铺、香客驿站、酸梅汤、鲁味小馆、老面馆。
- **bay**：旧 layout 104 个中保留 98 个（49/侧；旧 L-48/R-48 到 old 1871.3，→ full 1891.607 止），逐 bay 用 full 中心线重算 `s0/s1/center/yaw/width/groundY`（原 `typeIndex/storeys/depth/awning/stall` 保留）；
  旧 `chordDeviation` / 狭窄楔形只让 L-37 一个 bay 的 facade 覆盖有 0.34% 缺口（其余 99.66%）。
- **范围**：full **s 1677.705 → 1891.607**（213.9 m），3 个流式 chunk（1677.7–1749.2 / 1749.2–1821.5 / 1821.5–1891.6），
  **117,538 tris / 235,902 verts**（41,046 / 40,180 / 36,312），GLB 5.46 + 5.37 + 4.98 MB。
- **装饰**：7 条原灯笼串（映射原 s）、32 棵背景树、3 个原始牌坊 portal 保留开口：一天门坊 1847.55、孔子登临处坊 1864.61、天阶坊 1881.63；
  portal 四角 bollard 也保留（12 个）。
- **碰撞**：3 份 `collider-proxy-v1`（`colliders/street-c-0..2.collider-proxy.json`）共 **243 solid**：bay 98 / post 86 / stall 47 / bollard 12；
  `step` 小白盒按 W4 经验剔除（否则上不了人行道）。宽 ground ramp `street-c-ground`: s 1673–1896、11 lats ±5.5 m、224 rows，dys 完全用原 `addPaving` 断面（0.045 中心冠、0.05 边）；
  自检：**±3.4 m 净宽 14,980 采样 0 碰撞**，`minLatHit = 3.45 m`，facade 覆盖 99.66%；`validateColliderProxyDocument` + `QA` 全过。
- **路面**：用原街 kit 自身的 `addPaving`（±5.5 m，平铺）+ `addGroundSkirt`（26 m 土裙）覆盖 full-008/009 的 13 列石板路（同一 full 中心线，y 连续；两端过渡见 §6）。
- **植被**：`build-landscape.mjs` 现在读 `city-street` + `street-c-mainline` 两个 `vegetationExclusion`；streetC 窗口 s1677–1892 |lat|<20 剔除 **142** 条（cityStreet 仍 239）。
  重烘后 **terrain hashes 不变**（high `8bd326c94fa8b168` / standard `e36e4ffc0702564f`）；`landscape.json` 变 `ed935723bf32cd58`（W9 原 `9e8668a…`），veg manifest `b0505c10c9e13423`。

## 3. 自然动态层 `src/game/roadsideLife.ts`

`createRoadsideLife(scene, {tier})` 由 `cityStreet.ts` 内嵌持有（`CityStreetSnapshot.life` / `lifeError`）；
app 每帧只多调 1 次 `cityStreet.tickLife(dt, lastS, timeWeatherRenderView())`。锚点数据：`scripts/build-roadside-life.mjs` → `public/data/roadside-life/anchors.json`（纯数据，
两街共 260 bay：city-street 162 + street-c-mainline 98；lantern 520 / banner 260 / steam 147 / windowGlow 260；man18 台阶湿光 glint 锚点 222 个，取自 `world.v2.w16StairsVisual.arcRange` 7913.993–8523.388）。

| 元素 | 做法 | 预算（high / standard）|
|---|---|---|
| 灯笼光晕 | additive SpriteManager（暖色径向渐变）：每 bay 2 灯笼 + 1 窗光；风摆 `swayAmp=0.012+0.045·wind` + 闪烁 + 夜间更亮；| glow ≤150 / 90 |
| 幌子/旗幡 | 1 个动态 `roadsideLife:banners` mesh（4×5 网格/幡），顶点每帧按风相位起伏（waveMax 0.035–0.2 m）、明暗条纹 4 色；| 28 / 14 幡 |
| 蒸汽 | 开张摊位 3 张 soft billboard/sprite 上升循环（0.34→1.29 m）；| 36 / 20 |
| 店铺状态 | 按 `typeId` 营业时段 + bay-id roll（6% 全天休）：08:00 42 bay 中 33 开 / 9 关；02:00 只剩 24h 客栈等 8 开 / 34 关 → 关店无蒸汽、窗光/灯光减弱；13:00 恢复 31 开 33 蒸汽；| — |
| 风 | `view.ambient.wind` → `roadsideWindEffective = wind*(0.65+0.7*gust)`；clear wind .2→ rain .45，banner maxWave .071→.13，glow sway 也随风；| — |
| 石栏/台阶湿光 | weatherVisual 已把 man18 PBR 石材 albedo×、roughness 0.937→0.732（wet .59）；W18 加 22 个 additive glint sprite 沿台阶踏面/栏顶（wetness>0.05 才显示），dry=0 → afterrain 0.59 → 22；| 22 / 12 |
| 树摆动 | W11 AncientPines 增 `tickWind(dt, wind01)`（根固定，≤1.2° yaw / 0.5° pitch / 0.35° roll，wind=0 恢复 base；不改 snapshot/schema；`?pines=0` 无）；`roadsideVegetation.tickWind` 转发；app 在 tickLandscape 里每帧调；| 15 株 hero |

流式：只保留 `s−18 … s+70` 内的 bay（nearest-first，`maxActiveBays` 64/36）；到窗口边缘自动换批。整层无碰撞、无 pick、不改 world/guide。
实测 tick 成本 `avgTickMs ≈0.06 ms`（high），`lastTickMs 0.2`；全部 0 error。`cityStreetSet(false)` 同时停掉 life 层（sprite/旗幡隐藏），`true` 恢复；`?streetC=0` 只关新街，`?cityStreet=0` 两街都关。

## 4. 代码改动

- 新：`scripts/build-street-c-mainline.mjs`、`scripts/build-roadside-life.mjs`、`scripts/audit-w18-roadside.mjs`、`scripts/street-c-kit.mjs`（原 street-kit 拷贝）
- 新：`src/game/streetCMainline.ts`（从 cityStreet runtime 泛化的同构 runtime：3 chunk GLB + collider + ground，自管 Havok bodies + glTF root transform reset）、`src/game/roadsideLife.ts`
- 改：`src/game/cityStreet.ts` / `cityStreetContract.ts`（嵌 life、`tickLife`、`life`/`lifeError` snapshot 字段、`tier` option）；`src/game/ancientPines.ts`（tickWind/windSnapshot）、`roadsideVegetation.ts`（tickWind 转发）
- 改：`src/game/app.ts`（W18 约 20 行：streetCMainline import/field/init/tick/dispose/API、`tickLife`、`tickWind`、createCityStreet tier）；**未改** weatherVisual / world / guide / settingsPanel
- 改：`scripts/build-landscape.mjs`（读两个 vegetationExclusion ⇒ 重烘 vegetation，terrain 未变）；`package.json`（`pano:w18:build/unit/e2e`，test:unit 加 streetCMainline）
- 新：`tests/unit/streetCMainline.test.mjs`、`tests/pano-w18-roadside-e2e.mjs`、本文件；`evidence/pano-w18/`

## 5. 验证

| 套件 | 结果 |
|---|---|
| `npm run pano:w18:unit` | **8/8 PASS** |
| `npm run pano:w18:e2e` | **62/62 PASS** → `evidence/pano-w18/pano-w18-e2e.json` |
| `npm run pano:street:unit`（W4 回归）| 10/10 PASS |
| `npm run pano:street:e2e`（W4 回归）| 78/78 PASS |
| `npm run pano:pines:unit` / `pano:pines:e2e`（W11 回归，含风摆）| 9/9 · 48/48 PASS |
| `landscapeBackdropVeg.test.mjs` | 18/18 PASS |
| `npx tsc --noEmit` | 0 error |

W18 e2e 覆盖（`tests/pano-w18-roadside-e2e.mjs`）：A 启动/装好/ground/life 挂载；B 14 个 teleport 停靠的窗口、visibleTriangles（41,046→81,226→117,538→76,492→36,312）
+ before/after 像素差（5 个街段 meanAbs 32.7–39.9、changedRatio 0.63–0.82；tail 1905/1920 meanAbs 0.62/0.41 未变）；
C `simulate()` 1680→1890 与反向：各 5775/5739 ticks 全 grounded、0 fall、0 stuck；D 四向横向碰撞：bay 墙 ±5.07、摊前 ±3.13，停住不滑不摔；
E 动态：08:00 open33/closed9 + steam36 + glow126；02:00 open8/closed34、steam0、glow126；13:00 恢复；banner 顶点 1 s 位移 0.122 m、glow sprite 位移 0.067；clear→rain wind .23→.52、wave .071→.13、wetness .15；
F 8100 台阶：afterrain wet .59、glints 22、granite roughness 0.937→0.732（12 个 man18 材质）、ancientPines wind swayed 1 株且矩阵变化；
G W4 cityStreet s300 仍正常且 life activeCluster=city-street；H `?streetC=0` 不装 streetC（cityStreet 仍在）；I 新开页 dry(wet0,glint0)→afterrain(wet.59,glint22) 对照。

证据：`evidence/pano-w18/` — `w18-audit.json`、`street-c-build.json`、`pano-w18-e2e.json`、`before/before-s*.png`（9 张）、
`shots/after-s*.png`（14）、`shots/life-day-s1700.png`、`life-night-s1700.png`、`city-street-life-s300.png`、`stairs-dry.png`、`stairs-wet.png`、`contact-sheet.png`。

## 6. 已知边界/备注

- 街止于 full s 1891.607（旧 L-48/R-48；发卡弯被裁），到红门宫站 1902.46 约 11 m。之后沿用 full 自身的 13 列石板路与 W9/W8 地形（1900 起 full-profile 开始爬升，是既有设计，before 截图里同样存在这份石坡，不是 W18 引入）。
- 三家牌坊只保留旧街开口（无牌坊模型，原 street kit 也不含牌坊）；portal 净宽 3.5–3.9 m。
- 旧街纹理/招牌是原 assets（`../public/v3/street/textures`）拷贝；`street-c-kit.mjs` 为原 kit 原样拷贝（仅改文件名）。
- W16 的 man18 资产/材质未动；湿光只读 weatherVisual；不改公共 weatherVisual. W11 ancientPines 在 `tickWind` 后已 freeze；W9 terrain 未变，只重烘 veg exclusion。
- world.v2 contentHash 未变：`7e4c5242ed684f3a`（c214814abe65aaa7），full-profile `2d09eb0687e58b28`。
- 关键 hashes：street-c manifest `f9b9b2925a72e568`，anchors `699e293c73f7fb37`，landscape.json `ed935723bf32cd58`，terrain-high `8bd326c94fa8b168`。

## 7. 复现

```bash
npm run pano:w18:build   # build-street-c-mainline + build-roadside-life + audit-w18-roadside
npm run pano:w18:unit
npm run pano:w18:e2e
```

(landscape 需先 `node scripts/build-landscape.mjs` 以应用 streetC vegetationExclusion。)