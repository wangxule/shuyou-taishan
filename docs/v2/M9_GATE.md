# M9 验收记录 — 十八盘路徑 warp + 重建地形 + 键盘徒步

用户批准 option 1（路徑级非刚体水平压缩）+ option 2（重建十八盘地形 patch），并新增键盘徒步。

## 十八盘 warp

- `walkPath` 799.1m → 中心线十八盘段 638.6m，按三段 piecewise 映射（4 个控制锚点对齐）；所有 LOD0/LOD1 顶点做 nearest-route → (s,lateral,relY) → centerline(s′) 同一 warp，法线旋转，垂直高度相对中心线海拔。
- 14 台 layout 相机同步 warp + terrain clearance（build 时 floor 0.8m）；anchors/focus/labelAnchor/camerasWorld 更新；alias shengxianfang/nantianmen 与 zoneAnchors 对齐。
- terrain：920 hints — 320 centerline chain (2m, r20) + 576 flank (±8/16/24m, r10→r20) + gate 1416；LOD0 露出 **78.5%**（warp 前 57%），gate+terrace 100%，terrain vs centerline maxΔ 8.75m，trail 0.2803m，QA 21/21 / validator 28,281。
- **tour r20**：tight18 / shengxianfang 干净；但 nantianmen 两个 alias close shot 在 hairpin 处 warp 拉伸，tour-ui 已把 nantianmen shuffle 的这两镜改用 owner 相机：overview → slow18 → shengxianfang → tight18 → lookback（全山 139 / 精华 25 不变）。
- **hike r3 变体**：`terrain-anchors-hike.json` (chain r3 / flank r10 / gate r18) + `trail-hike.glb/json`（conform maxΔ 3.70m）；HikeWorld 用 hike hints/trail；与 tour r20 最大差 5.01m。这样 tour 干净且 hike 8431 不再有 beige mound、8890 在门洞内。
- 回退：`restore-25hint.mjs` 仍保留；M9 warp 结果尚在 working tree（commit 前）。

## 键盘徒步 #/hike

- 新页面/导航 03 键盘徒步；同一 UnifiedWorld（terrain + 23 LOD1 + trail + 近处 LOD0 + 26 stops）。
- 键：W/↑ 上行，S/↓ 下行，Shift ×3 跑，A/← D/→ 转向，鼠标/触摸拖动视角，V 切换第一人称/俯瞰，R reset；触摸按钮。
- 沿 trail 平滑中心线，眼高地形上 1.72m；无碰撞，可穿过门洞/建筑；HUD 显示站/章/路段/剩余/海拔/里程 + 26 tick 进度条 + 26 站列表/滑杆/深链 `#/hike?stop=`。
- 已验证 1440 / 390、console 0、typecheck / build 0、hike ready 等。

## 验证 / 提交

- `npm run typecheck` 0；`npm run build` 成功；`validate:world` 28281/0、`validate:placement` 255/0、`validate:tour` 1033、`validate:batch` 472/0、`validate:v2` 71/0、`validate` 652/0。
- 关键截图：docs/v2/world-shots/m9-warp-tight18.png / m9-warp-shengxianfang.png（tour）；docs/v2/screenshots/m9-hike-1440-*.png（hike）。
- 文档：M9_SHIBAPAN.md / M9_HIKE.md / M8_RUNTIME §6.4 / M8_TOUR。

## 已知局限

- tour 走廊 r20 与 hike 走廊 r3 的十八盘地形差最多 5.01m（同一世界、同一坐标，但 blend 半径按模式分配）；
- 山体仍是切坡走廊，not 高精度局部 DEM；nantianmen 近景 warp 拉伸已避免使用；
- hike 为 path-follow + 转视角，无自由横移；无碰撞（穿门是预期）；LOD0 到站后 1–3 秒才到位；demo 速度 24/72m/s。
