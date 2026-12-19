# M11 · #/hike 独占全屏沉浸壳（Phase A1）

2026-12-19 · task-50 / tour-ui · 基于 M9/M10 的 `HikeWorld` 路径行走；**不做物理**（grand-world 的 `src/game` 新页面另行处理）。

## 1. 目标

把 `#/hike` 从「站内文章页 + 侧栏」改成独占全屏、第一人称沉浸式 shell：画布占满 100vw/100dvh，无 SiteHeader/SiteFooter/hero/侧栏，页面不滚动；精简电影感 HUD；Enter 开始；点击画面请求 pointer lock 鼠标环视（与 HikeWorld 原 `yawRef/pitchRef` 集成）；Esc 释放指针锁定并打开暂停/设置；F 全屏 API；设置 FOV / 鼠标灵敏度 / 行走头部轻晃；Tab 隐藏 HUD；移动端虚拟摇杆 + 拖动环视 + 按钮；C 为第三人称预留占位。保留 26 站 / 14 条站内路线 / 原 path-follow 速度与滑杆等能力；不动 tour 139/25。

## 2. 文件

- `src/pages/HikePage.tsx` — 重写为全屏壳：全屏布局、HUD（地点/下一站/海拔/罗盘/海拔条/进度轨/按键）、开始页、暂停设置面板、pointer lock、鼠标环视、F 全屏、Tab HUD、触屏摇杆、toast/提示、数据属性。
- `src/v2/hike/HikeWorld.tsx` — 仅小改：新增 `fov`（基础 68，aerial 仍混合到 50）、`headBob` 两 prop；`liveRef` 带上二者；行走时以距离相位加 0.032 m（跑 0.055 m）轻晃；`hikeFov`/`hikeBob` dataset。**路径运动/速度/路线/地形逻辑未动**。
- `src/styles/hike.css` — 追加 M11 全屏块（`html/body.hike-immersive` 隐藏站点 chrome + 锁滚动；`.hike-page.hike-game` fixed 100dvh；新 HUD/开始/暂停/移动端样式）。旧 M9 样式保留但不再被新 JSX 使用（旧 `.hike-hud__*` 类仍复用）。
- 未改 `App.tsx`：通过 body/html class + CSS 隐藏 SiteHeader/Footer；卸载时移除 class（已验证回到 `#/` header 恢复）。
- 文档/截图：本文件 + `docs/v2/screenshots/m11-hike-*.png`。

## 3. 交互

| 输入 | 行为 |
|---|---|
| Enter / 点击「按 Enter 开始徒步」 | `started=true`（开始页消失、HUD 出现）；尝试 `stage.requestPointerLock()`；Enter 也用于从菜单 resume。 |
| 点击画面 | 已开始且未锁定时请求 pointer lock；鼠标环视：`mousemove.movementX/Y` → `yawRef -= dx*0.0024*sens`，`pitchRef = clamp(pitch - dy*0.0024*sens, -0.85, 0.95)`。 |
| Pointer lock 丢失（Esc / 浏览器） | `pointerlockchange` → 清空按键、开暂停菜单；Esc keydown 也主动 openMenu()（exitPointerLock）→ 无头/合成键盘也稳定。 |
| Esc（菜单内） | resumeHike()：关菜单、清键、尝试重新锁鼠标。 |
| Tab | 切换 `is-hud-hidden`（HUD/altimeter/hints/rail/touch/reticle opacity 0；显示「界面已隐藏 · 按 Tab 显示」）；`data-hike-hud=0/1`。 |
| F | Fullscreen API `document.documentElement.requestFullscreen()` / `exitFullscreen()`，监听 `fullscreenchange` → `data-hike-fullscreen`。 |
| V / R | V 俯瞰↔第一人称；R 视线回正（沿用 HikeWorld）。 |
| C | 第三人称占位：toast「第三人称视角 · 预留中（C）」，不做 view 切换。 |
| W/↑ S/↓ Shift A/D | 原有 keysRef 路径行走/跑/转向（未改）；菜单打开或未 started 时忽略移动键。 |
| 触屏 | 左下虚拟摇杆（pointer capture；dy<-22%→KeyW, dy>22%→KeyS, dx∓→KeyA/KeyD）；拖动画面 = 原 drag look（`sensitivity` 生效）；右下 跑 / 俯瞰 / 暂停 三个按钮。`@media (max-width:860px),(pointer:coarse)` 显示，desktop 隐藏。 |
| 暂停面板 | 继续/继续徒步、FOV 55–85、灵敏度 0.4–2.2、头部轻晃开关、全屏、视线回正、俯瞰、26 站直选下拉、里程滑杆、红门朝圣/全山路线/回全山链接。 |
| 罗盘 | `centerline` 路径切线 bearing − yaw → 方位角 + 八方位汉字 + 旋转箭头；`data-hike-heading`。aerial 下仍显示（近似）。 |
| 海拔条 | 右侧垂直条：tour 26 站 elevation min/max 映射，fill + 当前点 + 当前/最高/最低读数；`aria-label`。 |

数据属性（QA）：`.hike-page` 有 `data-hike-{view,distance,ready,started,hud,menu,locked,fullscreen,fov,sensitivity,bob,heading}`；`.hike-canvas` 保留 M9/M10 的 `hikeReady/hikeDistance/hikeView/hikeYaw/hikePitch/hikeZoom/hikeLod0/grand*` 并新增 `hikeFov/hikeBob`。旧三属性 `data-hike-view/distance/ready` 保留。

## 4. QA（2026-12-19 11:12–11:25，dev 4174，headless Chromium 1255）

### 1440×900（1440/900；0 console/pageerror）
- 载入 `#/hike`：ready=1, started=0, hud=1；`.site-header`/`.site-footer` computed display **none**；`.hike-canvas` rect = 0,0 1440×900；`documentElement.scrollHeight=900`；body overflow hidden；开始页在（`m11-hike-intro-1440.png`）。
- Enter：started=1, locked=1, `document.pointerLockElement` 有值；HUD 渲染；鼠标移动 → `hikeYaw` 0.000 → −0.240（pitch 0）。
- Tab：hud 1→0 → 再 Tab 1；截图 `m11-hike-hudhidden-1440.png`（只剩「界面已隐藏 … Tab 显示」）。
- Esc：menu=1, locked=0；暂停面板 `m11-hike-pause-1440.png`；pointerLockElement=null。
- 设置：FOV 68→80（`data-hike-fov=80`，`hikeFov=80.0`）；灵敏度 1.00→1.50；头部轻晃 uncheck → `data-hike-bob=0`。
- F：`data-hike-fullscreen=1`；再 F → 0。resume（点击继续）→ menu=0, locked=1。
- W 1s：distance 0→24（原 24 m/s 不变）；C → toast「第三人称视角 · 预留中（C）」；V → view=aerial，hikeFov 50.1（aerial 混合）；V 回 eye。
- 8.2 s settled 截图：`m11-hike-hud-1440.png`（岱庙 遥参亭，无 LOD 残影）。
- 深链 fresh `#/hike?stop=bixiaci`：start 前 dist=9654；Enter 后 h2=碧霞祠，站内路线标签「碧霞祠中轴…」，`hikeDistance=9653.6`；`m11-hike-bixiaci-hud-1440.png`。
- 回 `#/`：`.hike-page` 消失、body/hike-immersive class 移除、header display=flex、body overflow 恢复 auto、scrollH 7548。

### 390×844（hasTouch+isMobile）
- intro：viewport 390×844, scrollWidth 390, canvas 390×844, started=0；`m11-hike-mobile-intro-390.png`（标题 nowrap 已修不折行）。
- 点击开始（`hasTouch` → pointer coarse，不请求 lock，locked=0）；touch 控件 display flex；摇杆 104×104 @ x14,y668；`m11-hike-mobile-hud-390.png` — now 块底 190px、隐藏了 route 行，不压摇杆、无横向溢出（scrollWidth 390）。
- 摇杆上推 0.9 s（鼠标 pointer 拖动模拟）：distance 0→22（KeyW 生效）。
- 点右下「暂停」→ menu=1；`m11-hike-mobile-pause-390.png`；点「继续徒步」→ menu=0。
- 全程 0 console/pageerror。

### 其它
- `#/tour?mode=full&stop=bixiaci` → shotCount=5, mode=full；`#/tour` default → essence mode 可载入；errs 0（M11 未动 tour，139/25 不变）。
- `npx tsc --noEmit` → 0（期间 grand-world 的 `src/game/rapierPhysics.ts` 一度 TS 错，其修后已通过）；`npm run build` → ✓ 1.37s。
- 旧 M10 hike 路由未变：`#/hike?stop=bixiaci` 仍显示站内路线标签并沿站内线；daimiao still route 标签。

## 5. 已知 / 未做

- **无物理**（不属 A1）：无碰撞、无重力，仍沿 trail/route 中心线与 eye clearance 行走（grand-world 的 src/game 独立）。
- **C 第三人称仅占位**（toast）；没有第三人称相机/角色。
- 设置不持久化（刷新回 FOV 68 / 灵敏度 1 / 轻晃开）；仅会话内 state。
- 触屏摇杆是二元（四向 key 映射），非模拟量；摇杆在 390 下单指拖动；不做双指手势。
- 菜单打开时 HikeWorld 仍渲染（无移动，keys 清空）；没有额外 pause 时钟。
- 初始站深链只在 fresh load 生效（hash 从同一 #/hike 改 stop 不重载；与旧行为一致）。
- 罗盘/海拔条在 aerial 下保持显示（近似）；移动端隐藏海拔条。
- pointer lock 依赖浏览器许可（headless Chromium 键盘 Enter 后成功；若被拒只回退 drag look，不报错）。
- 未改 App.tsx；hike 独占是通过 body class + `position:fixed` 的 CSS，离开 hike 自动恢复（已验证）。
- 时间盒 ~25min：已覆盖核心 A1 验收；未做额外的音效、键盘按键图标美术、手柄。


> **M11-r3 更新（2026-12-19）**：#/hike 默认已改为全屏物理自由行走（HikePhysicsShell 包 HikePhysicsPage）；本文件描述的 M11 A1 path-walk 壳保留在 #/hike?route=1。见 [M11_FULLSCREEN_PHYSICS.md](M11_FULLSCREEN_PHYSICS.md)。
