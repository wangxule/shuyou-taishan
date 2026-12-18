# M5 验收记录 — 26 站电影镜头 + 十八盘第一人称快速登阶

**状态（2026-12-18）：M5 实现完成，机器验证通过，等待用户验收。**

> M6 后 `#/tour` 默认改为「云上朝圣」：俯瞰泰山 + 岱庙/红门宫/南天门/碧霞祠 4 处可穿越建筑；全山 26 站 149 镜保留为可选模式。以 [M6_GATE.md](M6_GATE.md) 为准。

按用户最新反馈：游览过程要气派、宏伟；每个景点要有俯瞰 → 推进 → 穿门/入殿等镜头；增加第一人称逐级登阶或沿阶梯快速登山的效果。

## 1. 26 站，每站一整组电影镜头

- 新增 `src/v2/tour/cinema.ts`：**26 站 · 149 个 layout 相机全部用上（149/149）**。每站的镜头清单从俯瞰/高机位开始，随后推近、穿门、入殿、登阶、细看、回望。
- 停靠段不再只轮换 hero + 一个 detail：**dwell 的时钟推进镜头索引**，每到一个边界向 `PilotViewer` 发一个 `cameraRequest`，由它执行约 0.9s 的连续镜头 tween（不是硬切）。Seek 会先定位到该时刻对应的镜头。
- HUD 左上显示 **镜头角色 + 镜头 nn/NN + 短名**，例如「俯瞰 02/17 · 岱庙」「入殿 11/17 · 天贶殿神像」；底部由原来的两个机位 chip 改成 **可点击镜头轨**（01 俯瞰 …），可手动点镜头，点后出现「自动」恢复自动序列。
- 触控/桌面控制（播放暂停、倍速、拖动进度、上下站、键盘）全部保留；总时间线 **864 s / 57 beats** 未改。
- 26 站一览拼版：[m5-cine-contact-26.jpg](screenshots/m5-cine-contact-26.jpg)（每站一个真实停靠镜头；页内标注 26站/149个镜头）。单站示例：[岱庙入殿](screenshots/m5-tour-1440-cine-daimiao.png)、[十八盘登阶](screenshots/m5-tour-1440-climb-shibapan.png)。
- 逐站镜头表、角色、计时、回退逻辑与验证结果：[M5_CINEMA.md](M5_CINEMA.md)。

## 2. 十八盘：第一人称快速登阶（14 镜头）

- `shibapan` dwell 内顺序：`overview`（俯瞰）→ `kaishan`（开山）→ `slow18`（慢十八）→ `longmen`（龙门坊）→ `mid18`（不紧不慢又十八）→ `tianmen_yunti`（天门云梯题刻）→ `shengxianfang` → `shengxianfang_close` → `ruden_tianji`（如登天题刻）→ `tight18`（紧十八）→ `nantianmen`（南天门）→ `nantianmen_close` → `lookback`（回望）→ `downlook`（回看紧十八）。
- 其中 9 个「登阶」镜头沿十八盘从开山一路升到南天门，约 12 秒走完全程（**快速登山**）；相机以第一人称视角沿台阶/盘道逐段抬头、上升、转向，并带 CSS **step-bob 步态**（0.4s 交替，6px 微颠、0.18° 轻摇、1.012 呼吸缩放）与「第一人称 · 登十八盘」徽标；`prefers-reduced-motion` 关闭。
- Tour 首页与中部新增 **「第一人称·登十八盘」** CTA（共 2 处）→ `#/tour?stop=shibapan`，1.2 秒内落到登阶镜头；Hero 下有「一步一阶，登十八盘」说明段。
- 镜头轨可点「南天门」「紧十八」「回望」等任意段；自动/手动切换、暂停、拖时间都可用。

## 3. 回归修复（重要）

- 加入 26 站镜头后，发现 WalkWorld 在走到升仙坊前会加载 `shengxianfang.glb` 的局部山体补丁，从航拍跟随视角看起来像一块悬空黑色碎片；检查发现多站 GLB 都带独立地形壳，无法安全地在行走段只露建筑。
- 修复：**WalkWorld 行走段关闭站点 detail LOD**（`detailRadius: 0`、不传 preferredId），只保留卫星地形/天空/金色路线/26 个信标；`StopStage` 停靠段的完整精模、首页选中站的精模不受影响。覆盖 `t=551/560/314/340/420/690` 验证无碎片。说明写入 `M4_WORLD.md §8`。
- 这扩展了 M4 的说法：首页仍从占位放大进入精模；游览的占位→精模转换发生在停靠段；行走段不再有 620m detail。

## 4. 验证

- `npm run typecheck` → 0；`npm run build` → 成功（最终 JS 1,360.84 kB / CSS 210.65 kB，dist 约 385 MB）。
- `validate:batch` → 26/26，472 / 0；`validate:v2` → 71 / 0；`validate-geo` → PASS 68；`validate:tour` → 1,033；`validate` → 652 / 0。
- **26 站 × 149 镜头逐镜头在浏览器验证**：在每个镜头中点把时钟置到对应时刻，比较 `.tour-shotnow` 的 camera/role 与 cinema 映射和 layout 相机列表 — **26/26 站、149/149 镜头，0 mismatch，0 console/pageerror/HTTP≥400**（`.tmp/m5-cine-26/summary.json`）。
- 生产 preview 复核：首页 2 处「第一人称·登十八盘」CTA；进入 `#/tour?stop=shibapan` 后正确出现 14 镜头序列（首 2 秒内已见 kaishan→slow18→longmen→mid18…）；无 console error、无 requestfailed；首页 26 个标记正常。
- 1440×900 / 390×844：无横向溢出；390 镜头轨换行可用。
- 回归：`#/` 26 markers、点击中天门仍可载入精模；`#/tour` 行走视图无碎片、无 console error。
- 截图：`m5-tour-1440-{hero-cta,cinecall,cine-daimiao,climb-shibapan}.png`、`m5-tour-390-climb.png`、`m5-cine-contact-26.jpg`；另刷新了 `m4-tour-1440-walk*.png` 与 `world-shots/walk-*.png`。

## 5. 仍需诚实说明

- **不是自由漫游/物理逐级台阶**：十八盘「第一人称」是沿该站 layout 相机序列的快速电影登阶（相机真实从开山、慢十八、龙门坊、中十八、升仙坊、紧十八到南天门），不是第一人称自由控制、不进行逐级碰撞或脚步物理；步态为镜头动效。
- 全站 149 个镜头来自 layout 相机（静态机位之间的 0.9s tween），每站镜头序列的角色（穿门/入殿）按相机名称与实际画面归类；并非每站都有室内几何（如多数仅有室外细节）。最完整的穿门入殿为岱庙、红门宫、碧霞祠等；每站至少拥有俯瞰→推近→细节/回望的多镜头。
- 关闭 WalkWorld detail 后的权衡：行走段不再显示任何站点 GLB；到站停靠时才展开该站精模/室内。
- 其余边界沿 M4（航拍行走视角、15.4m/px 卫星、城区体量示意、无实时阴影、程序化艺术复原等）。

**请验收**：打开 <http://127.0.0.1:4174/#/tour>，点「开始游览」或「第一人称·登十八盘」；可以拖动时间到任意站，看左上角镜头角色与底部镜头轨；例如岱庙 17 镜头（入殿部分）、十八盘 14 镜头（登阶）。如通过，这一轮镜头升级即可收尾并发布。
