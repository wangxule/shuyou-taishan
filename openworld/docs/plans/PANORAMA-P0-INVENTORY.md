# 全景 P0 · 26 景点资产清单与旧站只读审计

> 2026-12-20 · pano-p0-inventory（task-89）· 旧站只读（未改、未复制、未 git）
> 状态：**P0 清单已冻结（desk audit）**。不是 P1 验收，不是「模型可直接用 / 好看 / 可玩」声明。
> 交付：[landmark-inventory.json](../../world-src/panorama/landmark-inventory.json) · [panorama-inventory.mjs](../../scripts/panorama-inventory.mjs) · [audit.json](../../evidence/p0-panorama-inventory/audit.json) · [audit-summary.md](../../evidence/p0-panorama-inventory/audit-summary.md) · [check.log](../../evidence/p0-panorama-inventory/check.log) · [evidence README](../../evidence/p0-panorama-inventory/README.md)

## 0. 结论速览

- **canonical = 26**：`route-stations.json` 的 26 个 stationId 与旧站 `panorama-layout.json` 的 26 个 hotspot **同序逐字相同**；26 个 source GLB、26 个 layout、26 条 seed、26 条 `data/stops.json` 也对得上。**25 只是旧 v2 文案口径（26 − daimiao，岱庙单列为起点核心景区）**，不是另一份站表。→ §1
- **join 完整、0 unknown**：26/26 有 hotspot、source GLB、layout、placement anchor。26 个 source GLB = 23 landmarks + 3 pilots，**2,759,043 tris / 325,324,432 B（310.25 MiB）**。
- **world LOD 是 23+23=46 个文件，不是 48**：23 个 self-geometry 站各有 `.lod0.glb` + `.lod1.glb`（2,185,440 + 158,382 tris）；**3 个 alias 站** `yitianmen→hongmengong`、`shengxianfang→shibapan`、`nantianmen→shibapan` 没有自己的 LOD 文件，但**各有独立 source GLB**。→ §5.2
- **实测与旧表对账 0 mismatch**：tri/bytes 与 layout.stats、manifest.lod0/lod1、manifest.stats 一致；LOD0 世界 bbox vs manifest.bounds 最大差 **0.0005 m**；source bbox 尺寸 vs layout.dimensionsM 最大差 **0.091 m**；外部贴图 URI 0、缺失贴图引用 0、贴图尺寸解析失败 0。→ §3
- **state（desk audit）**：`ready` 12 / `fix` 12 / `rebuild` 2 / `unknown` 0。规则见 §6。
- **provenance**：旧站自述项目 MIT（`docs/CREDITS.md:20`；`docs/v2/M11_CORRIDOR_PLAN.md:29-30`），状态 `claimed-not-legally-reviewed`。46 条 reference 图片存在（19 站），7 站无参考图；官网参考图是第三方、只作参考，不随模型分发。→ §7
- **旧文档的三处过时数**：碧霞祠 tris 81,348 → **252,554**（M4 后升级）；26 站合计 2,587,837 → **2,759,043**（差值 171,206）；「48 个 LOD GLB」→ **46**。→ §5.5

## 1. 26 vs 25 口径（冻结）

### 1.1 计数证据

| 清单 / 口径 | 数量 | 只读来源 |
|---|---:|---|
| canonical station | **26** | `openworld/world-src/route-stations.json` → `stations` |
| panorama hotspot | 26 | `public/models/panorama-layout.json` → `hotspots`（与站同序、逐字同 id） |
| old world manifest stops | 26 | `public/v2/world/manifest.json` → `stops`：23 self + 3 alias |
| source GLB | 26 | `public/v2/models/landmarks/*.glb` 23 + `public/v2/models/pilots/*.glb` 3 |
| layout | 26 | `public/v2/layout/*.json` |
| landmarks.seed | 26 | `public/v2/data/landmarks.seed.json` |
| `data/stops.json` | 26 | 旧站 |
| world lod0 / lod1 | 23 / 23 | `public/v2/world/*.lod{0,1}.glb`（3 个 alias 无独立 LOD） |
| world LOD 文件合计 | **46** | 23 + 23（**≠ masterplan 写的 48**）；另 trail.glb / trail-hike.glb 各 856,840 B，不是站 LOD |
| 「25」叙述 | 25 | `docs/v2/PLAN.md:10` 等；**= 26 − daimiao**，不是独立数据表 |

### 1.2 「25」从哪来（原话引用，均由脚本回读核验 verified=true）

- `docs/v2/PLAN.md:10`：**“25 个景点”指岱宗坊→日观峰·拱北石（25 站）；岱庙单列为起点核心景区**。与现有 `data/stops.json` 的 26 条对应：移除 `daimiao` 后正好 25。
- `docs/v2/M2_GATE.md:1`：「M2 验收记录：全山 25 景 + 岱庙（26 站）」；`:5`：「25 站红门御道 + 岱庙 = 26 站」。
- `docs/v2/PREVIEW.md:128`：「26 站（25 站红门御道 + 岱庙）」。
- 开放世界侧 `PANORAMA-MASTERPLAN.md:23`：「建议以 26 个可到达景点为 canonical list」。
- 旧站 `docs/v2/*.md` 内 grep「25 站 / 25 景 / 25 处」= 43 条，全部是同一「25 站红门御道 + 岱庙」叙事；**没有一份 25 项的 station 列表 JSON**。

### 1.3 裁定

- **canonical list = 26**（`route-stations.json` 的 order 1–26）：
  `daimiao, daizongfang, guandimiao, yitianmen, hongmengong, wanxianlou, doumugong, jingshiyu, hutian, huimaling, zhongtianmen, kuaihuosanli, yunbuqiao, wudafusong, wangrensong, chaoyangdong, duisongshan, shibapan, shengxianfang, nantianmen, tianjie, bixiaci, tangmoya, wuyueduzun, yuhuangding, riguanfeng`
- 机器校验：`26 − daimiao = 25`（holds，`reconciliation.check25`）。**「25 vs 26」不是少了一个资产**，而是岱庙算不算进「景点」计数。
- 若 UI/宣传仍叫「25 景」，必须先出内容提案写明「25 = 岱宗坊→日观峰 25 站；岱庙单列为起点核心景区、不计数」并保留 daimiao 入口；**不得静默漏接 daimiao 的已有模型**。若不能做这个内容提案，就统一写 26。
- **附带的四章口径差（不是 25/26 差）**：`route-stations.chapter` = 山麓 4 / 红门幽境 6 / 中天云梯 10 / 岱顶天街 6；`PANORAMA-MASTERPLAN §3.4` 的施工分组 = 5 / 6 / 9 / 6。边界差 3 站：`hongmengong`（§3.4 山麓/入门，chapter 红门幽境）、`zhongtianmen`（§3.4 红门幽境，chapter 中天云梯）、`kuaihuosanli`（两边一致=中天云梯）。**area 若用 chapter，请注明它不等于 §3.4 分组。**

## 2. 交付物 / 复现

| 文件 | bytes | sha256 | 说明 |
|---|---:|---|---|
| [world-src/panorama/landmark-inventory.json](../../world-src/panorama/landmark-inventory.json) | 213799 | `887032dc1622b34cc88516a476ec23e5c82de77de00b7809cb8d2c39f031c997` | **26 站主清单** |
| [scripts/panorama-inventory.mjs](../../scripts/panorama-inventory.mjs) | 59433 | `c695d08dca9075ec417cda99615c564accd00ded3e01643226b671b874882b05` | 实测脚本（只读旧站） |
| [evidence/p0-panorama-inventory/audit.json](../../evidence/p0-panorama-inventory/audit.json) | 255535 | `2774c1c65130042628137717cfd1fc814253189bfd06a718a8ca881abfe9b09e` | 机器证据（109 inputs / 39 checks / 72 perFile） |
| [evidence/p0-panorama-inventory/audit-summary.md](../../evidence/p0-panorama-inventory/audit-summary.md) | 9346 | `b814002411c133da0ae91362384100be725d5514fbda7baa24d7e6837e359f6e` | 自动摘要 |
| [evidence/p0-panorama-inventory/check.log](../../evidence/p0-panorama-inventory/check.log) | 567 | `ee34fbc2d805cde17b359fca4024e0a284ae6dd85c10ec9609e35096c3225e17` | `--check` stdout（exit 0） |
| [evidence/p0-panorama-inventory/README.md](../../evidence/p0-panorama-inventory/README.md) | — | — | 证据索引 |

```sh
cd openworld
node scripts/panorama-inventory.mjs --check    # 只读复测：重算 72 GLB 并与已落盘 inventory 对比（忽略 generatedAt）
node scripts/panorama-inventory.mjs            # 实测并重写 inventory + evidence
```

- 最近一次 `--check`：**39/39 checks PASS**，`CHECK PASS: measured inventory == ...`，exit 0（见 check.log）。
- `inputsDigest = 7b0efded0ca9042c0c549a5eef8cd2992fae1114ad102a5cab81f68bf461febe`（109 个输入文件 sha256 聚合；audit.inputs 可逐条核）。
- **只读旧站**：脚本对旧站只 `readFileSync`；写只落 `openworld/world-src/panorama/` 与 `openworld/evidence/p0-panorama-inventory/`。**没有复制模型、没有改旧站、没有 git 操作。**
- sha256 是当次落盘值；重跑只改 `generatedAt` 时 `--check` 仍 PASS（对比会去掉 generatedAt）。

## 3. 审计方法（实测，不硬编码 tri 数）

`scripts/panorama-inventory.mjs` 从 GLB 二进制与旧站 JSON 现算，所有数字可由 `--check` 复测：

- **triangles**：逐 mesh primitive 读 accessor —— `indices.count/3`（mode 4，默认）；无 indices 用 POSITION.count/3；strip/fan = count−2；其它 mode 记 `nonTrianglePrimitives`。实测 72 文件全为 mode 4、全有 indices。
- **positionRefs（非去重顶点）**：Σ `POSITION` accessor.count（不是 unique vertices，不能当建模顶点数）。
- **bbox**：每个 POSITION accessor 的 `min/max` 8 角点经 node world matrix（TRS/quaternion/matrix 逐级相乘）变换后 union；source = 模型局部（`bboxLocal`），lod0/lod1 = world-baked（`bboxWorld`，实测 mesh node transform 数 = 0）。
- **材质/贴图**：统计 materials / textures / images，检查 material→texture→image 引用有效性；统计 baseColor/normal/metallicRoughness/occlusion/emissive 贴图 materials 与 alphaMode。
- **贴图尺寸**：从 BIN chunk 的 bufferView 里直接读 PNG IHDR / JPEG SOF，得 width×height（全部内嵌，无外部 URI）。
- **terrain shell**：用 `world-placement.geometry.{keep,drop,clip}` 的节点名在 source GLB 里按 node→tri 求和；并验证 `keep ∪ drop ∪ clip` 与 source 节点名集合**双向相等**（26/26）。
- **交叉核对列（不是实测来源）**：`layout.stats.{triangles,bytes,vertices,dimensionsM}`、manifest `lod0/lod1.{triangles,bytes}`、`manifest.stats.{sourceTris,lod0Tris,lod1Tris}`、`manifest.bounds`。

**39/39 校验**（完整列表在 audit.json / audit-summary.md）：

- tri：26 source == `layout.stats.triangles`；23 lod0 == `manifest.lod0.triangles` == `stats.lod0Tris`；23 lod1 同理 → 0 mismatch。
- bytes：26 source == `layout.stats.bytes` == `manifest.stats.sourceBytes`；lod0/lod1 == manifest → 0 mismatch。
- bbox：LOD0 world bbox vs `manifest.bounds` max delta **0.0005 m**；source bbox size vs `layout.dimensionsM` max delta **0.091 m**（daimiao y 实测 24.64 vs 报 24.55，四舍五入）。
- 贴图：external URIs 0；missing texture refs 0；image dim decode failures 0；1128 source images 全解析。
- 节点：26/26 placement keep∪drop∪clip == source node names；lod0/lod1 mesh node 无 transform（world-baked）。
- 其他：hotspots 与 stations 同序；26 layouts / source kind 23+3；46 LOD 文件、0 orphan；46/46 reference 文件存在；72 资产 sha256 互不重复；state 26/26 有值、0 unknown。

**局限（不得夸大）**：未渲染、未盲评、未 playtest、未跑碰撞/导航；未查法线/UV/孔洞、未解码贴图像素（只读尺寸）；`grounding.*` 是 desk proxy（`verifiedInField=false`）；许可未做法律审查。

## 4. 26 站总表（实测；hotspot = 旧站 panorama-layout 坐标，单位是全景场景单位）

| # | stationId | 名称 | chapter | hotspot (x, y, z) | source tris | LOD0 | LOD1 | source bytes | state |
|---:|---|---|---|---|---:|---:|---:|---:|---|
| 1 | `daimiao` | 岱庙 | 山麓 | 1.091, 0.839, 6.495 | 467,081 | 467,081 | 5,056 | 31,171,452 | fix |
| 2 | `daizongfang` | 岱宗坊 | 山麓 | 1.091, 0.939, 5.763 | 29,818 | 29,818 | 5,474 | 6,020,584 | fix |
| 3 | `guandimiao` | 关帝庙 | 山麓 | 0.843, 1.337, 4.637 | 117,954 | 117,954 | 27,136 | 13,809,196 | ready |
| 4 | `yitianmen` | 一天门·孔子登临处 | 山麓 | 0.802, 1.520, 4.386 | 32,356 | — | — | 7,116,572 | fix |
| 5 | `hongmengong` | 红门宫 | 红门幽境 | 0.787, 1.537, 4.390 | 176,938 | 175,170 | 16,304 | 22,721,980 | ready |
| 6 | `wanxianlou` | 万仙楼 | 红门幽境 | 0.622, 1.793, 3.960 | 31,756 | 31,756 | 11,784 | 7,850,864 | fix |
| 7 | `doumugong` | 斗母宫 | 红门幽境 | 0.226, 2.454, 3.038 | 140,302 | 133,050 | 6,636 | 19,317,956 | ready |
| 8 | `jingshiyu` | 经石峪 | 红门幽境 | 0.359, 3.016, 2.518 | 83,510 | 77,570 | 1,652 | 27,697,068 | fix |
| 9 | `hutian` | 壶天阁 | 红门幽境 | -0.558, 4.386, 1.297 | 47,936 | 42,784 | 3,912 | 12,637,608 | ready |
| 10 | `huimaling` | 回马岭 | 红门幽境 | -0.694, 4.808, 1.159 | 89,870 | 60,090 | 5,798 | 9,390,096 | fix |
| 11 | `zhongtianmen` | 中天门 | 中天云梯 | -0.606, 5.580, 0.711 | 133,580 | 87,838 | 5,424 | 12,710,672 | ready |
| 12 | `kuaihuosanli` | 快活三里 | 中天云梯 | -0.704, 5.567, 0.252 | 82,250 | 53,174 | 668 | 8,777,136 | rebuild |
| 13 | `yunbuqiao` | 云步桥 | 中天云梯 | -0.803, 6.243, -0.207 | 71,742 | 60,050 | 2,848 | 11,210,464 | ready |
| 14 | `wudafusong` | 五大夫松 | 中天云梯 | -0.821, 6.330, -0.258 | 86,122 | 75,322 | 3,402 | 11,393,860 | ready |
| 15 | `wangrensong` | 望人松 | 中天云梯 | -0.898, 6.538, -0.288 | 30,368 | 19,648 | 2,000 | 6,823,832 | ready |
| 16 | `chaoyangdong` | 朝阳洞 | 中天云梯 | -0.978, 6.672, -0.295 | 99,648 | 95,994 | 9,180 | 11,685,312 | ready |
| 17 | `duisongshan` | 对松山 | 中天云梯 | -1.131, 7.587, -0.760 | 95,508 | 86,834 | 644 | 10,001,144 | fix |
| 18 | `shibapan` | 十八盘 | 中天云梯 | -1.424, 8.367, -1.065 | 324,673 | 114,595 | 13,680 | 25,870,364 | ready |
| 19 | `shengxianfang` | 升仙坊 | 中天云梯 | -1.570, 9.467, -1.369 | 39,580 | — | — | 6,075,812 | fix |
| 20 | `nantianmen` | 南天门 | 中天云梯 | -1.688, 9.688, -1.478 | 45,473 | — | — | 6,971,500 | fix |
| 21 | `tianjie` | 天街 | 岱顶天街 | -1.462, 9.829, -1.469 | 65,924 | 65,192 | 4,544 | 5,826,740 | rebuild |
| 22 | `bixiaci` | 碧霞祠 | 岱顶天街 | -1.190, 10.064, -1.492 | 252,554 | 252,554 | 18,436 | 17,254,072 | fix |
| 23 | `tangmoya` | 唐摩崖 | 岱顶天街 | -1.145, 10.197, -1.558 | 45,324 | 45,324 | 1,602 | 5,305,148 | fix |
| 24 | `wuyueduzun` | 五岳独尊 | 岱顶天街 | -1.142, 10.256, -1.646 | 37,616 | 15,706 | 7,184 | 7,736,780 | fix |
| 25 | `yuhuangding` | 玉皇顶 | 岱顶天街 | -1.187, 10.263, -1.682 | 68,556 | 42,266 | 2,206 | 10,834,488 | ready |
| 26 | `riguanfeng` | 日观峰·拱北石 | 岱顶天街 | -0.906, 10.249, -1.579 | 62,604 | 35,670 | 2,812 | 9,113,732 | ready |

- `—` = 该站为 alias，无自己的 LOD0/LOD1（source GLB 仍在，见 §5.2）。
- 逐站 `flags / stateReasons / detailReasons / terrainShell / grounding / provenance` 均在 inventory 的 `landmarks[]`；`assetLedger` 是扁平的 72 行 sha256/bytes/tris 账本。
- hotspot 的 x/y/z 是旧站 `panorama-layout.json` 的展示坐标（y 是全景场景高度，不是海拔），**不是** route-station 的 `s` 或世界坐标；`routeStation` / `anchor` 另存。

## 5. 实测规模、terrain shell 与对账

### 5.1 实测 totals（GLB 二进制）

| 集 | 文件 | bytes | MiB | triangles | positionRefs | images | imageBytes | materials |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| source GLB | 26 | 325,324,432 | 310.25 | **2,759,043** | 4,479,527 | 1,128 | 158,928,718 | 824 |
| world lod0 | 23 | 276,038,136 | 263.25 | **2,185,440** | 3,767,344 | 1,006 | 138,556,468 | 688 |
| world lod1 | 23 | 12,776,708 | 12.19 | **158,382** | 301,159 | 0 | 0 | 23 |
| LOD 合计 | 46 | 288,814,844 | 275.44 | 2,343,822 | — | — | — | — |

- alias 的 3 个 source GLB 共 117,409 tris（32,356 + 39,580 + 45,473），不进 world LOD 表；所以 source 26 与 lod0 23 不能直接相减当「裁剪量」。
- 23 个 self 站的 source 合计 = 2,641,634 tris → lod0 2,185,440 → **少 456,194 tris**。

### 5.2 world LOD 只有 23+23；3 个 alias 站有自己的 source GLB（关键坑）

| stationId | aliasOf | 自己 source GLB tris | 自己的 lod0/lod1 |
|---|---|---:|---|
| `yitianmen` | hongmengong | 32,356 | 无（ownerGeometry=hongmengong） |
| `shengxianfang` | shibapan | 39,580 | 无（ownerGeometry=shibapan） |
| `nantianmen` | shibapan | 45,473 | 无（ownerGeometry=shibapan） |

- 旧 world manifest 的 3 个 alias 站 `lod0:null, lod1:null`、`stats.keptNodes=[]`；但 `public/v2/models/landmarks/<id>.glb` 有它们各自的完整 source GLB（placement 有 keep/drop/clip）。
- 因此「26 个景点 GLB」在 source 层成立；「LOD 层」只有 23 站。**P1 要先决定：给这 3 站拆独立 LOD0/LOD1，还是落 alias 合同（共享 owner 几何）。** 这是 P0 的 fix flag `alias-no-own-lod`。

### 5.3 terrain shell / LOD0 裁剪

- **20/26** source GLB 含 placement 的 terrain/backdrop 节点（`drop` + `clip`）；不含的 6 站：daimiao, daizongfang, guandimiao, wanxianlou, bixiaci, tangmoya。
- source 的 clip+drop 节点总 tris **336,724**（含 alias 的 13,992）；非 alias 的 clip+drop = 322,732。LOD0 已把它们剔除（`lod0ExcludedNodes` / placement 规则）。
- LOD0 相对 source（23 self 站）共少 **456,194** tris：322,732（clip+drop）+ **133,462 = shibapan 的 LOD0 override**（`manifest.lod0Policy.overrides` 另外去掉 Vegetation_Needles/Pines/Shrubs、Boulders_Outcrops、Inscriptions_Cliff）。
- 17/23 self 站 `lod0-trimmed`；9 站 `lod0-images-pruned`：hongmengong, doumugong, jingshiyu, hutian, shibapan, tianjie, wuyueduzun, yuhuangding, riguanfeng。
- 逐站 `terrainShell` 有 clip/drop 节点名、droppedTriangles、share、是否 override。

### 5.4 预算（PANORAMA-MASTERPLAN §3.3 **建议**门槛，未锁参 → 仅作 flag）

- **LOD0 > 200,000**：`daimiao` 467,081；`bixiaci` 252,554。其余 21 self 站 ≤ 133,050。
- **LOD1 > 30,000**：0 站（最大 guandimiao 27,136；次 bixiaci 18,436、hongmengong 16,304）。
- **贴图 > 2048px**（4 站，5 张）：daimiao `mural_taishan` 4096×256；jingshiyu `inscr_jingshiyu_base` 3328×4096；tangmoya `tangmoya_inscription` 1024×2552；wuyueduzun `wuyueduzun_normal` / `wuyueduzun_base` 720×2304。
- **HLOD/Imposter：0 个；landmark collision：0 个**（旧站 `public/v2` 下无 per-landmark HLOD/collision 文件；v3 有 street-colliders，非 landmark）。这是 P1/P3 欠账，不是 P0 已交付。
- 贴图字节占 source bytes 的 158,928,718 / 325,324,432 ≈ 48.9%；压缩（KTX2/2K）是 P1 主战场。

### 5.5 与旧文档 / masterplan 的数字对账（必须更正）

| 说法 | 出处 | 实测 |
|---|---|---|
|「lod0/lod1 共 48 个 GLB」| `PANORAMA-MASTERPLAN.md:16` | **46**（23+23）；无其他 `.lod*.glb`。差 2 是 alias 站 |
|「26 个景点 GLB 约 310.3 MB」| 同上 | **325,324,432 B = 310.25 MiB = 325.32 MB(十进制)**；按 MiB 一致，引用需标单位 |
| 碧霞祠 81,348 tris | `docs/v2/PREVIEW.md:85`、`M2_GATE.md:24` | **252,554**（M4 后升级，旧文没更新；layout.stats 与 GLB 一致=252,554） |
| 26 站合计 2,587,837 tris / 301.0 MB | `docs/v2/M2_GATE.md:10`、`PREVIEW.md:90` | **2,759,043 tris / 310.25 MiB**；差 171,206 = 碧霞祠升级量 |
| manifest.anchor == world-placement.anchor（26/26） | `M8_WORLD_ASSETS.md:45` | **23/26 相等**：shibapan / shengxianfang / nantianmen 因 M9 shibapan warp 不等 |
| 四章 = 5/6/9/6 | `PANORAMA-MASTERPLAN.md §3.4` | `route-stations.chapter` = **4/6/10/6**（见 §1.3） |

- **anchor 差异细节**：shibapan manifest `(-2186.4, -6468.8, 1165.8, yaw 27.909)` vs placement `(-2189.646, -6472.635, 1146, 27.909)`；shengxianfang manifest `(-2262.2, -6651.3, 1342.5)` vs placement `(-2259.5, -6649.76, 1341)`；nantianmen manifest `(-2359.8, -6740.7, 1416)` vs placement `(-2359.4, -6741.72, 1416)`。`manifest.warp.applied=true`，affectedStops = shibapan/shengxianfang/nantianmen。**world-baked LOD0 跟 manifest.anchor**；inventory 同时存 `anchor`（manifest 当前）与 `placementAnchor`（旧 placement prior）。
- **旧站 stale 数值只留在旧文档**：本次不改旧站；引用旧站数字请引本 audit。

### 5.6 辅助资产（不计入 26 站）

- `public/models/taishan-panorama.glb`：6,227,316 B，184,882 tris，17 nodes，7 materials，2 images（1,032,770 image bytes），bbox 31.10 × 11.48 × 30.98（单位同旧全景场景，非米制世界）。**总览底图候选，不是某站 hero**；本轮只测量、未评估质量。
- `public/v2/world/trail.glb` / `trail-hike.glb`：各 856,840 B（旧站山路，不属于 26 站 LOD 账本）。
- 旧站 26 layout 的 sourceProject（如 `models/v2/projects/daimiao`）**26/26 存在**；source GLB generator 全为 `Khronos glTF Blender I/O v5.2.40`。

## 6. State 分类（desk audit）与规则

**这是 P0 处置建议，不是视觉质量验收**；每站仍需 P1 视觉复核后才可进发布候选。precedence：`rebuild > fix > ready`。

| state | 定义 |
|---|---|
| `ready` | 可作 remaster 底材候选：source + 自己 LOD0 + LOD1，可解析、贴图全内嵌无缺、bbox 一致、无 fix/rebuild flag |
| `fix` | 可作 remaster 底材但需先修：触发 ≥1 个 fix flag |
| `rebuild` | 旧站资产范围不足（自述只做代表性片段）→ 建议 hero 重制/扩面 |

**触发规则（实测）**：`alias-no-own-lod`（manifest alias，无自己 LOD）；`lod0-over-200k-budget`；`lod1-over-30k-budget`；`texture-over-2k-budget`；`no-reference-photos`（layout.references=[]）；`partial-scope`（layout.notes 自述只覆盖代表性片段）→ rebuild。

| state | 站 |
|---|---|
| **ready (12)** | guandimiao, hongmengong, doumugong, hutian, zhongtianmen, yunbuqiao, wudafusong, wangrensong, chaoyangdong, shibapan, yuhuangding, riguanfeng |
| **fix (12)** | daimiao, daizongfang, yitianmen, wanxianlou, jingshiyu, huimaling, duisongshan, shengxianfang, nantianmen, bixiaci, tangmoya, wuyueduzun |
| **rebuild (2)** | kuaihuosanli, tianjie |

**fix / rebuild 明细（可重叠）**：

- `alias-no-own-lod` (3)：yitianmen, shengxianfang, nantianmen
- `lod0-over-200k-budget` (2)：daimiao 467,081；bixiaci 252,554
- `texture-over-2k-budget` (4)：daimiao, jingshiyu, tangmoya, wuyueduzun
- `no-reference-photos` (7)：daizongfang, wanxianlou, huimaling, kuaihuosanli, duisongshan, tianjie, wuyueduzun
- `partial-scope` (2 → rebuild)：kuaihuosanli（「模型未覆盖约 1 公里全段（只做代表性缓段，150 m）」）；tianjie（「本模型取 100 m 代表性街段 + 8 间仿古商铺/茶楼…非全 1 km」）

注意：`ready` 只表示「P0 桌面审计没发现结构性拦路项」。例如 `shibapan` 是 ready，但它的 LOD0 用 override 删了 133,462 tris（植被/孤石/崖刻）且是 warp 后的几何；`hongmengong` 也是 ready 但 source 有 drop 节点。是否够好仍看 P1 渲染/走测。

## 7. Provenance / 许可

- 全部 26 站来自旧站只读源：`public/v2/models/{landmarks,pilots}/<id>.glb` + `public/v2/layout/<id>.json` + `public/v2/world/manifest.json` + `public/v2/data/world-placement.json`；`sourceProject` 26/26 存在。
- **许可自述（旧站）**：`docs/CREDITS.md:20` 把 `models/**`（本项目自建/程序生成模型与材质）列为 MIT；`docs/v2/M11_CORRIDOR_PLAN.md:29` 把 layout ×26 列为「项目 MIT + 引用志书」、`:30` 把 LOD0 GLB ×23 列为「项目 MIT」；`docs/v2/PLAN.md:35`「不引入未授权扫描/模型」；`docs/v2/M2_GATE.md:48`「精雕批量，不是测绘扫描」。
- **但**：这是项目文档自述，**不是独立法律审查**；CREDITS 的 `models/**` 字面是 v1 路径，`public/v2/models/**` 的逐站书面许可未单独列；**`licenseStatus = claimed-not-legally-reviewed`**。发布候选前需 owner 复核（masterplan §3.1.3）。
- **参考图**：46 条 layout.references（19 站），46/46 文件存在；7 站 layout.references=[]：daizongfang, wanxianlou, huimaling, kuaihuosanli, duisongshan, tianjie, wuyueduzun（=`no-reference-photos`）。参考图来自旧站官网（第三方版权、仅非商业参考），**不随模型再分发**；`provenance.referenceFiles` 逐条登记。
- 本任务**没有**复制旧站资产进 openworld、未建运行时引用；inventory 只是清单，不授权 runtime 直引旧路径。

## 8. 锚点与「是否可落地」的 desk 证据

- `anchor` = 旧 world manifest 当前 anchor（world-baked LOD 所依）；`placementAnchor` = 旧 world-placement anchor（pre-warp prior）；**`anchorMatchesPlacement` 23/26 true**，不等 3 站见 §5.5。`anchorNote` 已写明 warped。
- 坐标系：`x=east(m), y=elevation above sea level(m) up, z=south(m) north=-z`，right-handed three.js，metres，`worldBaked=true`，root identity（写入 inventory.coordinateSystem）。
- `grounding.lod0MinYMinusAnchorBaseM`（= LOD0 bbox minY − anchor.baseElevationM）范围：**−38.56 m（huimaling）… +8.13 m（shibapan）**；负得最多的：huimaling −38.56, wuyueduzun −31.36, riguanfeng −30.35, yuhuangding −29.36, zhongtianmen −15.51。说明模型下缘常低于 anchor（坡地/台阶向下）；**这不是穿地/浮空的判定**，只是 proxy。
- `grounding.baseMinusDemM`（manifest）：−128.67（shibapan）… +17.09（riguanfeng）；`verticalGapM`（manifest.stats）逐站随行。
- 这些全部 `verifiedInField:false` —— 真「可落地」必须 P1 用世界坐标 + 碰撞/相机实际走测；P0 不宣称。

## 9. 未做 / 不得声称

- 未做任何视觉质量结论（「好看/可玩/够不够 hero」）；state 只是 desk 处置候选。
- 未做旧站模型 → openworld 的复制/导入/减面/贴图压缩/LOD 重建（那是 P1）；未写任何 `public/data/landmarks/*` 或运行时代码。
- 未做碰撞/导航/相机穿模验证；未跑 e2e；未建 HLOD/Imposter/collision。
- 未实测 26 站可达性 / 站在世界里的 s 与 anchor 一致性（`routeStation.s` 来自 route-stations；anchor 来自旧 manifest，未做二者的新世界对齐验证——那是 P1/P3）。
- 未做法律意见；未复核旧站权属到可发布程度。
- 未 git 操作；未修改旧站任何文件。

## 10. 证据索引

- [evidence/p0-panorama-inventory/README.md](../../evidence/p0-panorama-inventory/README.md) — 文件表、sha256、复现、证据边界
- [evidence/p0-panorama-inventory/audit.json](../../evidence/p0-panorama-inventory/audit.json) — 全量机器证据
- [evidence/p0-panorama-inventory/audit-summary.md](../../evidence/p0-panorama-inventory/audit-summary.md) — 自动摘要
- [evidence/p0-panorama-inventory/check.log](../../evidence/p0-panorama-inventory/check.log) — 39/39 + CHECK PASS

