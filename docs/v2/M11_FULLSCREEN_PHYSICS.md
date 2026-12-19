# M11 · #/hike 默认 = 全屏物理自由行走（M11-r3 集成）

2026-12-19 · task-58 · tour-ui（与 grand-world 的 HikePhysicsPage / src/game 协作）。

## 1. 结果

- **#/hike 默认进入全屏物理自由行走**（Rapier3D + 第三人称 avatar + 真实街道/台阶碰撞），沿用 M11 A1 的独占全屏壳与 HUD（无 SiteHeader/Footer，100dvh canvas，开始页，pointer lock/mouse-look，Esc 暂停设置，Tab 隐藏 HUD，F Fullscreen，触屏摇杆/拖拽/按钮）。
- **#/hike?route=1 保留旧「传统路线漫游」**（M9/M10 的 path-walk HikePage，全屏壳照旧）。物理壳 Intro / 暂停菜单都有「传统路线漫游」入口；路线壳 Intro / 暂停菜单有「物理自由行走」入口互跳。
- **区域选择器**（Intro 与暂停菜单都有）：`street` 古街（**默认**）→ `shibapan-corridor` 御道·十八盘 → `hongmen` 红门宫 → `daimiao` 岱庙 → `shibapan` 十八盘（旧区）。hash：`#/hike?area=<id>`。
- **深链**：`#/hike?area=<id>` 直开对应物理区；`#/hike?stop=<id>` 映射（daimiao→daimiao、hongmengong/yitianmen→hongmen、shibapan/shengxianfang/nantianmen→shibapan，其余→street 默认）；`#/hike?route=1&stop=bixiaci` 保留旧路线深链（dist 9654 起）。
- 旧 `#/hike?physics=1&area=…` 仍工作（App 分支已移除，参数被 wrapper 忽略，仍走默认物理壳）。
- 139/25 tour、7 条 hike 路线、139 相机均未改；validate:batch 472/0；tsc 0；build 0。

## 2. 文件 / 结构

| 文件 | 变更 |
|---|---|
| `src/pages/HikePage.tsx` | 原 M11 A1 全屏壳改名内部 `HikePathPage`；新增导出 wrapper `HikePage`：`?route=1` → HikePathPage，否则 → HikePhysicsShell。路线壳 root 加 `data-hike-mode="route"`，Intro/暂停加「物理自由行走」链接。 |
| `src/pages/HikePhysicsShell.tsx`（新） | 全屏物理壳：复用 M11 样式；区域选择器、开始页、pointer lock 状态、Esc 菜单、Tab、F、FOV/灵敏度、触屏摇杆（合成 keydown 事件给物理页）、触屏拖拽环视（window.__hikePhysics.setView）、C 第三人称 toast、R 重生提示、最近站/海拔/罗盘/速度 HUD。`data-hike-mode="physics"` + `data-hike-area` + 与路线壳相同的 data-hike-{started,menu,locked,hud,fullscreen,fov,sensitivity,heading}，另有 data-hike-third/view/speed。 |
| `src/pages/HikePhysicsPage.tsx` | 仅加**可选** API，不破坏独立路径：embedded（只渲染 .hp-host fill-stage，不渲染原 header/调试 HUD）、inputEnabled（activeRef 门控 keydown/mousemove/canvas click/animate 输入，停用清键）、fov（设 camera.fov）、sensitivity（鼠标灵敏度乘子）、onHudChange（HUD state 回调；Hud 新增 yaw/pitch，onLock 更新 locked）；asPhysicsArea 默认改 street；导出 PHYSICS_AREA_OPTIONS。coarse pointer 不再尝试 requestPointerLock。 |
| `src/App.tsx` | hike 路由统一 `<HikePage initialStopId={initialStopId}/>`（删除 ?physics=1 的 HikePhysicsPage 分支与 import）。 |
| `src/styles/hike.css` | 追加 r3：.hp-host--embedded fill、.hike-area-picker/.hike-areachip、移动端 chip/按钮小修。 |
| 文档 | 本文件；M11_HIKE_UI.md 顶部加 r3 指针。 |

## 3. 交互（默认物理模式）

- 开始：Intro 顶部区域 chips 选择区域（切换 hash 重新载入该区）；Enter 或点「按 Enter 开始自由行走」→ started；请求 pointer lock（canvas），成功后原生鼠标环视。
- 移动：WASD/方向键/Shift 跑/Space 跳（物理页原生）；R 重生；C 真实切换第三人称 avatar + 壳 toast；V 物理模式无俯瞰 → toast 提示去传统路线。
- Esc：释放 pointer lock → 暂停/设置；继续 → requestPointerLock。pointerlockchange 丢失也开菜单。
- Tab 隐藏 HUD；F Fullscreen；设置 FOV 55–85（初 72）、灵敏度 0.4–2.2（初 1）；区域选择 chips；继续自由行走；传统路线漫游；回到起点 R；切换第三人称 C；全屏；红门朝圣/全山路线/回全山。
- 触屏：左下摇杆（合成 KeyW/A/S/D 事件）；画面 touch 拖动 → window.__hikePhysics.setView(yaw,pitch)；右下 跳 / 第三人称 / 暂停。
- HUD：品牌+区域名、罗盘（yaw→方位角）、海拔条（154–1534）、区域名+区域提示+海拔+速度 km/h+落地/腾空+最近景点距离、按键提示、准星。无 progress rail（物理模式无线性里程）。

## 4. QA（2026-12-19 11:48–12:20，dev 4174，headless Chromium 1255，0 console/pageerror）

### 1440×900 流程
- #/hike 首屏：mode=physics, area=street, ready=1, started=0, hpReady=1, hpArea=street；SiteHeader/Footer none；m11r3-hike-intro-1440.png。
- Enter：started=1, locked=1, pointerLockElement=true, hp=(−199.48,−1616.00)。3.5 s settle 截图 m11r3-hike-street-hud-1440.png（古街 + HUD；最近 关帝庙 47 m）。
- W 1.2 s：hpZ −1616.00 → −1619.28（约 3.3 m 物理步行）；停下 speed 0。
- C：third=1, view=third, hpThird=1 + toast「第三人称 · 开」；m11r3-hike-street-third-1440.png（绿色官帽 avatar）。再 C 回 eye。
- Esc：menu=1, locked=0；m11r3-hike-pause-1440.png（FOV/灵敏度/区域选择 5 chips/全屏/回到起点/切回第一人称/传统路线漫游/继续自由行走）。
- 设置：FOV 72→80, sensitivity 1.00→1.40（page datasets; fov prop 已作用到 camera）。
- 区域切换（暂停点「御道·十八盘」）：hash → #/hike?area=shibapan-corridor；800ms 后 area=shibapan-corridor, hpArea=shibapan-corridor, started=1, menu=0, hp=(−2057.60,−6246.33), third 重置 0, heading 318；m11r3-hike-corridor-1440.png。FOV 80 保持。
- 其它区域 direct：?area=hongmen ready（spawn −259.45,−1720）；?area=daimiao ready（spawn 46.62,369.07）；?area=shibapan ready（spawn −2058,−6247）；Enter 后 started=1 locked=1；截图 m11r3-hike-{hongmen,daimiao,shibapan}-1440.png。0 errors。
- 深链：#/hike?stop=shibapan → mode physics, area shibapan, ready=1；#/hike?area=daimiao → area daimiao。

### 旧路线回归
- #/hike?route=1：mode=route, ready=1, Intro「十里御道，走上去。」；Enter → started=1 locked=1, view eye；m11r3-hike-route1-1440.png。
- route=1 暂停「物理自由行走」→ hash #/hike, mode=physics, area=street, hp 存在, body 仍 hike-immersive。
- #/hike?route=1&stop=bixiaci：mode=route, dist=9654（旧 M10 深链仍生效）。

### 390×844（hasTouch+isMobile）
- Intro：sw=390, sh=844, intro scroll=client=844；开始按钮 top 323/bottom 374 在视口；m11r3-hike-mobile-intro-390.png（chips 2 列）。
- 点开始：started=1, locked=0（coarse 不锁）, touch flex, canvas 390×844, sw=390, hp=(−199.48,−1616.00)；m11r3-hike-mobile-hud-390.png。
- 摇杆上推 0.9 s：hpZ −1616.00 → −1618.65；CDP touchStart/Move 拖动：heading 356→349（触屏环视生效）。
- 暂停 → menu=1；m11r3-hike-mobile-pause-390.png；选「红门宫」→ area=hongmen, hpArea=hongmen, started=1, menu=0；m11r3-hike-mobile-hongmen-390.png。0 errors。

### 回归
- tsc 0；build 0；validate:batch 472/0；tour full bixiaci count 5，0 errors（139/25 未改）；M10 hike-route.json 未改（传统路线 14/26）。
- 旧 #/hike?physics=1&area=street 等价于 #/hike?area=street（App 不再有独立 physics 分支）。

## 5. 已知 / 限制

- 物理模式**没有 V 俯瞰**（HikePhysicsPage 无 aerial 相机）→ V toast 提示去传统路线。
- 物理模式**无 head-bob 设置**（A1 path-walk 才有）；FOV/灵敏度在暂停设置生效（FOV 初 72）。
- 区域切换后第三人称重置为 eye、pointer lock 需重新点击画面锁定；started 保持。
- 区域切换会 remount 物理世界（key=area），有 loading 遮罩。
- 触屏环视依赖 window.__hikePhysics.setView 调试 hook（若 grand-world 改名需同步）。
- 最近景点按 tour stops 的 x/z 平面距离（非路径里程）。
- 初始 start overlay 只在首次 mount；区域选择器在 Intro 与暂停菜单。
- #/hike?stop=xxx 未知物理区深链回退 street。
- 未把旧 A1 的「站内路线」HUD 文案带入物理模式（按区域/最近站）。
- 物理碰撞/参数均来自 grand-world 的 Rapier 世界；本轮未改。


## 6. M11-r4：全御道 corridor（grand-world task-60 落地后 QA）

- PHYSICS_AREA_OPTIONS 现 6 项（顺序）：古街 street（默认）→ **全御道 corridor** → 御道·十八盘 shibapan-corridor → 红门宫 hongmen → 岱庙 daimiao → 十八盘（旧区） shibapan。Shell intro lede 动态读取 labels；intro / pause import/export 同一数组自动出现 6 个 chip。
- 深链 **#/hike?area=corridor&s=<m>**：full 10.4km streaming corridor（corridor chunks only collider）；s 在 mount 读一次，clamp 0..10412：
  - 默认无 s（s=0）→ spawn (26.56, −4.30), 海拔 154.02, heading 351（岱庙起点的全御道）；
  - s=8251.5 → (−2057.60, −6246.33), 1174.30, heading 318（十八盘起点）；
  - s=1652 → (−200.81, −1568.55), 228.98, heading 10（关帝庙/古街段）。
  - 3 个 deep link 均 ready=1、0 errors；截图 m11r4-hike-corridor-intro-1440.png / -hud-1440.png / -s8251-1440.png。
- 区域选择器切到「全御道」：hash → #/hike?area=corridor；started 保持 1、menu 0、hpArea corridor、hp=(26.56,−4.30)、hpReady 1；**s 随切换丢失 → 默认 s=0 起点**（与 grand-world 约定一致；要指定 s 用 deep link）。暂停面板 6 chip 截图 m11r4-hike-corridor-pause-1440.png。
- 390×844：corridor intro 6 chips 2 列、introScroll=client=844、开始按钮 top 323/bottom 374 可见；开始后 area corridor、hp 26.56,−4.30、sw=390；截图 m11r4-hike-mobile-corridor-{intro,hud}-390.png。
- 回归：route=1 仍 mode=route；0 console/pageerror。tour 139/25 未改。
- 相关：world/物理实现细节见 grand-world 的 docs/v2/M11_WORLD_WALK.md；本轮未改 HikePhysicsPage（grand-world 持有），仅 QA + shell lede 动态化 + docs/screens。

## 7. M11-r5：corridor 内 street/props 流式加载 QA（grand-world 再落地）

- 机制（grand-world）：corridor 区在 s1600–1910 流式加载 street glb + 457 OBB，s8240–8900 加载 props-shibapan；350ms 同步，离开卸载；corridor chunks 在 street 段隐藏。
- 技术验证（1440，Enter 后 6.5s，0 errors）：s1652 → colliders 460 / tris 14400 / streams {street:true, streetColliders:457}；s1700/1760/1800/1880 同 460 / 14400 / street true；s8251.5 → colliders 4 / tris 84182 / streams {street:false, props:true}。__hikePhysics.streams() 返回一致。
- **视觉阻断（交 world-builder；不是 grand-world 逻辑问题）**：corridor street 段多处镜头被 street 资产屋顶/墙体遮住/吞没：
  - **s1652**：整屏深灰（似在棚/屋内），仅右侧红色细条——完全看不到街；
  - **s1700**：正常古街（可用）；
  - **s1760**：顶部中央一大块黑色屋顶楔形（与 grand-world 报告一致）；
  - **s1800**：右侧大片白墙贴近，可勉强看街；
  - **s1880**：顶部/上方黑+绿屋顶板盖住约上半屏，仅下方露街。
  - s8251.5 正常（十八盘栏杆/台阶/props 正常，tris 84182）。
- 截图：docs/v2/screenshots/m11r5-hike-corridor-s{1652,1700,1760,1800,1880,8251}-1440.png + 对比条 m11r5-hike-corridor-street-occlusion-sheet.png。
- 影响：corridor 区默认 s0（岱庙）与 s8251.5（十八盘）正常；但 #/hike?area=corridor&s=1600–1910 街段会撞屋顶。street 区（古街默认）不受影响（该区沿用独立街道场景，之前 QA 正常）。

- **根因数据（grand-world 量测，转 world-builder）**：street-colliders lane.points vs corridor profile centerline 在 s1652.6–1897.5 的横向偏移 ≈ 0.00 m（1652.6: lane (-200.71,-1569.14) / prof (-200.6,-1569.5)；1760: (-212.3,-1673.4)/(-212.5,-1673.8)；1800/1880 ≤0.1 m），lane Y == profile Y（229→234→239）→ 行走者在 lane 上，不是 offset；遮挡来自 street-full.glb 几何本身（或 street on 时的视觉层），不是 corridor chunks（已隐藏）或地形。故修 world-builder 的 street 资产/屋顶即可。


### r5b 复核（grand-world commit 5297a55）：s1652 遮挡已修
- corridor 区隐藏 unified site layer（stage.stations.group.visible=false）后，重测 1440：**s1652 现为干净古街**（两侧店肆、灯笼、远山；无深灰/屋顶），截图 docs/v2/screenshots/m11r5b-hike-corridor-s1652-1440.png。
- 不回归：s0 colliders 3 / tris 14400 / street false；s8251.5 colliders 4 / tris 84182 / props true；s1652 仍 460 / 14400 / street true；0 console errors。
- s1760 / s1800 / s1880 仍为 street 几何遮挡 → 已建 task-64 给 street-builder/world-builder；tour-ui 无更多动作。


### r5c 复核（grand-world commit e39545e）：street 段遮挡全部清除
- 在 streetStreamOn 时隐藏旧 UnifiedTrail mesh（离开 street 恢复）。重测（1440，Enter 5s）：
  - **s1760**：干净古街（黑屋顶楔形消失）；
  - **s1800**：街景干净（一侧白墙+店肆，无遮挡）、
  - **s1880**：街尾稀疏段干净（右侧白墙 + 山景，屋顶板消失）；
  - **s1950**：street off → trail 恢复可见（colliders 3 / tris 14400 / street false）；
  - s1652 仍干净；s8251.5 / s0 未受影响（colliders 4/3）。
- 0 console/pageerror。截图 docs/v2/screenshots/m11r5c-hike-corridor-{1760,1800,1880,1950}-1440.png + m11r5c-hike-corridor-sheet.png。
- 结论：r5 系列发现的 corridor street 段（s1600–1910）遮挡已全部解决（r5b site-layer + r5c UnifiedTrail）。
