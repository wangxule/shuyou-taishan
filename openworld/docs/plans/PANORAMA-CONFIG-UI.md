# 全景体验配置界面 · 设计、实现与验收（task-99）

> owner: pano-config-ui · 2026-12-20 · 范围：`src/core/settings.ts` / `src/game/quality.ts` / `src/attractions/landmarkRuntime.ts` / `src/ui/settingsPanel.ts` / `src/game/app.ts` + 新增单测/e2e + docs + evidence。
> 未改 gate 报告（evidence/*gate*）、未用 git；`app.ts` 已与 pano-daimiao-routefix 确认互不冲突（其 P2 改线不碰 app.ts）。
> 结论：在既有设置弹层顶部新增 **「全景体验」** 区（画质预设 / 渲染缩放 / 可见距离 / 地标 LOD0 / NPC 可见距离 / 时间天气 HUD 显隐），
> 6 个新设置字段追加进 schema v2（**不 bump 版本**，旧记录/旧 e2e 契约不变），全部持久化到 localStorage，除画质后端外**保存即生效**；
> 同时补齐 sticky 分区导航、dialog 焦点陷阱/焦点归还、range `aria-valuetext`、逐项「即时/下次载入」徽标。新 e2e **53/53 PASS**，新单测 **13/13 PASS**。
>
> **2026-12-20 后续更新（task-129）**：同一 section 追加 `timeCycleEnabled` / `weatherEnabled` / `moonlightEnabled` 三个开关（默认 true，schema 仍 2）；`#settings-pano-live` 追加「昼夜/天气/月光」状态；该 e2e 已重跑 53/53 PASS。详见 [PANORAMA-NIGHT-MOON.md](PANORAMA-NIGHT-MOON.md)。

## 0. TL;DR

- **诊断（全部配置界面）**：现有配置入口分散在标题页（画质/路由切换/设置入口）、HUD 顶栏（设置/拍照/全屏/回起点/地图）、设置 modal、暂停菜单、拍照模式、路线地图、景点导览、存档管理、键位捕获、调试面板与 URL 参数。
  真正「可改设置」的只有 settings modal：它此前覆盖 画质后端 / 镜头 / 音量 / 辅助 / 存档 / 键位，但**没有**全景体验尺度的控制：没有画质预设、没有渲染缩放 / 可见距离 / LOD / NPC 视距，也不能单独隐藏时间天气 HUD；长面板（1280×800 下约 1.5 屏）无分区导航；`aria-modal` 无焦点陷阱/初始焦点；range 控件无 `aria-valuetext`。
- **设计**：在 settings 首位新增「全景体验」区；**预设 = 5 个标量字段的命名组合**，`deriveQualityPreset()` 从当前值反推（不持久化预设 id）：`cinematic` / `balanced`（= 默认）/ `performance` / 推导出的 `custom`。逐项「即时 / 下次载入」徽标 + `#settings-pano-live` 当前生效行，不谎报即时。
- **新字段（追加，schemaVersion 保持 2）**：`renderScale` 0.5–1.5（默认 1）、`viewDistanceM` 300–1400（默认 1400）、`landmarkLodDistanceM` 20–120（默认 60）、`npcViewDistanceM` 40–120（默认 120）、`showTimeWeatherHud`（默认 true）。默认值 = 旧硬编码值（`camera.maxZ=1400`、LOD0 60m、roster 120m），**默认行为零变化**。
- **即时应用**：
  - `renderScale` → `engine.setHardwareScalingLevel(1/(min(dpr, tierCap)×scale))` + `resize()`（真实 canvas 1280×800 → 1600×1000 @125%，e2e 实测）；
  - `viewDistanceM` → `camera.maxZ`；
  - `landmarkLodDistanceM` → `LandmarkRuntime.setLod0DistanceM()` + 立刻重新判 LOD（岱庙 arrival 实测 26.956m：阈值 90→lod0，20→lod1，40→lod0）；
  - `npcViewDistanceM` → `NpcPopulationRuntime.setViewDistance()` + `resetLod()` + `syncNpcPopulation(true)`；
  - `showTimeWeatherHud=false` → `body.hud-no-timeweather` → 仅 CSS 隐藏 `#gp-twhud`，**世界时钟照常走**（实测 minuteOfDay 480→482）。
  - `quality` 后端档（WebGPU/WebGL2）**仍需下次载入**：控件与预设 note 明确说明（`qualityNote` 同时说明 URL `?quality=` 覆盖）。
- **验收**：`npx tsc --noEmit` 0 错；新单测 13/13；新 e2e **53/53 PASS**（console 0 / page 0）；`f-save-ui-e2e` 89/89 PASS；`c-slice-e2e` 307/308（唯一 fail 是并发 P2 改线导致 `map.zoneStationsStreet`，43 条 settings/keybind/pause 全过）；全量 `test:unit` 6 条 cMapKeybinds map-data fail 亦同源（详见 §8）。

## 1. 现状审计：所有配置界面（设计输入）

### 1.1 配置入口与界面清单

| 界面 / 入口 | 文件 | 可配置 / 展示内容 | 生效时机 | 审计结论 |
|---|---|---|---|---|
| 标题页 `#start-layer` | `src/main.ts` + app `populateQualityUI/updateQualityLinks` | `#quality-line`（后端/tier/DPR）、`#quality-note`、`#quality-switch`（?quality 重载链接）、`#zone-link-*`、`#settings-title-btn`（新增「全景体验」文案） | 重载 / URL | 质量信息有，但**只有后端档**，不能调渲染分辨率；URL `?quality=` 会覆盖保存的 `settings.quality`（`qualityNote` 已明示） |
| HUD 顶栏 `.top-actions` | `main.ts` + `settingsPanel.mountEntryButtons` | `#settings-open-btn`、`#photo-open-btn`、`#fullscreen-btn`、`#reset-btn`、地图按钮（`initMapUi`）、`backend-badge` | 即时 | 无时间天气 HUD 显隐开关；Tab 只能隐藏整个 HUD |
| **设置 modal `#settings-layer`** | `src/ui/settingsPanel.ts` | 画质（后端）、镜头（视角/FOV/灵敏度/invertY）、音量（6 bus+mute）、辅助（动效/高对比/字幕/字号）、存档入口、键位（11 动作重绑） | 混合（画质后端下次载入，其余即时） | **本次改造对象**：缺全景体验尺度/预设、缺分区导航、缺焦点管理、缺逐项生效标记 |
| 暂停菜单 `#pause-layer` | `src/ui/settingsPanel.ts` | 继续 / 设置 / 保存进度 / 存档管理；进度行、自动保存 note | 即时 | 正常；打开设置会隐藏暂停卡、关闭后返回 |
| 拍照模式 `#photo-layer` | `src/ui/photoMode.ts` | yaw/pitch、变焦 FOV、dolly/strafe、重置视角、拍照/下载/退出（P/Esc/Enter/WASD/R/±） | 会话内、**不持久**（有意） | 是构图工具不是持久设置；进入时 seed 自当前 camera FOV；退出回 `settings.fov`（`app.photoExit`） |
| 路线地图 `#map-layer` | `src/ui/mapPanel.ts` | 26 站路线示意、s 进度、当前/最近站、图例；M/Esc | 只读 | 不是设置 |
| 景点导览 `#tour-overview/#tour-bar` | `src/ui/tourOverlay.ts` | 总览 26 站、view 切换、环视、拍照、退出；`?panorama=1` / `mainline=1` | 即时 | 与 LOD0 阈值相关；本次把阈值接入设置 |
| 存档管理 `#save-layer` | `src/ui/saveManager.ts` | 多槽（auto/slot-1/2/3）、导出 JSON/导入/切槽/删除/备份恢复 | 即时 + 槽切换重载 | 正常；设置→存档、暂停→存档管理两个入口 |
| 键位捕获 | `settingsPanel.ts` | 11 动作 `KeyboardEvent.code`；保留键/冲突规则；恢复默认 | 即时 | 正常；本次保留所有 id 与行为 |
| 调试面板 `.perf-panel` | `main.ts` + app `renderHud` | FPS/p95、渲染档、流式 cell、tick、NPC 数量、B5 speed/camera | 实时只读 | 只读，不是配置 |
| URL 参数（非界面） | app `init` | `quality=/zone=/camera=/tier=/npc=/npcs=/panorama=1/mainline=1/...` | boot | QA/直达入口；`?quality=` 优先级高于 settings（已在 qualityNote 说明） |

### 1.2 设置数据契约（改造前）

- localStorage key：`shuyou-ts.settings.v1`；`SettingsService.load/save` 容错（JSON 坏 → `freshSettings()`）。
- `GameSettings.schemaVersion = 2`，字段：`sensitivity, fov, viewMode, invertY, reducedMotion, showSubtitle, textSize, highContrast, quality, volume{6 buses+muted}, keybinds{11}`。
- v1 → v2 是**追加式迁移**：`sanitizeSettings` 逐字段兜底/clamp。task-73 的 keybinds 也是**未 bump 版本**的追加先例。
- **既有 e2e 契约**（不可破坏）：`tests/c-slice-e2e.mjs:651` 断言 `storedSettings.schemaVersion === 2`；`tests/unit/cPhotoSettings.test.mjs:50` / `cMapKeybinds.test.mjs:183` 断言 `schemaVersion === 2`；`settings.resetRestoresDefaults` 用 `JSON.stringify(settings) === JSON.stringify(defaults)`（要求 key 顺序一致）；所有旧控件 id 必须仍在（`settings-quality/settings-viewmode/settings-fov/settings-sensitivity/settings-inverty/settings-vol-*/...`）。
- 改造前的「体验尺度」参数是**硬编码**：`camera.maxZ = 1400`（app boot）、`LandmarkRuntime lod0DistanceM: 60`（app `initPanorama`）、roster `lod.viewDistanceM = 120`（未传 override）、`quality.ts` 的 `maxDpr = high?1.5:1`、`hardwareScaling = 1/dpr`。

### 1.3 缺口清单（G1–G12，按影响排序）

| # | 缺口 | 证据 | 处置 |
|---|---|---|---|
| G1 | 画质只有后端档（auto/high/standard），没有「画质→体验」的一键组合 | settingsPanel 画质区只有 `#settings-quality` + note | **做**：3 个画质预设 + 自定义推导 |
| G2 | 无渲染分辨率缩放 / 可见距离 / 地标 LOD / NPC 视距；这些值硬编码 | `camera.maxZ=1400`、`lod0DistanceM:60`、roster 120 | **做**：4 个即时标量设置 |
| G3 | 时间·天气 HUD 无法单独隐藏（Tab 隐藏整个 HUD） | `#gp-twhud` 只受 `renderTimeWeather` 的 beforePlay 控制 | **做**：`showTimeWeatherHud` + `body.hud-no-timeweather` |
| G4 | 「生效时机」只在脚注和 quality note，控件上没有标识 | footer hint 原文「画质档在下次载入时生效」 | **做**：section `ps-badge`（即时 / 下次载入）+ 预设 hint 明示 |
| G5 | 长 modal（1280×800 下约 1.5 屏）无分区导航，7 个区同权 | probe：`layerScrollHeight 1494` / 800 | **做**：sticky 7 段分区索引 + `scroll-margin-top` |
| G6 | `aria-modal` 无初始焦点/焦点陷阱/焦点归还；range 无 `aria-valuetext`；`output` 无 `for` | open 后 activeElement 仍是触发按钮；无 keydown 处理 | **做**：焦点管理 + Tab trap + aria-valuetext + output[for] + :focus-visible |
| G7 | 标题 `#quality-switch`（URL 重载）与 settings.quality 概念重复，URL 覆盖保存值 | `qualityNote` 已说明 URL 指定 | **保留并明示**（不改 URL 机制；qualityNote 继续诚实说明） |
| G8 | 没有「当前实际生效」汇总（DPR/视距/LOD/NPC/HUD） | 旧 `settings-effective` 仅后端/视角/FOV/灵敏度 | **做**：`#settings-pano-live` + `settings().effective` 新字段 |
| G9 | 只能「恢复默认全部」，无分区/单预设撤销 | 仅 `#settings-reset` | 未做（可由重选预设替代；列入后续） |
| G10 | 拍照 FOV/zoom 不持久 | 设计如此（PhotoController 会话态） | 在文档澄清；不改 |
| G11 | 无跨 tab 设置同步 | localStorage 仅 load-time | 未做 |
| G12 | 无设置导出/导入 / 配置档 | — | 未做 |

## 2. 设计目标与原则

1. **一处可查、主次分明**：全景体验放 settings 第一区（wide，金色描边）；分区索引可跳转；既有 section 顺序与 id 不动。
2. **预设 + 微调**：`画质预设` 是 5 个标量字段的命名组合；用户可继续拖单个滑杆 → 自动显示「自定义」；不保存预设 id，**唯一真源是字段值**（避免「预设说流畅但值是 1400m」的状态漂移）。
3. **诚实生效**：能即时就即时；不能即时（画质后端/WebGPU↔WebGL2）就在控件/预设 note/qualityNote 三处说明「下次载入」。`qualityNote` 同时提示 `?quality=` URL 覆盖。
4. **追加式 schema，不破坏契约**：不 bump `schemaVersion`（保持 2）；新字段全部有默认值 + clamp；旧记录（无新字段）等价默认；`sanitizeSettings({})` 深等于 `DEFAULT_SETTINGS`；旧 e2e id 全保留。
5. **默认零变化**：默认值 == 旧硬编码值；默认预设 `balanced` == `DEFAULT_SETTINGS`；默认 `npcViewDistanceM=120` == roster 默认，行为一致。
6. **无障碍与键盘**：dialog 打开聚焦关闭键 → Tab/Shift+Tab 在 dialog 内循环 → 关闭后焦点归还触发按钮；Esc 行为沿用 app `onKey`；range 提供 `aria-valuetext`；`output[for]` 关联；`:focus-visible` 金色 outline。
7. **可验证**：纯函数（preset/sanitize/控制映射/渲染缩放数学）单测 + 真浏览器 e2e + `settings().effective` 诊断字段；e2e 断言真实 canvas 尺寸、真实 LOD 切换、真实 HUD 计算样式与时钟前进。

## 3. 信息架构与交互设计

### 3.1 设置弹层分区（从上到下）

1. **全景体验**（new，wide，`#set-sec-pano`）：画质预设 + 4 个滑杆 + HUD 复选 + `当前生效` 行。
2. 画质（`#set-sec-quality`）：后端档位（下次载入徽标）+ `qualityNote`。
3. 镜头（`#set-sec-camera`）：视角模式 / FOV / 灵敏度 / invertY。
4. 音量（`#set-sec-audio`）：6 bus + 静音。
5. 辅助功能（`#set-sec-access`）。
6. 存档（`#set-sec-save`）。
7. 键位（`#set-sec-keys`）：11 动作重绑 + 恢复默认键位。

顶部 sticky 索引（`nav.settings-index[aria-label=设置分区]`，7 个 `button.ps-chip[data-settings-jump]`）：点击 `scrollIntoView({block:"start"})`（`a11y-reduced-motion` 时 `behavior:auto`，否则 smooth）；各 section 有 `scroll-margin-top:48px`，标题不会被 sticky 索引遮住。

### 3.2 新控件规格（全景体验）

| 字段 | 控件 / id | 范围 · 步长 | 默认 | 作用 | 生效 | e2e 实测 |
|---|---|---|---|---|---|---|
| `renderScale` | range `#settings-render-scale`，`<output id=settings-render-scale-out>` | 0.50–1.50 · 0.05 | 1 | 渲染像素比倍率：`effectiveDpr = min(devicePixelRatio, tierCap) × renderScale`；`hardwareScaling = 1/effectiveDpr`；`engine.resize()` | **即时**（下一帧） | 125% → canvas 1280×800→1600×1000，DPR 1.25，hardwareScaling 0.8 |
| `viewDistanceM` | range `#settings-view-distance` | 300–1400 · 50 | 1400 | `camera.maxZ` 远景裁切（walk/photo/tour 共用相机） | **即时** | 900 → `effective.cameraMaxZ=900` |
| `landmarkLodDistanceM` | range `#settings-lod-distance` | 20–120 · 5 | 60 | `LandmarkRuntime.lod0DistanceM`（LOD0 高细节半径，滞回 4m 保留） | **即时**（`?panorama=1` 或 mainline 有 landmark runtime 时） | arrival 26.956m：90→lod0；20→lod1；40→lod0（tourSnapshot 实测） |
| `npcViewDistanceM` | range `#settings-npc-distance` | 40–120 · 10 | 120 | `NpcPopulationRuntime.setViewDistance(override)`（街市 NPC LOD 视距；上限 = roster billboard 120m 天花板） | **即时**（street zone） | 70 → `npcPopulation().lod.viewDistanceM=70`，override=70；60 同理 |
| `showTimeWeatherHud` | checkbox `#settings-twhud` | bool | true | `body.hud-no-timeweather` → CSS 隐藏 `#gp-twhud`；**时钟/天气逻辑完全不变** | **即时** | off → `display:none`，`timeWeatherHudVisible=false`；resume 后 1.4s 时钟 480→482 |
| 画质预设 | select `#settings-preset`（4 option） | 3 预设 + 禁用 `custom` | 推导（默认 balanced） | 套用 5 个预设字段（quality/renderScale/viewDistanceM/landmarkLodDistanceM/npcViewDistanceM） | 混合（quality 下次载入） | 见 §3.3 |

控件输出文本：`渲染缩放` → `100%`；距离 → `1400 m`（`formatMeters`，四舍五入）；`#settings-pano-live` 例：`当前生效 · 渲染 1600×1000 · DPR 1.25 · 视距 900 m · 地标 LOD0 45 m · NPC 视距 60 m · 时间天气 HUD 开`（街市无 landmark 时用设置值显示 LOD；无 NPC 时显示 `NPC 视距 —（此区无街市 NPC）`）。

### 3.3 画质预设表（`QUALITY_PRESETS`，单一真源在 settings.ts）

| 预设 id | 标签 | quality | renderScale | viewDistanceM | landmarkLodDistanceM | npcViewDistanceM | hint（面板显示） |
|---|---|---|---|---|---|---|---|
| `cinematic` | 电影级全景 | high | 1 | 1400 | 90 | 120 | 优先画质 · 高画质后端 · 100% 渲染 · 视距 1400m · 地标 LOD0 90m · NPC 视距 120m |
| `balanced` | 均衡（默认） | auto | 1 | 1400 | 60 | 120 | 默认均衡 · 自动画质 · 100% 渲染 · 视距 1400m · 地标 LOD0 60m · NPC 视距 120m |
| `performance` | 流畅优先 | standard | 0.7 | 600 | 30 | 70 | 节约 GPU · 标准画质 · 70% 渲染 · 视距 600m · 地标 LOD0 30m · NPC 视距 70m |
| `custom` | 自定义（disabled option，仅展示） | — | — | — | — | — | 自定义：已偏离预设；可继续单项微调，或重新选择预设。 |

- `balanced.fields` **严格等于** `DEFAULT_SETTINGS` 的 5 个字段（单测锁死）。
- 选择预设 → `settingsControlPatch("settings-preset", id)` → `qualityPresetPatch(id)` → `settingsUpdate(patch)`：只改这 5 字段，不碰灵敏度/FOV/音量/键位/辅助。
- 任何 1 个字段偏离 → `deriveQualityPreset()` 返回 `custom`，`#settings-preset` 显示禁用项「自定义」，`data-preset="custom"`；改回完全一致 → 自动回到对应预设。
- 面板提示（静态）：「预设一键套用画质后端 / 渲染缩放 / 可见距离 / 地标 LOD0 / NPC 视距；再单项微调即自动变为「自定义」。」；section 徽标「即时」「画质后端下次载入」。

### 3.4 「即时 vs 下次载入」的可视化约定

- 每个 section 的 h3 后加 `.ps-badge`：全景体验=`即时` + `画质后端下次载入`；画质=`下次载入`；镜头/音量/键位=`即时`；
- 预设 hint 文本逐个字段写明数值；「画质预设」的 `quality` 字段更改立即写入 settings 并持久化，但**渲染后端下次载入才切换**；`settings.effective.qualityRequested` 仍是当前 runtime 的值，`qualityNote` 说明「下次载入」+「URL 指定」；
- `#settings-effective`（顶部 `当前运行`）追加 `· 预设 <label> · 渲染 <dpr> DPR`，让预设/实际 DPR 一致可见。

### 3.5 键盘 / 读屏 / 焦点行为（实现于 settingsPanel.ts）

- `open()`：记录 `previouslyFocused`（触发按钮）→ 显示 → `scrollTop=0` → `#settings-close.focus({preventScroll:true})`。
- `onDialogKeyDown()`：Tab/Shift+Tab 在 `#settings-layer` 内可见、可用的 button/input/select/a/[tabindex] 间循环（首尾回绕）；**键位捕获中**不拦截（`this.capturing != null` 时 let-through）。
- `close()`：`setTimeout(0)` 归还焦点到 `previouslyFocused`（暂停菜单在关闭后才重新显示，故延时）。
- 新 range：`aria-valuetext`（渲染缩放 `100%`、距离 `1400 m`），旧 FOV/灵敏度也补上（`68°` / `1.00×`）；`<output for="...">` 关联所有 range；新控件包在 `<label>` 里，natural name 可读。
- `#settings-layer :focus-visible` → 2px 金色 outline；`a11y-reduced-motion` 时索引跳转 `behavior:auto`；主样式沿用既有高对比/大字号 body class。
- 减少 `aria-live` 噪声：`#settings-pano-live` 不设 aria-live（slider 自身有 aria-valuetext），只作可见读数。

## 4. 数据模型与迁移（`src/core/settings.ts`）

```ts
export interface GameSettings {
  schemaVersion: 2
  // ...旧字段不变...
  renderScale: number          // 0.5–1.5, default 1
  viewDistanceM: number        // 300–1400, default 1400
  landmarkLodDistanceM: number // 20–120, default 60
  npcViewDistanceM: number     // 40–120, default 120
  showTimeWeatherHud: boolean  // default true
}
```

- `SETTINGS_LIMITS` 增 4 条 range；`sanitizeSettings`：`0`/NaN/非数 → 默认，其余 clamp 到 range（与 fov/sensitivity 同一策略）；`showTimeWeatherHud = raw.showTimeWeatherHud !== false`（仅严格 `false` 关）。
- `SettingsPatch` 增 5 个可选字段；`applySettingsPatch` 的浅合并 + volume/keybinds 深合并逻辑不变 → 新字段局部 patch 不丢其它 field；不 mutate 入参。
- `freshSettings()` 不变（展开 + nested copy）；默认 key 顺序与 `sanitizeSettings` 输出顺序一致（`quality → 新5字段 → volume → keybinds`），保住 `JSON.stringify(settings) === JSON.stringify(defaults)` 的 e2e。
- **迁移**：旧 v1/v2 记录无新字段 → `sanitizeSettings` 补默认（=旧硬编码值）；`schemaVersion` 始终输出 2。不 bump 到 3 的原因：① 追加式缺省迁移已足够（keybinds 先例）；② c-slice e2e 与 cPhotoSettings/cMapKeybinds 单测显式断言 2；③ 未产生 breaking 语义。若未来有 breaking 字段再升 v3 并写迁移表。
- 新导出：`QUALITY_PRESETS`、`qualityPresetDef`、`qualityPresetPatch`、`matchesQualityPreset`、`deriveQualityPreset`、`TIME_WEATHER_HUD_HIDDEN_CLASS`、`HUD_CLASS_NAMES`、`hudClassNames`。
- localStorage 示例（e2e 实测 `custom`）：`{"schemaVersion":2,...,"quality":"high","renderScale":1.25,"viewDistanceM":900,"landmarkLodDistanceM":45,"npcViewDistanceM":60,"showTimeWeatherHud":false,...}`。

## 5. 即时应用实现与公式

### 5.1 `src/game/quality.ts` — render scale 数学

- `tierMaxDpr(tier)`：high=1.5，standard=1（与原代码一致）。
- `computeBaseDpr(tier, devicePixelRatio) = min(devicePixelRatio, tierMaxDpr(tier))`（dpr 非法 → 1）。
- `renderScaleState(tier, dpr, renderScale) = { renderScale: clamp(0.5,1.5), basePixelRatio, effectivePixelRatio = base×scale, hardwareScaling = 1/effective }`。
- `applyRenderScale(engineLike, tier, dpr, renderScale)`：`setHardwareScalingLevel(state.hardwareScaling)` → `resize()` → 返回 state。
- `createRenderer(canvas, requested, renderScale=1)` 用同一个 helper 设置初值；`QualityReport` 增 `basePixelRatio / renderScale / effectivePixelRatio`（保留旧字段）；`populateQualityUI` 的 `#quality-line` 改读 effectivePixelRatio（含「渲染缩放 125%」后缀）。
- 实测：standard + dpr 1：scale 0.7 → effective 0.7、hw 1.4286、render 896×560、canvas 896×560；scale 1.25 → effective 1.25、hw 0.8、render 1600×1000、canvas 1600×1000。

### 5.2 `src/game/app.ts` — 接线（逐一）

| 时点 | 代码 | 说明 |
|---|---|---|
| boot renderer | `createRenderer(canvas, qualityRequest, this.settings.renderScale)` | 刷新后以保存的 scale 建引擎 |
| boot camera | `this.camera.maxZ = this.settings.viewDistanceM` | 默认 1400 原值 |
| boot landmark | `new LandmarkRuntime(scene, { lod0DistanceM: this.settings.landmarkLodDistanceM, hysteresisM: 4 })` | 默认 60 原值 |
| boot NPC | `new NpcPopulationRuntime({ ..., viewDistanceM: this.settings.npcViewDistanceM })` | 默认 120 = roster 默认，行为不变 |
| boot HUD | `applyHudVisibilitySettings()`（initPhotoSettingsUi 与 applySettingsToRuntime 都调用） | 启动即按保存值 |
| `applySettingsToRuntime()` | a11y → HUD 类 → audio → input → cameraMode → fov → **camera.maxZ** → **applyRenderScaleSetting** → **applyLandmarkLodSetting** → **applyNpcViewDistanceSetting** → 键位标签 | 与原有顺序兼容；都为 try/catch 记 `this.errors`，视觉失败不炸 tick |
| `applyRenderScaleSetting()` | `applyRenderScale(this.engine, tier, devicePixelRatio, s.renderScale)` → 更新 `this.quality` 的 renderScale/base/effective/hardwareScaling → `populateQualityUI()` | `window.__openworld.quality()` 也即时反映 |
| `applyLandmarkLodSetting()` | `this.landmarkRuntime?.setLod0DistanceM(...)` | 新方法见 §5.3 |
| `applyNpcViewDistanceSetting()` | `if (!npcPopulation.setViewDistance(...)) return; npcPopulation.resetLod(); syncNpcPopulation(true)` | 立即重算可见池（无 hysteresis 残留） |
| `panoLiveLine()` | `当前生效 · 渲染 W×H · DPR · 视距 · 地标 LOD0 · NPC 视距 · 时间天气 HUD 开/关` | 送 `SettingsPanelContext.panoLiveLine` |
| `settingsDebug().effective` | 追加 `qualityPreset, renderScale, basePixelRatio, effectivePixelRatio, hardwareScaling, renderWidth, renderHeight, cameraMaxZ, landmarkLodDistanceM, npcViewDistanceM, showTimeWeatherHud, timeWeatherHudVisible` | 诊断/e2e；`timeWeatherHudVisible` 读 `#gp-twhud` class + computed display |

### 5.3 `src/attractions/landmarkRuntime.ts` — 可调 LOD0

- 原 `readonly lod0DistanceM` 改为 `private lod0Distance` + `get lod0DistanceM()`（`LandmarkRuntimeView` 字段不变）；constructor 对非法值兜底默认（沿用 60）。
- `setLod0DistanceM(distanceM)`：有限且 >0 才接收；clamp 到 **1–500 m**；设值后若 `lastCamera` 存在就 `this.updateCamera(lastCamera)` → 用既有 `applyLod`（滞回 4m 保留）立刻重判；返回新值。
- e2e 实测（daimiao arrival，距离 26.956m）：阈值 90→`lod0`；阈值 20→`lod1`（26.956>20+4）；阈值 40→`lod0`（26.956≤40）；`landmark.errors=[]`、`panoramaError=null`。

### 5.4 `src/ui/settingsPanel.ts` — 控件映射 / DOM / CSS

- `settingsControlPatch` 新 case：`settings-preset` → `qualityPresetPatch`；`settings-render-scale` → `{renderScale}`；`settings-view-distance` → `{viewDistanceM}`；`settings-lod-distance` → `{landmarkLodDistanceM}`；`settings-npc-distance` → `{npcViewDistanceM}`；`settings-twhud` → `{showTimeWeatherHud}`。非数/空串 → null（现有行为）。
- 新常量：`SETTINGS_SECTIONS`（7 段锚点）、`formatMeters`。
- `render()`：派生预设值 / hint / 新值 / outputs / checkbox / `data-preset` / `data-show-twhud` / `aria-valuetext`；用 `setVal`(range 正在拖动时不覆盖) 防止拖动中回弹。
- `SETTINGS_UI_CSS` 新增：`.settings-index` sticky 条、`.ps-chip`、`.ps-badge(.is-reload)`、`.pano-config` 金色渐变卡、`.pano-head`/`.pano-tuning`（2 列）、`.pano-live`、`scroll-margin-top:48px`、`:focus-visible`、`body.hud-no-timeweather #gp-twhud{display:none!important}`；≤720px 单列。
- 旧 id/旧 structures 全保留（画质 note、键位、存档、pause 等）；仅 h3 加徽标、section 加 id。

## 6. 边界与诚实声明

| 项 | 说明 |
|---|---|
| 画质后端（quality） | WebGPU↔WebGL2 需重建 engine/scene；本次**不热切换**。选择预设/改 quality 之后：settings 已保存、`qualityNote` 说「下次载入」、`effective.qualityRequested` 仍为当前 runtime → e2e 验证「不谎报」。 |
| 可见距离 `viewDistanceM` | 仅 `camera.maxZ` 远景裁切；**不改** WorldStreamer 的 `lookaheadM`（route 定义、按 s 窗口流式加载）→ 拉到 1400 不会多加载远处 cell；调到 300 也不省流式 IO。要联动需要 streamer 运行时 API（未做，列为后续）。 |
| 地标 LOD0 | 只在 `siteRuntimeRequested`（`?panorama=1` / mainline）时存在 `landmarkRuntime`；街市页 `effective.landmarkLodDistanceM=null`（设置仍保存、到全景页生效）。默认 60m 沿用。 |
| NPC 视距 | 仅 street zone 有 `npcPopulation`；上限 120m 是 roster billboard tier 的 `maxDistanceM` 天花板（再大也会被 classify 为 culled）→ 滑杆范围 40–120。`?npcs=0` 时无 runtime（effective null）。 |
| 时间天气 HUD 显隐 | 只隐藏 `#gp-twhud`；时钟、天气、NPC 日程、存档全部照常（e2e 时钟 480→482）。标题/暂停时的隐藏来自原有 `is-hidden`/body class，与此开关无关。 |
| 拍照 FOV/zoom | 仍然是会话态、不持久（PhotoController 设计，不改）。 |
| `?quality=` URL | 仍优先于保存的 quality（既有 e2e 契约），`qualityNote` 明示。 |
| 手测屏幕阅读器 | 未做真人 NVDA/VoiceOver 手测；只做 DOM/aria 断言（role=dialog, aria-modal, aria-valuetext, activeElement, Tab trap）。 |

## 7. 验收与证据

### 7.1 新增测试

- **`tests/unit/panoramaConfigUi.test.mjs`（13/13）**：默认/预设/derive/sanitize clamp/迁移/applySettingsPatch 不 mutate/SettingsService round-trip/控制映射/HUD 类/formatMeters/分区锚点/render scale 数学/applyRenderScale 调用顺序/source wiring guards/compat（旧 id、schema 2）。
- **`tests/pano-config-ui-e2e.mjs`（53/53）**：真 Chromium + WebGL2 + 真实 DOM 事件 + localStorage + reload：
  1. 默认（balanced、DPR 1.00、1280×800、1400m、LOD0 60、NPC 120）→ 标题打开设置 → 7 段索引、初始焦点 `settings-close`、aria、当前生效行 → 索引跳转（keys→pano）→ 
  2. `performance` 预设：settings/effective/DOM 同步，canvas 896×560、cameraMaxZ 600、NPC 70 → `cinematic`：quality=high 但 effective 仍 standard（下次载入 note）→ 
  3. 微调 renderScale 1.25 → canvas 1600×1000、`effectivePixelRatio 1.25`、hw 0.8、预设自动 `custom`；viewDistance 900 → cameraMaxZ 900；LOD 45 存；NPC 60 → runtime override 60 → localStorage 持久化 → 
  4. 开始游戏 → 时间天气 HUD 可见 → Esc 暂停 → 设置 → 取消勾选 → display none + class + `timeWeatherHudVisible=false` → 关闭设置、恢复游玩 → 1.4s 后 minuteOfDay 480→482（隐藏不影响时钟）→ 
  5. reload → 所有 custom 值重载 + boot 即生效（DPR 1.25、cameraMaxZ 900、NPC 60、canvas 1600、HUD 隐藏）→ 恢复默认 → 一切 = defaults + effective 归位 + HUD 回来 + canvas 1280×800 → 
  6. `?panorama=1` 第二 context：默认 LOD0 60 → 滑杆 90 → `tourSnapshot().landmark.lod0DistanceM=90` → 进入 daimiao（guided/arrival，landmark ready；26.956m 时 lod0）→ 滑杆 20 → 立即 `lod1` → 滑杆 40 → 立即 `lod0` → reload 后阈值 40 依然在 tourSnapshot 生效；console 0 / page 0。
- **`npm run pano:config:unit`** / **`npm run pano:config:e2e`** 脚本（package.json）；`test:unit` 列表末尾追加新单测。

### 7.2 回归（实跑，2026-12-20）

| 验证 | 结果 | 说明 / 文件 |
|---|---|---|
| `npx tsc --noEmit` | **0 errors** | `evidence/pano-config-ui/typecheck.log` |
| 新单测 | **13/13 PASS** | `evidence/pano-config-ui/unit-pano-config.log` |
| 新 e2e | **53/53 PASS**, consoleErrors 0, pageErrors 0 | `evidence/pano-config-ui/pano-config-ui-e2e.json` · `e2e.log` · `shots/*.png` |
| `npm run test:unit`（全量） | 841 tests · **839 pass** · **0 fail** · 2 skipped | 首跑 833/6 fail（并发 `pano-daimiao-routefix` 正改 mapData/route-stations 的中间态）；其更新 `cMapKeybinds.test.mjs`（13:17:16）后复跑：**0 fail**（含新单测 13 条）。`evidence/pano-config-ui/unit-all.log`。 |
| `tests/c-slice-e2e.mjs` | **308/308 PASS** | 首跑 307/308：唯一 fail `map.zoneStationsStreet` 来自并发 P2 改线（新 s 超出 street sMax）；已通知 pano-daimiao-routefix，其修正 `tests/c-slice-e2e.mjs`（street 段只剩 关帝庙）后复跑 **308/308 PASS**；**43 条 settings/keybind/pause 相关 check 全过**。报告：`evidence/pano-config-ui/regression-c-slice-e2e.json` · log `evidence/pano-config-ui/regression-c-slice-e2e.log`。 |
| `tests/f-save-ui-e2e.mjs` | **89/89 PASS** | 设置↔存档互跳/返回 + 全流程；`evidence/pano-config-ui/regression-f-save-ui-e2e.json`。 |
| `tests/e-npc-runtime-e2e.mjs` | **72/72 PASS** | 默认 `viewDistanceM=120` override 不破坏原 roster LOD 契约；`evidence/pano-config-ui/regression-e-npc-runtime-e2e.json` · `.log`。 |

### 7.3 复现

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
# 需要 dev server: npm run dev (127.0.0.1:4180)
npm run pano:config:unit      # 13/13
npm run typecheck
npm run pano:config:e2e       # 53/53 → evidence/pano-config-ui/
npx tsc --noEmit
node tests/unit/panoramaConfigUi.test.mjs
```

证据索引：`evidence/pano-config-ui/README.md`。

## 8. 未做 / 后续 / 风险

- 运行时切换 quality 后端（重建 engine/scene）——未做；当前诚实「下次载入」。
- `viewDistanceM` 与 WorldStreamer `lookaheadM` 联动——未做（需给 streamer 运行时窗口 setter；且默认 route 流式窗口是设计约束）。
- 分区级「恢复本区默认」/ 撤销——未做（可用重选预设或全局恢复默认）。
- 设置导出/导入 profile、跨 tab `storage` 事件同步——未做。
- 真机/屏读手测、移动端触控布局——只做了 ≤720px 单列 CSS，无真机测试。
- `landmarkLodDistanceM` 的 hysteresis 固定 4m 未暴露为设置（保持原常量）。
- 帧率预算/自动降级（动态分辨率）——未做；renderScale 是手动值。
- 回归期间并发 `pano-daimiao-routefix`（task-98）重排 26 站 s：首跑 `test:unit` 6 条 cMapKeybinds map-data fail、`c-slice-e2e` 1 条 `map.zoneStationsStreet` fail；其 13:17 更新 cMapKeybinds、13:21 修正 c-slice 的 map 断言后，复跑 **test:unit 839/841 pass 0 fail（2 skipped）**、**c-slice-e2e 308/308 PASS**（含本 task 的 43 条 settings/keybind/pause）。本 task 未改 mapData / c-slice e2e。
- **未触碰 gate 报告**（`evidence/*gate*`、`docs/gates/*`、`test-results/*` 未改；c-slice 的 OUT 被重定向到 `evidence/pano-config-ui/regression-c-slice-e2e.json`）。

## 9. 文件变更清单

| 文件 | 变更 |
|---|---|
| `src/core/settings.ts` | +5 字段 + limits + sanitize；+QUALITY_PRESETS / derive / patch helpers；+HUD class helpers |
| `src/game/quality.ts` | +render scale 数学 helper / applyRenderScale；createRenderer 第三参；QualityReport +3 字段 |
| `src/attractions/landmarkRuntime.ts` | lod0Distance 可调 + `setLod0DistanceM`（1–500 clamp，即时重判）；getter 保持 view 字段 |
| `src/ui/settingsPanel.ts` | +全景体验区 markup / 7 段 sticky 索引 / 预设渲染 / aria-valuetext / 焦点陷阱+归还 / CSS / 控制映射 / formatMeters / SETTINGS_SECTIONS |
| `src/game/app.ts` | boot 接线（renderer/camera/LOD/NPC/HUD）；`applySettingsToRuntime` 4 个 apply helper + hud class；panoLiveLine；`settingsDebug().effective` 12 个新字段；context 扩展 |
| `tests/unit/panoramaConfigUi.test.mjs` | 新增 13 tests |
| `tests/pano-config-ui-e2e.mjs` | 新增 53 checks 真浏览器 e2e |
| `package.json` | `test:unit` 追加新单测；+`pano:config:unit` / `pano:config:e2e` |
| `docs/plans/PANORAMA-CONFIG-UI.md` | 本文 |
| `evidence/pano-config-ui/**` | 证据（e2e json/log、7 截图、单测 log、typecheck log、回归 json） |
