# PANORAMA POLISH · W4 — 岱庙—岱宗坊 泰安老街（红门路香客街）

> 2026-12-20 · task-113 · pano-street-city · **状态：已实现 + 真机 e2e 78/78 PASS**
> 用户第 4 点：岱庙→岱宗坊之间很远，要有泰安街区特色建筑/街景，不要零散草坪树。
> 结果：full 路线 s298–646（348 m）沿街建成 162 个铺面的泰安老街 cluster（3 个 116 m chunk，
> 按 s 流式加载 + 独立 Havok 碰撞 + 14.5 m 宽可走街面）；街段内 234 个草/树/石被剔除，
> 改由茶、香烛、客栈、煎饼、山货、朱砂、石敢当、岱宗好物 8 类街铺 + 灯笼串/石灯/国槐树池/
> 石敢当/招牌/A 形摊/布棚组成。**不新开 zone，不改路线、站点 s、world.v2 / world.v3 内容。**

## 0. 一图看懂（证据）

| 证据 | 路径 |
|---|---|
| before → after（同机位 s400） | `evidence/pano-polish-street/before-after-s400.png` |
| 6 个 key stop 联系表 | `evidence/pano-polish-street/contact-sheet.png` |
| e2e 报告（78 checks） | `evidence/pano-polish-street/pano-street-city-e2e.json` |
| 街景截图（10 stops + 2 侧视 + 像素 diff） | `evidence/pano-polish-street/shots/` |
| before 基线（s292/340/400/480/560/620/680） | `evidence/pano-polish-street/before/` |
| 联网调研来源 + 设计映射 | `evidence/pano-polish-street/research-sources.json` |
| 构建报告（哈希/数量/校验） | `evidence/pano-polish-street/city-street-build.json` |
| 资产 manifest + 布局 | `public/data/city-street/{manifest.json,layout.json}` |

## 1. 先调研（web_search → 事实 → 设计）

10 条公开来源（原始摘录见 `research-sources.json`；全部 not-invented facts）：

| 来源 | 关键事实 | 街景落点 |
|---|---|---|
| 泰山区政府《红门路-岱庙-通天街历史文化街区保护规划(2021–2035)》2024-06-18 | 省级历史文化街区 103.4 ha、核心 55.5 ha；**灰顶白墙/灰顶灰墙、青砖粉墙灰瓦**；红门路两侧沿街商铺=民俗商业游览休闲区；保护通天街/仰圣街/福全街/洼子街/东青龙街；沿街广告招牌需与风貌协调 | 灰瓦坡顶 + 浅暖灰抹灰 + 深木/朱柱/黛青梁；8 类店招受统一形制控制 |
| 大众日报《通天街：古城中轴线》2014-12-05 | 通天街两侧多为**上下二层、歇山式硬顶黑砖木结构**临街店铺几十家；周边坡屋顶灰色调；规划沿街限高 ≤10 m（保护区内 ≤12 m）；红门路是登山御道；岱宗坊东侧有泰山奇石馆 | 1–2 层混合（50 个二层 / 112 个一层），檐口 3.2 / 5.55 m，最高脊 ≈7.2 m；山墙/脊饰/挑檐 |
| 中华泰山网《泰城老街巷故事·通天街》2024-03-25 | 通天街长 360 m、宽 8.15 m；旧时店铺林立、**客栈相连**；老字号 **珍元居 / 会芳园 / 同和春 / 义和春 / 如意居 / 杨家扁食铺**；花岗岩石板路；文玩早市/非遗手造 | 4.30 m 开间 × 81 铺面的街墙；石板路沿用 full-profile 的 13 列铺装；街区主题名「通天街 · 老字号」；摊桌摆件 |
| 泰山景区管委会《经营主体信用评价（第13期）》2026-07-07 | 红门路真实在营招牌：**朱砂记(96号)、祈福朱砂馆(118号)、小杨哥的手工坊(84号)、岱宗好物(106-2号)、喜物平安符、栗小曼、迎春茶馆、泰山福虎、岳首工艺品、一和堂** | 招牌「朱砂记」「岱宗好物」；业态 朱砂/平安符/香烛/茶饮/山货 |
| 山东省情·泰安市情《岱宗坊》 | 明嘉靖四十二年(1563) 创建；**全石四柱三门式**；台基 16.55×14.2 m，通高 7.5 m、宽 9.8 m、进深 4.41 m；中门 3.2 m、侧门 1.77 m；《泰安地区志》岱庙北约 300 m | 街尾止于 s646，留 ~48 m 给岱宗坊（其模型 bbox z −642…−596），不遮挡牌坊；石灯/石敢当用同色系石材 |
| 《文化产业》2026-06-04 《文旅转型 看泰安岱庙―通天街》 | 非遗：泰山皮影/泰山面塑/传拓；**通天街两侧古槐是街道标志性景观**；坡顶小青瓦修复街墙；花格窗/屋顶夜景照明；民宿客栈业态 | **国槐树池**（9 个石砌树池 + 低多边形树冠）；木格窗暖光；灯笼/石灯 |
| 大众网《老城老街 积淀历史变迁》2017-05-19 | 仰圣街在岱庙东墙外，最古老街道之一；八大街巷 | 「仰圣街」等街巷名（layout 元数据/调研引用） |
| 微信《老泰城北关（一）》 | 引旧志：**「市肆鳞次，每当香客云集…夜半灯火如繁星罗布」**；红门路旧称盘路街 | **跨街灯笼串 13 道 + 每铺 2 盏 = 324 盏**；香客街主题 |
| 微信《过眼繁华动心弦——古老街道通天街》 | 另一份老字号清单：珍元居、会芳园、同合春、义和春、中华楼、杨家扁食铺、如意居、一间楼 | 老字号店招母题（「通天街老字号」匾 + 摊/幌） |
| 新浪（齐鲁晚报）《通天街重现老县衙风情》2009 | 泰山煎饼、大观泰山玉、范镇火烧、宁阳蟋蟀等特产店 | 「泰山煎饼」「泰山女儿茶」「泰山石敢当」「桃木」招牌 |

**诚实边界**：本段是 full 路线在岱庙北侧→岱宗坊之间的一小段（史实对应红门路/同一历史文化街区的北段）。
把通天街的老字号与红门路的香客/工艺品/茶饮业态并置是 **设计级取意**，不是实测复原；不声称具体店址/建筑尺寸为史实。
建筑、摊位、灯笼、树池全部程序化重建（无外部图片/模型版权问题；纹理为原 v3 street kit 的原创程序化贴图 + 新绘字图集）。

### 招牌图集（新绘 1024²，16 格）

- 横匾（0–7）：通天街老字号 · 泰山煎饼 · 泰山女儿茶 · 东岳香烛 · 岱宗客栈 · 朱砂记 · 泰山石敢当 · 岱宗好物
- 竖幌（8–15）：女儿茶 · 煎饼 · 香烛 · 客栈 · 山货 · 平安符 · 桃木 · 老味道
- 生成：`node scripts/city-street-sign-atlas.mjs` → `public/data/city-street/textures/signs-atlas.png`（Playwright Chromium 栅格化，楷体；构建不依赖 Playwright）。

## 2. 位置、尺度与可走性（W4 250–450 m / W2 协调）

| 项 | 值 |
|---|---|
| 街段（show street） | **s298 → s646 = 348 m**（在 250–450 m 要求内） |
| 3 chunks | city-street-0 [298,414] · city-street-1 [414,530] · city-street-2 [530,646]（各 116 m，27 开间/侧 ×2 侧 = 54 铺面） |
| 铺面 | **162 个**（81/侧），开间 4.296 m；一层 112 / 二层 50；檐口 3.20 / 5.55 m，最高约 7.2 m（≤10 m 限高） |
| 立面 | 距中心线 **±7.2 m**；进深 6.4–10.0 m；铺面底 = 路缘石标高（centerline y −0.807，即 full-profile 横断面边缘 dy） |
| 无碰撞净空 | **|lateral| ≤ 4.4 m**（在 5 个高度 × 7 个横向采样 × 0.5 m 间距共 24,395 次，0 命中） |
| 最近碰撞体 | lateral **4.5 m**（树池；摊前 5.2 m、门柱 6.1 m、铺面墙 7.2 m） |
| 可走地面 | **±7.25 m（14.5 m 宽）** — 自建 ground ramp s292–650（15 lats，359 rows，匹配 full-profile crossSectionDy） |
| 街前/街后 | 岱庙 courtyardSMax=284，街从 298 起；岱宗坊 station s=694.13，其 LOD bbox z −642…−596（约 s665–688），街尾 646 留 ~19 m 净距 |
| 高差 | s298 y≈157.2 → s646 y≈163.2，+6.0 m（1.72%），平缓；全程坡度 <1.5° |

### 为什么需要自建 ground ramp

canonical `full-00x` 的 route-ground ramp 只有 3 lats `[-2.3, 0, 2.3]`（见 `public/data/collision/full-001.collider-proxy.json`）。
若不加宽，玩家虽然能看见 13 m 石板街面，却只能在中心 ±2.3 m 的碰撞上走。`public/data/city-street/colliders/street-ground.collider-proxy.json`
提供一条 15-lat ramp：`[-7.25,-6.5,-5.5,-4.5,-3.2,-2.3,-1.6,0,1.6,2.3,3.2,4.5,5.5,6.5,7.25]`，
dys 直接取 full-profile `crossSectionDy`（两端 ±7.25 取边缘 −0.807），与既有 ±2.3 ramp 完全重合 —— 叠加无冲突、无台阶；
`validateColliderProxyDocument` + `validateColliderProxyQa` 均 OK。

### 给 pano-travel-guard 的 W2 契约

`public/data/city-street/manifest.json` 顶层（`cityStreet().streetRange` 同）：

```json
"streetRange": { "fromS": 298, "toS": 646, "groundFromS": 292, "groundToS": 650, "laneHalfM": 4.4, "groundHalfM": 7.25, "facadeLateralM": 7.2, "clearLaneM": 8.8, "groundWidthM": 14.5 }
```

- W2 不做硬 lateral 夹停（travel-guard 确认）：只用失地/last-safe 兜底。s292–650 用 base world ground 本来也有 ±2.3 碰撞；
  本 ramp 把它放宽到 ±7.25 m，walk 模拟 s300→640→300 全程 grounded（0 fall / 0 ungrounded / 0 stuck）。
- 若 W2 需要按 s 段放宽 fall 判定：用 `groundFromS` / `groundToS` / `groundHalfM` 即可；街段外保持原逻辑。
- 街铺/摊/树池/石灯 solid 碰撞体就在街面两侧，横向走会自然被挡（实测 6.8 m 铺面墙 / 4.78 m 摊前沿）。

## 3. 街景组成（对应需求：街铺/茶/香/客栈/灯笼/石灯/树池/招牌）

| 元素 | 数量 | 实现 |
|---|---|---|
| 街铺 | 162 铺面 | v3 street kit `addBay` 几何语汇（灰瓦硬山/歇山式屋顶、挑檐起翘、脊兽、山墙、抹灰墙、木格窗、板门、朱柱、黛青梁、金线、匾额、竖幌、雨棚、货摊、灯） |
| 茶 | tea 26 铺 | 「泰山女儿茶」匾 + 「女儿茶」幌，1 层，带布棚+货摊 |
| 香 | xianghuo 20 铺 | 「东岳香烛」匾 + 「香烛」幌，1 层，布棚+货摊（东岳庙会香客习俗） |
| 客栈 | inn 14 铺（2 层） | 「岱宗客栈」匾 + 「客栈」幌，二层三窗木栏 |
| 煎饼 | jianbing 28 铺 | 「泰山煎饼」匾 + 「煎饼」幌，布棚+货摊 |
| 山货 | shanhuo 20 铺 | 「通天街老字号」匾 + 「山货」幌，货摊 |
| 朱砂/文创 | zhusha 14 铺（2 层） | 「朱砂记」匾 + 「平安符」幌（红门路 96 号真实招牌母题） |
| 石敢当/桃木 | shigandang 18 铺 | 「泰山石敢当」匾 + 「桃木」幌；街口 2 块石敢当石 |
| 岱宗好物 | daizong 22 铺（2 层） | 「岱宗好物」匾 + 「老味道」幌（红门路 106-2 号真实招牌母题） |
| 灯笼 | 324 盏/铺面 2 盏 + **13 道跨街灯笼串** | 每铺檐下 2 盏暖红橙 emissive 灯笼；13 道绳串 5 盏/道（s≈307…640），净空 ≥2.0 m |
| 石灯 | **10 座** | 石座+石柱+暖光灯室+石帽+宝顶 1.85 m；交错于两侧（s 312/344/382/420/458/496/534/572/610/640） |
| 树池 | **9 个** | 石砌方树池 1.52×1.52 m + 土 + 国槐（低多边形树冠 6–7 团，5.5–6.1 m 高）；交错两侧（s 328…630） |
| 摊位 | 100 个 / 布棚 82 个 | kit 原有货摊（木桌+6 色货品+小遮棚）与条纹布棚；feature bay 自动去掉摊/棚避让 |
| 招牌 | 324 面（162 匾 + 162 幌） | 新绘 1024² 泰安招牌图集 16 格（上表） |
| 街口石敢当 | 2 块 | s300.5/301 两侧，s 入口标识 |

**街段三主题**（`layout.runs`）：
- `r0` 厚载门 · 香火市 (298–414)：香烛/煎饼/女儿茶铺，香客启程第一段；
- `r1` 通天街 · 老字号 (414–530)：老字号、客栈、朱砂记、岱宗好物；
- `r2` 红门路 · 岱宗坊前 (530–646)：山货、石敢当/桃木、客栈、茶；街尾接岱宗坊。

### 植被清理（「不再是零散草坪树」）

`scripts/build-landscape.mjs` 读取 `public/data/city-street/manifest.json#vegetationExclusion`：s298–646 内 |lateral|<24 m 的
草/灌木/树/石/石灯统一剔除（**234 个**），只保留 24 m 外 11 个远景树/石。总植被 7481→7247；
zone-0 661→427。`landscapeBackdropVeg.test.mjs` 17/17 仍 PASS（其阈值：pine>500, lantern≥30, grass>1000）。
街景外（s<298、s>646）仍是原来的山景/植被；街段两侧 7.2–17 m 是街铺，远处只剩背景山与稀疏远树。

## 4. 生成管线（复用 v3 street kit / 纹理）

```
old: ../scripts/v3/street-kit.mjs (M11-C1 古风商铺街)   ── 复制并适配 ──▶  scripts/city-street-kit.mjs
     ../public/v3/street/textures/{paving,wood,plaster,rooftile,window}.png ──▶ public/data/city-street/textures/
     ../scripts/v3/street-sign-atlas.mjs 的 Canvas 绘制法 ── 新标签 ──▶ scripts/city-street-sign-atlas.mjs
```

`scripts/city-street-kit.mjs` 的改动（相对 v3）：
- `FACADE_Z 5.5→7.2`，`LANE_HALF 2.7→4.6`（适配 full-profile 13 m 铺装带），新增 `GROUND_DY=-0.807`；
- `SHOP_TYPES` 换成 8 类泰安业态（上面表）；材质名 `taian_street_*`；
- 新增：`addStoneLantern`（石灯）、`addTreePit` / `addBroadleafTree` / `addCrownBlob`（国槐树池）、`addShigandangStone`（石敢当）；
- `addLanternString`：跨街 z ±5.1→±6.45，sag 0.5→0.35；
- `addSignQuad`：**U 轴反向**（见 §6 bug 2）。

`scripts/build-city-street.mjs`（新，607 行）输出：

| 文件 | 大小 | 内容 |
|---|---|---|
| `chunks/city-street-0.glb` | 7,416,368 B · 60,648 tris · 121,656 verts | s298–414；9 个材质 bucket · 6 嵌入贴图 |
| `chunks/city-street-1.glb` | 7,655,980 B · 63,044 tris · 126,448 verts | s414–530 |
| `chunks/city-street-2.glb` | 7,569,392 B · 62,178 tris · 124,716 verts | s530–646 |
| `colliders/chunk-{0,1,2}.collider-proxy.json` | 145 / 147 / 155 proxies | solid boxes：bay 162、post 164、stall 100、planter 9、lamp 10、stele 2 → 共 **447** |
| `colliders/street-ground.collider-proxy.json` | 33,346 B · 359 rows × 15 lats | 1 条 ground ramp（s292–650，±7.25 m） |
| `manifest.json` | — | schema `taian-city-street-1`、range、streetRange、streaming、chunks（sha256/字节）、ground、counts、signAtlas、research、verification |
| `layout.json` | — | bays（162，含 s0/s1/生层/业态/摊棚/feature）、runs、features、shopTypes、cameras |
| `textures/` | 6 PNG | 5 张沿用 v3 + 新 `signs-atlas.png`（1024²，sha 240b848f…） |
| `evidence/.../city-street-build.json` | — | build report（哈希、校验、计数） |

合计：**185,870 tris / 372,820 verts / 22.64 MB GLB**（3 chunks；单 chunk 60–63k tris）。
GLB 不含 node transform；材质 `doubleSided:true`，2 个 emissive 材质（窗、灯笼）+ 1 个灯笼暖光。

### 构建内建验证（build 时 hard fail）
- 3/3 GLB readback 三角形 = builder 计数；所有坐标 finite；bounds 在路线 ±19 m / chunk s-range ±4 m`；
- collider-proxy-v1 结构校验 + QA 全部 ok（3 chunk + ground）；id 全局唯一；
- **净空**：|lat|≤4.4 × 0.5 m × 7 lats × 5 heights = 24,395 样本 → 0 hit；最近碰撞体 4.5 m（clearance 0.1 m）；
- **立面覆盖**：每 bay 25/50/75% 处 |lat|=7.45 m y+1.0 → 486/486 命中 solid；连续 0.5 m 采样 98.06%（bay 转角处 0.5 m 内的斜接小缝，胶囊半径 0.35 m 无法穿过）；
- **ground ramp**：359 rows ≤5 m step、±7.25 m、dys = profile.crossSectionDy 一致、QA slope ≤50°。

## 5. 运行时 + app 接线（与 pano-travel-guard 协调）

### 文件
- `src/game/cityStreetContract.ts`（新，pure / 无 Babylon import）：类型、`parseCityStreetManifest`（contract 校验）、`cityStreetChunkWindow`、`cityStreetIsSInWindow`；
- `src/game/cityStreet.ts`（新，Babylon runtime）：`createCityStreet(scene, { baseUrl?, fetchImpl? })` → `CityStreetRuntime`。
  uses `LoadAssetContainerAsync` + **`instantiateCollisionDocument`**（与 B2 world 碰撞同一套 Havok static body）；
  不 fetch/改 world.v2/world.v3/guide；不依赖 zone streaming。

### 行为
- `createCityStreet()`：fetch `./data/city-street/manifest.json`（parse/validate）→ 加载 ground ramp（1 body）。失败会 reject（app 已 try/catch，不阻塞 boot）。
- `tick(s)`：窗口 = `[chunk.fromS − 30, chunk.toS + 90]`。进入窗口的 chunk 懒加载：并行 fetch chunk collider JSON + `LoadAssetContainerAsync` GLB → `addAllToScene` → 修 glTF root（见 §6）→ 收集 10 个 mesh（__root__ + 9 材质 primitive），禁用/启用随窗口切换。
- chunk 失败被隔离成 `state='error'`（`errorChunks`），不会从 tick 抛出。
- `setEnabled(false)`：仅视觉 mesh 开关（碰撞不改），e2e 像素 diff 证明。
- `snapshot()`：`enabled, lastS, range, streetRange, streaming, chunkCount, chunks[{state,active,error,loadMs,meshes,triangles,colliderBodies,colliderProxies}], activeChunks, loadedChunks, loadingChunks, errorChunks, meshCount, visibleMeshCount, triangleCount, visibleTriangles, colliderBodies, loadMs, ground{...}, errors, source`。
- `dispose()`：container.dispose + collision dispose + ground dispose（幂等）。

### app.ts 的 6 处接线（由 pano-travel-guard 统一合入，2026-12-20 19:29）
1. `import { createCityStreet, type CityStreetRuntime, type CityStreetSnapshot } from './cityStreet'`
2. class fields `cityStreet`, `cityStreetError`
3. `await this.initCityStreet()` 在 `await this.initLandscape()` 之后（`zone.id==='full'`，`?cityStreet=0` 关闭；try/catch → `this.errors.push('city-street: …')`，不阻塞）
4. `frame()` 里 `this.cityStreet?.tick(this.lastS)`（try/catch 记录）
5. `window.__openworld.cityStreet() / cityStreetSet(on) / cityStreetError()`
6. dispose：`this.cityStreet?.dispose()`

**未改** app.ts（本任务只写新文件 + 脚本/测试/数据/文档）；pano-travel-guard 的 W2 防坠/W3 出口/W6 单路线修改与本模块互不干扰。
W6：街景只是 full/mainline 路线的沿街景观 —— 不新 zone、不改 26 站、无地图入口、无 UI 选择器条目；`?zone=street` / `?cityStreet=0` 无街景（e2e F1/F2 验证）。

## 6. 两个必须记下的 bug（已在真机修复 + 验证）

1. **glTF `__root__` 镜像**：Babylon 的 glTF loader 是右手系→左手系，会给 `container.rootNodes` 包一个 `rotationY(π) + scaleZ(−1)`（净效果 **x → −x**）。
   本 GLB 的顶点就是 full-profile 的 left-handed 世界坐标，若不处理整条街会被镜像到 x 轴负侧。修复：`cityStreet.ts` 在 `addAllToScene()` 后把 `container.rootNodes` 的 rotation/position 归零、scale 归 1（并 `computeWorldMatrix(true)`）。
   验证：GLB bounds 与路线 ±19 m 对齐；e2e 走测 grounded（未镜像前街在错误位置，走测会掉地/看不到店）。
2. **招牌文字水平镜像**：原 v3 kit 的 `addSignQuad` 为 three.js 右手系写的 UV 方向，在 Babylon 左手系 + 世界坐标下 U 方向相反（`东岳香烛` 显示成镜像字）。
   修复：`addSignQuad` 交换 U（`[u2,u1]..[u0,u3]`）；重新烘 3 个 GLB。验证：`11-shopfront-*.png` 的匾/幌文字正向可读。

另外：`fetch` 以 `this.fetchImpl` 方式调用时需绑定（`(input,init)=>fetch(input,init)`），否则原生 fetch 报 `Illegal invocation`；已修。

## 7. 测试与证据

```bash
# 重建（先出 texture；本次已提交产物，直接 build 即可）
node scripts/city-street-sign-atlas.mjs        # 新招牌图集（Playwright，可选重跑）
node scripts/build-city-street.mjs              # GLB ×3 + colliders + manifest/layout + build report
# 注意：build-landscape 会读取 manifest.vegetationExclusion（改街段后重跑 landscape）
node scripts/build-landscape.mjs

# 单测 10/10
npm run pano:street:unit
# = node --experimental-strip-types --test tests/unit/cityStreet.test.mjs

# 真机 e2e 78/78（dev server 需在 4180；~40–60 s）
npm run pano:street:e2e
```

### 单测（tests/unit/cityStreet.test.mjs，10 test / ~0.9 s）
1. manifest W4 contract（348 m、s298–646、3 chunks 连续、streetRange、ground 292–650）
2. parser accept/reject（schema/length/chunk gap/streetRange/glb/groundRange）
3. streaming window（100→[], 268→0, 400→0|1, 500→0|1|2, 600→1|2, 700→2, 736.1→[]）
4. 调研来源 ≥8 + 10 个关键词（通天街/红门路/岱宗坊/老字号/珍元居/朱砂记/灰顶/香客/灯笼/女儿茶/石敢当）+ sign labels 对齐
5. layout：162 铺/81 每侧/3 chunk 侧连续、8 业态、1–2 层、sign/banner 指数、树池 9/石灯 10/石敢当 2/灯笼串 13/324 灯、feature bay 去摊棚、cameras
6. GLB：readback tris/verts、9 材质、6 嵌图、doubleSided、bounds 贴路线、UV/有限性、sha256 bind、sign atlas 1024²、texture hash
7. colliders：validator+QA 合法、semantic/layer/mask、box、id 唯一、kinds（bay 162/planter 9/lamp 10/stele 2/stall/post）、**独立净空扫描** 0 hit、立面 100%、最近 collider 4.5
8. ground ramp：lats 15、rows 359、s292–650、dys=crossSectionDy、QA ok、对比 canonical full ramp ±2.3 证明必要
9. 植被剔除：s298–646 只剩 ≤20 个、最近 ≥23.8 m、removed 234、landscape 阈值仍过
10. build report + manifest/layout sha256 绑定

### e2e（tests/pano-street-city-e2e.mjs，78 checks，2026-12-20 PASS 78/78）
- **A** full mainline high boot 3.0 s：cityStreet 安装、ground ramp loaded（359×15，body 1）、streetRange contract、spawn 无 chunk 载入（loaded 0/active 0/vis 0）、0 error；
- **B** 10 个 teleport stops（300/335/370/400/440/480/520/560/600/630）：每站 active window 精确 = 公式、`visibleTriangles` 精确 = manifest（60,648→123,692→125,222→62,178）、visibleMesh 10/20/20/10、colliderBodies 146/293/448/448、grounded、fall 0；截图 10 张 + 侧视 2 张；
- **C** pixel diff `cityStreetSet(false)`：meanAbs **25.91**，changedRatio **0.3293**；恢复 ON 后 diff 0.82/0.001；scene census 30 meshes / enabled 20 / 视觉 mesh 无 physicsBody；
- **D** `simulate(600, {stopAt:640, lookAhead:1.5})`：s300.68→640.75，**9268 tick 全 grounded，0 ungrounded，0 fall，stuck=false**；`direction:-1` s640.75→299.68，**9282 tick 全 grounded，0 fall**；
- **E** wide ground ±4/±5：grounded；pointer-locked `KeyD/KeyA` 撞墙：s340 到 **±6.8**（铺面墙 7.2 − capsule），s600 到 +4.78（摊前沿）/ −6.8；再推 1.8 s 不动，0 fall；
- **F** `?zone=street` 与 `?cityStreet=0`：cityStreet() null、0 cityStreet mesh、0 error；
- before/after + contact sheet（sharp 合成）。
- 复跑：e2e 固定 78 checks，不依赖 wall-clock；本次 log `evidence/pano-polish-street/pano-street-city-e2e.json`。

### 证据文件
```
evidence/pano-polish-street/
  research-sources.json         10 条 web 来源 + facts + designUse（标题/URL 可在报告里点击）
  city-street-build.json        build report（range/counts/chunks/verification/sha）
  pano-street-city-e2e.json     78 checks + stops + diffs + runs
  contact-sheet.png             6 key stops（3×2）
  before-after-s400.png         同机位 before（草坪+零散树）/ after（泰安老街）
  before/street-before-clean-*.png  改造前 s292/340/400/480/560/620/680 基线
  shots/01…12 *.png             改造后 10 stops + 2 shopfront + pixel on/off
```

## 8. 改动文件清单

**新增**
- `scripts/city-street-kit.mjs`（v3 street-kit 改写 · 31→36.6 KB）
- `scripts/city-street-sign-atlas.mjs`、`scripts/city-street-glb.mjs`、`scripts/build-city-street.mjs`
- `src/game/cityStreetContract.ts`、`src/game/cityStreet.ts`
- `public/data/city-street/{manifest.json,layout.json,chunks/*.glb,colliders/*.json,textures/*.png}`
- `tests/unit/cityStreet.test.mjs`、`tests/pano-street-city-e2e.mjs`、`tests/fixtures/city-street-harness.{html,ts}`（独立 GLB 预览 harness，非产品路径）
- `evidence/pano-polish-street/**`、`docs/plans/PANORAMA-POLISH-STREET.md`（本文）

**修改**
- `scripts/build-landscape.mjs`：读 `city-street/manifest.json#vegetationExclusion`，剔除 s298–646 |lat|<24 m 植被（234 个），manifest.rules / build report 记录；
- `public/data/landscape/vegetation/{manifest.json,zone-00.json}` 重烘（totals 7481→7247，zone-0 661→427；其余 zone 未变）；
- `package.json`：`pano:street:build` / `pano:street:unit` / `pano:street:e2e`；`test:unit` 追加 `tests/unit/cityStreet.test.mjs`；
- `src/game/app.ts`：**由 pano-travel-guard 统一合入** 6 处接线（见 §5）；
- `public/data/generated/*`、`world.v2/v3`、26 站 s、`full-profile`：**未改**。

**未做（按 lead 要求）**：不跑 gate、不 git 提交。未重跑全量 `npm run check`/B1/B6/C/D/E/F gate（由 pano-gate-rebind 统一）；
本任务跑了 `npx tsc --noEmit`、`pano:street:unit`、`pano:street:e2e`、`landscapeBackdropVeg.test.mjs`。

## 9. 已知边界 / 后续

- 街景为**设计级**沿街填充（非实测复原）；老字号与红门路店名是来源母题，非 1:1 店址；
- 街尾 s646→岱宗坊 s694 有 48 m 原有景观过渡；岱宗坊 LOD 在 walk 模式仍按原逻辑只在进站 tour 时加载（本任务不改）；
- 街外 s<292 与 s>650 仍只有 canonical ±2.3 m ground（W2 用 last-safe 兜底）；
- 低多边形树冠/石灯为程序化造型；不是高精度植被/雕塑；
- 未给街景加独立 NPC/交互点（E NPC 人口仍在 street 默认；full 路线 NPC 逻辑由 B4 管）；
- 未改 PWA 预缓存清单（offline 缓存可能不含新 GLB，除非 pwa build 重新生成——由后续收口统一）。