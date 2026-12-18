# M6 基模打磨 — 高清卫星 + 地形光照 + 云海 + 城区

更新时间：2026-12-19 · 分支 `v2` · task-37（grand-world）

用户反馈「还是要打磨泰山基模」。本轮只动大世界基模（`src/v2/grand/**`、`src/styles/grand.css`、`media/terrain`、`data/terrain/meta.json`、`scripts/terrain/build_sat_hd.py`）；bbox、1:1 尺度、`GrandWorld`/`WalkWorld` API、26 锚点、`useV2Data`/DEM 数组（512²）全部不变。

## 变更总览（before → after）

| 项目 | M4/M5（before） | M6（after） |
| --- | --- | --- |
| 卫星影像 | Esri z13 1536²（15.4 m/px） | **Esri z14 3072²（7.72 m/px）**，同 bbox / 同 Web-Mercator 规则；失败或 maxTextureSize<4096 自动回退 1536² |
| 地形着色 | 纯 map × 光照 | map + **坡向/曲率浮雕增强**（山脊提亮、沟谷压暗、陡坡岩面偏暖提亮），`aSlope`/`aCurv` 顶点属性 + onBeforeCompile |
| 空气/云海 | 仅天空 + FogExp2 | 新增 **3 层预烘焙在数据里、2 层实际**（M6 最终 2 层）程序云海/雾带（y=1120 / 1330 m），随心情/呼吸；dawn .62 / day .22 / dusk .52 |
| 城区 | ≤2900 楼块 / ≤2600 灯点 | ≤**3200** 楼块 / ≤**3600** 灯点（同一卫星掩膜；楼块 10–28 m 见方），灯光在 dawn/dusk 显示 |
| 贴图 | anisotropy ≤8 | anisotropy ≤16，HD 优先 |
| 数据 | `satellite.jpg`、`meta.json` | +`satellite-hd.jpg`（3.48 MB）、+`meta.satelliteImageHd`、`scripts/terrain/build_sat_hd.py`、`scripts/terrain/cache/sat/14/`（144 瓦片） |

## 1. 高清卫星 z14（3072²）

- 脚本：`scripts/terrain/build_sat_hd.py`（Python，`ThreadPoolExecutor(8)`，重跑复用 `scripts/terrain/cache/sat/14/*.jpg`）。
- 瓦片：z14 **x 13516–13527、y 6414–6425**（12×12=144 张，256²）；这四个边界恰好等于原 z13 bbox（已用 `config.tile_x_to_lon / tile_y_to_lat` 验证：`116.982421875..117.24609375`、`36.13787472..36.35052701`）。
- 产物：`media/terrain/satellite-hd.jpg` 3072×3072，quality 88、4:4:4，3.48 MB，像素 ≈ 7.72 m；**与 `satellite.jpg` 同 Web-Mercator 行映射** → `terrain.ts` 的 UV 公式完全不用改（301? 无）。
- `stage.ts` `loadSatelliteTexture()`：`maxTextureSize >= 4096` 时先试 `satellite-hd.jpg`，失败/较小 GPU 回退 `satellite.jpg`；`anisotropy = min(16, maxAniso)`；`data-grand-satellite` 写 `hd|sd`，便于 QA（实测 `hd`）。
- `data/terrain/meta.json` 增加 `satelliteImageHd` 块（file/width/height/bbox/pixelSizeMeters 7.72/source/note）；原有 `satelliteImage` 保留不动，旧脚本/校验不受影响。
- 拉取失败会静默回退到 z13；本次 144/144 瓦片全部成功（36.5 s）。

## 2. 地形浮雕着色（`terrain.ts`）

`buildSatelliteTerrainGeometry` 仍为同一 512² 顶点顺序/三角剖分（锚点 `sampleGrandTerrainHeight` 不变），新增 2 个每顶点属性：

- `aSlope = 1 − normal.y`（用 `computeVertexNormals()` 后的法线）；
- `aCurv = h − (四邻域均值)`（米，来自 512² 高度栅格）。

`applyTerrainReliefShader(material)`（`onBeforeCompile`，在 `#include <map_fragment>` 后改 `diffuseColor.rgb`）：

- `terrainRock = smoothstep(0.2, 0.56, slope)` → 陡坡向暖色岩面混合（`* vec3(1.17,1.08,0.92) + 0.02`，混 62%）；
- `terrainRidge = smoothstep(0, 13, curv)` → 山脊 +30% 亮度；`terrainGully = smoothstep(0, 15, −curv)` → 沟谷 −17%；
- `customProgramCacheKey = 'grand-terrain-relief-v1'`（避免与其它 standard 材质 program 混缓存）。

效果：51% 陡坡出现岩白/暖色高光，沟谷更沉，山脊线更清楚；`顶` 视角山体层次明显增强（见 `m6-after-summit-*.png`）。

## 3. 云海 / 雾带（`clouds.ts`）

- 新文件 `src/v2/grand/clouds.ts`：`createGrandCloudSea({centerX, centerZ})`。
- 2 张水平云层（`PlaneGeometry` + `MeshBasicMaterial`，`transparent`、`depthWrite:false`、`DoubleSide`、吃 FogExp2）：
  - 低层：16000×12000 m，中心 `(cx+200, y=1120, cz−1500)`，rot 0.12 rad，base opacity 0.58；
  - 高层：9000×6800 m，中心 `(cx−900, y=1330, cz−2000)`，rot −0.22 rad，base opacity 0.34。
- 纹理：512² canvas 程序化白色软团（`blur(9px)`）+ 椭圆 `destination-in` 边缘淡出 → 不会有矩形硬边；`ClampToEdge`、LinearMipmap。
- 心情强度（`atmosphere.cloudOpacity`，在 `MoodState` 内一起 lerp）：**dawn 0.62 / day 0.22 / dusk 0.52**；`stage.update` 每帧 `clouds.setStrength(...)` + `clouds.tick(dt)`（±6% 缓慢呼吸）。
- 放在 `stage.ts`：`scene.add(clouds.group)`，`dispose` 一并释放。
- 观感：山顶/航拍视角里雾带绕山腰、给山体纵向层次（`m6-after-summit-dawn.png`、`m6-tour-340` 可见轻微雾带），不遮断路线/标记；行走段同样可见。

## 4. 城区（`city.ts`）

- 不改生成逻辑/掩膜；只把容量上限从 2900 → **3200** 楼块、2600 → **3600** 灯点（`capBuildings`/`capLights`），并对 dawn/dusk 的 `cityLightStrength` 沿用原有逻辑。
- 配合 z14 影像，岱庙/全山视角的城市街区纹理更清楚；daimiao 选站（`m6-after-daimiao-dusk.png`）可见庙区 + 周边楼块 + 灯点。

## 5. 未改 / 保持兼容

- **DEM 仍为 512²**：`scripts/v2/validate-geo.mjs` 明确校验 `terrain.width === 512 && height === 512`、`minElevation 118 / maxElevation 1521`；`useV2Data` / `TerrainData` / 26 锚点/中心线高程均依赖该数组。升级 z13 需重写校验与多个派生文件（风险 > 收益），本轮**未动** DEM；细节提升靠 z14 影像 + 浮雕着色。
- bbox、`terrainFrame`、`terrainCorners`、`world.json`、`heightmap.bin`、`terrain-corners.json` 未改；`GrandWorld` props、`WalkWorld` props、`GRAND_MOODS/GRAND_VIEWS`、26 锚点（x/z 与 DEM y）均未变。
- 未改 `App`/`hash`/`tour`/`home`。`StageAPI` 只新增 `clouds`、`satelliteHd` 字段；`GrandWorld` debug handle 增 `renderer`（仅 QA）。
- `src/styles/grand.css` 本轮未改。

## 6. 验证

```sh
npx tsc --noEmit                 # 0
npm run build                    # 0 · 2294 modules · built 972ms · js 1.36 MB (gzip 387 kB)
npm run validate                 # 652 checks, 0 failures
npm run validate:v2              # 71 checks, 0 failures (PASS 68 FAIL 0)
npm run validate:batch           # 472 checks, 0 failures · 26/26 layouts
npm run validate:tour            # 1033 checks, 0 failures · 53 cameras
```

Playwright 1440×900（SwiftShader）实测：

- home：`.gw-root[data-ready=true]`、`data-grand-satellite=hd`、`data-anchors=26`；26 marker 仍在；选 `岱庙` → `grand-detail=daimiao` `state=ready`，camera `(0,219,372)→(0,163,65)` fov 22（与 layout hero 一致）。
- home 山顶/晴昼/夕照 切换后相机/灯光正常；云海在 dawn/dusk 可见，day 很淡。
- `#/tour`：`t=340`（中天门）、`t=690`（碧霞祠）、`t=5`（intro）→ `data-grand-detail=""` / `idle`（M5 的行走段 LOD 仍关闭），无 console error；t=340 画面有轻微雾带、无遮挡/无碎片。
- 全流程 console error 0。

截图（`docs/v2/world-shots/`）：

- **after**：`m6-after-full-dawn.png`、`m6-after-summit-dawn.png`、`m6-after-summit-day.png`、`m6-after-summit-dusk.png`、`m6-after-daimiao-dusk.png`
- **before**：`docs/v2/screenshots/m4-1440-home-hero.png`、`...-hero-day.png`、`...-hero-dusk.png`、`...-summit.png`、`...-selected.png`（M4 同机位 1536² 版）；以及本目录旧的 `grand-full-dawn.png` 等。
- 另：`docs/v2/world-shots/m6-after-*` 是首页同机位（1440×900，含页面遮罩，与 M4 官方截图可比）；`#/tour` 参考 `m6-tour-340`（.tmp）。

## 7. 性能 / 回退

- 卫星纹理 1536²→3072²：显存/上传约 ×4（含 mipmap ≈ 50 MB 级别）；GPU 支持 <4096 时自动用旧图。JPEG 3.48 MB（gzip 前）。
- 地形顶点数不变（512²），仅 +2 个 float 属性（≈2 MB）与若干 shader 指令；云层 2 个 quad + 2 张 512² 纹理，开销可忽略。
- 回退：删/改名 `media/terrain/satellite-hd.jpg` 或使 HD 加载失败 → 自动 `satellite.jpg`；`data-grand-satellite` 会显示 `sd`。
- 云层只由 `stage.ts` 的 `createGrandCloudSea` 注入，删掉这 2 行即回到无云版；浮雕着色在 `applyTerrainReliefShader`，不调用即回旧材质。
- 已知：z14 影像仍为 Esri World Imagery（署名同前：Esri, Maxar, Earthstar Geographics and the GIS User Community）；`meta.satelliteImageHd` 已记录来源/许可沿用。
