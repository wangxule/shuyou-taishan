# M6 验收记录 — 打磨泰山基模 · 云上朝圣（俯瞰 + 四座可穿行古建）

> **M7 修订（2026-12-19 00:35）：** 按用户反馈，浏览器复查后已移除第一人称登十八盘效果（14 镜快速登阶、步态动画、CTA/徽标/参数）。十八盘在全山模式现为 4 镜俯瞰/细看/回望/仰望；全山镜头数 149 → 139。本文以下关于第一人称登阶的描述为历史记录，以 [M7_CLEANUP.md](M7_CLEANUP.md) 为准。


**状态（2026-12-19 00:15）：M6 实现完成，机器验证通过，等待用户验收。**

按用户反馈：继续打磨泰山基模；游览以俯瞰泰山和几处可穿越建筑为主；用户可自助点击任意景点放大看，或看完全部 25/26 站，但要过程连贯、模型转场自然、景点与泰山大模型全面融合。

## 1. 泰山基模打磨（M6_WORLD）

- **卫星影像**：新增 Esri z14 12×12 瓦片拼成的 **3072² / 7.72 m/px** 高清图 `media/terrain/satellite-hd.jpg`（3.48MB），与旧 12×12 z13 同 bbox；`stage.ts` 在 maxTextureSize≥4096 时自动用 HD，否则回退 1536²。`data-grand-satellite=hd` 已实测。
- **山体质感**：为 512² DEM 顶点加 `aSlope`/`aCurv` 属性与 shader：山脊 +30%、沟谷 −17%、陡坡岩面暖色提亮；无三角网/高程/锚点变更。
- **云海**：新增 `clouds.ts`，海拔 1120m / 1330m 两层程序化云席（16×12 km / 9×6.8 km），晨岚/夕照更明显，随雾衰减、缓慢呼吸；day 淡。
- **泰安城区**：城市体量上限 2,900→3,200，暖灯 2,600→3,600，仍由卫星城市 mask 采样。
- 验证：typecheck 0、build 0；validate 652/0、validate:v2 71/0、geo 68 PASS、batch 472/0、tour 1033/0。
- 前后截图：`docs/v2/world-shots/m6-before-*` / `m6-after-{full-dawn,summit-dawn,summit-day,summit-dusk,daimiao-dusk}.png`；细节/回退/性能见 [M6_WORLD.md](M6_WORLD.md)。

## 2. 默认游览改为「云上朝圣」（6:35）

- 新默认 `#/tour` 是 **cloud-first** 主线：先高空俯瞰泰山与泰安城、御道与十八盘，只停 **四处可穿越建筑 + 日观峰**；**最多 25 个镜头**（不是 149）。
- 时间：**395 s = 6:35**（intro 14 + dwell 83 + walk 252 + cableway 36 + outro 10）；28 段沿中心线的航拍行走保留并压缩到 0.45×；总路线/十八盘段/海拔/里程连续。
- 5 站 dwell：岱庙 **24s / 9 镜**（iso → 正阳门 → 遥参亭 → 岱庙坊 → 配天门 → 天贶殿 → 檐下近景 → 神像 → 殿内）；红门宫 15s / 4 镜（俯瞰 → 人视 → 细节 → 元君殿内）；南天门 17s / 5 镜；碧霞祠 17s / 4 镜（俯瞰 → 山门 → 香亭院落 → 正殿内元君神像）；日观峰 10s / 3 镜。
- 与 M5 的 0.9s 全 149 镜相比，精华镜头更少、更慢（岱庙约 2.7s/镜），先俯瞰再穿门入殿；保留 M5 的自然 crossfade / 推近。
- **全山 26 站 14:24 / 149 镜**保留为可选模式：头部两个模式 tab「精华 · 云上朝圣 / 全山 · 26 站」，切换时保持当前站/距离并走 `tour-warp` 云幕过渡；旧 `#/tour?t=818` 等深链仍按全山时间。
- **第一人称·登十八盘** 仍在：从默认精华 CTA 会切到全山并落在十八盘 14 镜登阶；非默认焦点。

## 3. 自助点景 + 连贯转场

- 播放器后新增 **`自 助 点 景` 区**「26 处景点 · 点一处，放大看」：26 个按钮，4 处可穿越建筑带「可穿越」小标；点任意一个 → 云幕 `飞向 · X` → 滚到播放器、按模式正确落站。
- 规则：精华模式点 4 处建筑 → 仍在精华镜头；点其余 21 站 → 自动切到「全山 26 站」并从该站停靠。全山模式保持全山。`#/tour` 无参可回到精华 00:00。
- URL 同步修复：选择后总是带 `mode`（例如 `#/tour?stop=shibapan&mode=full`、`#/tour?stop=daimiao&mode=essence`、`#/tour?stop=daimiao&mode=full`）；reload 保留。无参 `#/tour` 会重置为精华（TourPlayer 自己监听 hashchange，避免 replaceState 后同值 hash 无反应）。
- 首页地图仍可点 26 个标记：选中站 → 镜头推近到锚点 → 场景原位加载该站精模 + 胜迹卡；详情已链接到 `#/pilot/<id>`。
- 行走段不加载站点 GLB（M5 修复的防碎片策略保持）；建筑在停靠段/首页点景时出现。所有站使用同一套 anchors / 同一 HD 山世界。

## 4. 验证（最终树）

- `npm run typecheck` → 0；`npm run build` → 成功（JS 1,377.07 kB / CSS 214.84 kB）。
- `validate:batch` → 26/26，472 / 0；`validate:v2` → 71 / 0；`validate-geo` → PASS 68；`validate:tour` → 1,033；`validate` → 652 / 0。
- **精华模式** 0..394s 逐秒扫描：phase 时长 14/83/252/36/10；dwell 恰好 5 站；5 站 25 镜逐镜对照 0 mismatch。**全山模式** 26/26 站、149/149 镜 0 mismatch。console / pageerror / HTTP≥400 = 0。
- URL：fresh `?stop=daimiao/hongmengong/nantianmen/bixiaci/riguanfeng` → essence；`?stop=shibapan` → full 08:58（14 镜）；`?t=818` → full cableway；`?mode=essence&t=300` → essence 碧霞祠；`?stop=daimiao&mode=full` → full 17 镜。
- Lead 复核：fresh `#/tour` → `mode=essence`、h1 云上朝圣 / 6:35；picker 十八盘 → `?stop=shibapan&mode=full`、clock 08:58；同文档 `#/tour` → `mode=essence&t=0`、00:00；首页 `data-grand-satellite=hd`、26 markers；console 0。
- 390×844：`scrollWidth=innerWidth`；mobile 截图 `m6-tour-390-essence.png`。
- 截图 9 张 `docs/v2/screenshots/m6-tour-*` + `docs/v2/world-shots/m6-*` before/after。详细 URL 表/验证见 [M6_TOUR.md](M6_TOUR.md)、[M6_WORLD.md](M6_WORLD.md)。

## 5. 边界

- 泰山 DEM 仍是 512²（validate-geo 固定要求 512，bbox 与高程不变）；此次“打磨”主要是 3072² 卫星 + 地形 shader + 两层程序化云海 + 更密城市体量与灯。不是新的 DEM；近看仍受 15.4→7.7 m/px 影像与 46 m 地形栅格限制。
- 云海是程序化云席，非实时气象；HD 影像显存约 4×（移动端/低 GPU 可自动回退 SD）；无实时阴影。
- 默认『云上朝圣』只有 4 个可穿行建筑 + 日观峰；其余 21 站不逐站停留，但可点 26 站 picker 或切全山 26 站完整观看。四个建筑之外的 21 站仍提供其 M5 的 149 镜完整序列。
- 「全山 26 站」的 0.9s/镜节奏仍是快速巡礼；如需要更舒缓，可在 full 模式手动点镜头或切回精华。
- 不是自由第一人称/物理步行；行走是航拍跟随，建筑停靠为相机序列 + 步态动效。景点 GLB 与山体的地形补丁不完全一致，因此行走段仍只显示光信标，精模在停靠点或首页选站时出现。

**请验收：** <http://127.0.0.1:4174/#/tour>（默认云上朝圣 6:35）与 <http://127.0.0.1:4174/#/>。点「26 处景点 · 点一处，放大看」看自助点景；点任意建筑看 4 处精华穿行；切换「全山 · 26 站」看完整巡礼。
