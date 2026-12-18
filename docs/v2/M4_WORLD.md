# M4 卫星实景大世界 — GrandWorld 与 WalkWorld

更新时间：2026-12-18 · 分支 `v2` · 归属任务 task-32（grand-world）

把 1:1 DEM 地形从「等高线着色」升级为 **卫星影像铺地 + 天空/光照/雾 + 泰安城区体量/灯火 + 26 站统一锚点/远景占位/精模淡入** 的共享大场景；首页 Hero 使用导出的 `GrandWorld`，`#/tour` 的 `WalkWorld` 复用同一个 stage 构建器（`src/v2/grand/**`），保留原 props 契约。

## 文件

| 文件 | 作用 |
| --- | --- |
| `src/v2/grand/GrandWorld.tsx` | 首页可复用大世界组件（OrbitControls、视角、心情、26 个 DOM 标记、LOD）；导出 `GrandWorld`、`GRAND_MOODS`、`GRAND_VIEWS` 与类型 |
| `src/v2/grand/stage.ts` | `createGrandStage()`：卫星地形 + 大气 + 城区 + 26 站层 + 路线丝线的共享场景装配 |
| `src/v2/grand/terrain.ts` | 卫星纹理对齐的 DEM 几何 `buildSatelliteTerrainGeometry`、`sampleGrandTerrainHeight`、`localToSatelliteUv` |
| `src/v2/grand/anchors.ts` | 26 站锚点（seed x/z + 地形标高 y）、layout 默认机位 `focus`、模型路径、`stationFocusPose` |
| `src/v2/grand/atmosphere.ts` | 晨岚/晴昼/夕照 三套天空着色器/光照/雾/曝光调色板与缓动 |
| `src/v2/grand/city.ts` | 泰安城区体量（InstancedMesh 楼块）+ 暮色灯点（卫星影像推导城区掩膜） |
| `src/v2/grand/stations.ts` | 26 站光点占位 + 单站详细 GLB 懒加载/淡入淡出/释放（`GrandStationLayer`） |
| `src/v2/grand/views.ts` | 全山 / 山顶 / 红门 / 岱庙 四个机位 `grandViewPoses` |
| `src/v2/grand/types.ts` | `GrandMood`、`GrandViewId`、`GRAND_MOODS`、`GRAND_VIEWS` |
| `src/v2/grand/preview.tsx` + `grand-preview.html`（根目录临时文件） | 开发/自测用独立预览页（`/grand-preview.html?view=summit&mood=day&select=bixiaci`）；不属于构建入口 |
| `src/v2/tour/WalkWorld.tsx` | 新版行走世界：同一 satellite stage + 章节跟拍机位 + 路线丝带（M5 起行走段不加载站精模，见 §8） |
| `src/styles/grand.css` | `.gw-root`、`.gw-marker*` 标记、加载/错误/署名样式（GrandWorld 自身 import） |
| `docs/v2/world-shots/*.png` | 本轮验证截图（见文末） |

## 1. 卫星铺地与对齐

- DEM：`data/terrain/heightmap.bin` 512×512，**等经纬度（lat/lon 线性）** 栅格；顶点 x/z 用 `terrain-corners.json` 四角双线性映射（与 `terrainFrame` 一致，北边略窄）。
- 影像：`media/terrain/satellite.jpg` 1536²，是 6×6 z=13 瓦片原样拼图 → **行方向是 Web-Mercator y 线性**，不是纬度线性。
- 因此 UV 不是简单 `v = row/H`：`buildSatelliteTerrainGeometry` 对每个栅格行先取 `lat = latMax − v·Δlat`，再 `satV = 1 − (asinh(tan latMax) − asinh(tan lat)) / (asinh(tan latMax) − asinh(tan latMin))`；`u = (col+0.5)/W`。UV 取像素中心，纹理 flipY 后 v=1 朝北。
- 若按纬度线性取 UV，全图最大错位约 60 m（约 4 个影像像素）；渲染里已按 Mercator 反投影对齐。
- 材质：`MeshStandardMaterial(map, roughness 0.97)` + DEM 顶点法线，`envMapIntensity = 0`（卫星底图不吃环境球）；纹理 sRGB、anisotropy ≤8、mipmap；`texture.colorSpace = SRGBColorSpace`。没有 UV 缺失 / 仅等高线的情况（旧 `applyContourShader` 不再用于大世界）。
- 卫星加载失败时回退为单色地形（`#4d5a45`）并 `onWarn`，不会崩。

## 2. 26 站锚点（统一坐标系）

`buildGrandAnchors(sites, terrain, world, corners)`：

- `x = landmarks.seed.local.x`、`z = landmarks.seed.local.z`（seed 局部米制；x 东、z 南）；
- **`y` = 该 x/z 处 DEM 三角网表面高程**（与 `buildSatelliteTerrainGeometry` 三角剖分完全一致，`sampleGrandTerrainHeight`）；
- 保留 `elevationM`（seed 官方/方志高程）仅用于 UI 与排序；`demElevationM` 为同一 x/z 的 DEM 值。
- seed y 与 DEM 差可达 −19 m（日观峰）到 +55 m（望人松）；若直接按 seed y 摆放，`望人松 / 升仙坊 / 回马岭` 等会被 50 m 的地形盖住，所以落位用**地形标高**。锚点的 x/z 仍严格等于 seed 的 local x/z。
- `spanM`（layout `dimensionsM` 最大值）和 `focus`（layout 默认机位，模型局部坐标，锚点平移后使用）来自 `v2/layout/<id>.json`，26 个 layout 在 stage 初始 `hydrateGrandAnchors()` 里并行读入；读取失败时回退为通用机位（`stationFocusPose`）与按 `pilot` 推断的模型路径。
- 模型路径：`pilot=true` → `v2/models/pilots/<id>.glb`；其余 → `v2/models/landmarks/<id>.glb`（实际以 layout `glb` 为准）。
- 26 个锚点均在 `anchors` 数组中按 order 排序，`data-anchors="26"` 写进 `.gw-root`，供 QA 核对。

| 序 | id | x (m) | z (m) | 锚点 y = DEM (m) | seed elevationM |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | daimiao | 0 | 0 | 157.4 | 154 |
| 2 | daizongfang | -0.79 | -619.26 | 170.8 | 164 |
| 3 | guandimiao | -211.82 | -1571 | 227.0 | 229 |
| 4 | yitianmen | -246.96 | -1783.59 | 255.4 | 240 |
| 5 | hongmengong | -259.45 | -1780.47 | 257.1 | 243 |
| 6 | wanxianlou | -399.77 | -2143.89 | 289.8 | 295 |
| 7 | doumugong | -735.25 | -2923.02 | 386.0 | 380 |
| 8 | jingshiyu | -623.44 | -3363.72 | 459.1 | 452 |
| 9 | hutian | -1401 | -4395.02 | 657.6 | 665 |
| 10 | huimaling | -1515.97 | -4511.92 | 716.7 | 669 |
| 11 | zhongtianmen | -1441.45 | -4891.01 | 839.1 | 843 |
| 12 | kuaihuosanli | -1525.54 | -5279.13 | 828.4 | 840 |
| 13 | yunbuqiao | -1609.62 | -5667.26 | 924.2 | 892 |
| 14 | wudafusong | -1624.58 | -5710.39 | 936.3 | 914 |
| 15 | wangrensong | -1690.01 | -5736.16 | 975.0 | 920 |
| 16 | chaoyangdong | -1757.41 | -5741.63 | 991.1 | 1000 |
| 17 | duisongshan | -1887.12 | -6135.26 | 1116.2 | 1120 |
| 18 | shibapan | -2135.44 | -6392.44 | 1224.6 | 1228 |
| 19 | shengxianfang | -2259.5 | -6649.76 | 1390.8 | 1341 |
| 20 | nantianmen | -2359.4 | -6741.72 | 1426.8 | 1416 |
| 21 | tianjie | -2168.13 | -6734.48 | 1444.9 | 1450 |
| 22 | bixiaci | -1937.64 | -6754.47 | 1474.0 | 1477 |
| 23 | tangmoya | -1900.32 | -6809.97 | 1492.1 | 1490 |
| 24 | wuyueduzun | -1897.8 | -6884.29 | 1507.9 | 1511 |
| 25 | yuhuangding | -1935.38 | -6914.75 | 1517.3 | 1532.7 |
| 26 | riguanfeng | -1697.49 | -6827.6 | 1516.9 | 1534 |

（表中 y 用与运行时相同的四角反算 + 三角面插值口径，四舍五入 0.1 m；运行时值为 `GrandAnchor.y`。）

`WalkWorld` 不接收 `landmarks`：它从随包的 `data/v2/landmarks.seed.json`（`grandSitesFromSeed()`）建同一组锚点；若 tour stop 出现 seed 之外的 id，则退回 `grandSitesFromStops(stops, centerline)`。因此首页与 `#/tour` 的 26 站位置是同一套。

## 3. 26 站 LOD（远景占位 → 到站精模淡入）

- **占位（永远都有，26 个）**：每个锚点上方 16 m 一个叠加发光 Sprite（按相机距离缩放，约恒为小光点）+ `GrandWorld` 里的 DOM 标记按钮（名称/海拔标签，自动避让；密集时屏幕空间螺旋散开，见 §6）。不做 26 个 GLB 的预加载。
- **精模同一时刻最多 1 个目标**（`GrandStationLayer`）：
  - `GrandWorld`：有 `selectedId` → 选中站；否则 → 距相机 3D 距离 ≤ **5200 m** 的最近锚点；再否则无精模。`全山` 视角（≈14 km）所以只有光点；`山顶/岱庙` 视角或点标记选站后会加载一个精模。
  - `WalkWorld`：**M5 起关闭**（`detailRadius: 0`、`preferredId = null`）。行走段只保留 26 个光点占位 + 金线；精模只在首页选站（`GrandWorld`）与停靠段 `StopStage` 展示。原因见 §8 M5 回归（部分站模型自带的高大、裁切生硬的场地地形壳在航拍机位下像漂浮碎片，无法可靠遮蔽）。
- 加载：`fetch(asset(modelPath), { signal })` → `GLTFLoader.parseAsync(arrayBuffer)`；用 `AbortController` 取消过期请求；同一时刻只有一个请求；`parseAsync` 回来若已不是目标就丢弃并 `dispose`。
- 淡入 0.6 s / 淡出 0.35 s：对 GLB 的（去重）材质记录原 `opacity/transparent`，淡入期间临时 `transparent = true`、`opacity = base × t`，到 1 后恢复；淡出到 0 后移除并释放 geometry / material / 内嵌纹理。
- 精模根节点 `position = (anchor.x, anchor.y, anchor.z)`（不旋转、不缩放；布局机位同样以锚点平移）。加载后端到端显示状态写到 DOM 供 QA：`data-grand-detail`（站 id 或空）、`data-grand-detail-state`（`idle|loading|ready|error`）、`data-grand-loaded`（当前在场景里的详细站 id）、`data-grand-detail-state` 在 `WalkWorld` 的 `.tour-walk` 上同样存在。
- 26 站 GLB 总计约 280 MB（最大 daimiao ~30 MB / shibapan ~25 MB / bixiaci 17 MB），所以严禁一次性预取；本层在实测中 `loadedIds.length` 始终 ≤ 2（1 个淡入 + 1 个淡出，通常为 1）。
- 在低配/软件渲染（SwiftShader）下 bixiaci 17 MB 从触发到 `ready` 约 4–6 s；正常 GPU 下更快。`loading` 期间占位光点仍在。
- 模型自带的场地地形壳（如 `Terrain_Gorge_Shibapan` / `Terrain_Tianzhu_Peak` 等）会按锚点落地，和卫星地形的细节不完全一致：这是「精模局部补片」的观感，也是从「占位→精模」的可见变化；不混用 v1 粗模型（旧 panorama/route 的 1u=846m、5.9× 垂直夸张与本 1:1 世界不一致）。

## 4. 天空、光照、雾与三套心情

`GrandAtmosphere`（`atmosphere.ts`）拥有 sky dome（半径 60 km，渐变 + 太阳光晕 ShaderMaterial，跟随相机）、HemisphereLight、DirectionalLight、AmbientLight 与 `THREE.FogExp2`；`tick(dt, camera)` 每帧把当前值 lerp 到目标（约 1.2 s 过渡）并设置 `renderer.toneMappingExposure`、`scene.environmentIntensity`。

| 心情 | 天空（top / horizon） | 太阳方向 | 雾密度 | 曝光 | 城区灯 |
| --- | --- | --- | ---: | ---: | ---: |
| `dawn` 晨岚 | `#0d2333` / `#f2bf8d` | 东偏南 `(0.84, 0.21, 0.22)` | 0.000030 | 0.96 | 0.40 |
| `day` 晴昼 | `#2a6a9a` / `#d9e9ef` | 高空 `(0.36, 0.82, 0.4)` | 0.000021 | 1.00 | 0.00 |
| `dusk` 夕照 | `#131d3b` / `#ff9c5e` | 西偏南 `(-0.84, 0.18, 0.18)` | 0.000027 | 1.00 | 1.00 |

- 另外有 `FogExp2` 空气透视（20 km 处约 15–40% 雾化，视心情），天空在地平线附近有暖色带与太阳 disc + halo。
- `scene.environment` 用一张 256×128 的渐变 equirect 经 `PMREMGenerator` 生成，仅给精模 PBR 金属高光用（地形、城区材质 `envMapIntensity ≈ 0/0.25`）；不改写阴晴。
- `GrandWorld` 的 `mood` 为受控 prop；`WalkWorld` 默认随 mode 变：`intro = dawn`、`walk = day`、`outro = dusk`（也可传可选 `mood` 覆盖）。

## 5. 泰安城区体量与灯火

- 城区掩膜直接由 `satellite.jpg` 采样（256²：亮度 > 78 且 green−avg(r,b) < 10 → 建成区），再在 70 m 网格上沿真实城区形状布点；不会铺到山上（同时要求 DEM 高程 < 430 m）。
- `InstancedMesh` 楼块：最多 2900 栋，单块 10–28 m 见方、高 5–14 m（18% 12–25 m，3% 26–48 m；岱庙 2.6 km 内 ×1.2），低饱和灰褐（和卫星屋顶色同一色系）；绕 y 轴随机 ±0.08 rad。岱庙锚点 370 m 内不放楼块（保护庙区），其余锚点 70 m 内不放。
- 暮色灯点：最多 2600 个暖色叠加 Points（`sizeAttenuation`，点贴图径向光斑，部分冷白），`setLightStrength(atmosphere.cityLightStrength)` 控制（day 隐藏，dawn 0.4，dusk 1.0）。
- 首页（`GrandWorld`）开启；**`WalkWorld` 传 `showCity: false`**（低空跟拍机位下大楼块会糊在镜头前，而且城区卫星本身就是最好底图）。`GrandWorld` 的 `daimiao` 机位会看到少量北侧楼块作为尺度参照。

## 6. GrandWorld API（home-retore 已接入 `#/` Hero）

```ts
import { GrandWorld, GRAND_MOODS, GRAND_VIEWS } from '../v2/grand/GrandWorld'
import type { GrandWorldProps, GrandMood, GrandViewId } from '../v2/grand/GrandWorld'
```

`GrandWorldProps`（数据来自 `useV2Data()`，组件只额外拉 `media/terrain/satellite.jpg`、26 个 layout 与按需 GLB）：

| prop | 类型 | 说明 |
| --- | --- | --- |
| `world` `terrain` `terrainCorners` `landmarks` `routeLine` | `useV2Data()` 字段 | 必传；`routeLine` 用 y=max(路线高程, DEM)+18 m 的 `Line2` 金线（细金线 + 宽柔光）。`null` 时不画线。 |
| `mood` | `'dawn' \| 'day' \| 'dusk'`，默认 `'dawn'` | 受控；变化即 1.2 s 缓动改天空/光/雾/曝光/灯。 |
| `view` | `'full' \| 'summit' \| 'hongmen' \| 'daimiao' \| null` | 受控机位请求；变为某个 id 时 1.6 s 飞行；用户拖拽或聚焦站点后 `onViewChange(null)`。重新点同一视角：先置 null 再置回 id（home 的 `pickView` 已这么做）。 |
| `selectedId` | `string \| null`（可选受控） | 省略则内部自管；传了就由调用方在 `onSelect` 里更新。变化 → 飞到该站 layout 默认机位（`focus`），并加载精模。 |
| `onSelect` | `(id: string \| null) => void` | 点标记（再点一次同站 = 取消）或 Esc；取消时返回上一个预设机位。 |
| `onViewChange` | `(id: GrandViewId \| null) => void` | 预设生效/回到预设时为 id；用户开始拖拽或聚焦站点时为 null。 |
| `onReady` | `() => void` | 卫星纹理 + layout 就绪、前两帧渲染后触发一次；`data-ready="true"` 同时出现。 |
| `onError` | `(message: string) => void` | WebGL/场景初始化失败时。 |
| `className` `style` | — | 应用到 `.gw-root`（home 传 `hp-world` 做 opacity 淡入）。 |
| `showLabels` | 默认 `true` | `false` 时只显示 selected / pilot / 关键峰（玉皇顶、南天门、中天门、碧霞祠、日观峰）标签。 |
| `interactive` | 默认 `true` | `false` 时 OrbitControls 关闭、标记不可点（纯背景装饰）。 |
| `attribution` | 默认 `true` | 右下角小字署名；home 传 `false` 并在页脚统一署名。 |

- 导出：`GRAND_MOODS`（id/label/detail：晨岚/晴昼/夕照）、`GRAND_VIEWS`（全山/山顶/红门/岱庙）、`GrandWorld`、类型 `GrandWorldProps`、`GrandMood`、`GrandViewId`、`GrandAnchor`。
- DOM：`.gw-root[data-mood][data-ready][data-anchors="26"][data-grand-detail][data-grand-detail-state][data-grand-loaded]` → `.gw-markers` → 26 个 `button.gw-marker[data-anchor-id][data-anchor-order]`（`.gw-marker__dot` + `.gw-marker__label` > `__name` + `__alt`；选中 `is-selected`；标签被避让 `is-label-hidden`；被屏幕散开 `is-spread`）；`.gw-attribution`；`.gw-loading`；`.gw-error`。**不渲染标题/按钮/站点卡/HUD**（全部由 home 自己画）。
- 容器：`.gw-root { width:100%; height:100%; position:relative; overflow:hidden; }`，父级给尺寸（home 是 `.hp-hero__stage { position:absolute; inset:0; z-index:1 }`）。`GrandWorld.tsx` 自己 `import '../../styles/grand.css'`，home 无需再引 CSS。
- 标记：26 个按钮全部可点（DOM 实测）；标签 `pointer-events:auto` 时也当作按钮的一部分可点。屏幕散开算法：按 selected → pilot → order 的顺序，把投影距离 < 22 px 的点用黄金角螺旋（半径 13–58 px）挪开；标签会避开其他点（不能盖住别的点），避免「Playwright 点 A 被 B 的隐藏按钮拦住」。
- 键盘：Esc 取消选择。

### 视角机位（`views.ts`，世界米）

| id | 位置 | 目标 | fov | 说明 |
| --- | --- | --- | ---: | --- |
| `full` | `(cx + 0.18·spanX, 9300, cz + 0.72·spanZ)` | `(cx − 0.008·spanX, 520, cz − 0.06·spanZ)` | 34 | 从泰安城南上空望向全山，含城区与山脊线 |
| `summit` | `(cx + 1200, 2750, cz + 2420)` | `(cx − 1050, 1420, cz − 1240)` | 36 | 岱顶：南天门—天街—碧霞祠—玉皇顶—日观峰 |
| `hongmen` | `(640, 1250, −250)` | `(−760, 760, −2480)` | 40 | 红门—中天门—十八盘—岱顶的整条御道（目标抬高，标签落在页眉 74 px 以下） |
| `daimiao` | `anchor.daimiao.focus`（layout hero：`(0, 62, 372)→(0, 6, 65)`，fov 21.7） | 同上 | 21.7 | 岱庙中轴；机位来自 layout hero |

（`cx, cz, spanX, spanZ` = `terrainFrame(world)` 的中心/跨度：cx≈−915.9，cz≈−5501.3，spanX≈23722.7，spanZ≈23615.2。）

## 7. WalkWorld（`#/tour` 行走段）

`WalkWorldProps` **完全保持原样**：`{ world, terrain, terrainCorners, centerline, stops, distance, mode: 'intro'|'walk'|'outro', beatProgress, active }`（额外只加了可选 `mood?: GrandMood`）。tour-ui 无需改调用。

- 复用 `createGrandStage`（卫星地形/天空/雾/环境/26 站层/无城市楼块）；`routeLine: null`（WalkWorld 自己画 2 层 Ribbon：9 m 柔光 + 2.4 m 金线，沿 centerline 平铺）；intro/outro 另有一条 `Line2` 路线总览线。
- `mode` → 心情：`intro=dawn`、`walk=day`、`outro=dusk`；`stage.setMood` 缓动。
- 相机：行走段不再是 5.5 m 眼平（46 m DEM 三角面 + 15 m 卫星纹理会把画面糊成巨大色块），改成**按章节的航拍跟拍**（`WALK_CAM`，单位 m，随时间平滑插值）：

| 章节（`stop.chapterId`） | back 后撤 | up 抬高 | ahead 前视 | fov | 说明 |
| --- | ---: | ---: | ---: | ---: | --- |
| `shanlu` 山麓 | 110 | 70 | 850 | 44 | 岱庙→红门，城区 + 山体全貌 |
| `hongmen` 红门幽境 | 90 | 130 | 700 | 44 | 林海山脊 + 盘道回环 |
| `zhongtian` 中天云梯 | 70 | 190 | 560 | 46 | 中天门→十八盘→南天门，抬头即岱顶 |
| `daiding` 岱顶天街 | 50 | 210 | 420 | 46 | 天庭屋脊俯瞰 |

- 相机 y = `max(centerline.cameraYAt(backDist) + up, 地面网格高 + 34)`，朝 `centerline` 前方 `ahead` 处（y = `cameraYAt + lift`）看；`lookVec` 用 `lerp` 平滑，`curDist` 用 7/s 平滑，章节切换时 `camUp/back/ahead/fov` 以 1.1/s 过渡；`fov` 从 56→章节值。
- 到站精模：M5 起行走段**不加载**（`data-grand-detail=""`、`data-grand-detail-state="idle"`）；`dwell` 由 `StopStage` 的 `PilotViewer` 展示真模型（停靠过渡由 tour-ui 的叠化/推进处理）。首页 `GrandWorld` 的选站精模不受影响。
- 保留：`centerline` 采样/海拔读数（tour-ui）、`curDist` 平滑/`>260 m` 跳变重置、`lookVec` 平滑、intro/outro 机位与 fov 34、`tour-walk__error` 结构、canvas 尺寸自适应。

## 8. 验证（2026-12-18）

命令：

```sh
npx tsc --noEmit           # exit 0
npm run build              # exit 0 · 2294 modules · dist/assets/index-*.js 1.35 MB (gzip 385 kB)、satellite jpg 933 kB
```

Playwright（Chromium + SwiftShader，1440×900）实测：

- `grand-preview.html?view=full&mood=day`：`data-ready=true`、`data-anchors=26`、26 个 `.gw-marker`、26 个可见；全山视角无精模加载（`detail=""`, `loaded=""`）。
- 全山视角 26 个标记**中心点 elementFromPoint 命中自身 26/26**（`wrong-center-hits []`）；真实点击 `bixiaci / yuhuangding / zhongtianmen / kuaihuosanli / daimiao / shibapan` 全部选中成功（修复前 summit 密集区有 5 个被邻居拦截）。
- 选站聚焦（`selectedId`）→ `data-grand-detail-state=ready`：`shibapan`、`bixiaci`、`zhongtianmen`、`daimiao`、`yuhuangding`、`hongmengong`、`tianjie` 均加载并显示精模（修复前 `focusStation` 用了未 hydrate 的锚点 → 退回 span=100 的通用机位，导致 shibapan 只看到暗山坡）。
- 三套 mood 全山截屏肉眼可见不同：晨岚暖雾、晴昼亮蓝、夕照橙紫 + 城区灯。
- 首页 `#/`：`.gw-root[data-ready=true]`、`data-anchors=26`、26 个 marker；截图 `world-shots/home-hero-dawn.png`。
- `#/tour`：`t=314` → `huimaling/ready`；`t=340` → `zhongtianmen/ready`；`t=420` → `yunbuqiao/ready`；`t=690` → `bixiaci/ready`（截图 `world-shots/walk-314.png`、`walk-340.png`、`walk-690.png`；`walk-690` 可见碧霞祠精模嵌在山脊上）。全程 console error 0。
- 截图清单（`docs/v2/world-shots/`）：`home-hero-dawn.png`、`grand-full-dawn.png`、`grand-hongmen-dawn.png`、`grand-daimiao-day.png`、`grand-summit-dawn.png`、`walk-314.png`、`walk-340.png`、`walk-690.png`。

## 8. M5 回归修复（2026-12-18 23:34）

- **现象**：`#/tour` 行走段 `t=551–560`（十八盘 → 升仙坊）时，`data-grand-detail='shengxianfang'`、`state=ready`，升仙坊模型自带的 76 m 高 `Shengxianfang_Terrain` 崖壁补片在航拍机位里成为画面中央一大块漂浮的深色锯齿碎片（`.tmp/m5-shibapan-probe.png`）。同理风险存在于其它自带地形壳的站（huimaling / shibapan / zhongtianmen / shengxianfang 等），无法对 26 个模型可靠地逐站遮蔽。
- **修复（最小补丁，仅 `src/v2/tour/WalkWorld.tsx`）**：关闭行走段的站精模 LOD —— 不再挑选 `next stop`，`stage.update(dt, camera, null, null)`，`createGrandStage({ detailRadius: 0 })`。行走段保留卫星地形、天空/雾、章节航拍机位、金线丝带与 26 个光点占位。`GrandWorld` / `stations.ts` 未改，首页选站精模照旧。
- **复测**（Playwright 1440×900，SwiftShader，`#/tour?t=…` 等 3.5 s）：`t=551` 距升仙坊 14 m、`t=560` 距升仙坊 209 m、`t=314` 回马岭、`t=340` 中天门、`t=420` 云步桥、`t=690` 碧霞祠 —— 全部 `data-grand-detail=""` / `state=idle`，画面只有卫星地形+金线+光点（无碎片），console error 0。截图：`docs/v2/world-shots/walk-551.png`、`walk-314.png`、`walk-690.png`。
- `npx tsc --noEmit` = 0，`npm run build` = 0。

### 已知限制

- 卫星影像 1536² ≈ 15.4 m/px，DEM 46 m；近景仍会偏软，这是数据分辨率上限（旧等高线版靠线稿掩盖了这一点，卫星版用航拍机位规避）。
- 精模自带的地形壳与 DEM 可能有 10–100 m 级高差（如十八盘模型的岩壁），属模型本身的设计；只在这一站靠近/选中时出现。
- 没有实时阴影（24 km 尺度 shadow map 无意义）；山体明暗来自 DEM 法线 + 太阳/半球光。
- 城区是体量示意（不追求逐栋正确），灯点只在 dawn/dusk 显示；WalkWorld 关闭体量，只留卫星影像。
- 详细 GLB 的加载耗时 ≈ 文件大小 + 解码/上传（bixiaci 17 MB 在 SwiftShader 下 ~4–6 s）；`loading` 期间显示占位光点，无错误。行走段已于 M5 关闭精模加载（§8），所以途中只看到占位光点，精模在停靠段/首页选站出现。
- 影像版权：Esri World Imagery（Esri, Maxar, Earthstar Geographics, and the GIS User Community）；高程 SRTM / AWS Terrain Tiles。`GrandWorld` 默认渲染一行小署名；home 传入 `attribution={false}` 并在页脚署名（已保留）。
