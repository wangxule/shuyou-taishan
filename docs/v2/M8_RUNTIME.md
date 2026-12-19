# M8 运行时 — UnifiedWorld（placement 锚点 + 世界 LOD + 统一山路）

更新时间：2026-12-19 · 分支 v2 · task-41（grand-world）

把首页大世界（GrandWorld）与 #/tour 行走世界（WalkWorld）从「seed/DEM 锚点 + 独立整块 GLB」切换为 **一套 placement 坐标 + 世界烘焙 LOD0/LOD1 + 贴地 trail 网格**。公开 API（GrandWorldProps、WalkWorldProps、GRAND_MOODS、GRAND_VIEWS）保持不变；未改 App/hash/placement manifest。读取的数据：data/v2/world-placement.json（placement-auditor）与 public/v2/world/manifest.json（world-builder）。

## 文件

| 文件 | 说明 |
| --- | --- |
| src/v2/unified/worldAssets.ts | 读取 manifest/placement、归一化、buildUnifiedAnchors()（baseElevationM/yaw 锚点 + world focus 推导） |
| src/v2/unified/UnifiedSiteLayer.ts | 全 26 站 LOD1 + 近/选中 LOD0 交叉淡入淡出层（实现原 GrandStationLayer 契约） |
| src/v2/grand/anchors.ts | GrandAnchor 增加 yawDeg / lod0Path / lod1Path / worldBounds / labelAnchor；localOffsetToWorld()（+Y 旋转，与 placement 公式一致） |
| src/v2/grand/stage.ts | unified 选项：placement anchors、UnifiedSiteLayer、trail.glb 网格；无 unified 时保留 M6 legacy 栈 |
| src/v2/grand/GrandWorld.tsx | 异步加载 unified 资产→ placement 锚点标记；选站 focus（同场景 LOD0）；LOD/trail QA datasets |
| src/v2/tour/WalkWorld.tsx | 同 props；删掉 ribbon/+18m 线，改走 unified LOD + trail 网格；章节相机不变 |
| docs/v2/M8_RUNTIME.md | 本文 |

## 1. 锚点与坐标（placement = 唯一事实源）

- 锚点直接来自 manifest anchor{x,z,baseElevationM,yawDeg}（manifest 缺字段时回退 world-placement.json 同名字段；再缺才用 seed）。
- **anchor.y = baseElevationM**（模型 local y=0 的世界海拔），不再使用 DEM 顶点高度；旧 DEM 逻辑只在 manifest 不可用时作 legacy 运行。
- 例：shibapan (-2189.646, -6472.635) base 1146 yaw 27.909°（旧 DEM anchor 1224.6 → 修正 −78.6 m）；daimiao (0,0) base 154 yaw 7.2°；wangrensong base 920（旧 DEM 975 → −55 m）；yuhuangding base 1532.7 (+15.4 vs DEM)。
- 旋转约定与 placement conventions.yaw 完全一致：xw = ax + xl cosθ + zl sinθ; zw = az − xl sinθ + zl cosθ; yw = baseElevationM + yl（= THREE.Object3D.rotation.y = yawDeg·π/180）。localOffsetToWorld() 实现此式。
- **焦点机位**：manifest 若给 focus（world: position/target/fov）则直接用（转成相对 anchor 的偏移存进 GrandAnchor.focus，stationFocusPose 不变）；缺省时运行时用 loadGrandLayout(id) 的默认机位（layout hero）经 localOffsetToWorld + anchor/base 变换推导世界机位。views.ts 的 daimiao 预设与选站 focus 都走同一 stationFocusPose。
- **标签点**：manifest labelAnchor 若给则用；否则用 bounds.max[1]（上限 anchor+70m）或默认 anchor+20m。DOM marker 投影改用 labelAnchor（原来 y+16）。标记仍 26 个、可点、避让/散开逻辑不变。
- elevationM（UI 显示官方海拔）仍取 seed（如 玉皇顶 1532.7）；y 是 baseElevationM。

## 2. manifest 契约（运行时实际读取）

GET v2/world/manifest.json（public-root-relative 路径；assetBase 兼容）：

    {
      "schemaVersion": "1.0",
      "trail": { "path": "v2/world/trail.glb", "triangles": 0 },
      "stops": [
        {
          "id": "shibapan", "order": 18, "name": "十八盘", "chapter": "中天云梯", "type": "山道", "pilot": false,
          "anchor": { "x": -2189.646, "z": -6472.635, "baseElevationM": 1146, "yawDeg": 27.909 },
          "lod0": { "path": "v2/world/shibapan.lod0.glb", "triangles": 123456 },
          "lod1": { "path": "v2/world/shibapan.lod1.glb", "triangles": 4567 },
          "bounds": { "center": [x,y,z], "radiusM": 520, "min": [x,y,z], "max": [x,y,z] },
          "focus": { "position": [x,y,z], "target": [x,y,z], "fov": 56 },
          "labelAnchor": [x,y,z]
        }
      ]
    }

运行时归一化很宽容：stops 可为数组或 {[id]: {...}}；lod0/lod1 可为字符串、{path,triangles,bytes} 或 lod.{0,1}；bounds 可为 {center,radiusM,min,max} / {center,radius} / {min,max}；缺 focus → layout 推导；缺 bounds → 用 anchor、radiusM=80；缺 name/order/chapter/type/pilot → seed 回退。路径解析：v2/... 直接用；否则 assetBase + path；world/<id>.lod0.glb → v2/world/<id>.lod0.glb；裸文件名 → v2/world/。**placement**：stops 为 {[id]: {...}}，只取 anchor{x,z,baseElevationM,yawDeg} 补缺。

## 3. LOD 架构（UnifiedSiteLayer）

- **LOD1（26 站全部，一进场景就加载）**：从 manifest 逐个 fetch + GLTFLoader.parseAsync，并发 6；GLB 是**世界坐标已烘焙**（root 在原点、identity），不再做 position/rotation。加载完成即加入 scene；data-grand-lod1="loaded/total"。26 站任一在远景可见（不再只有光点/信标——旧的 beacon sprite / detail 层在 unified 模式不创建）。
- **LOD0（清理后的核心几何，近/选中）**：
  - 目标集合 = 强制站（selectedId；或 preferredId） + 距相机 3D 距离 ≤ lod0Radius 的最近锚点，总数 ≤ maxLod0；
  - GrandWorld：**lod0Radius: 900, maxLod0: 2**（全山 14 km 视角无 LOD0；选站必载，另外最多 1 个 900 m 内邻站）；
  - WalkWorld：**默认 lod0Radius: 0**（可选 prop），行走段不自动载 LOD0；**只有 `focusStopId`（tour dwell 强制）或 `selectedId` 才载 LOD0**，离开即淡出释放。原因：LOD0 仍带 `Ground_*`/植被垫片，行走航拍机位会读成漂浮绿块；全山/行走远景由 23 个 LOD1 + trail 承担。可选 prop `lod0Radius` 可重新开启近站自动 LOD0；
  - 加载：fetch(lod0Path, {signal}) → parse；若加载完已被取消/不再 wanted 则丢弃；成功加入 scene，opacity 0→1 淡入 0.55 s；离开目标 → 淡出 0.35 s 后 disposeRoot 释放（geometry/material/texture）。
  - **交叉淡入淡出**：LOD0 opacity > 0.25 时对应站 LOD1 在 0.4 s 内淡出；LOD0 淡出后 LOD1 淡回 1。材质 opacity 临时 transparent=true，恢复后还原 base opacity/transparent。
  - 统计（stage.stations.stats()，写到 .gw-root / .tour-walk 的 dataset）：data-grand-lod1="26/26"、data-grand-lod0="id,id"、data-grand-detail / data-grand-detail-state、data-grand-loaded。data-grand-unified="1"、data-grand-trail="ready"。
- **Trail 网格**：manifest.trail.path → fetch+parse → 加入 scene（name=UnifiedTrail，21,648 tris，world 坐标）；所有材质 polygonOffset(-2,-2) 防贴地 z-fight。**取代** stage.ts 原来 +18 m 的 Line2 路线（unified 下不建 line）；WalkWorld 的 buildRibbon（+0.55/+0.75 m）与 intro/outro Line2 也全部删除。
- **地形混合（terrain-anchors.json）**：`buildSatelliteTerrainGeometry(terrain, world, corners, hints)` 在顶点写完后、computeVertexNormals 之前，把每个 DEM 顶点朝附近锚点 `baseElevationM` 平滑拉：d≤radiusHintM → 权重 1；radiusHint → 2×radius 用 smoothstep 回落到 0；重叠锚点按权重加权平均（wsum 上限 1）。实测 shibapan 锚点最近顶点 y：DEM 1274.7 → 1243.4（shibapan 1146 与 shengxianfang 1341 / nantianmen 1416 hint 在 300 m 半径内重叠加权；与 LOD0 在锚点处的实际表面 ~1249 基本吻合， staircase 不再被 1275 的 DEM 埋掉）。"
- **LOD1 近站剔除**：`UnifiedSiteLayer` 有可选 `lod1NearHideRadius`（默认 0）：>0 时离相机近于该半径的 LOD1 淡出（作为 world-builder 尚未去垫片时的 fallback，WalkWorld 曾设 500）。world-builder 重生成 LOD1（剔除 Ground_*/Vegetation_*，23 个文件，158,382 tris / 12.18 MB）之后已验证 walk t=690 无绿垫片，WalkWorld 改回 0（可随时一个常量改回 500）。
- **Owner zones**：manifest 的 stop 若没有对应 lod 文件（如被 ownerZones 合并的 shengxianfang/nantianmen/yitianmen），该站不加载自己的几何；其锚点/标记/相机仍可用（点它仍会飞到一个 focus，显示 owner 区域）。若 manifest 给这些站 lod 路径且文件存在，则照常加载。
- **失败回退**：manifest 404/空 → loadUnifiedWorldAssets() 返回 null：GrandWorld 走 M6 legacy（DEM 锚点 + 旧 station detail + line route + 旧 beacon）；WalkWorld 走 legacy 空旷地形（无 trail）。单个 LOD/GLB 失败只 warn 并计 errors，不影响其它站。

## 4. GrandWorld（首页）变化

- GrandWorldProps **不变**（home 不用改）。数据仍来自 useV2Data() 的 world/terrain/terrainCorners/landmarks/routeLine；routeLine 仅在 legacy 回退时用（unified 用 trail 网格）。
- 主 effect 在 createGrandStage 前 await loadUnifiedWorldAssets()（module 级缓存，home/WalkWorld 共享）；created.anchors 是 placement 锚点 → setUnifiedAnchors(created.anchors) 让 DOM marker 用新锚点/labelAnchor；grandViewPoses 的 daimiao 机位 = placement+yaw 后的 layout hero。
- 选站：selectedId（受控）或内部点击 → focusStation(id) → stationFocusPose(anchor)（manifest focus / layout hero）→ 1.6 s 飞行 → 同场景 LOD0（无单独 GLB attach、不切换场景）。取消选中 → 回到上次预设；onViewChange 行为不变。
- 全山下 26 个 LOD1 全部在场景里（站点低模可见），叠加 26 个 DOM 标记。
- QA datasets：data-grand-unified="1"、data-grand-trail="ready"、data-grand-satellite="hd"、data-grand-lod1="26/26"、data-grand-lod0="..."。

## 5. WalkWorld（#/tour）变化

- props 契约**完全不变**（tour-ui 不用改）；stops 继续用于章节相机间隔。
- 删除：buildRibbon、glow/ribbon 材质、intro/outro 的 Line2 路线组（Line2、LineGeometry、LineMaterial import 一并移除）。
- 现在与 home 共用：卫星地形/天空/雾/云海 + unified 26 站 LOD1 + 近站 LOD0 + trail 网格。章节航拍机位（WALK_CAM 110/70/850 等）、curDist 平滑、intro/outro 机位、fov 34、tour-walk__error 都保持。
- 行走时 stage.update(dt, camera, live.focusStopId ?? null, null)：行走默认 selected=null 且默认 lod0Radius=0 → 只显示 23 个 LOD1 + trail；tour-ui 在 dwell 传 `focusStopId`（+ `dwellCamera`）→ 强制该站 LOD0（alias 映射 owner）并保持加载。
- **M8 给 tour-ui 的新增可选 props（其他 props 不变）**：
  - `dwellCamera?: { position:[x,y,z]; target:[x,y,z]; fov:number; seq:number } | null`：设置时相机从当前姿态（walk chase 或上一镜头）0.9 s easeInOutCubic 飞到 world pose 并保持；seq 变化 = 新镜头；null = 回到 intro/walk/outro 相机。
  - `focusStopId?: string | null`：dwell 时强制该站 LOD0（alias→owner）。
  - 离开 dwell 且 dwellCamera=null 后重新进入 walk：现在 `walkEntry` 0.9 s 从最后 dwell 相机位置/朝向/fov 缓动到 chase 机位（不再 snap；实测 t=26 岱庙 dwell→walk 相机 47,216,369 → 43,218,304 → … 渐变）。
  - 可选 `lod0Radius?: number`（默认 0）、`mood?`。
- data-grand-unified/grand-trail/grand-lod1/grand-lod0/grand-detail* 同样写到 .tour-walk，供 tour-ui/QA 使用。

## 6. 验证（2026-12-19，full 26 manifest + terrain-anchors）

命令：npx tsc --noEmit = 0；npm run build = 0。

Playwright 1440×900（SwiftShader）实测：

- home 全山：data-grand-unified="1"、data-grand-trail="ready"、data-grand-satellite="hd"、data-anchors="26"、26 个 .gw-marker、data-grand-lod1="23/23"（3 个 alias stop 无自己的 LOD1，符合 manifest）、data-grand-lod0=""；console error 0。
- 点击 十八盘 标记：相机飞到 manifest focus [-1774,1536,-5957]→[-2207,1256,-6497] fov 56；data-grand-detail="shibapan"、detail-state="ready"、data-grand-lod0="shibapan"（+附近 ≤1 个 900 m 内邻站）；LOD0 为 world-baked 清理核心；与无地形混合的 A/B 对比平均像素差 15.4（25% 像素 >20）→ 混合生效，十八盘台阶不再被 DEM 埋掉（截图 m8-home-shibapan-selected.png / m8-home-shibapan-focus.png）。
- 点击 alias 升仙坊：data-grand-detail="shengxianfang"、detail-state="ready"、data-grand-lod0="shibapan"（owner 清理几何）；相机 owner-layout 世界焦点 [-2308,1344,-6641]→[-2322,1344,-6674]。world-builder 后续把 shibapan LOD0 收窄为 9 个节点（栏杆/平台/南天门城楼与平台/升仙坊/三段台阶，去 Vegetation_*/Boulders_Outcrops/Inscriptions_Cliff；248,057→114,595 tris / 10.5 MB），复测该近景干净：台阶—升仙坊—南天门无悬浮碎片（截图 m8-home-alias-shengxianfang.png 已更新）；shibapan 选中焦点同复测正常（lod0=shibapan,duisongshan，0 error）。
- 地形混合数值：shibapan 锚点最近顶点 y 1274.7（DEM）→ 1243.4（混合后）；其他孤立锚点≈其 baseElevationM。
- #/tour（tour-ui 已接 dwellCamera/focusStopId）：dwell 时 data-grand-detail=daimiao / lod0=daimiao / 相机为 manifest camera；t=340 / t=690 行走：unified=1、trail=ready、lod1=23/23、lod0=""（行走不自动载 LOD0）、0 error；t=690 新 LOD1 无绿色垫片（m8-walk-690-lod1.png）。
- dwell→walk（t=26，岱庙→岱宗坊）：相机从最后 dwell 位姿缓动到 chase（采样 [47,216,369] → [43,218,304] …），无 snap；0 error。
- LOD1 重生成后：23 个文件 158,382 tris / 12.18 MB（world-builder validator 28,432 checks 0 fail；LOD1 excludes ground/vegetation pass）。

### 6.1 Sky-U 修复复测（2026-12-19 08:39）

- world-builder 把 terrain-anchors 改为 24 hints（excluded: shibapan, shengxianfang；旧 300 m/1146 hint 会把南天门山脊 1430→1302，导致 trail 在 1430 悬空、天空出现 U 形带）。重载 manifest/hints/trail 后：terrain-anchors.json anchors=24；用 manifest camerasWorld 的 tight18 机位截图 → 南天门城楼落在 1416 山脊上、无天空 U 带（docs/v2/world-shots/m8-home-shibapan-tight18.png）；0 error。
- 随后 world-builder 落 fitted shibapan hint（lead 批准 1249 / r120；terrain-anchors 25 hints，excluded 仅 shengxianfang）：重载后 shibapan 锚点地形顶点 = 1249.0（raw DEM 1274.7），南天门带保持 1416，trail 随新混合重建（max|Δ| 0.2805 m）。复测：十八盘 focus 台阶露出变多（docs/v2/world-shots/m8-home-shibapan-focus.png 已更新），tight18 南天门仍在山脊、天空 U 带仍无；0 console error。world-builder QA 17/17、validator 28,281 checks 0 fail。
- 其他仍绿：home 26 anchors / 23/23 LOD1 / focus 选中 / alias 升仙坊干净 / dwell camera / 0 console error。

### 6.2 最终 terrain hint 状态（2026-12-19 09:50 定稿）

- 最终 = **25-hint fitted**：24 regular + shibapan fitted {base 1249, r120}，excluded shengxianfang，nantianmen r67 恢复，无 gate hint，无 chain。world-builder 曾试 395-hint walkPath chain（72.8% exposure）及 85.5% gate hint；lead 发现 72.8% chain 仍会让 tight18 相机进入地形 → 最终回退到 25-hint fitted 状态（world-builder §3.7；其 tight18 截图 docs/v2/world-shots/m8-shibapan-tight18-fitted-1249.png）。
- 运行时 reload 复测：terrain-anchors 25 anchors；shibapan 锚点地形 1249、nantianmen 带 1416、天街 1450；点击十八盘 → detail=shibapan state=ready lod0=shibapan,tianjie；0 console error；docs/v2/world-shots/m8-home-shibapan-focus.png 与 m8-home-shibapan-tight18.png 已按最终配置刷新。
- 代码保留：terrain blend 的 64 m 空间分桶（对 25 hints 无副作用）；运行时只读 anchors[]，不依赖 chain 元数据。

### 6.3 M9 warp 复测（2026-12-19 09:50）

- world-builder 的 M9 path-warp：manifest stops.shibapan.anchor → (-2186.4, 1165.8, -6468.8, yaw 27.909)、labelAnchor [-2218.45,1434.47,-6514.47]、bounds radius 340.2；shengxianfang → (-2262.2,1342.5,-6651.3)；nantianmen → (-2359.8,1416,-6740.7)；focus/camerasWorld 已 warp；terrain-anchors 920 hints（320 centerline chain + 576 flank + shibapan-gate 1416/r18 + 23 regular）；trail 重建。
- 运行时 reload：hints 920 加载正常（64m bucket 无需改动），home ready ~5.75 s（SwiftShader，正常范围）；26 markers；anchors/labelAnchor/bounds 与 manifest 一致 → 标记投影位置更新（十八盘 label [-2218,1434,-6514]）。
- 选中验证：十八盘 → focus 相机 [-1720,1641,-6184]→[-2199,1272,-6491] fov56（与 manifest focus 一致）、lod0=shibapan,duisongshan；升仙坊 → detail=shengxianfang lod0=shibapan,duisongshan；南天门 → detail=nantianmen lod0=tianjie,shibapan；full-view 直接点三个 marker 均可（选中 shengxianfang 后其近景下 nantianmen marker 因不在视野隐藏，属正常）。截图 docs/v2/world-shots/m9-home-*.png。
- 观察：warp 压缩后 summit cluster 更紧：shibapan↔shengxianfang 中心距 22px、nantianmen 距 24/20px（按钮 26px，现有 22px 去重叠阈值下边角有 1–4px 重叠）；full-view 三个 marker 的 locator click 均成功，无阻塞；如需更宽松可把 GrandWorld 去重叠阈值从 22 提到 26（未改，留待 lead 判断）。

### 6.4 M9 半径 clamp 修复（2026-12-19 09:50）

- tour-ui 指出 worldAssets terrainAnchors 的 radiusHintM 之前被 Math.max(20, …) 钳住 → warp chain r=3 / flank r=10 的 hint 被放大，mesh 与 world-builder 用原始半径采样的 trail 不一致（#/hike 8431 处被大块地形挡台阶，8890 处眼位在门墙里）。现已为 Math.max(1, Math.min(400, …))（09:49 落盘、served 已确认 = Math.max(1…)）。tsc 0。
- 复测 #/hike?stop=shibapan（data-hike-distance=8431）与 #/hike?stop=nantianmen（8890，fresh page）：data-hike-ready=1、0 console error；截图 docs/v2/world-shots/m9-hike-shibapan.png（台阶+栏杆可见，中央为 3 m trail 带）、m9-hike-nantianmen.png（眼位在南天门门洞内）。由 tour-ui 复看确认。

### 6.5 M9 双地形（tour r20 / hike r3-10-18）(2026-12-19 10:00)

- world-builder 短暂把 shibapan hint radii 3/10/18→20 后 #/hike 8431 再次出现大块米色挡板、8890 眼位入墙（已报回）；最终采用双地形：tour 用 terrain-anchors.json r20 + trail.glb；hike 用 terrain-anchors-hike.json（chain r3 / flank r10 / gate r18，920 anchors）+ trail-hike.glb/.json（manifest terrainHike / trailHike）。
- HikeWorld 已切到 hike variant（hikeUnified: terrainAnchors=clearanceAnchors, trailPath=trail-hike.glb）；HikePage 读取 trail-hike.json / terrain-anchors-hike.json。资源检查：hike 页面实际加载 trail-hike.json、terrain-anchors-hike.json、trail-hike.glb（并仍读 terrain-anchors.json 供 anchors）。
- 复测 #/hike?stop=shibapan 8431 → 干净（栏杆+侧台阶可见，中央 3m trail 带）；#/hike?stop=nantianmen 8890 → 稳定后（>7s；LOD0 fade 期间截图会显得半透明叠层）为南天门门洞/拱券视角，0 console error。docs/v2/world-shots/m9-hike-shibapan.png / m9-hike-nantianmen.png 更新（nantianmen 用 7.5s 稳定帧）。
- 注意：hike 截图请等 LOD0 fade 完成（~6–8 s）后再拍，3.5 s 时可能拍到 LOD0/LOD1 交叉淡出叠层。

## 7. 回退 / 限制

- manifest 不存在：整体回退 legacy（见 §3）。
- 不加载旧 v2/models/** 整块 GLB（unified 时）；placement/layout 文件不变。
- LOD0 阈值 lod0Radius/maxLod0 是初始值，待真实 LOD 大小/帧率观察后可调；所有数字都在 GrandWorld.tsx / WalkWorld.tsx 的 createGrandStage 参数里。
- placement ownerZones 的 3 个 stop（shengxianfang/nantianmen→shibapan，yitianmen→hongmengong）若没有独立 lod 资产，则只有标记/相机、没有独立几何；它们的 focus 由 layout 推导。
- 行走段 LOD0 在相机 480 m 内加载；若清理后的 LOD0 仍与地形有缝/遮挡，可把 WalkWorld 的 lod0Radius 调小或设 0（只留 26 个 LOD1 + trail）。

## 8. M10 runtime 支持（nearest blend + 自适应 near + float 审计）

- **blendRule: 'nearest'**：terrain-anchors.json / terrain-anchors-hike.json 顶层 blendRule（'nearest' | 'mean'，缺省 mean）。runtime 在 worldAssets loader 读取 → UnifiedWorldAssets.blendRule → stage → buildSatelliteTerrainGeometry(…, blendRule)；hike 经 HikePage→HikeWorld clearanceBlendRule 传入 hikeUnified。nearest 规则：覆盖该顶点的 hint 中取 min d 者（并列取更大 w），以其 base 和自身 w(d,r) 混合：y0+(base−y0)·min(1,w)。（地形网格 512×512 顶点上逐点求值后插值；分析采样器与渲染网格不同，float/exposure QA 必须用 world-builder 的 makeMeshBlendSampler。）
- **自适应近裁剪面**：GrandWorld 原 camera.near=20，导致 nantianmen focus（相机 y 1408.9 ↔ 网格地形 1402.8，仅 6.1m 余量）前景整片被裁掉（“蓝洞”）。现 applyPose 里 near = clamp(|pos−target|·0.04, 0.3, 20)（tween 时插值；presets 仍 20）。验证：点南天门 → near 0.52，门楼/台阶可见；关闭选中 → near 回 ~20。
- **float 审计**：scripts/v2/world-assets/audit-exposure-deltas.mjs [tour|hike] [--json out] 用 makeMeshBlendSampler 在 LOD0 每 60 顶点上计算 delta = y_lod0 − y_mesh；exposure = share(delta ≥ −0.2)，p5/p50/p95；flags BURIED<90 / FLOAT p50>18 / FLOAT-TAIL p95>30。输出 docs/v2/m10-exposure-deltas-{tour,hike}.json。
- M10 首轮（nearest，未加 pedestal 前）：tour BURIED huimaling 39.3 / wangrensong 48.8 / yunbuqiao 51.0 / wuyueduzun 63.8 / tianjie 79.5 / shibapan 81.4 / kuaihuosanli 85.5 / zhongtianmen 86.7 / doumugong 87.8 / daimiao 89.0 / bixiaci 89.1；FLOAT duisongshan p50 31.8 p95 76.9；hike 变体 shibapan 62.7（其余同）。
- 已确认：nearest 后旧 trail（analytic 采样）与 mesh-nearest 地形不符（南天门附近差 5–12m）→ world-builder 用 makeMeshBlendSampler 重建 trail；待 pedestal/topRigid 数据落地后复测 Nantianmen、tianjie 上方与 hike。

- M10 定稿复测（10:31 数据，971 hints、pedestal+offset、topRigid、duisongshan 去树）：tour all 23 exposure ≥92.3（mean 97.1）；residual flags huimaling p50 21.2/p95 34、chaoyangdong p95 37、tangmoya p95 27.7；duisongshan 100 / p50 9.0 已修。hike variant 全部 ≥92.3，shibapan 93.9。tour/hike trail GLB 顶点 vs mesh 最大偏差 0.28m（已贴合）。home 南天门（near 0.77，门楼直立）、回马岭、云步桥可见；tour t=690 / hike 8431·8890 0 error。
- 遗留：tianjie hero 视角里 天街牌坊 后面可见平坦绿色地形台地边缘（nearest 46m 网格硬边：tianjie 1442 → 南天门 1416）。已验证是地形不是 LOD0；已交 world-builder 判断是否加过渡 hint。ruden_tianji 相机 tour 未使用，可忽略。
