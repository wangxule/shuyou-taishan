# M5 · 停靠电影镜头：俯瞰 → 推近 → 穿门 / 入殿 + 十八盘第一人称登阶

> **M7 修订（2026-12-19 00:35）：** 按用户反馈，浏览器复查后已移除第一人称登十八盘效果（14 镜快速登阶、步态动画、CTA/徽标/参数）。十八盘在全山模式现为 4 镜俯瞰/细看/回望/仰望；全山镜头数 149 → 139。本文以下关于第一人称登阶的描述为历史记录，以 [M7_CLEANUP.md](M7_CLEANUP.md) 为准。


状态：完成；26 站 149 镜全量浏览器验证通过。

> **M8 后注**：dwell 已改用 UnifiedWorld `camerasWorld` 世界机位（StopStage 删除）；全山 139 镜 / 精华 25 镜保留，机位解析见 [M8_TOUR.md](M8_TOUR.md)。

> **M6 后注**：自 M6 起 `#/tour` 默认是「精华 · 云上朝圣」（6:35，5 处停靠），全山 26 站 149 镜改为可选模式（`#/tour?mode=full`，14:24 原样保留）。本文的 26 站参数/验证仍适用于全山模式；默认模式见 `M6_TOUR.md`。

## 1. 每站镜头序列（`src/v2/tour/cinema.ts`）

- `CINEMA_SHOTS: Record<stopId, {camera, role}[]>`：26 站，**每站把 layout 的全部机位各用一次**（合计 149 个，与 `public/v2/layout/*.json` 的 cameras 一一核对，0 缺失 / 0 未用）。
- 角色标签：`俯瞰 / 推近 / 穿门 / 入殿 / 登阶 / 细看 / 回望 / 远眺`，按语义排序：先高空全景，再山门/正殿/细部，能入殿的站以 `interior/hall` 收束。
- 运行时用 `shotsForStop(stopId, stop.cameras, layoutCameraIds)`：优先映射并按 layout 实有相机过滤；无映射/不足时回退到 `stop.cameras`（旧 stop 默认机位），不会白屏。
- 顺序示例：岱庙 `iso→zhengyangmen→yaocan→daimiaofang→peitianmen→tiankuang→tiankuang_3q→tiankuang_close→tiankuang_deity→tiankuang_deity_3q→interior→corridor→hanbaiyuan→bronze_pavilion→houzai→east_overview→hero`（17 镜）；碧霞祠 `aerial→hero→shanmen→courtyard→hall`；玉皇顶 `panorama→approach→gate→courtyard→hero`。
- 完整表（缩写：俯=俯瞰，推=推近，门=穿门，殿=入殿，阶=登阶，看=细看，望=回望，眺=远眺）：
  - daimiao(17): iso俯 → zhengyangmen推 → yaocan门 → daimiaofang推 → peitianmen门 → tiankuang推 → tiankuang_3q推 → tiankuang_close看 → tiankuang_deity殿 → tiankuang_deity_3q殿 → interior殿 → corridor看 → hanbaiyuan看 → bronze_pavilion看 → houzai推 → east_overview俯 → hero推
  - daizongfang(4): aerial俯 → hero推 → detail看 → north望
  - guandimiao(5): aerial俯 → hero推 → gate门 → courtyard推 → detail看
  - yitianmen(4): aerial俯 → hero推 → detail看 → tianjie门
  - hongmengong(6): overview俯 → aerial俯 → archways推 → hero推 → detail看 → interior殿
  - wanxianlou(4): aerial俯 → hero推 → detail门 → north望
  - doumugong(5): overview俯 → hero推 → detail看 → mainhall殿 → northcourt望
  - jingshiyu(5): valley俯 → approach推 → hero推 → sutra看 → pavilion看
  - hutian(5): aerial俯 → hero推 → detail看 → oblique推 → yuanjun殿
  - huimaling(5): lookback俯 → hero推 → arch_front门 → plaque看 → poem看
  - zhongtianmen(5): hero推 → arch_front门 → plaque看 → cableway眺 → cien俯
  - kuaihuosanli(5): overview俯 → hero推 → zhanyunjian看 → yuyequan看 → cliff看
  - yunbuqiao(5): overview俯 → hero推 → bridge_detail看 → zhuoquan看 → waterfall眺
  - wudafusong(5): overview俯 → hero推 → gate_detail门 → pines看 → hall殿
  - wangrensong(5): overview俯 → hero推 → arm_detail看 → wide眺 → path望
  - chaoyangdong(5): overview俯 → stele看 → hero推 → cave_front门 → interior殿
  - duisongshan(5): overlook俯 → hero推 → hero_valley眺 → pines看 → inscriptions看
  - shibapan(14): overview俯 → kaishan阶 → slow18阶 → longmen阶 → mid18阶 → tianmen_yunti看 → shengxianfang阶 → shengxianfang_close阶 → ruden_tianji看 → tight18阶 → nantianmen阶 → nantianmen_close阶 → lookback望 → downlook望
  - shengxianfang(5): lookback俯 → hero推 → detail_plaque看 → detail_roof看 → tianmen_yunti望
  - nantianmen(5): overview俯 → three_quarter俯 → hero推 → detail_plaque看 → detail_mokongge看
  - tianjie(5): aerial俯 → hero推 → fang看 → street门 → sea眺
  - bixiaci(5): aerial俯 → hero推 → shanmen门 → courtyard推 → hall殿
  - tangmoya(5): context俯 → hero推 → side眺 → detail看 → title看
  - wuyueduzun(5): aerial俯 → hero推 → detail看 → group推 → clouds眺
  - yuhuangding(5): panorama俯 → approach推 → gate门 → courtyard殿 → hero推
  - riguanfeng(5): overview俯 → hero推 → corridor看 → detail看 → sunrise眺

## 2. 时序与交互（`TourPlayer.tsx`）

- **不改数据/时长**：仍用 864 s / 57 beats；每站 dwell 秒数不变。镜头按 `f = (now - arriveT) / (departT - arriveT)`，`shot = min(n-1, floor(f*n))` 均分；到边界通过 `cameraRequest` 触发 `PilotViewer` 的 0.9 s 相机 tween（从当前位置连续飞到下一机位，不硬切）。进入 dwell 的第一帧用 `initialCamera = shots[shotIndex].camera`，从时间对应的镜头开始。
- 每站镜头时长 = dwell/n：如 daimiao 16 s/17 ≈ 0.94 s、shibapan 12 s/14 ≈ 0.86 s（快登阶），其余 4–5 镜各 1.4–3 s（bixiaci/nantianmen/yuhuangding/zhongtianmen 2.6 s，riguanfeng 3 s）。
- **HUD 镜头标签**：左上章标下新增 `.tour-shotnow`：`[角色] 镜头 nn / NN · 镜头短名`，带 `data-shot-index / data-shot-camera / data-shot-role / data-shot-count`，每次换镜有轻入场动效（key=shotIndex）。
- **镜头序列**：底部 `.tour-shots`（原机位 chips 升级）：每镜一个按钮（`01 俯瞰`…），点击 → 手动切镜（`manualStopRef`，暂停自动换镜），序列末尾出现「自动」恢复自动镜头；>6 镜时只显示编号（角色在 shotnow 与 tooltip 中）。上一/下一站、播放、拖动、速度等原有控制不变。
- 离开 dwell 时清掉手动状态与 `cameraState`，下次进入从序列开始。

## 3. 十八盘 · 第一人称登阶

- 序列：上表 14 镜中 9 个 `登阶` 镜头（开山→慢十八→龙门坊→不紧不慢又十八 → 升仙坊→升仙坊近景→紧十八→南天门→南天门近景），tianmen_yunti / ruden_tianji 为登阶途中两处题刻细看，lookback/downlook 为登顶回望。
- **步频起伏**：当前镜头 role=登阶 时，`.tour-player--climb`（section）与 `.tour-pilot--climb`（StopStage）加 class；`.tour-pilot--climb` 用 `tour-climb-bob` 0.4 s alternate（translateY −4 px、rotate −0.18°、scale 1.012）模拟第一人称步步上台阶；非登阶/回望镜头不加。`prefers-reduced-motion` 下停用。实测 DOM：shot=登阶 时 两个 class 均为 1。
- **第一人称标签**：shotnow 在十八盘额外显示红色小标「第一人称 · 登十八盘」。
- **可见 CTA**：TourPage hero 操作区新增 `第一人称·登十八盘`（Footprints 图标，跳 `#/tour?stop=shibapan` 并滚到播放器）；章节下方新增 `tour-cinecall` 特别镜头 band「一步一阶，登十八盘。」+ 同文案按钮。全页共 2 处 CTA；点击后 1.2 s 内已进入十八盘登阶镜头（kaishan 起）。

## 4. 验证（2026-12-18 23:37，最终树）

- `npx tsc --noEmit` → 0；`npm run build` → 0（见 M4 记录；M5 后重跑）；`validate:batch` 472/0。
- **26 站全序列探针**（Playwright Chromium 1440×900，`node .tmp/tour-ui-m5-verify-all.mjs`）：逐站 `#/tour?stop=<id>` → 暂停 → 对 n 个镜头中点逐一 `range.fill` → 读 `.tour-shotnow` 的 data 属性，和 `cinema.ts` 映射、layout 相机列表逐一比对；**26/26 站、149/149 镜、mismatch 0、console/pageerror/HTTP≥400 = 0**（`.tmp/m5-cine-26/summary.json`：`{stops:26, verifiedShots:149, totalLayoutCameras:149, errors:[]}`）。每站还截取了推荐代表帧（`manifest.json`）。
- 手动选镜 → `isManualShot` / 「自动」按钮出现 → 点「自动」回到时间对应镜头；回放/上一站/下一站正常。实测 shibapan `547.5 s` → shot 11 `nantianmen_close` 登阶，`.tour-player--climb`/`.tour-pilot--climb`=1。
- 390：无横向溢出（390/390），shotnow/序列换行正常（14 镜分两行）。
- 最终 WalkWorld（23:34:57，关闭 walk 站点 LOD）后：重拍 `m4-tour-1440-walk.png` / `m4-tour-1440-walk-shibapan.png`，并复核 `t=551` 无悬浮碎片（截图 `.tmp/m5-walk-551-final.png`）；停靠/序列不受影响，console 0。
- 注意：dev server 对 StopStage 的 transform 曾缓存旧版本（climb class 不生效）；重启 4174 Vite 后正常（重启后 26 站全序列复测再次 149/149、0 errors）。

## 5. 截图

- `docs/v2/screenshots/m5-cine-contact-26.jpg`（**26 站联系表**，4 列×7 行；每站代表帧「推近 / 登阶」，含编号、角色、镜头 n/N；18 盘红框 + 第一人称标注）。
- `m5-tour-1440-cine-daimiao.png`（岱庙入殿镜头 11/17：HUD 标签 + 17 镜序列）、`m5-tour-1440-climb-shibapan.png`（十八盘登阶 12/14 南天门）、`m5-tour-1440-cinecall.png`（特别镜头 CTA band）、`m5-tour-1440-hero-cta.png`（hero + 第一人称 CTA）、`m5-tour-390-climb.png`（移动端登阶）。
- 联系表素材：`.tmp/m5-cine-26/`（26 张 926×516 代表帧 + manifest.json / summary.json）。

## 6. 修改文件

`src/v2/tour/cinema.ts`（新）、`src/v2/tour/TourPlayer.tsx`、`src/v2/tour/StopStage.tsx`、`src/pages/TourPage.tsx`、`src/styles/tour.css`、`docs/v2/M5_CINEMA.md`、`docs/v2/M4_TOUR.md`（M5 注记）、`docs/v2/screenshots/m5-*`、`m4-tour-1440-walk*.png`（按最终 WalkWorld 重拍）。未改 WalkWorld；未改 App/hash；未改数据/总时长。
