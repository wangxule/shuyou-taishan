# M6 · 云上朝圣：默认精华俯瞰游览 + 4 处可穿越建筑 + 全山 26 站 + 自助点景

> **M7 修订（2026-12-19 00:35）：** 按用户反馈，浏览器复查后已移除第一人称登十八盘效果（14 镜快速登阶、步态动画、CTA/徽标/参数）。十八盘在全山模式现为 4 镜俯瞰/细看/回望/仰望；全山镜头数 149 → 139。本文以下关于第一人称登阶的描述为历史记录，以 [M7_CLEANUP.md](M7_CLEANUP.md) 为准。


状态：完成（2026-12-19）；默认 #/tour 已改为「精华 · 云上朝圣」（395 s / 6:35），全山 26 站 864 s 保留为可选模式。

> **M8 后注**：dwell 已改为同一 UnifiedWorld 场景内的 `camerasWorld` 世界机位（WalkWorld `dwellCamera/focusStopId`），StopStage / useTourAssets 已删除；6:35 / 139 镜 / 25 镜 / picker 保留。详见 [M8_TOUR.md](M8_TOUR.md)。

## 1. 两种模式

| | 精华 · 云上朝圣（默认） | 全山 · 26 站（可选） |
|---|---|---|
| 总时长 | **395 s = 6:35** | 864 s = 14:24（不改：M5 全量保留） |
| 主线 | 28 段原中心线 aerial walk 全部保留、时长 ×0.45（252 s） | 28 段 walk（561 s） |
| 停靠 | 4 处可穿越建筑 + 日观峰岱顶：岱庙 24 s、红门宫 15 s、南天门 17 s、碧霞祠 17 s、日观峰 10 s（合计 83 s，5 处 25 镜） | 26 站 149 镜（M5 全部 layout 机位） |
| 首尾 | intro 14 s · cableway 36 s · outro 10 s | intro 10 s · cableway 36 s · outro 10 s |

- 数据来源：`src/v2/tour/essence.ts` 的 `buildEssenceTour(full)` 从同一份 `hongmen.json` 派生新时间线，**原始 864 s / 数据文件未动**。28 段 walk 都保留（原 beat 的 fromStop/toStop/dist/section 沿用，section 时长按缩放重算，十八盘段落名与里程/爬升仍在），不做跳跃；只跳过 21 个非精华 dwell。
- 从 intro 到 daimiao、各建筑之间、到日观峰、到索道，全部是连续 aerial flyover → 到站才切 StopStage；一段 walk 结束（例如 daimiao dwell 后）从同一距离点续飞。
- 默认 `#/tour` / `#/tour?mode=essence` 进入精华；`#/tour?mode=full` 或 `?t=` 进入全山。
- 全山 26 站仍为 M5 的「全部 layout 机位 + 0.9 s 连续 tween」序列。

## 2. 精华五站镜头（`ESSENCE_CINEMA_SHOTS`）

| 站 | 时长 | 镜头 |
|---|---|---|
| 岱庙 | 24 s (9) | iso 俯瞰 → zhengyangmen 推近 → yaocan 穿门 → daimiaofang 推近 → peitianmen 穿门 → tiankuang 推近 → tiankuang_close 细看 → tiankuang_deity 入殿 → interior 入殿 |
| 红门宫 | 15 s (4) | overview 俯瞰 → hero 推近 → detail 细看 → interior 入殿 |
| 南天门 | 17 s (5) | overview 俯瞰 → hero 推近 → detail_plaque 细看 → detail_mokongge 细看 → three_quarter 回望 |
| 碧霞祠 | 17 s (4) | aerial 俯瞰 → shanmen 穿门 → courtyard 推近 → hall 入殿 |
| 日观峰（岱顶一瞥，非建筑） | 10 s (3) | overview 俯瞰 → hero 推近 → sunrise 远眺 |

- 每镜时长 = dwell/n（2.67–4.25 s，日观峰 3.33 s），与 M5 同一套 `PilotViewer` 0.9 s 相机 tween、HUD `.tour-shotnow` 标签与 `.tour-shots` 镜头序列（手动选镜 / 自动恢复）——节奏更慢、读得出「俯瞰→推近→穿门→入殿」。
- `essenceShotsFor` 缺映射时回退 M5 `shotsForStop` / `stop.cameras`。
- 精华模式只加载这 5 站的 GLB 与 layout（`useTourAssets` 增加了 `prefetchIds`）：实测全程 `v2/models/{landmarks,pilots}/*.glb` 仅 daimiao、hongmengong、nantianmen、bixiaci、riguanfeng 五个；按 next-dwell 预取（intro 预取岱庙；岱庙 dwell 预取红门宫；……）。全山模式仍是原 current+next 预取。

## 3. 模式切换（`.tour-modes`，播放器顶部）

- 顶部新增两条 tab：**01 精华 · 云上朝圣**（云上俯瞰 + 4 处可穿越建筑 · 06:35）/ **02 全山 · 26 站**（26 站 149 镜全山巡礼 · 14:24），`aria-pressed` + `data-mode`（#tour-player）。
- 切换保持你在山上的位置：目标时间线有当前 dwell 站 → 同站；否则用当前 `distance` → `timeAtDistance` 映射到目标线的 walk 时刻；cableway/outro → 目标线对应 beat 起点；intro → 0。
- 切模式时播 0.98 s 的 `.tour-warp` 云幕（「回到云上 · 精华」/「全山 26 站 · 全览」）；模式条下方 hint 切换当前模式说明。

## 4. 自助点景：26 处景点 · 点一处，放大看

- 播放器后新增 `.tour-picker` 区（id=`tour-picker`）：标题「26 处景点 · 点一处，放大看」+ 26 个 `.tour-pickstop` 按钮（4 个可穿越建筑带金色「可穿越」角标：岱庙/红门宫/南天门/碧霞祠），每格含站号、站名、章节、海拔。Hero 新增按钮「26 处景点 · 点一处放大看」滚到这里。
- 点击 → `jumpFromPage(id)` → `seekRequest` → TourPlayer：
  - 当前精华 + 点击精华五站之一 → 留在精华，seek 该站精华 dwell（如岱庙 = 9 镜）；
  - 当前精华 + 点击其余 21 站 → 切到全山 26 站并 seek 该站（如中天门 → 全山 hero/5）；
  - 当前全山 → 留在全山，seek 该站（key 站也走全山 17 镜）；
  - 每次都 `pulseWarp('飞向 · 站名')` 云幕 + 滚到播放器；切模式/换站过渡不硬切（warp 0.98 s 覆盖 + M4 的 world↔stop 淡入缩放交叉）。
- 章节卡片、roster、上一站/下一站共用同一 `jumpToStop` 逻辑：精华里点非精华站自动切全山；全山 mode 的 roster 与 M5 一致。
- **回云上 / escape**：`.tour-modes` 常驻播放器顶部，随时可点「精华 · 云上朝圣」；从全山任意站切回精华会按上述同站/同距离规则落回云上；`#/tour`（无参）也会重置为精华 0。
- 精华模式 roster 顶部 legend「● 精华停靠 5 处 · 点其余站点会自动切到全山 26 站」，5 个精华站带「精华」小标；非精华站点击 → 全山。
- 第一人称·登十八盘保留为特别入口（hero + 「全山特别镜头」band）：从精华点它 → 切全山并落到十八盘 dwell（shot 1 起，14 镜登阶序列）；不占默认焦点。全山模式 `#/tour?stop=shibapan` 直达。

## 5. URL / 深链（不改 App/hash 路由文件）

- `#/tour` → 精华 0（默认）；`#/tour?mode=essence&t=<sec>` → 精华时刻（walk 时 hash 自动同步此格式）；`#/tour?mode=full&t=<sec>` → 全山时刻；旧 `#/tour?t=<sec>` 仍按全山 864 s 解释（如 routes 页的 `#/tour?t=818` 仍到索道）。
- `#/tour?stop=<id>`：stop 为精华五站 → 精华该站；其他 → 全山该站（如 shibapan → 全山十八盘）。带显式 `mode=essence|full` 时以 mode 为准（如 `?stop=daimiao&mode=full` 全山岱庙 17 镜）。
- Hash 同步（replaceState）现在**始终带 mode**：dwell → `#/tour?stop=<id>&mode=essence|full`；其他 → `#/tour?mode=essence|full&t=<sec>`。因此从精华 picker 点非精华站后 URL 是 `#/tour?stop=shibapan&mode=full`（reload 仍全山）；精华岱庙是 `#/tour?stop=daimiao&mode=essence`（reload 仍精华 9 镜）。
- 首次加载：显式 `mode` 优先 → 否则 `stop` 判（精华站→essence，其他→full）→ 否则 `t` → full → 否则 essence。
- 已加载后的 hash 变化：尽量留在当前模式；当前精华遇到非精华 stop → 切全山。**无参 `#/tour`（同文档）** 由 TourPlayer 自己的 `hashchange` 监听重置为精华 0（因为 replaceState 会让 App 的 hash state 仍为 `#/tour`，React 对同值 setState 不重渲；监听器补上）。实测：全山中天门 → 同文档 `#/tour` → essence 00:00 06:35。
- 首屏自动滚动：原有 `initialStopId || initialT` 判定不变（`mode=essence&t=` 也带 t，会滚到播放器）。

## 6. 文案 / 视觉

- Hero：h1「云上朝圣」+「俯瞰一座山，走进四座古建。」；lede 讲云上俯瞰 + 4 处可穿越建筑 + 切换与点景；stats 改「沿途胜迹 26 站·四章 / 精华停靠 5 处·4 处可穿越建筑」「1× 精华 6:35 / 全山 26 站 14:24」；actions 增加「26 处景点 · 点一处放大看」。
- 播放器 intro 文案（essence）：「序 · 云上泰山 / 云上朝圣 / 云上俯瞰泰山与泰安城 · 然后走进岱庙、红门宫、南天门与碧霞祠」；walk HUD「云上飞越 · 距 X m / 飞越 X」，右上「泰山实景 · 云上览胜」；旁白 `TourNarration` 新增 `mode`：walk=云上飞越（提示去点景）、intro/outro 精华文案；dwell 照旧（停留秒数为新时长）。
- 章节 lede / 行前小笺 About / 特别镜头 band 文案按默认精华改写（About 明示 6:35 / 14:24 与点景）；章节「十八盘」guide 卡改为提示可去全山用第一人称登阶。
- 新增 CSS：`.tour-modes/.tour-mode`、`.tour-warp`、`.tour-picker/.tour-pickstop`、roster legend/key；grid 增 `modes` 行（980/640 响应式：mobile 两条 tab 等宽、picker 2 列、mode 小字隐藏）；390 无横向溢出（实测 390/390）。

## 7. 验证（2026-12-19，最终树）

- `npx tsc --noEmit` → 0；`npm run build` → 0；`npm run validate:batch` → 472/0。
- **全山模式**（`#/tour?mode=full&stop=daimiao`，暂停后逐站 hash 跳转、逐镜中点 fill）：26/26 站、**149/149 镜**与 M5 mapping 一致，mismatch 0，mode 全程 full。
- **精华时间线**（全新 `#/tour`，暂停后 0..394 s 逐秒 fill 扫描）：总长 395 s、总时钟 `/ 06:35`；phase 计数 intro 14 / dwell 83 / walk 252 / cableway 36 / outro 10；dwell 站恰为 岱庙、红门宫、南天门、碧霞祠、日观峰·拱北石 5 处（无其他站 dwell）。
- **精华镜头**：5 站 25 镜逐镜校验（岱庙 9 / 红门宫 4 / 南天门 5 / 碧霞祠 4 / 日观峰 3），mismatch 0，dwell 期间 mode 仍 essence。
- **GLB 审计**：全新 context 精华全程只请求 daimiao、hongmengong、nantianmen、bixiaci、riguanfeng 五个模型（预取：intro→岱庙；dwell→下一处）；全山模式照旧。
- **深链/模式**（fresh page 逐个）：`?stop=daimiao` → essence 14 s 9 镜；hongmengong/nantianmen/bixiaci/riguanfeng → essence 对应；`?stop=shibapan` → full 08:58 14 镜；`?t=818` → full cableway；`?mode=essence&t=300` → essence 碧霞祠；`?mode=full&stop=daimiao` → full 17 镜；`?stop=daimiao&mode=full` → full。全部 console/pageerror 0。
- **模式切换**：essence 岱庙 20 s → 点全山 → full 岱庙 10 s（iso/17）；full walk t=40 → 点精华 → essence 44 s 同距离飞越岱宗坊（06:35）；cableway/outro 映射按 beat 起点。切换后 hash 带 mode、reload 一致。
- **点景**：fresh `#/tour` 暂停 → picker 岱庙 → 仍 essence、iso/9、`?stop=daimiao&mode=essence`；→ picker 中天门 → full、中天门 hero/5、`?stop=zhongtianmen&mode=full`；同文档 `#/tour` → essence 00:00 / 06:35；再点 shibapan → full 08:58 14 镜；再 `#/tour` → essence 00:00。warp 元素出现（CTA 点击 300 ms 时 `.tour-warp`=1）。
- **prev/next**（精华）：intro→岱庙→红门宫→南天门→碧霞祠→日观峰→乘索道；标签/禁用态正确（上一站为空时「已在起点」）。390 无横向溢出；mobile 截图正常。

## 8. 截图（`docs/v2/screenshots/`）

- `m6-tour-1440-essence-hero.png`（新 hero + 模式条 + 默认 intro）
- `m6-tour-1440-essence-intro.png`（播放器 intro，模式条、旁白、云上朝圣）
- `m6-tour-1440-essence-daimiao.png`（精华岱庙 dwell：9 镜、镜头 03 穿门 遥参亭前庭、20 s）
- `m6-tour-1440-essence-walk.png`（云上飞越 岱宗坊：aerial walk + 云上飞越 HUD）
- `m6-tour-1440-essence-bixia.png`（精华碧霞祠）
- `m6-tour-1440-essence-summit.png`（精华日观峰）
- `m6-tour-1440-full-shibapan.png`（切全山后的十八盘 14 镜）
- `m6-tour-1440-picker.png`（26 处景点点景网格，4 可穿越角标）
- `m6-tour-390-essence.png`（移动端精华）
- `m5-cine-contact-26.jpg`（全山 26 站联系表，仍适用；M6 未改全山镜头）
- 验证数据：`.tmp/m6-verify-essence.json`、`.tmp/m6-verify-summary.json`（全山部分）。

## 9. 修改文件

`src/v2/tour/essence.ts`（新：派生时间线/精华镜头/模式解析/timeAtDistance）、`src/v2/tour/TourPlayer.tsx`（mode 状态、模式条、warp、picker 跳转、hash 带 mode、空 hash 重置、prev/next 按模式）、`src/v2/tour/TourNarration.tsx`（mode 文案）、`src/v2/tour/TourRoster.tsx`（精华 legend/key）、`src/v2/tour/useTourAssets.ts`（prefetchIds）、`src/pages/TourPage.tsx`（hero/点景/文案/initialMode）、`src/styles/tour.css`、`docs/v2/M6_TOUR.md`、`docs/v2/M5_CINEMA.md`（顶部注记）、`docs/v2/screenshots/m6-*`。未改 WalkWorld、App、hash 路由、数据、原始 864 s 时间线。
