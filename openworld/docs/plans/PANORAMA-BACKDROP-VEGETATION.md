# 全景 P2 · 泰山大背景 + 沿途植被（task-106）

> 状态：**DONE — PASS**（2026-12-20，pano-backdrop-veg）。单测 17/17；e2e **44/44**（真 Chrome headless，high=WebGL2-high）；`npm run test:unit` **841 pass / 0 fail / 2 skip**（与基线一致）；`tsc --noEmit` 0 错；world contentHash 78c79133d6ec94a1。
> 新模块：`src/game/landscapeBackdrop.ts` · `src/game/roadsideVegetation.ts` ·
> `scripts/build-landscape.mjs` · `tests/unit/landscapeBackdropVeg.test.mjs` · `tests/pano-landscape-e2e.mjs`
> 接线：`src/game/app.ts`（仅 app；未动 world / gate / 旧站）
> 数据：`public/data/landscape/` · 证据：`evidence/pano-backdrop/`

## 1. 目标

用户明确要求「**泰山大背景 + 沿途植被**」。full 路线此前只有一条悬空在纯蓝天空里的
`generated/full-visual/paving-*` 铺装带：没有山、没有谷、没有树。本轮补上：

- **泰山山体背景**：用旧站只读 DEM（512×512 SRTM 高程，23.7×23.6 km）烘焙一张**分级大网格**，
  披旧站卫星影像（`satellite-hd.jpg` 降采样）；从岱庙（154 m）到玉皇顶（1534 m）整条御道都坐在
  真实山体上，远处是真实泰山群峰。
- **沿途植被与路边设施**：沿 full 路线 9.9 km 程序化布置 **松 / 阔叶 / 古柏 / 灌木 / 草丛 /
  山石 / 石灯** 共 **7,545** 个实例（7 类几何，顶点色低模，ThinInstance 一次 draw call/类/区）。
- **按 s 分段加载**：8 个植被 s-zone（~1.24 km/区）按玩家 s 懒加载、只启用当前区 ±1，
  切区即拉下一段（teleport / 步行都生效）；地形也按冲突段拆了 5 个 6 m 高精度区网格。
- **纯 visual**：没有 Havok body / collider / nav / picking / shadow，不影响碰撞与行走。

## 2. 数据管线（旧站只读 → openworld 自持派生数据）

```
node scripts/build-landscape.mjs         # 幂等，~1.5 s
```

| 只读输入（旧站 ../public，未改动） | 用途 |
|---|---|
| `public/v2/terrain/heightmap.bin`（512×512 uint16 LE，524 KB） | 高程真值（118–1521 m，row0=北） |
| `public/v2/data/geo/terrain-corners.json` | 栅格 (u,v) ↔ 局部世界 x,z 的四角双线性映射 |
| `public/media/terrain/satellite-hd.jpg`（3072²） | 卫星影像（Web-Mercator 行）→ 2048² / 1024² 纹理 |
| `public/v2/terrain/meta.json` | lat/lon bbox（用于 Web-Mercator v 反投影） |
| `openworld/public/data/generated/full-profile.json` | full 路线 s/x/y/z/tx/tz（1 m 行，13042 行） |
| `openworld/public/data/world.v3.json` | 26 个 attraction bounds → 植被禁区 |
| `openworld/world-src/route-stations.json` | 26 站 s → 古柏/石灯锚点 |

### 2.1 分级地形网格（一张连续大网格 + 5 个 switchback 冲突区）

```
main grid: 30 m 密网格（x −2700..350, z −7300..350 → 162×302=48,924 verts）
           + 350/480 m 粗网格铺满全 DEM 帧（−12777..10945, −17309..6306）
conflict zones: 5 个 6 m 网格，完全替换各自 bbox 内的 main 网格（main 跳过 quad 中心落在 bbox 内的 quad）
  cz-0 s 3340–4140 (经石峪回旋)     cz-1 s 5560–5750 (回马岭发夹)
  cz-2 s 7050–7460 (云步桥-五大夫松) cz-3 s 8380–8710 (升仙坊-南天门)
  cz-4 s 8950–9800 (天街-玉皇顶)
```

**走廊混合**（`blendNearest`）：`d ≤ R0` → 地形 = **路线 y − 1.15 m**；`R0→R1` smoothstep 回原始 DEM。
main: `R0=42 m, R1=90 m`；冲突区: `R0=10 m, R1=60 m`，规则是 **minY**——`d≤R0` 的候选支路里取
**最低**的路线高程（否则 10–25 m 外高 40–80 m 的上层支路会把下层路面「墙」掉）。

> 迭代记录（重要）：45 m 单网格时，switchback 处「最近支路」会抓错分支（s≈3181 被埋 ~20 m）；
> 改 nearest 后 30 m 网格在回头弯 (s 5609) 仍 +4 m 挡路；把 5 个冲突区提到 6 m + minY 后，
> 又发现 `us/vs` 被 round 到 3 位小数导致顶点位置与烘焙高度错位（最坏 +6.6 m）——改 1e-7 精度后
> 才把最大越界压到 +0.57 m。最终数字见 §5。

**数据输出**（`public/data/landscape/`，共 ~2.86 MB）：

| 文件 | 大小 | 内容 |
|---|---:|---|
| `landscape.json` | 7 KB | 清单：源 hash、full bounds、corners、混合参数、tier 元数据、zone bbox、haze 参数 |
| `terrain-high.json` | 613 KB | 162×302 主网格 us/vs/uvV/heights + 5 个 6 m zone 的 heights；vertexCount/triangleCount |
| `terrain-standard.json` | 569 KB | 146×289 主网格 + 同 5 个 zone；1024 纹理；其余同 high |
| `satellite-2048.jpg` / `satellite-1024.jpg` | 1.14 MB / 271 KB | 旧站 satellite-hd 降采样（high / standard） |
| `vegetation/manifest.json` + `zone-00..07.json` | 2.7 KB + 407 KB | 8 个 s-zone 植被实例表（紧凑数组行） |

- 顶点 UV：`u = us[i]`，`v = uvV[j] = 1 − WebMercatorRow(lat(v))`（旧站 terrain.ts 同款反投影；
  Babylon 默认 invertY=true 时 v=1 为北）。6 m zone 的 UV 由世界 x,z 用 `cornerUVFromXZ` 反算。
- 地形 1 个 `StandardMaterial` + 1 张 `Texture`（`diffuseColor (0.78,0.80,0.76)` 略压暗防 2.5 强日光过曝，
  `backFaceCulling=false`，fog 开启，`maxSimultaneousLights=4`）。
- 高度存 2 位小数（cm 级）；**us/vs 存 1e-7 精度**（见上）。
- 最终高度范围：`120.49 – 1532.85 m`。

### 2.2 卫星纹理 / 大气

- 场景已有 `weatherVisual`（仅 street / `mainline=1`）负责太阳/雾/天空，我们**不碰**。
- `?panorama=1` / 纯 `?zone=full` 没有 timeWeather → 场景无雾。此时 `LandscapeBackdrop.ensureHazeFallback()`
  设一次 `Scene.FOGMODE_EXP2, fogDensity 0.00028, fogColor (0.66,0.71,0.78)`（与 weatherVisual 的
  clear 可见度 ~5.8 km 同量级），让远山渐隐进天空；`owner='landscape-fallback'` 写入 snapshot，
  `dispose()` 恢复原 fog 状态。存在 weatherVisual 时只记录 `owner='weather-visual'`、不改任何东西。
- 远处 23.7 km 全 DEM 帧覆盖 + 10 km `camera.maxZ`（只在 landscape enabled 时把
  `max(viewDistanceM, 10000)` 作为相机远裁；street/stairs 不动，仍 = viewDistanceM）。
  雾在 4–6 km 已把远处洗成天空色，所以 10 km 足够，深度精度足够（near 0.06 / far 10000）。

### 2.3 植被布置（`vegetation/zone-XX.json`）

- 7 类：`pine`（松，3 层伞盖）、`broadleaf`（阔叶 3 团）、`cypress`（古柏，柱状 3 层）、
  `shrub`（2 团灌木）、`grass`（7 叶草丛）、`rock`（抖动的二十面体）、`lantern`（石灯：基座/柱/灯室暖窗/四坡顶/宝珠）。
- 低模顶点色（无贴图），三角形数：pine 46 / broadleaf 70 / cypress 44 / shrub 40 / grass 14 / rock 20 / lantern 76。
  共 1 个 `landscape:vegetation-material`（`backFaceCulling=false`，`diffuseColor=white`，顶点色着色）；
  mesh backend 用 `thinInstanceSetBuffer('matrix', Float32Array(n*16), 16, true)`。
- 约束（bake 时逐候选检查）：
  - **|lateral| ≥ 7.6 m**（铺装几何实测最宽 lateral ≈ 7.2 m），并对候选点再做**最近路线距离 ≥ 7.6 m**
    检查（弯道 lateral 偏移可能落到另一支路上；修复前有 68 个 <7.0 m 的实例，现 min=7.60 m）。
  - **不在任何 world.v3 attraction bounds**（外扩 2.5 m）内；贴地：y = 烘焙地形高度（与 mesh 同一场）。
  - 坡度阈值：松 ≤1.0、阔叶 ≤0.95、灌木 ≤1.25、草 ≤1.3（用 ±2.5 m 高差算）；松/阔叶要求地形在路线 y ±20 m 内。
- 分布倾向：松在 210–1250 m 最密（海拔门），>1450 m 稀疏；阔叶 <900 m；古柏贴 26 站（每站 0–3 棵）；
  石灯沿路约 92–130 m 一盏交替左右（65 盏）；岩石越往高处越多（海拔门 0.15→0.4）；草贴铺装边 7.5–12 m。
- 确定性：`mulberry32(0x5a17a9c3)` + 正弦 hash，无 `Math.random`；重跑 bake 计数完全一致。
- 合计 **7,545**：pine 1031 / broadleaf 498 / cypress 58 / shrub 1917 / grass 3508 / rock 468 / lantern 65。
  每区：668, 1192, 1209, 1325, 1125, 1203, 585, 238（0 区近岱庙/禁区内少，7 区峰顶石多）。

## 3. 运行时模块

### 3.1 `src/game/landscapeBackdrop.ts`

- `resolveLandscapeConfig(search, zoneId, rendererTier) → LandscapeConfig`（纯函数）：
  - **默认只在 `zone === 'full'` 开启**（`?zone=full` / `?mainline=1` / `?panorama=1`）。
    street / stairs 的既有像素与 e2e 基线完全不动。
  - `?landscape=1|on|true` 任意 zone 强制开；`?landscape=0|off|false` 关；`auto` 回到默认。
  - `?landscapeTier=high|standard` 覆盖网格档；`?landscapeDensity=0.25..1.5` 植被密度倍率；
    `?landscapeTerrain=0` / `?landscapeVegetation=0` 可单独关闭。
- `landscapeCameraMaxZ(config, viewDistanceM)`：enabled → `max(viewDistanceM, 10000)`。
- `buildTerrainMeshArrays(tier, corners)`：主网格 positions/uvs/indices（**跳过 zone bbox 内 quad**，
  与 tier.zones 的 6 m 网格互补）；`buildTerrainZoneMeshArrays(zone, corners, rasterBbox)`：6 m 区网格
  （positions→x0+i*step / heights / z0+j*step，uv 由 `terrainUvAtXZ` 算）；`cornerUVFromXZ`、`terrainGridBounds`。
- `class LandscapeBackdrop`：建 1 个主 mesh（`landscape:terrain`）+ 5 个 `landscape:terrain-zone:cz-*`
  （共享同一 material/texture），全部 `isPickable=false, checkCollisions=false, alwaysSelectAsActiveMesh=true`。
  - `whenTextureReady(timeout=15000)`（`createLandscapeBackdrop` 会 await，保证 ready 时首帧已有贴图）
  - `ensureHazeFallback()`、`setEnabled(bool)`（地形整体开关）、`tick(dt)`、`snapshot()`、`dispose()`。
  - 失败隔离：`createLandscapeBackdrop` 抛错 → app 记录 `landscapeError` 并回滚已建部分（不影响行走/天气）。

### 3.2 `src/game/roadsideVegetation.ts`

- `buildVegetationGeometry(kind)`：纯数组低模几何（顶点色），模块级缓存；`computeVegetationNormals` 供单测。
- `class RoadsideVegetation`：
  - `tick(s)`：`zoneForS(s) = floor(s/1237.92)`；zone 变 → 设 active = [z−1,z,z+1] → 对 idle 区 `fetch`
    `vegetation/zone-XX.json` → `buildZoneMeshes(z)`（每类 1 个 Mesh + thin instances）→ 只 enable active 区。
  - `await activateForS(s)`：初始化 / e2e 用（等 active 窗口加载完）；`ensureZoneLoaded(i)`。
  - `setEnabled(bool)`：立即隐藏/显示全部植被 mesh（像素对比用）。
  - `snapshot()`：loaded/loading/failed zones、active zones、meshCount/visibleMeshCount、instanceCount、
    visibleInstanceCount、visibleTriangles、byKind、zones 明细、loadMs、fetchCount/fetchBytes、errors。
  - 载入失败只记 `zoneErrors + errors`，不影响行走；`dispose()` 清理所有 mesh + material。
  - 密度：`effectiveDensity = min(1, density × (tier==='standard' ? 0.65 : 1))`，按确定性 hash 子采样；
    `?landscapeDensity=0.5` 也走同一子采样。
- `createRoadsideVegetation(scene, { tier, density, baseUrl?, windowZones? })`：fetch manifest 并建实例。

### 3.3 `app.ts` 接线（仅 app，未动 world / gate）

```
init():   await this.initLandscape()   // 在 initAvatar 之后、ready 之前（await 数据和贴图）
  → resolveLandscapeConfig(location.search, this.zone.id, this.quality.tier)
  → createLandscapeBackdrop(scene, config)  →  ensureHazeFallback()
  → createRoadsideVegetation(scene, { tier, density }) → await roadside.activateForS(this.lastS)
  → applyLandscapeCameraClip(): camera.maxZ = max(settings.viewDistanceM, 10000)  (仅 enabled)
frame():  ... tickSceneryFx(dt) → tickLandscape(dt) → ... scene.render()
  → roadside.tick(this.lastS)   // s 换区 → 拉下一段
  → landscape.tick(dt)
settingsUpdate():  applySettingsToRuntime() 里 camera.maxZ 改走 applyLandscapeCameraClip()（保持 10 km 远裁）
dispose():  roadside.dispose() → landscape.dispose()（后者恢复 haze）
window.__openworld:
  landscape()            → LandscapeDebugInfo { version, enabled, active, config, tier, cameraClipMaxZ,
                            terrain: {…vertexCount/triangleCount/zoneMeshCount/zoneVertexCount/textureReady/…},
                            haze: {owner, applied, fogMode, fogDensity, fogColor}, vegetation: RoadsideVegetationSnapshot,
                            visible:{terrain,vegetation}, buildMs, error, errors }
  landscapeSet(patch)    → { enabled?, terrain?, vegetation? } 运行时开关（像素对比 / 调试），返回新 snapshot
```

> 注意：full 路线 `settings().effective.cameraMaxZ` 现在是 10000（= 10 km 远裁）；street / stairs 仍是
> viewDistanceM（1400/600/…），所以 `pano-config-ui` 的 street 流程断言不受影响。
> `?panorama=1`（full）在 config-ui e2e 里没有 cameraMaxZ 断言；`d-mainline-e2e` / `panorama-e2e` /
> `scenery-fx-e2e` 没有 cameraMaxZ / 像素硬阈值断言。**未改任何 gate/evidence 绑定**。

## 4. 预算 / 性能

| 项 | high | standard |
|---|---:|---:|
| 地形主网格 | 48,924 v | 42,194 v |
| 5 个 6 m 冲突区网格 | 36,640 v | 36,640 v |
| 地形合计 | **85,564 v / 165,666 tri** | **78,834 v / 152,264 tri** |
| 地形 mesh 数 | 6（1 main + 5 zone） | 6 |
| 材质 / 贴图 | 1 / 2048² | 1 / 1024² |
| 植被实例（全路线） | 7,545（全量） | ~4,900（×0.65） |
| 植被 mesh（活跃 3 区） | 最多 21，典型 14–21 | 同（实例更少） |
| 植被三角形（活跃） | ~35k–60k（随区） | ~65% |
| 植被材质 | 1（顶点色） | 1 |
| 首启 `initLandscape` | ~200–250 ms（含贴图 wait） | 同（1024 贴图） |

- 地形数据下载：high ≈ 0.61 MB JSON + 1.14 MB JPG；standard ≈ 0.57 MB + 0.27 MB。
- 植被 JSON：每区 13–70 KB，只拉 active 窗口（初始 2 区 ~95 KB）。
- 每帧开销：`tick` 仅比较 zone；切区才 fetch / build（6 m 地形一次性构建 ~65 ms，已计入 buildMs）。
- 无 per-frame 分配；无逐实例矩阵更新（thin instance buffer static）。
- 场景 mesh 计数：+6 地形 + (7 类×已载入区) 植被 mesh。`?zone=street`/stairs 默认 **0**。

## 5. 验收

### 5.1 单元测试（`tests/unit/landscapeBackdropVeg.test.mjs`，17/17 PASS）

```
node --experimental-strip-types --test tests/unit/landscapeBackdropVeg.test.mjs
```

覆盖：配置解析（默认 full-only / ?landscape / tier / density / switches / camera clip）、
manifest+tier 完整性（85,564 v 与 165,666 tri 与 cols×rows+zones 对账）、主网格 UV/法线/冲突区洞、
zone 网格 bbox/UV/法线、**走廊净空**（全路线每 4 m × lat 0,±2,±3 采样）、switchback 区生效、
7 类几何（有限/索引/法线）、植被 manifest（8 区/计数/廊道 7.6 m/landmark 禁区/贴地）、
NullEngine 上 `RoadsideVegetation` 的 s 分段加载/开关/销毁、app 接线静态守卫。

**净空实测**（由烘焙高度场按 mesh 同款 bilinear 采样，全路线 3261 采样点 × 5 lateral）：

| 指标 | high | standard |
|---|---:|---:|
| 路线中心最大（地形 − 路线 y） | **+0.27 m** @ s282 | +0.27 m |
| lat ≤ 3 m 最大 | **+0.57 m** @ s7795 | +0.57 m |
| lat ≤ 6 m 最大 | +0.91 m | +0.91 m |
| lat ≤ 10 m 最大（switchback 崖壁，预期） | +26.67 m @ s3473 | 同 |
| 越界（>0.75 m）点数 | **0 / 3261** | **0 / 3261** |

（修 us/vs 精度前为 +6.57 m @ s5690、bad3=362；修后见上表。此检查在单测里。）

### 5.2 e2e（`tests/pano-landscape-e2e.mjs`，真 Chrome headless，**44/44 PASS**）

```
node tests/pano-landscape-e2e.mjs
# 写 evidence/pano-backdrop/pano-landscape-e2e.json + shots/*.png + contact-sheet.png
```

场景：
- **A** street standard 默认：`landscape()` enabled:false、0 个 landscape:* mesh、cameraClip 1400。
- **B** `?zone=full&mainline=1&quality=high`：terrain 6 mesh / 85,564 v / 165,666 tri / 5 zone / 贴图
  2048 ready / cameraClip 10000 / haze owner weather-visual；植被 vz-0,vz-1 初始加载；连跳 10 个 s
  （100→9617）逐站截图，active zone 窗口随之平移（vz-1..3 @3181 → vz-5..7 @8103 → vz-6,7 @9200），
  最终 8 区全 loaded；同一机位 landscape on/off 像素差、vegetation-only 像素差；
  landscape 可见 vs 隐藏时 `simulate(1.2, walk)` 的 endS/ticks 一致（纯 visual）；
  landscape meshes 全部 `isPickable=false / checkCollisions=false / physicsBody=null`。
- **C** `?zone=full&mainline=1&quality=standard`：tier standard 网格 / 1024 贴图 / effectiveDensity 0.65。
- **D** 开关与模式：`?landscape=0`（full 全关）、`?landscape=1`（street 强制开）、
  `?landscapeDensity=0.5`、`?panorama=1`（无 weatherVisual → haze fallback owner=landscape-fallback）。
- 全部场景 console / page / `__openworld.errors()` = 0。

**实测回填**（`evidence/pano-backdrop/pano-landscape-e2e.json`，44/44 PASS，world contentHash 78c79133d6ec94a1）：

- 首启：full+mainline high ~3.7 s；street ~1.6 s；`initLandscape` buildMs ≈ 200–250 ms（含贴图 wait）。
- B：terrain 6 mesh / 85,564 v / 165,666 tri / 5 zone / 2048 贴图 ready / cameraClip 10000 / haze owner weather-visual；
  scene 20 个 landscape mesh（6 地形 + 14 植被）；初始可见 1,860 实例 / 54,356 tris；10 站可见实例数
  1860 → 3069 → 3726 → 3659 → 3653 → 2026 → 823；最终 8/8 zones loaded，active 窗口随 s 平移
  （3181: vz-1|2|3 → 4800: vz-2|3|4 → 6026: vz-3|4|5 → 8103: vz-5|6|7 → 9200: vz-6|7）。
- 像素证据（s=4800 同机位）：on vs off `meanAbs 29.546 / changedRatio 0.318`；on vs on-2 漂移
  `0.728 / 0.0011`（45× 分离）；terrain-only（隐藏植被）`2.456 / 0.0664`；关后 enabled mesh=0、
  可见实例=0；重开还原（enabled = 6 + visibleMeshCount）。
- 纯视觉：`simulate(1.2, {speedTier:'walk'})` 在 s=8103 无论 landscape 显示/隐藏都 endS 8104.57 / 72 ticks；
  landscape meshes：isPickable 0 / checkCollisions 0 / physicsBody 0。
- C standard：78,834 v / 152,264 tri / 1024 贴图 / effectiveDensity 0.65 / s=1683 可见 1,228 实例。
- D：`?landscape=0` 全关（mesh 0 / clip 1400）；`?landscape=1` street 强制开（standard tier，26 mesh，vz-0..2）；
  `?landscapeDensity=0.5` → 936 实例；`?panorama=1` → haze owner landscape-fallback / applied / fogMode 2 /
  density 0.00028，地形+植被正常。
- 所有场景 console / page / `__openworld.errors()` = 0。
- 期间：e2e 初次因 P2 B「岱庙去主路化」（full-000 visual/collision 为 null）+ worldDatabase 尚未加 courtyard
  exemption 而 boot 失败；pano-daimiao-routefix 修 `loadWorldDatabase` 重建 dist 后恢复，**本结果均为恢复后最终运行**。
  另：panoramaConfigUi 单测有 app.ts 字面量守卫 `this.camera.maxZ = s.viewDistanceM`——`applyLandscapeCameraClip()`
  保留该行（先 base 视距，再扩展 10 km），841 单测全绿。

- 回归：`tests/scenery-fx-e2e.mjs` → **60/60 PASS**（full+high，临时输出，未覆盖其 evidence）；
  `tests/d-mainline-e2e.mjs` → **450/450 PASS**（full 主线，landscape 开启）；`npm run test:unit` 841 pass / 0 fail / 2 skip。

详见 `evidence/pano-backdrop/README.md`。

## 6. 已知边界 / 未做

- **switchback 崖壁用高度场近似**：6 m 冲突区里「最低支路优先」把下层走廊保住；上层支路旁的
  地形会被压到较低支路标高一带（视觉上是台地/陡坎，没有真正的立交桥/挡土墙建模）。
  全路线 5 个冲突区外，|lat|≤3 m 净空 ≤ +0.57 m（见上）；|lat|≈10 m 处允许 20 m+ 的崖壁（s3473）。
- 地形 **无阴影投射**（未接 ShadowGenerator），山体用卫星影像里的烘焙明暗 + 太阳方向光。
- 植被是静态的：没有风摆动画；不投影；无碰撞（按用户要求纯 visual）；landmark 自带树在
  attraction bounds 内，我们的植被不进 bounds，故不会重叠在院内。
- 没有新增 settings UI 控件（配置走 URL / landscapeSet / landscapeDensity）；没有接 gate 重绑。
- standard 与 high 用**同一张 30 m 地形几何**（为保走廊净空），差异在贴图 1024 与植被 65% 密度。
- camera clip 只在 full 路线变 10 km（street/stairs 不变）；`settings().effective.cameraMaxZ` 会如实报 10000。
- 只影响 `zone==='full'`（默认）——street/stairs 默认像素基线不变；`?landscape=1` 时 street/stairs 也可看。

## 7. 复现

```
node scripts/build-landscape.mjs
node --experimental-strip-types --test tests/unit/landscapeBackdropVeg.test.mjs
npx tsc --noEmit
node tests/pano-landscape-e2e.mjs          # 需要 dev server 在 4180
# 手看：?zone=full&mainline=1&quality=high → 开始 → window.__openworld.teleportAtS(4800)
#       window.__openworld.landscape() / landscapeSet({enabled:false})
```

## 8. 文件清单

- 新：`src/game/landscapeBackdrop.ts` · `src/game/roadsideVegetation.ts` ·
  `scripts/build-landscape.mjs` · `tests/unit/landscapeBackdropVeg.test.mjs` · `tests/pano-landscape-e2e.mjs`
- 改：`src/game/app.ts`（imports / fields / initLandscape / applyLandscapeCameraClip / tickLandscape /
  landscapeDebugInfo / landscapeSet / init 调用 / frame tick / settingsUpdate maxZ / dispose / installApi）
- 数据：`public/data/landscape/`（landscape.json, terrain-high.json, terrain-standard.json,
  satellite-2048.jpg, satellite-1024.jpg, vegetation/manifest.json, vegetation/zone-00..07.json）
- 证据：`evidence/pano-backdrop/`（landscape-build.json, pano-landscape-e2e.json, shots/, contact-sheet.png, README.md）


## 9. 后续：W47 terrain cap 后植被重烘（2026-12-21，task-164 联动）

W47（`scripts/build-w47-terrain-cap.mjs --write`）对 `terrain-high.json` 做了 s3600–3760 走廊地板封顶
（R=45 m，drop 1.15 m）：main 改 2 个顶点、cz-0 改 155 个顶点（maxDrop 16.58 m）。新 terrain-high
sha256 = `66a22fe4c59f6f7d…`（923,620 B，**FINAL**）。封顶后植被的烘焙 y 与新地形差 >0.06 m 的实例
**10 个** → `landscapeBackdropVeg.test` 的 `items off the terrain surface: 10` 失败。

处理（**未覆盖 W47 terrain cap**）：

- `scripts/build-landscape.mjs` 新增 **`--vegetation-only`**：读入磁盘上现有 `terrain-high.json` /
  `terrain-standard.json`（含 W47 cap、W9 benches、W18/W26 排除窗），只用它们做 vegetation 的
  `terrainH()/slopeAt()`，然后重写 `vegetation/zone-*.json` + `vegetation/manifest.json`；
  **不写** terrain-high / terrain-standard / satellite 贴图 / landscape.json / terrain-collision。
  跑完后 terrain-high sha 仍为 `66a22fe4…`，terrain-standard `80f3c493…`，landscape.json `d583be61…` 均未变。
- 命令：`node scripts/build-landscape.mjs --vegetation-only`（输出 `evidence/pano-backdrop/vegetation-rebake-w47.json`）。
- 新植被：**7,047**（pine 886 / broadleaf 458 / cypress 50 / shrub 1788 / grass 3311 / rock 491 / lantern 63）；
  每区 412, 1048, 1189, 1242, 1142, 1222, 568, 224。cityStreet 排除 218、streetC 排除 125。
  vegetation manifest sha256 = `5b82dbe6e9d029a3…`（zone-00 50938220 / 01 b37b7ad5 / 02 5961d0ae /
  03 1107535f / 04 e7100cda / 05 86940b64 / 06 f75df97d / 07 09cb218e，均前 16）。
- 说明：植被接受与否依赖 `terrainH/slopeAt`，W47 改了 6 m 冲突区高度后顺序 RNG 流在 s≈3600+ 处发生
  **确定性重排**（不是随机）：s3600–3700 有 6 个实例仅 y 变化；其余为 RNG 流续接后的新布局。
  重烘后 `landscapeBackdropVeg.test` **18/18 PASS**，全量 `npm run test:unit` **1,146 tests / 1,138 pass / 0 fail / 8 skip**。
- 注：§4/§5 的 2026-12-20 首次交付数字为当时基线（85,564 v / 165,666 tri）；当前 manifest 为
  85,544 v / 165,670 tri（high）与 78,814 v / 152,268 tri（standard，W9 fusion 后）。


## 10. 后续：W49 P1b FINAL 后植被重烘（2026-12-22，contentHash 2933e1e9）

W49 P1b FINAL 重定位/改动了 landmark bounds（world.v3 sha `d23e93b0c5e1394a`，contentHash
`2933e1e9751910ba`，attractionsHash `fce248130a950738`）；terrain 未变（terrain-high 仍 `66a22fe4…`）。
旧植被有 **28 个实例落在新的 landmark bounds 内** → `landscapeBackdropVeg.test` 失败
（`items inside landmark bounds: 28`）。

处理（**world 与 terrain 均未改写**）：

- `node scripts/build-landscape.mjs --vegetation-only --rebake-label=w49 --rebake-reason="…"`：
  `--vegetation-only` 读当前 world.v3（新 bounds）与磁盘 terrain；新增 report 写
  `evidence/pano-backdrop/vegetation-rebake-w49.json`（含 worldSource hashes）。
- 同时修了 2 个烘焙精度问题：`add()` 之前用**未取整** x,z 算 h 再把 x,z 取整到 cm，在 W47 封顶的陡坡上
  2 个 rock 的 y 与 mesh 差 0.06/0.07 m（正好卡 0.06 阈值）→ 现在 `add()` 在**取整后的 x,z** 重采样 terrainH。
- **ancientPines 联动**：重烘后 15 个古松排除圈内的 low-poly 命中变成 pine 9 / broadleaf 5，而
  `trees/manifest.json` 记录的是 9 / 2。`trees/manifest.json` 被 7 个 gameplay-cell 的 contentSources
  以 sha256 钉住（world contentHash 2933 的一环）——**不能改 trees/manifest**（重跑
  `build-ancient-pines` 会把它改成 9/5 并改 hash → validate-world / w39Layers unit FAIL）。
  所以在 build-landscape 增加 **ancient-pine exclusion alignment**：按 `trees/manifest.json` 的
  `totals.excludedLowPolyPines/Broadleaf` 目标（9/2）删除圈内多出来的 3 个 broadleaf（按 s 最大者先删；
  这些实例在 runtime 本来也会被 ancientPines 排除圈过滤，视觉无差），`manifest.rules.ancientPineExclusionAlign`
  记录 `hitBefore {pine:9,broadleaf:5} → dropped {broadleaf:3}`。
  另按 W11 文档重跑过一次 `build-ancient-pines.mjs`（pines-build.json 现为 excluded 9/2），随后把
  `public/data/trees/manifest.json` 还原为被钉住的字节 sha16 `99aaf466cf3c43b5`（未改 world）。
- 最终：**植被 7,144**（pine 932 / broadleaf 474 / cypress 53 / shrub 1825 / grass 3324 / rock 471 / lantern 65）；
  每区 413,1159,1234,1213,1107,1229,558,231；cityStreet 排 230、streetC 排 128。
  vegetation manifest sha256 `0ad25df8351a02b3…`；zone sha16: 00 1176b4ca / 01 706cdcd9 / 02 e67223ac /
  03 25a9a059 / 04 f8e86a94 / 05 262c5679 / 06 d36d001a / 07 0c0d935e。
- 复跑：`landscapeBackdropVeg.test` **18/18**；`ancientPines.test` **9/9**；全量 `npm run test:unit`
  **1146 tests / 1138 pass / 0 fail / 8 skip**。terrain-high `66a22fe4…`、terrain-standard `80f3c493…`、
  landscape.json `d583be61…`、world.v2/v3 `2933e1e9…`/`d23e93b0…`、trees/manifest `99aaf466…` 均未变。
