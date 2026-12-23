# C-photo-settings — 拍照模式 + 设置 / 暂停 UI（task-66）

> 状态：**实现并验证**（C 阶段增量，**不是 C gate**）。B1 gate 29/29 经 S13 `appTsSha256` amendment 重冻后 PASS；
> B gate 仍为 **waiver-aware PASS / literalVerdict NOT_PASS**（5 个已 waive 的 NOT_DONE 不变）。
> 设计级验证内容，无 git 操作。

## 0. 结果摘要

| 项 | 命令 | 结果 | 证据 |
|---|---|---|---|
| typecheck | `npm run typecheck` | exit 0 | `evidence/c-photo-typecheck.log` |
| unit | `npm run test:unit` | **446 / 446 PASS**（429 既有 + 17 新 `tests/unit/cPhotoSettings.test.mjs`） | `evidence/c-photo-unit.log` |
| build | `npm run build` | exit 0（production，`HAS_E2E_ADAPTER` 关闭） | `evidence/c-photo-build.log` |
| C slice e2e | `npm run c:slice:e2e` | **212 / 212 PASS**（161 既有 + 51 新：pause 10 / settings 18 / photo 23） | `evidence/c-slice-e2e.json`、`evidence/c-slice-e2e.log` |
| check:e2e | `node scripts/check-e2e.mjs` | **PASS**（smoke 4/4 + probe-state + b6 camera 11/11 · 288 poses · 0 violations + b4 npc 34/34） | `evidence/c-photo-check-e2e.log` |
| B1 gate | `npm run check:b1`（amendment 后） | **PASS 29/29**（0 fail / 0 notDone） | `evidence/b1-gate-report.json`、`evidence/c-photo-b1-gate.log` |
| B gate | `node scripts/validate-b-gate.mjs --report … --budget …` | **PASS（waiver-aware）**，0 active blockers；5 waived NOT_DONE；literal NOT_PASS | `evidence/b6-b-gate-report.json`、`evidence/b6-budget-report.json` |
| 回归旁证 | `node tests/b5-wire-e2e.mjs`（输出到 `.tmp`，未覆盖 canonical） | 40/40 PASS | `.tmp/c-photo-b5-wire-e2e.json` / `.log` |
| ledger | S13 `inputs.final.appTsSha256` re-bind（不改 world/几何/nav/walk 证据） | old `6eda6d8c…` → new `fd2451f1…`；ledger sha `71682c0d…` | `evidence/b1-arc-reparam.json`、`evidence/c-photo-settings-integration.json` |

新 e2e 校验按组：`pause.*` 10 项、`settings.*` 18 项、`photo.*` 23 项。

## 1. 范围

- **Photo 模式**：`playing → photo → playing`；HUD/玩法 HUD 隐藏；自由视角（拖动/方向键 + 滚轮变焦 + 小范围 WASD 机位 + R 复位）；
  真实 `scene.render()` + `canvas.toDataURL('image/png')` 截图；最近一张预览；`<a download>` 保存 PNG（e2e 用 Playwright download 事件验证）。
- **Settings**：画质档、默认视角、FOV、鼠标灵敏度、反转 Y 轴、六路音量 + 静音、辅助功能（减少动效 / 高对比度 / 文字大小 / 提示字幕）。
  持久化到 `localStorage['shuyou-ts.settings.v1']`，schema v2，**v1 记录逐字段迁移**。
- **Pause menu**：Esc 打开；pointer lock 丢失也打开；继续（Esc / 按钮，重新请求 pointer lock）、设置、保存进度。暂停时世界时钟冻结、音频 suspend。
- **接线**：`src/game/app.ts` / `src/game/input.ts` / `src/core/settings.ts` + 新 `src/ui/photoMode.ts` / `src/ui/settingsPanel.ts`；新增 `window.__openworld` photo/settings API（仅 dev/e2e adapter）。

不在本次范围（诚实未完成，见 §9）：照片持久化相册 / 2K / 滤镜 / 分享明信片 / 回标题 / 色弱滤镜 / 手柄 / 键位重映射 / 运行时重建 renderer 的即时画质切换。

## 2. 状态机与输入路由

沿用 `GameRoot` 既有转换表（未改 `core/gameRoot.ts`）：`playing → photo → playing`、`playing → paused → playing`。

`app.onKey(code)` 新顺序（全部在 `DesktopInput.onKey` 里先收到，`e.repeat` 仍被忽略）：

1. `settingsPanel.isOpen()` → 消费全部键；`Escape` = 关闭面板（暂停时回到暂停菜单，标题时回到标题）。
2. `handlePhotoKey(code)`：`Escape`/`P` 退出；`←/→` yaw ±0.06 rad；`↑/↓` pitch ±0.045 rad；`W/S` dolly ±0.5 m；`A/D` strafe ±0.4 m；`R` 复位；
   `Enter` 拍照；`=`/`-` 变焦。photo 屏幕消费全部键（F/R/Tab/V/T/E/Q/数字档不会泄漏）。
3. `state === 'paused'` → 消费全部键；`Escape` = `resumeFromPause()`。
4. `handleGameplayKey(code)`（原逻辑不动：dialogue/shop/journal/G/Enter/J 优先）。
5. `state === 'playing'`：`Escape` → `enterPause()`；`KeyP` → `photoEnter()`。
6. 原有 B5 键（F/R/Tab/V/T/E/Q/1-5）保持。

关键状态转换：

- `enterPause()`：`playing → paused`，`input.releaseKeys()`，若 locked 则 `exitPointerLock()`，`persistProgress('pause')`。
- `resumeFromPause()`：`paused → playing`，`requestPointerLock()`（失败则退回「点击画面继续」旧路径）。
- pointerlockchange：lost while `playing && hasStarted && !journalOpen && !shopOpen && !settingsPanel.isOpen()` → `paused`（**新增暂停菜单**；此前只是静默 paused）；
  `playing → photo` 时先 transition 再 `exitPointerLock`，所以丢失 pointer lock 不会误触发 paused。
- `photoEnter()`：只在 `playing` 且无 journal/shop 弹层时；记录当前 camera pose 的 position 与 `input.yaw/pitch/camera.fov` 作为种子；
  `gameRoot.transition('photo')` → `body.photo-mode` → `#hud-root`、`#gameplay-root` display:none；退出时 `camera.fov = settings.fov` 并 `updateCameraFromState()` 恢复玩家视角。
- **修复的坑**：`DesktopInput.canvasClick` 以前在 photo 的拖拽结束后（click 事件）会重新 `requestPointerLock()`，导致相机 pointer lock 被抢走、按钮点不到。
  新增 `DesktopInput.canRequestPointerLock: () => boolean`，由 app 设为 `() => gameRoot.state === 'playing'`；photo/paused/title 的 canvas 点击不再请求 lock。

## 3. Photo 模式实现

### 3.1 `PhotoController`（`src/ui/photoMode.ts`，DOM-free，可单测）

- 状态：`active / yaw / pitch / fov / zoom / anchor / position / shots / lastShot`；`PHOTO_FOV_MIN=0.35`、`MAX=1.45`、pitch ±1.35、水平 dolly 半径 4 m、垂直 ±1.5 m、最多 12 张；
  `zoom = 进入时 fov / 当前 fov`。
- `enter(seed)` 深拷贝 position → `anchor`/`position`；`exit()` 不丢相册；`look(dx,dy)`（与 `DesktopInput` 同号：右移 yaw 减）、`nudgeYaw/nudgePitch`、`setView`（NaN 忽略）、
  `zoomBy(deltaY)`（指数：负 deltaY 推近）、`dolly(forward, strafe)`（按 yaw 水平前进 + camera-right 平移，水平半径 clamp）、`resetView()`。
- `addShot(dataUrl,width,height)`：仅 active 时；校验 `data:image/(png|jpeg|webp);base64,` 且 >64 字符、正尺寸；写 `id/width/height/bytes(近似)/takenAt/yaw/pitch/fov/fileName`；超过 12 张丢最旧。
- 文件命名 `shuyou-taishan-photo-<id 3位>-<takenAt>.png`。

### 3.2 App 侧相机与截图

- `frame()`：`state === 'photo'` 时不走 `updateCameraFromState`，改走 `applyPhotoCamera()`：`camera.position = view.position`；
  `camera.setTarget(position + cameraForward(yaw,pitch))`；`camera.fov = view.fov`。退出 photo 后恢复 `settings.fov` 与玩家 yaw/pitch 视角（e2e：`photo.exitRestoresFov`）。
- 输入：window `pointerdown/move/up`（只从 canvas 开始拖；按 client 坐标差算 dx/dy）→ `PhotoController.look`；`canvas.wheel`（`passive:false`）→ `zoomBy`；
  方向键/WASD/R/Enter/=/− 走 `handlePhotoKey`；公开 API 走 `photoSetView / photoZoom / photoDolly / photoResetView`。
- `photoCapture()`：`applyPhotoCamera()` → `scene.render()` → `canvas.toDataURL('image/png')`（WebGL 用 `preserveDrawingBuffer:true`；WebGPU 时先 render 再取）→ `addShot` → 写 `#photo-preview` 预览（`<img>` 的 `src` 即 dataURL）与状态行。
- `photoDownload(shotId?)`：创建 `<a download=shot.fileName href=shot.dataUrl>` 点击并移除；返回 `{ok,filename,bytes}`。e2e 验证了真实 download 事件的文件名。
- `window.__openworld` 新 API：`photo() / photoEnter() / photoExit() / photoSetView(yaw,pitch) / photoZoom(deltaY) / photoDolly(forward,strafe?) / photoResetView() / photoCapture() / photoDownload(shotId?)`。
  其中 `photo()` 不返回 dataURL（只返回 lastShot meta：id/width/height/bytes/...）；`photoCapture()` 才返回含 dataURL 的 shot。

### 3.3 Photo UI（`PhotoModeUi`）

`mount()` 在 `#stage` 末尾建 `#photo-layer` 并注入 `<style id="c-photo-ui-style">`（不改 index.html/styles.css）：

- `#photo-layer` z=15、`pointer-events:none`（画布仍可拖动）；按钮/操作区 `pointer-events:auto`。
- 视觉：三分线 `photo-grid`、中心 reticle、顶部 `PHOTO MODE · 拍照模式 / 取景` + 控制提示、右上 `#photo-count` `底片 N 张` 与 `#photo-res`；
- 底部读数：`#photo-yaw/#photo-pitch`（度）、`#photo-fov`（度）、`#photo-zoom`（×）、`#photo-pos`；按钮 `#photo-reset` `#photo-capture` `#photo-download` `#photo-exit`。
- 右下 `#photo-preview-wrap > #photo-preview` 预览最近一张 + `#photo-preview-meta`（`#id · W×H · KB · 文件名`）；`#photo-status` 状态行（3.2 s 自动隐藏，内容保留）。
- HUD 隐藏：`body.photo-mode #hud-root, body.photo-mode #gameplay-root { display:none !important }`。退出后移除 class，两者恢复。

## 4. Settings（`src/core/settings.ts` v2）

```ts
interface GameSettings {
  schemaVersion: 2
  sensitivity: number      // 0.2..3，默认 1；实际 input.sensitivity = 0.0022 * value
  fov: number              // 0.7..1.5 rad，默认 1.18；写入 camera.fov
  viewMode: 'first'|'third' // 默认 first；设置时走 setCameraMode；与 V 键/API 双向同步并保存
  invertY: boolean          // 默认 false；DesktopInput 上下轴取反
  reducedMotion: boolean    // body.a11y-reduced-motion（禁过渡/动画）
  showSubtitle: boolean     // 默认 true；false → body.a11y-no-subtitle（HUD 指引/提示条隐藏，现有无语音字幕轨）
  textSize: 'normal'|'large' // body.a11y-text-large（设置/暂停浮层字号 14→17 / 15→18）
  highContrast: boolean     // body.a11y-high-contrast（覆盖 --ink/--muted/--gold/--line/--panel，卡片纯黑）
  quality: 'auto'|'high'|'standard' // 默认 auto；只保存，下次载入生效（boot 时 readQualityRequest / createRenderer 已固定）
  volume: { master,music,ambience,sfx,voice,ui, muted } // 0..1，默认同 AudioBus 默认混音
}
```

- `sanitizeSettings` 逐字段容错：数值 clamp；仅字面 `true` 的 flag 生效；无效枚举回默认；`sensitivity/fov` 为 0 → 默认（与旧契约一致）；`volume` 0 是合法值。
- `applySettingsPatch(current, patch)`：深合并 volume（只改一路不会清其它），不修改入参。
- `SettingsService`：`load/save/hasSaved`；损坏 JSON / 存储抛错 / 无 storage → 默认值；`save` 也吞掉 storage 异常。
- `accessibilityClassNames` / `ACCESSIBILITY_CLASS_NAMES` 统一映射 body class。
- **音量单一来源**：app 在 `init()` 建一份 `AudioBus`（所有 zone 可用），`initGameplay` 的 `AudioDirector` 复用它；
  `settings.volume` → `audioBus.setVolumes(...)`（同时 AudioBus 自己也会持久化 `shuyou-ts.audio.v1`）；设置面板音量改动立即反映在 AudioBus `volumes`。
- `applySettingsToRuntime()`：a11y classes、音量、`input.sensitivity/invertY`、`viewMode`（`setCameraMode`）、`camera.fov = s.fov`（photo 状态下不覆盖，photo 有自己的 fov）。
- `syncViewModeSetting()`：按 V 键或 `setCameraMode/toggleCameraMode` 会回写 `settings.viewMode` 并保存（避免面板里改别的项把视角又切回去）。
- 画质：只持久化；`settings().effective.qualityNote` 明确说明「下次载入生效」及当前是否 URL `?quality=` 覆盖（e2e 在 `?quality=standard` 下验证 `quality` 存为 high 但当前 tier 仍 standard）。
- `settingsReset()` = `settingsUpdate(DEFAULT_SETTINGS)` → 全部运行时生效并清 a11y class（`DEFAULT_SETTINGS` 深层 volume 被 sanitize 复制）。

### 4.1 Settings UI（`SettingsPanel`）

`mount()` 建 `#settings-layer`（z=50，role=dialog）+ 注入 `<style id="c-settings-ui-style">`，并动态插入：

- HUD 右上 `.top-actions`：`#photo-open-btn`（「拍照 P」，非 playing 隐藏）、`#settings-open-btn`（「设置」）；
- 标题屏 `.start-card`：`#settings-title-btn` + `#start-photo-hint`（Esc 暂停 / P 拍照提示）。
- 控件 id：`#settings-quality`、`#settings-viewmode`、`#settings-fov`(+`-out`)、`#settings-sensitivity`(+`-out`)、`#settings-inverty`、
  `#settings-vol-master|music|ambience|sfx|voice|ui`(+`-out`)、`#settings-muted`、`#settings-reduced-motion`、`#settings-highcontrast`、`#settings-subtitle`、`#settings-textsize`；
  `#settings-reset`、`#settings-close`、`#settings-effective`、`#settings-quality-note`；容器 `data-quality/data-viewmode/data-textsize/data-highcontrast/data-reduced-motion` 便于断言。
- 事件：`input` 仅处理 range（拖动实时生效），`change` 仅处理 select/checkbox；事件 → `settingsControlPatch(id, raw)` 纯函数 → `onChange(patch)` → app `settingsUpdate`；
  渲染时若 range 正被聚焦拖动则不回写 value（避免打断拖动）。
- `settingsControlPatch` 为纯函数并被单测逐 id 覆盖（含未知 id → null、空串 → null）。

## 5. Pause menu（`PauseMenu`，同 `settingsPanel.ts`）

`#pause-layer` z=40：eyebrow + `暂停` + 说明 + `#pause-progress`（路线名 / 里程 s / routeMaxS）+ 按钮 `#pause-resume-btn`、`#pause-settings-btn`、`#pause-save-btn` + `#pause-save-note`。

- 由 `onOverlayScreenChange(screen)` 驱动：`paused` → show + `body.is-paused`（隐藏 `#hud-root`/`#gameplay-root`）；离开 → hide；`photo` → `body.photo-mode`。
- `body.is-paused` 时 audio `AudioDirector.pause()`（既有 onGameplayScreenChange），resume 时恢复；世界时钟/玩法计时只在 playing/dialogue 推进 → 暂停冻结（e2e 实测 800 ms 内 08:03→08:03，恢复后 08:03→08:05）。
- 从暂停进入设置：隐藏暂停卡（z=50 覆盖），Esc/关闭按钮后回到暂停菜单；「保存进度」调 `persistProgress('pause-menu')` 并把 `#pause-save-note` 改为 `已保存…`。
- 从 HUD 设置按钮打开（playing）：先 `enterPause()` 再开设置，因此设置关闭后落在暂停菜单，Esc 可继续。
- 从标题屏 `#settings-title-btn` 打开：屏幕仍是 title，关闭回标题（不改 GameRoot）。

## 6. 测试

### 6.1 单测（新 17，`tests/unit/cPhotoSettings.test.mjs`；已加入 `test:unit`）

- settings：默认值/独立 fresh、v1→v2 迁移、数值 clamp/枚举/字面 flag、volume（0 合法/越界 clamp/NaN 回默认/muted 字面）、applySettingsPatch 深合并+不可变、a11y class 映射；
  SettingsService 往返 / 损坏 JSON / 旧 v1 / 无 storage / 抛错 storage / hasSaved；`settingsControlPatch` 全部控件 id 与 markup 对账；formatter。
- photo：enter seed/越界 clamp/拷贝隔离、exit；look/nudge/setView/NaN；zoom/相对倍率/复位；dolly 方向/半径 clamp/y 不变；
  addShot 校验（非 photo 拒绝/坏 dataURL/0 尺寸）、metadata/文件名/bytes、12 张上限丢最旧、退出保留相册、再进入可继续拍。
- wiring 源码级断言：app 含 `transition('photo'/'paused'/'playing')`、`body.classList.toggle('photo-mode'/'is-paused')`、`canvas.toDataURL('image/png')`、`scene.render()`、
  `input.sensitivity = 0.0022 * s.sensitivity`、`input.invertY`、`camera.fov = s.fov`、`audioBus.setVolumes(...)`、`applySettingsPatch`、`photo*/settings*` API；input 的 invertY 分支；
  settingsPanel/photoMode 的 DOM id 与 a11y 规则。

### 6.2 e2e 新增 51 项（`tests/c-slice-e2e.mjs` §15/§16，位于 reload/journal 之后、error budget 之前）

- **pause (10)**：`pause.escOpensMenu`（screen/ctx/pauseOpen/body）、`pause.menuButtons`、`pause.hudHidden`、`pause.worldClockFrozen`、`pause.saveButton`、
  `pause.escResumes`、`pause.resumeReacquiresPointerLock`、`pause.worldClockResumes`、`pause.pointerLockLossOpensMenu`（`document.exitPointerLock()` → 暂停菜单）、`pause.resumeButtonReacquiresLock`。
- **settings (18)**：`opensFromPause`、`controlsRendered`、`initialValues`；对真实控件 dispatch `input/change` 后：`sensitivityApplied`(2.5→0.0055)、`fovApplied`(1.3)、`viewModeApplied`(third)、
  `volumeApplied`(master .42 → settings + AudioBus)、`invertYApplied`、`a11yClassesApplied`、`a11yTextLargeFont`(17px)、`subtitleHidesToast`、`readoutsUpdated`、`persistedToLocalStorage`、
  `qualitySavedForNextLoad`（存 high 但当前仍 standard）、`subtitleToggleBack`、`resetRestoresDefaults`、`resetClearsA11yClasses`、`closeButtonReturnsToPause`。
- **photo (23)**：`enterFromKeyP`、`hudHidden`（#hud-root/#gameplay-root computed none + body.photo-mode）、`pointerLockReleased`、`seededFromCamera`、`arrowKeyLooks`、`dragLooks`、
  `dragDoesNotLockPointer`、`wheelZooms`、`wasdDolly`、`rResetsView`、`apiSetView`、`captureButton`（1280×800，bytes>50k）、`previewIsPngDataUrl`、`captureUiFeedback`、
  `screenshotDecodesNonBlank`（Image decode → 160×100 采样 std=43.3, colors=140）、`apiCaptureAfterViewChange`、`viewsDiffer`（两张 dataURL sha256 前缀不同）、`secondCaptureCounts`、
  `downloadButton`（Playwright download 事件，文件名 `shuyou-taishan-photo-002-….png`）、`escExitsToPlaying`、`exitRestoresFov`、`hudButtonReenters`、`exitButton`。
- 截图证据：`evidence/c-photo-pause.png`、`c-photo-settings-default.png`、`c-photo-settings.png`、`c-photo-mode.png`、`c-photo-captured.png`。
- **`tests/probe-state.mjs` 改动**：pointer-lock loss 现在弹出暂停菜单 → `#resume-tip` 被 `body.is-paused` 隐藏；check:e2e 的 probe-state 改为点击 `#pause-resume-btn` 恢复（`unlocked` 状态现在记录 `screen=paused/context=pause`）。这是新 UX 的预期结果，已在 `evidence/c-photo-check-e2e.log` 重跑通过。

### 6.3 回归

- 既有 161 条 C slice e2e 全部保留并通过；既有 429 条 unit 全部保留并通过；
- `check:e2e`：smoke 4/4（street/stairs × standard/high，含 webgpu 两例）、b6 camera e2e 11/11（288 poses、0 violations）、b4 npc e2e 34/34、probe-state 通过；
- `b5-wire-e2e` 40/40 通过（临时输出）；`npm run build` 通过。

## 7. Ledger / 冻结

- 修改了 `src/game/app.ts` → B1 gate 的 S13 `inputs.final.appTsSha256` 必须 re-bind（与 task-60/62/65 同流程）：
  - 先归档：`evidence/b1-arc-reparam.s13-cphoto-archive.json`（sha `6b4622cf…`）、`evidence/b1-gate-report.s13-cphoto-archive.json`（sha `edc5eeb2…`）；
  - 仅改 `inputs.final.appTsSha256`：`6eda6d8c…` → `fd2451f1…`；`generatedAt/lastAmendedAt`、`lastAmendedBy`、`status` 追加；新增 `cPhotoSettings` 块（changed / archive / evidence / mismatchesBefore / notClaimed）；
  - 新 ledger sha `71682c0d…`；`.tmp/check-ledger-hashes.mjs` 复算 18/18 项 0 mismatch；
  - 重跑 `npm run check:b1` → **29/29 PASS**，report 中 `appTsSha256` = 新 app.ts；同步 `test-results/b1-gate-report.json`；
  - 重跑 B gate → waiver-aware PASS（0 active blockers，5 waived NOT_DONE 不变），live unit 446，b1 fresh 29/29。
- 未改 world / geometry / collision / nav / visuals / probe / walk 证据（byte-identical）。

## 8. 关键文件

| 文件 | 说明 |
|---|---|
| `src/ui/photoMode.ts`（新） | PhotoController（纯逻辑）+ PhotoModeUi（overlay + CSS） |
| `src/ui/settingsPanel.ts`（新） | SettingsPanel + PauseMenu + `settingsControlPatch` 纯函数 + 共享 CSS |
| `src/core/settings.ts` | GameSettings v2、sanitize/migrate、applySettingsPatch、a11y class 映射、SettingsService |
| `src/game/app.ts` | photo/pause/settings 状态与键路由、相机接管、截图/下载、runtime 应用、API |
| `src/game/input.ts` | `invertY`、`canRequestPointerLock`（修复 photo 拖拽后误锁指针） |
| `tests/unit/cPhotoSettings.test.mjs`（新） | 17 个单测 |
| `tests/c-slice-e2e.mjs` | 51 条新 e2e（§15/§16） |
| `tests/probe-state.mjs` | pointer-lock 丢失 → 暂停菜单 → `#pause-resume-btn` |
| `package.json` | `test:unit` 追加新测试文件 |
| `evidence/c-photo-*`、`evidence/c-slice-e2e.*`、`evidence/b1-*`、`evidence/b6-b-*` | 见 `evidence/c-photo-settings-integration.json` 的哈希清单 |

## 9. 未完成 / 不宣称

- 照片只存在内存（最多 12 张；不持久化、不写存档、无相册页）；没有 2K 导出、滤镜、分享明信片、旋转/滚转、景深、自由飞行（只 ±4 m dolly）。
- 截图为 WebGL canvas 的 1280×800 PNG（不含 DOM 叠加 UI）；下载用 `<a download>`，e2e 验证了 download 事件与文件名，未断言落盘路径。
- 画质档只在下次载入生效（renderer 在 boot 时创建一次；`?quality=` URL 参数仍优先于保存的 `quality`）；没有运行时重建 renderer。
- 辅助功能只做了 reducedMotion/highContrast/textSize/showSubtitle 四个 body class + 设置/暂停浮层字号；没有色弱滤镜、字幕轨（无语音）、HUD 缩放、键位重映射、手柄。
- 暂停菜单没有「返回标题」；暂停时玩家物理 idle tick 仍按既有 B-stage 循环运行（世界时钟/玩法计时已冻结；不改既有物理循环语义）。
- `showSubtitle` 语义为「HUD 指引/提示条」（当前无语音字幕轨）。
- B gate 仍为 waiver-aware PASS（literalVerdict NOT_PASS），不是 C gate；没有跑完整 C 阶段验收。
- 未做 git 操作。

## 10. 复现

```powershell
# dev server @ http://127.0.0.1:4180 （c-slice / check-e2e 默认）
npm run typecheck
npm run test:unit
npm run build
npm run c:slice:e2e
node scripts/check-e2e.mjs
# ledger amendment 后（.tmp/c-photo-refreeze.mjs 已执行）
npm run check:b1
node scripts/validate-b-gate.mjs --report evidence/b6-b-gate-report.json --budget evidence/b6-budget-report.json
```
