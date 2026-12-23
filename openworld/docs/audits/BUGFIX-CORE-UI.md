# BUGFIX A · CORE / STATE / INPUT / SAVE / SETTINGS / UI（task-139）

> 修复者：bugfix-core-ui · 2026-12-21 08:00–08:40 +08
> 依据：`docs/audits/REVIEW-CORE-UI.md` 的 P1/P2（CUI-01 … CUI-08）
> 性质：源码修复 + 回归测试。未做 gate 重绑，未用 git；不触碰其它线的修复文件。
> 行号基于合并 bugfix-world-audio 后的 `src/game/app.ts`（F96C4E671C8038E9，257343 B）；W24 之后 app.ts 变为 06BC3FF6D5C383B8（273984 B），行号再变、CUI 标记与逻辑均在（见 §2 末『W24 后复验』）。
> app.ts 与 bugfix-world-audio（task-140）分时窗口修改（我先改完、验证、发『app.ts 窗口结束』后才交给他）。

---

## 0. 结论

| ID | 严重度 | 状态 | 一句话修复 | 回归证据 |
|---|---|---|---|---|
| CUI-01 | P1 | ✅ 已修 | keydown 先看 `e.target`：可编辑控件/原生表单控件整键交还浏览器；Tab/Space/Arrow 只在 pointer lock 时 preventDefault；dialog Tab 恢复浏览器默认 | unit 6 + e2e `A.*` |
| CUI-02 | P1 | ✅ 已修 | 同上（听山输入框里输入 `u` 不再触发全局热键）；面板关闭时 blur 焦点，避免聚焦隐藏 input 把后续热键吃掉 | e2e `A.audioGuideStaysOpenOnU` 等 |
| CUI-03 | P2 | ✅ 已修 | `SettingsService` 默认存储改为 `safeLocalStorage()`；`main.ts` 对 `new OpenWorldApp()` 加 try/catch 并显示 `#fatal-layer` | unit + e2e `B.*` |
| CUI-04 | P2 | ✅ 已修 | playtime 改为「读档基线 + 本次页面会话」，不再用 `performance.now()/1000`；单调不回退 | e2e `C.playtime*` |
| CUI-05 | P2 | ✅ 已修 | `persistProgress` 返回真实写入结果；失败时 toast + `lastSaveError`，暂停菜单备注如实显示「保存失败」，不再假成功 | e2e `D.*` |
| CUI-06 | P2 | ✅ 已修 | 恢复 s 前比对 `worldVersion === worldDb.manifest.contentHash`；不匹配不传送，保留 flags/stamps，标题屏给一次性提示 | e2e `C.mismatch.*` / `C.match.*` |
| CUI-07 | P2 | ✅ 已修 | `onKey` 顶部 + `photoEnter` 加 `stationArrivalPhase !== 'idle'` 守卫；到达演出期间热键全部忽略（Skip 由 cine capture 自己处理） | e2e `E2.*` |
| CUI-08 | P2 | ✅ 已修 | `body.photo-mode #audio-guide-fab{display:none!important}` + `AudioGuidePanel.canOpen` 否决 + `audioGuideToggle` 状态守卫 | e2e `E1.*` |
| CUI-14 | P3（顺手） | ✅ 已修 | `restorePlayerAtS` 里补 `travelGuard?.resetSafe()` | 静态 + 既有 guard 测试 |

不在本 task 范围、未改：CUI-09、CUI-10、CUI-11、CUI-12、CUI-13、CUI-15、CUI-16、CUI-17、CUI-18（P3，留给后续）。

---

## 1. 逐项修复

### CUI-01（P1）+ CUI-02（P1）— 全局 keydown 吞键 / 听山输入框打 u 关面板

**根因**：`DesktopInput` 的 window keydown 对 Tab/Space/Arrow 无条件 `preventDefault()`，并把所有 keydown 送进 `onKey`，不看事件目标。文本输入因此丢了空格/方向键/Tab；听山输入框的 `u` 被 `audioGuidePanel.isOpen() → KeyU → toggle(false)` 吃到。

**修复**：
- `src/game/input.ts:48` 新增 `isEditableKeyboardTarget(target)`：`input / textarea / select / contenteditable`（含 `isContentEditable` 继承、`closest()`）→ true。纯结构判定，可无 DOM 单测。
- `src/game/input.ts:87-92`：
  - `isEditableKeyboardTarget(e.target)` → `return`（不 preventDefault、不 `down.add`、不调 `onKey`）；
  - `ctrlKey / metaKey / altKey` → `return`（把浏览器/系统快捷键还给浏览器；Shift 不受影响）；
  - 仅当 `document.pointerLockElement === this.target` 时，才对这些键 `preventDefault()`（Tab/Space/Arrow）。对话/设置/存档/地图等 dialog 里 Tab 走浏览器默认焦点移动、Space 走按钮/复选框/滑块的原生语义；游戏 pointer lock 期间行为与原来一致。
- `src/ui/audioGuidePanel.ts:275`：`close()` 时若焦点还在面板内则 `blur()`。Chrome 不会因 `display:none` 自动 blur（实测 `document.activeElement` 仍是隐藏 input/select），不 blur 的话下一次 Esc / U 会落在隐藏控件上被 editable 短路吃掉。
- `src/ui/audioGuidePanel.ts:250`：`open()` 增加 `canOpen` 否决（配合 CUI-08）。

**验证**（`tests/core-ui-fixes-e2e.mjs` 场景 A，真实 `page.keyboard`）：
- 打开听山 → focus `#ag-ai-input` → type `hello world` → 值 `hello world`（不是 `helloworld`）；再 type `u` → 值 `hello worldu` 且 `audioGuide().open === true`；ArrowLeft 后 `selectionStart` 从 12 → 11（光标移动，不是相机）。
- 输入框内 Esc：面板关闭且 screen 仍 playing；**再按一次 Esc → paused**（验证 blur 修复，隐藏控件不再截获）；再 Esc 回 playing。
- 暂停 → 设置：focus `#settings-highcontrast` 按 Space → `highContrast` false→true 且 checked 同步；focus `#settings-fov` 按 ArrowRight → `1.18 → 1.19` 且 settings.fov 同步；`#settings-close` 按 Tab → 焦点移到 dialog 内下一控件；`#settings-close` 按 Space → 面板关闭、回暂停菜单（此前 Space 无效）。

> 说明：设置面板原有的边界 Tab 陷阱（`onDialogKeyDown`）保留，只负责首尾循环；中间 Tab 现在真的能走浏览器默认焦点。

### CUI-03（P2）— localStorage getter 抛异常导致 app 构造崩、卡加载页

**修复**：
- `src/core/settings.ts:287`：新增 `safeLocalStorage()`（try/catch 读 `globalThis.localStorage`，与 `saveStore.getDefaultSyncStorage` 同思路）；`SettingsService` 默认参数改用 `safeLocalStorage()`（`:294`）。`load/save/hasSaved` 原有 try/catch 不动。
- `src/main.ts:111-124`：`new OpenWorldApp()` 包 try/catch；构造失败时 `showBootFailure(error)` 隐藏 `#load-layer`、显示 `#fatal-layer` 并写入失败原因（不再永远「正在入山…」）。`app.init()` 的 catch 保持原样；成功时 `__openworldApp` 仅在有 app 时挂。
- 其余 localStorage 访问点核对过：`saveStore.getDefaultSyncStorage`、`audioBus.defaultAudioStorage`、`audioGuidePanel.makeStorage`、`readActiveSlotId` 本来就有 try/catch，故只需修 settings。

**验证**：
- unit：把 `globalThis.localStorage` 定义成抛 `SecurityError` 的 getter → `safeLocalStorage() === null`、`new SettingsService()` 不抛、`load()` 返回 `DEFAULT_SETTINGS`、`save()` 不抛、`hasSaved() === false`。
- e2e B：`context.addInitScript` 覆盖 `window.localStorage` getter 为抛 `SecurityError` → 页面仍 `state().ready === true`、`__openworld` 存在、`#load-layer.is-hidden`、`#fatal-layer` 仍 hidden、`errors() === []`、settings 默认 fov 1.18；继续 `startForTest` + Esc 可暂停，暂停备注显示「保存失败：storage unavailable …」（内存模式优雅降级）。

### CUI-04（P2）— playtimeSec 不是累计时长

**修复**（`src/game/app.ts`）：
- 新增字段 `playtimeBaseSec / playtimeSessionStartedAt / playtimeSessionReady`（~L845，合并后 app.ts 行号）。
- `init()` 在 `activeSlotId` 确定后调用 `initPlaytimeSession()`（L917 → 方法 L2073）：读取当前槽的 `state.playtimeSec` 作为基线，记下 `performance.now()` 锚点。
- `persistProgress`（L2046-2051）：`playtimeSec = max(round(base + (now - anchor)/1000), 旧档 playtimeSec)` — 累计且单调，不会因读档/刷新倒退；顺手兼容「外部把旧档 playtime 改大」的情况（`max` 保留）。
- `restorePlayerAtS` / 切槽: 切槽通过整页 reload（既有 `scheduleSaveReload`）重新走 init，基线来自新槽。

**验证**（e2e C）：street 存档 seed（≈1s）→ 把存档 `state.playtimeSec` 改 4200 + 重算 checksum → reload → 再 `gameplaySave` → **4201**（≥4200，不再是 ~2）；等 1.2s 再存 → **4202**（会话内递增）；既有 `e-save-migration-e2e` 32/32 仍过（其 v1 旧档 playtime 42 未受影响）。

### CUI-05（P2）— 保存失败仍显示「已保存此程山行」

**修复**（`src/game/app.ts`）：
- `persistProgress(reason): boolean`（L2039）— 用 `saveService.saveSlot(...)` 的返回值判断成功与否；失败时记录 `lastSaveError = saveService.lastError ?? '存储空间不足'`，除 `pagehide` 外 `toast('保存失败：' + lastSaveError)`，返回 false；成功后清空 `lastSaveError`、返回 true。
- `saveFromPause()`（L2961）：`setPauseSaveNote(this.persistProgress('pause-menu'))`；`enterPause()`（L2948）与 pointerlockchange 的 `pointer-unlock` 存档（L1218）同样用 `setPauseSaveNote(...)`。
- 新增 `setPauseSaveNote(ok)`（L2965）：ok → 原「已保存此程山行 · 时间」；失败 → `保存失败：<lastError> · 进度未写入，可稍后重试「记下此程」`。
- `__openworld.gameplaySave`（L5275）：返回值改用 `persistProgress` 的 ok（失败时不再假 true）。
- 其它落盘点（stamp/quest/shop/dialogue 等）现在都会走失败 toast。

**未做（记录）**：审计提到的「`backedUp === false` 备份环 warning」没做 —— `SaveService.saveSlot()` 只返回 envelope，不暴露 `SaveSlotSaveResult.warnings`；为避免动 core/save 语义，本次仅保证错误可见。

**验证**（e2e D）：暂停后把 `Storage.prototype.setItem` 改成抛 `QuotaExceededError` → 点「记下此程」：备注为「保存失败：storage write failed: QuotaExceededError: quota exceeded …」且**不含「已保存」**；toast 含「保存失败」；localStorage 原串完全未变；`saveService.lastError` 有值。恢复 setItem 再点：备注回到「已保存此程山行 · HH:MM:SS」、revision 1→2、存档确实写入。

### CUI-06（P2）— worldVersion 写入但恢复时不校验

**修复**（`src/game/app.ts` initGameplay，L1306-1321）：
```ts
const sameRoute = saved !== null && saved.state.routeId === this.zone.id
const worldMatches = saved !== null && sameRoute && saved.state.worldVersion === this.worldDb.manifest.contentHash
if (worldMatches && saved !== null && !entryVistaGateSpawn && isFinite(s)) this.restorePlayerAtS(saved.state.s)
else if (sameRoute && !worldMatches && !entryVistaGateSpawn) this.worldVersionNotice = '旧版本存档：已回到起点，进度已保留'
```
- 不匹配时**只跳过 s 传送**；`savedState / savedTimeWeather / savedNpcSchedule` 仍按 sameRoute 恢复（flags、stamps、quests、gameplay 进度保留，和审计建议一致）。
- `worldVersionNotice` 在标题屏 `#start-load-note` 显示（`showStart()` L3313），下次保存会把 `state.worldVersion` 写成当前 contentHash。
- 当前 contentHash 从 `public/data/world.v2.json.contentHash` 读取：`7e4c5242ed684f3a`。

**现有测试适配**：`tests/e-save-migration-e2e.mjs` 的 legacy v1 fixture 原来写死 `worldVersion: 'world.v2'`（= 旧世界），修复后会（正确地）被判为旧世界而不还原 s，与它要测的「migrate 后 s 仍还原」冲突。已改为从 `public/data/world.v2.json` 读 `contentHash` 作为 fixture 的 worldVersion（同一条『当前世界』语义），其余断言不动。

**验证**（e2e C）：
- 种子 `s=1667 / worldVersion='OLD-WORLD-HASH-000' / gameplay.flags['cui06.keep']=true / gameplay.stamps=['stamp.cslice.guanmiao']` → reload：`state().s == 1654.6`（street 出生点，与 seed 1667 差 12.4 → 没传送）；`gameplay().state.flags['cui06.keep'] === true`；`journal.stampCount === 1`；`#start-load-note` 含「旧版本存档」。下一次 save 的 `worldVersion === 当前 contentHash`。
- 正向对照：把 worldVersion 改回当前 hash、s=1667 → reload → `state().s === 1666.6` 且无旧版本提示。
- 既有 `e-save-migration-e2e`（fixture 更新后）32/32 通过，其中 `migrat.boot.stateRestored — s=1666.6`。

### CUI-07（P2）— 站点到达演出期间热键未封锁

**修复**（`src/game/app.ts`）：
- `onKey(code)` 最前面（L3130）：`if (this.stationArrivalPhase !== 'idle') return`。到达期间所有游戏热键（P/U/L/R/V/…）忽略；Space/Enter/Esc 的「跳过」仍由 `StationArrivalCine` 的 window capture 处理器（`stopImmediatePropagation`）接管，行为不变。
- `photoEnter()`（L2996）加 `if (this.stationArrivalPhase !== 'idle') return false` 双保险（API 直调也拦住）。
- `audioGuideCanOpen()` 也要求 `stationArrivalPhase === 'idle'`（顺带防 U/API 在到达期间开听山）。

**验证**（e2e E2，默认 mainline，`enterStationCine('doumugong')`）：`phase==='reveal'` 且 `flightActive===true` 时按 `p` → 200ms 后 `screen==='playing'`、`photo().active===false`（不再进 photo）；按 `u` 也不开听山；等 arrival 结束 → 仍 playing；再按 `p` → 正常进入 photo；Esc 退出。

### CUI-08（P2）— 拍照模式没隐藏听山 fab

**修复**：
- `src/ui/audioGuidePanel.ts:725` CSS 增加 `body.photo-mode #audio-guide-fab { display: none !important; }`。
- `AudioGuidePanelOptions.canOpen`（L38）+ `open()` 否决（L250）；app 的 `initAudioGuide` 传 `canOpen: () => this.audioGuideCanOpen()`（L2092）。
- `audioGuideCanOpen()`（L2125）：只有 `playing|title`、`stationArrivalPhase === 'idle'`、`!photoController.active` 才可开。`audioGuideToggle(true)` 先查此守卫（L2116）；fab 点击走 `open()` 的 `canOpen` 否决。
- 既有的 `onOverlayScreenChange` 在 screen 非 playing/title 时 `audioGuidePanel.close()` 不动（覆盖 transition 进入 photo 的路径）。

**验证**（e2e E1）：`photoEnter()` 后 `getComputedStyle(#audio-guide-fab).display === 'none'`、rect 0×0；`audioGuideToggle(true) === false` 且 `audioGuide().open === false`；对隐藏 fab 调 `.click()` 也不会开；`photoExit()` 后 fab 显示恢复（`block`）、`audioGuideToggle(true) === true`。

### CUI-14（P3，顺手）— restorePlayerAtS 未重置 TravelGuard.last-safe

`restorePlayerAtS` 在 `this.snapshot = ...` 之后补 `this.travelGuard?.resetSafe()`（L1995）。和既有 `resetPlayer` / `teleportAtS` 的做法一致：读档传送后等第一 tick grounded 自然重建 safe，避免第一 tick 判定坠落把人拉回出生点。只影响 full route 的 guard 使能路径。

---

## 2. 测试与验证

### 新增
1. `tests/unit/coreUiFixes.test.mjs`（6 test）——无浏览器：
   - `isEditableKeyboardTarget` 识别 input/textarea/select/contenteditable/嵌套；
   - fake window/document 下 `DesktopInput`：editable 目标不进入 `onKey`、不 preventDefault、不写 `down`；Tab/Space/Arrow 只在 pointerLockElement===canvas 时 preventDefault；Ctrl/Cmd/Alt、repeat 不进 onKey；`resolveKeyCode` 仍生效；`dispose()` 移除监听；
   - `localStorage` getter 抛 SecurityError 时 `SettingsService` 安全构造/默认值/save 不抛；正常 storage 仍工作。
2. `tests/core-ui-fixes-e2e.mjs`（真实 vite dev :4180 + Chrome headless + playwright，5 个隔离 context）：
   - 场景 A（CUI-01/02） / B（CUI-03） / C（CUI-04+06） / D（CUI-05） / E1（CUI-08） / E2（CUI-07）；
   - 结果：**68/68 PASS**；报告：`evidence/core-ui-fixes-e2e.json`。

### 既有测试回归（重跑）
| 集 | 结果 |
|---|---|
| `npx tsc --noEmit` | ✅ 通过 |
| unit 子集（core, cPhotoSettings, cMapKeybinds, panoramaConfigUi, saveMigration, saveManager, b5Wiring, audioAutoGuide, coreUiFixes） | ✅ 150/150（W23 重烘前）→ ⚠️ 149/150（重烘后唯一失败 = cMapKeybinds 的 map data pin） |
| `tests/e-save-migration-e2e.mjs`（fixture 更新） | ✅ 32/32 |
| `tests/audio-experience-e2e.mjs` | ✅ 44/44 |
| `tests/b5-wire-e2e.mjs` | ✅ 40/40 |
| `tests/pano-w17-station-arrival-e2e.mjs` | ✅ 44/44 |
| `tests/c-slice-e2e.mjs` | ✅ 309/309（安静窗口、最终合并 app.ts） |
| `tests/f-save-ui-e2e.mjs` | ✅ 89/89（安静窗口、最终合并 app.ts） |
| `tests/core-ui-fixes-e2e.mjs`（合并后复跑） | ✅ 68/68 |
| 全量 `npm run test:unit` | ⚠️ 1037 tests / 1006 pass / 29 fail / 2 skip — 29 条全部是 W23 重烘 world 后的 world-derived pin 未对齐（见下），非 CUI 回归；CUI 相关子集 149/150（唯一失败 = `cMapKeybinds` 的 `map data: MAP_STATIONS mirrors` 同因） |

### 重跑说明（并发编辑环境）

验证期间有两条并发线在写 src，vite dev HMR 会在落盘时整页 reload，导致部分中间跑次出现与 CUI 无关的噪声：
- 08:06 全量 unit 跑时 `navigationLoader.ts` 正处在半改状态（`ReferenceError: cells is not defined`），6 个 navWorld 测试失败 → bugfix-world-audio 随后修好；
- 08:07 / 08:10 两次 c-slice-e2e 分别挂在 `extend.timeHudMatchesView`（时钟分钟边界竞态）与 `window.__openworld` 中途 undefined（HMR reload）；08:22 那次被 pano-p1-runtime 08:22:52 改 `landmarkRuntime.ts` 触发 reload（dialogue 4 条失败）——均与 CUI 改动无关；
- 08:10:51 bugfix-world-audio 将其 app.ts 窗口（257343 B，F96C4E671C8038E9）合入。等其『app.ts 窗口结束』、且 pano-p1-runtime 答应停写 src 的安静窗口内，在最终树复跑：
  - **c-slice-e2e 309/309 PASS**（38s）
  - **f-save-ui-e2e 89/89 PASS**（20s）
  - **core-ui-fixes-e2e 68/68 PASS**（31s，合并后复跑）
  - **e-save-migration-e2e 32/32 PASS**（世界 hash 变更后复跑仍过；fixture 动态读 contentHash）
- 08:19–08:20 pano-stair-research（task-141/W23）重烘了 world 数据（`public/data/world.v2.json` contentHash `7e4c5242ed684f3a` → `cc90fc39860a0282`；full-profile/v4 corridor glb 一起变）。此后全量 unit 出现 29 条 world-derived pin 失败（worldDatabase 期望旧 hash、nav manifest、map data、collider bake 等），CUI 子集 150→149（唯一失败 = `cMapKeybinds` 的 `map data: MAP_STATIONS mirrors`）。同一子集在 W23 重烘前是 150/150。属 W23 重烘尚未重 pin 的预期不一致，非本次改动；W23 线重冻后应恢复。

### W24 后复验（09:14）

pano-p1-runtime 的 W24 app.ts 窗口结束（最终 **06BC3FF6D5C383B8**，273984 B，09:08:13）。在最终树再次复验：
- `tests/core-ui-fixes-e2e.mjs` **68/68 PASS**（40s；evidence 已刷新）
- `tests/unit/coreUiFixes.test.mjs` **6/6 PASS**
- `npx tsc --noEmit` **exit 0**
- CUI 注释标记 26 行仍在（CUI-04/05/06/07/08/14 各处）；W24 改了 app.ts 行号，定位以函数名 / CUI 注释为准。

---

## 3. 改动文件清单

| 文件 | 说明 |
|---|---|
| `src/game/input.ts` | `isEditableKeyboardTarget`；keydown 可编辑短路 + modifier 跳过 + pointerlock 才 preventDefault |
| `src/core/settings.ts` | `safeLocalStorage()`；SettingsService 默认参数用它 |
| `src/main.ts` | `showBootFailure`；`new OpenWorldApp()` try/catch |
| `src/ui/audioGuidePanel.ts` | `canOpen` option；`open()` 否决；`close()` blur；photo-mode fab CSS |
| `src/game/app.ts` | CUI-04/05/06/07/08 + CUI-14（见 §1；函数清单：init, initGameplay, restorePlayerAtS, persistProgress, initPlaytimeSession, initAudioGuide, audioGuideToggle, audioGuideCanOpen, enterPause, saveFromPause, setPauseSaveNote, photoEnter, onKey, showStart, installEvents 的 pointerlockchange 回调, __openworld.gameplaySave） |
| `tests/unit/coreUiFixes.test.mjs` | 新增（6 tests） |
| `tests/core-ui-fixes-e2e.mjs` | 新增（68 checks） |
| `tests/e-save-migration-e2e.mjs` | fixture worldVersion 改为读取当前 `world.v2.json.contentHash` |
| `evidence/core-ui-fixes-e2e.json` | 新增 e2e 报告 |
| `package.json` | `test:unit` 追加 `tests/unit/coreUiFixes.test.mjs`；新增 `core:ui:e2e` script |

未改 gate 文件 / evidence 索引 / 其它 P3 相关源码。

### 指纹（sha256 前 16 位，修复后）

- `src/game/input.ts` 967999B0F2058D98（6859 B）
- `src/core/settings.ts` E9D5E38D5326E379（13306 B）
- `src/main.ts` 9EC5CA562410C65E（7624 B）
- `src/ui/audioGuidePanel.ts` B9F74E914E7AEB3C（40082 B）
- `src/game/app.ts` D832BEF5EA8FC4AB（252331 B，08:01:47，交接 bugfix-world-audio 前）→ 合并后 **F96C4E671C8038E9**（257343 B，08:10:51）
- `package.json` 3D40A517E7059AC1（8362 B）
- `tests/unit/coreUiFixes.test.mjs` 917940FD59C55C1F
- `tests/core-ui-fixes-e2e.mjs` A9A8DEE02355269F
- `tests/e-save-migration-e2e.mjs` 1C91D37FF5D49FA6

---

## 4. 未做 / 边界

- 只修 CUI-01..08（task 的 P1/P2）+ 顺手 CUI-14 一行；其余 P3（CUI-09…13、15…18）未动。
- CUI-05 备份环 `backedUp===false` warning 未做（`SaveService.saveSlot` 不返回写结果 warnings；本次以可见的失败消息为先）。
- CUI-17 通用 focus trap / 回焦：未做；本次仅做 `audioGuidePanel.close()` blur（CUI-01 的直接后果）。
- CUI-12 无障碍 textSize/reducedMotion：未动。
- `worldVersion` 不匹配时不做 s remap（按审计：回起点、保留进度）；等有显式迁移再做。
- 中文「旧版本存档」提示只在标题屏 `#start-load-note` 一次性显示；不额外弹 toast。
