# M8 验收记录 — 统一世界第一版（放置校准 + LOD + 贴地山路 + 世界内镜头）

**09:40 Round 4：85.5% chain+gate + 20m 相机抬升仍无法看到 tight18 台阶（绿墙）；已回滚。见 [M8_BLOCKER.md](M8_BLOCKER.md)。**

**状态（2026-12-19 09:15）：M8 首版落地并验证；仍有明确未结项，不能视为最终完成。**

> 09:25 追加（Round 3）：尝试了“72.8% 路径链 + 新增相机地形避让”，tight18/shengxianfang 仍是整屏绿色地形墙（抬高 1.8m 仍看不到台阶）；已用 `scripts/v2/world-assets/restore-25hint.mjs` 回到 25-hint 57% 冻结态，并把 25-hint 快照（state-25hint，约 1.1MB）提交以方便回滚。
>
> 09:15 追加：尝试了十八盘路径地形链（371 hints）以把 LOD0 露出率由 57% 提到 72.8%/85.5%，但实际 tight18 相机视角变成整屏绿色地形（相机被抬高的地形包住）；已完整回退到 25-hint fitted 1249/r120 的 57% 配置，保留可见台阶+南天门+蓝天。路径链方案记入 M8_WORLD_ASSETS 但未采用。

用户批准的 [M8_PLAN.md](M8_PLAN.md)；本记录如实记录已落地内容、验证与未结问题。

## 已落地

### 1. 26 站唯一放置清单

- `data/v2/world-placement.json`（schema 1.0，26 stops），生成/校验器 `scripts/v2/build-world-placement.mjs`（255 checks / 0）。
- 修正了 26/26 站的 baseElevationM（旧 DEM 锚点平均偏差 16.92m，最大十八盘 −78.57m；另 wangrensong −55.01、shengxianfang −49.79、huimaling −47.68 等）。
- yaw：岱庙 +7.2°（实测轴线北偏西7.2）；十八盘由 4 锚点 Procrustes 拟合 +27.909°；其余 0（hongmengong 20.9° 仅候选，未应用）。
- `ownerZones`：升仙坊、南天门合入十八盘（模型内嵌其建筑），一天门·孔子登临处合入红门宫；3 个别名站共享 owner LOD0。
- 未解决：十八盘模型 `route.walkPath` 799.1m vs 中心线 638.6m，无刚体 fit；当前锚点 LS RMS 79.19m（各锚点 123/9.7/62.6/78m），已标记 uncertain。

### 2. 世界资产 & 贴地山路

- `public/v2/world/`: 23 个 LOD0（清理后核心，2,185,440 tris / 263.3MB）、23 个 LOD1（去掉 Ground_*/Vegetation_*，158,382 tris / 12.18MB）；3 个别名站无独立 GLB；manifest 每站带 anchor、bounds、focus、camerasWorld（全部 layout 相机已做世界变换）、lod 路径等。
- 17 个 clip-corridor 的局部地形全部未通过边界缝合检查（mean|Δ| 4.95–87.29m，max 10.63–184.2m）→ 按方案 fallback：全部丢弃局部地形壳，改用全球地形；已记录 `qa-report.clipSeamAnalysis`。
- `trail.glb` 3m paved+2.2m apron 网格 21,648 tris / 2,707 rows；873 中心线采样点最大|Δ|=0.2803m（≤0.3）；全山 `trail.glb` 已代替 `+18m Line2`。
- 地形 blend 来自 `terrain-anchors.json`（25 hints；最初排除 shibapan + shengxianfang，否则权重混合会把南天门山脊拉低 128m，山体消失/山道 U 形悬空）：南天门山脊 1429.62→1416、天街1450、碧霞祠1482。随后补了 **fitted shibapan hint（base 1249，r120）**：锚点 1274.7→1249，LOD0 可见率 46%→57%，南天门 band 仍 1416。**但十八盘上半段（升仙坊附近，hint 被排除）仍部分埋入地形，43% 的 LOD0 顶点仍被盖住**；完整沿路径的 hint 链会把南天门山脊拉低到 1394，本轮未采用。
- 十八盘 LOD0 因去地形后浮空，已删除 Vegetation_*/Boulders_Outcrops/Inscriptions_Cliff（保留 9 个核心 node）→ 248,057→114,595 tris；南天门/升仙坊 alias 同步；其他站未逐一排查浮空物。
- 运行时在 dwell focus 时隐藏全局 trail（`WalkWorld` 新加 `UnifiedTrail.visible = !live.focusStopId`），解决 `tight18` 视角里 trail 折返在天空的 U 形；walk 阶段仍显示 trail。

### 3. 世界内 LOD 与视角

- `src/v2/unified/worldAssets.ts` + `UnifiedSiteLayer.ts`：23 LOD1 预加载；选中/停靠 focus 时载入 LOD0（含 alias→owner），0.55s fade in / .35 out；`lod0Radius` 默认 0，walk 只用 LOD1+trail。
- `GrandWorld` 选站 → 同场景镜头飞向 manifest `focus`（1.6s）；`#/pilot/<id>` 已改为同一个 GrandWorld（26/26 全站 sweep 通过；无 PilotPanel/PilotViewer；旧的 PilotPanel/PilotViewer/PilotPending 文件已删除）；stories/tips/photos 保留。
- Home: 26 markers；select shibapan → data `detail=shibapan`, lod0=shibapan,duisongshan, detail-state ready。

### 4. 游览 & 首页& tour 同世界

- `TourPlayer` 不再使用 `StopStage`/本地 GLB/`cameraRequest`：dwell 阶段同 `WalkWorld` 画布用 manifest `camerasWorld` + `focusStopId`，LOD0 被强制；walk 仍航拍跟走+trail+LOD1。
- 139/139 全山镜头、25/25 精华镜头均带 world pose；别名站（升仙坊/南天门→十八盘，一天门→红门宫）从 owner-zone 相机重建；console 0；390 无溢出。
- 保留 6:35 云上朝圣（4 可穿越建筑 + 日观峰）、14:24 全山 26 站、自助 26 点景、`#/tour?stop=` / `?t=` 深链。

## 验证

- `npm run typecheck` → 0；`npm run build` → 成功（JS 1,362.07 kB / CSS 224.43 kB）。
- `npm run validate:batch` → 472 / 0；`validate:v2` → 71 / 0；`validate-geo` → PASS 68；`validate:tour` → 1,033；`validate` → 652 / 0。
- `node scripts/v2/build-world-placement.mjs --check` → 255 checks / 0。
- `node scripts/v2/world-assets/validate.mjs` → 28,281 checks / 0（builder 汇报）。
- Browser: home 26 markers/23 LOD1/0 errors；tour stop daimiao in-world：`.tour-pilot`=0、canvas 1、lod0=daimiao、23/23 LOD1、0 error；不出现 StopStage；pilot page `#/pilot/zhongtianmen`: GrandWorld detail=zhongtianmen lod0=huimaling,zhongtianmen, old viewer=0, 0 errors；26/26 sweep by home-restore 全 detail ready。
- 截图：docs/v2/screenshots/m8-*（tour/pilot）、docs/v2/world-shots/m8-*、M8_TOUR/M8_RUNTIME/M8_PILOT/ M8_WORLD_ASSETS/M8_PLACEMENT。

## 未结（下一轮必须优先）

1. **十八盘地形-台阶仍不匹配（部分缓解）**：fitted hint 使 LOD0 可见率 46→57%，但上半段（升仙坊附近）仍部分埋入地形；需沿路径的定向地形混合（不能压南天门山脊）或重建局部地形。
2. **十八盘路线长度与锚点冲突未解决**：799.1 vs 638.6m，当前 LS 79m RMS；需 decide（非刚体 warp/把 18盘改成自身路线/接受折中）并向游客口径公开。
3. **所有 clip 地形缝合失败** → 细部地形/植被/岩石丢失，靠 global 地形 + LOD1 粗代理；整体仍显粗，离“底模极致”有距离。
4. 仅 shibapan 系列丢弃浮空 debris；其余站未逐一排查；`碧霞祠` 某些近景有屋檐条纹（待核查资产）；目前只在少数截图/抽查验证。
5. `#/pilot` 的完整 26 站 sweep 通过但视觉抽检有限；Home/ tour 多站点视觉需逐站验收。
6. 这一版只是**统一世界的第一步**；尚未达到用户要求的“放大是山、景点与山全面融合、自然无缝”的最终质量。

**结论：M8 的工作（数据校准、LOD、世界内镜头、StopStage 移除）已落地且自动验证通过，但 18盘/地形接缝仍有硬问题；尚不能向用户宣称完成/验收通过。**
