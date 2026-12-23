# 代码审查 A · CORE / STATE / INPUT / SAVE / SETTINGS / UI

> 审查者：review-core-ui（team task-135） · 2026-12-21 07:46–08:30 +08
> 范围：`src/core/**`、`src/game/input.ts`、`src/game/app.ts`（state / input / save / settings / overlay 路径）、`src/ui/**`（设置、存档、拍照、听山、地图、按键）、`src/main.ts`。
> 性质：**只读代码审查**。未改任何仓库源码，未跑 gate，未重跑会写 evidence 的脚本。复现用临时脚本只写在仓库外 `D:/Temp/review-core-ui-probe*.mjs`。
> 基线（sha256 前 16 位；若哈希不符说明审查后代码已变，请先对齐）：`app.ts F7C9D6A12630E55A`（248,241 B）· `input.ts F6496286F38682D2` · `settings.ts C301F68553858643` · `saveStore.ts EE730AAFBD506625` · `saveService.ts 8D5A1251D3EDF3D7` · `saveMigration.ts 691DCB3A22770A14` · `settingsPanel.ts 2302F3F4103E20D6` · `saveManager.ts 387DE0EE4700E404` · `photoMode.ts 2627914F78F0939C` · `audioGuidePanel.ts FE22B2E412642C7E` · `keybindings.ts 593F0F3F9355714D` · `main.ts 290B169A06699A80`
> 复现环境：本机 vite dev `http://127.0.0.1:4180`（仓库 `.env.e2e` → VITE_E2E=1），Chrome（`C:/Program Files/Google/Chrome/Application/chrome.exe`）headless + Playwright 1.61.1，1440×900，每次全新 browser context。街道路由 `/?zone=street&quality=standard`（ready ≈ 1.7 s）；站点到达用默认 mainline（ready ≈ 5 s）。
> 已跑相关单测：`core / saveMigration / saveManager / cPhotoSettings / cMapKeybinds / panoramaConfigUi` 共 132 个，132 pass / 0 fail（`node --experimental-strip-types --test …`）。

---

## 0. 结论摘要（先看这里）

**共 18 条：P1 × 2 · P2 × 6 · P3 × 10。** 其中 **10 条已用真实浏览器/Node 实测复现**（标 ✅），其余为静态确认/风险（◻）。

| ID | 严重度 | 一句话 | 主位置 | 证据 |
|---|---|---|---|---|
| CUI-01 | **P1** | 全局 keydown 无差别 preventDefault：文本输入打不出空格，设置页 Space/方向键/Tab 全废 | `src/game/input.ts:65-70`、`src/game/app.ts:3053-3130` | ✅ 实测 |
| CUI-02 | **P1** | 听山「问山」输入框里打字，输入 u 会直接关掉整个面板 | `src/game/app.ts:3066-3069` | ✅ 实测 |
| CUI-03 | P2 | localStorage getter 抛异常时 app 构造即崩，加载页永远卡「正在入山…」且无 fatal | `src/core/settings.ts:286`、`src/main.ts:110` | ✅ 实测 |
| CUI-04 | P2 | playtimeSec 不是累计时长，而是 performance.now()/1000：读旧档后保存会倒退到几秒 | `src/game/app.ts:2017` | ✅ 实测 |
| CUI-05 | P2 | 保存失败完全静默：persistProgress 忽略返回值，暂停菜单照报「已保存此程山行」 | `src/game/app.ts:2010-2028`、`2892-2895` | ✅ 实测 |
| CUI-06 | P2 | worldVersion 写入但恢复时从不校验：旧世界存档的 s 仍被拿来传送 | `src/game/app.ts:1288-1297`、`2014` | ✅ 实测 |
| CUI-07 | P2 | 站点到达演出期间未封锁热键：按 P 可在飞览中进 photo，演出在 photo 状态下继续跑完 | `src/game/app.ts:2920-2943`、`3312-3327` | ✅ 实测 |
| CUI-08 | P2 | 拍照模式没隐藏「♪ 听山」浮动按钮：可在取景界面上打开听山面板（state 仍 photo） | `src/ui/audioGuidePanel.ts:711-721` | ✅ 实测 |
| CUI-09 | P3 | 关「昼夜流转」会连 tickTimeWeather 一起停掉 → 「天气变化」开着也永远不变化 | `src/game/app.ts:1434` | ◻ 静态（测试反而 pin 了该行为） |
| CUI-10 | P3 | 可重绑键位可占用未列入固定键的隐藏热键（H/B/L/O/U/F3），原功能静默失效 | `src/ui/keybindings.ts:56-62` | ✅ Node 实测 |
| CUI-11 | P3 | 重绑后 HUD / 标题屏的按键提示仍是硬编码旧键 | `src/main.ts:45`、`src/game/app.ts:4215-4218` | ◻ 静态 |
| CUI-12 | P3 | 无障碍设置只生效一半：textSize 只管 4 个弹层，reducedMotion 只管 CSS 不管飞览 | `src/ui/settingsPanel.ts:208-210` 等 | ◻ 静态 |
| CUI-13 | P3 | PhotoController.dolly 的垂直范围是死代码：y 永远不变 | `src/ui/photoMode.ts:177-195` | ◻ 静态 |
| CUI-14 | P3 | 读档传送 restorePlayerAtS 未重置 TravelGuard.last-safe，保底点仍是出生点 | `src/game/app.ts:1026-1028`、`1958-1973` | ◻ 静态 |
| CUI-15 | P3 | begin() 的 requestPointerLock 拒绝没有 catch → unhandledrejection；状态已 playing 但没锁 | `src/game/app.ts:3167`、`1178` | ✅ 实测 |
| CUI-16 | P3 | 备份恢复（heal）后的第一次保存向备份环写入重复条目，挤掉最旧的第三份备份 | `src/core/saveService.ts:222-226`、`src/core/saveStore.ts:650-652` | ◻ 静态推导 |
| CUI-17 | P3 | 多个 aria-modal 对话框没有 focus 入口/焦点陷阱/关闭后回焦（存管、听山、地图、入场总览） | `src/ui/saveManager.ts:526-564` 等 | ◻ 静态（部分受 CUI-01 影响） |
| CUI-18 | P3 | 小项：mapData.ts.new 孤儿文件；地图 SVG 节点键盘不可达；监听器/dispose 不清理 | `src/ui/mapData.ts.new`、`src/ui/mapPanel.ts:196` | ◻ 静态 |

**建议修复顺序**：CUI-01/02（输入过滤，一处改动治两片）→ CUI-03（启动健壮性）→ CUI-04/05（存档可信度）→ CUI-06/07/08（状态/数据一致性）→ 其余。

**没有发现 P0**。值得肯定的地方：saveStore 的 v1→v2 迁移 / checksum / 备份环 / 导入校验边界写得很严（132 单测全过）；GameRoot 的 NEXT 表和实际迁移路径逐条对过，没发现非法转换；pointerlock 丢失自动暂停对 map/journal/shop/听山/tour/entryVista 的豁免基本齐全；keybind 的 canonical 映射在「把两个键对调」时也自洽。

### 严重度口径
- **P0** 阻断启动或核心路径且无法绕过。
- **P1** 主路径功能/输入/无障碍大面积失效，或数据可信度严重受损。
- **P2** 常见边界下的状态/数据不一致，用户可感知，有绕过。
- **P3** 低概率、数据卫生、次要无障碍/文案/死代码。
- ✅ 实测 = 本机 Chrome 真跑或 Node 直跑；◻ 静态 = 代码推导（未单独跑浏览器）。

---

## 1. P1

### CUI-01 [P1] 全局 keydown 无差别 preventDefault：文本输入打不出空格，设置页的 Space / 方向键 / Tab 全部失效

**位置**
- `src/game/input.ts:65-70` —— window 的 `keydown`：第 66 行对 Tab / Space / 所有 Arrow 无条件 `e.preventDefault()`；第 70 行对所有 keydown 调 `this.onKey(resolve(e.code))`，不看 `e.target`、不看是否有对话框。
- `src/game/app.ts:3053-3130` —— `onKey()` 同样不区分「正在输入文本 / 正在操作原生控件」。
- `src/ui/audioGuidePanel.ts:180`（`#ag-ai-input` 文本框）、`223-225`（面板只对 Escape 调 stopPropagation）。
- `src/ui/settingsPanel.ts:553-563` —— 对话框的 Tab 陷阱只在「焦点已在首/尾/框外」时手动 `focus()`；普通 Tab 本应靠浏览器默认行为，但被 input.ts:66 的 preventDefault 吃掉。
- `src/ui/saveManager.ts:526-564` —— 没有自己的 Tab/keydown 处理。

**实测（✅ Playwright，dev :4180，1440×900）**
1. 打开听山：`__openworld.audioGuideToggle(true)` → focus `#ag-ai-input` → `page.keyboard.type('hello world')` → `inputValue === 'helloworld'`。**空格被吞。**
2. 打开设置（`page.click('#settings-open-btn')` → screen=paused，panelOpen=true）：
   - focus `#settings-highcontrast` → `keyboard.press('Space')` → `settings.highContrast === false`（未切换；`checked === false`）。
   - focus `#settings-fov`（range）→ `keyboard.press('ArrowRight')` → value 仍 `1.18`、settings.fov 仍 `1.18`。
   - focus `#settings-close` → Tab ×2 → `document.activeElement.id` 仍是 `settings-close`（Tab 不移动焦点）。
   - focus `#settings-close` → Space → `settings().panelOpen === true`（未触发按钮）；改按 Enter → `false`（关闭）。即「Space 激活按钮」也没了，Enter 还行。

**影响**
- 所有文本框输入空格 / 方向键移光标 / Tab 切焦点都失效（听山「向导游提问」、接口地址、模型、API Key；以及 IME 候选确认常用 Space 的场景很可能一并被打断）。
- 设置对话框的复选框、滑块、select、按钮：Space、方向键均不能用，Tab 不能移动焦点 → 纯键盘用户几乎无法操作设置（这是 `aria-modal` 的设置页）。
- 同样的 Tab 被吃也发生在存档管理、音频指南、地图等所有 `aria-modal` 对话框。

**建议**
- 在 `DesktopInput` 的 keydown 最前面加可编辑目标短路（建议 `e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable="true"]')` → return），不要把原生键盘语义吞掉；`isContentEditable` 也要覆盖；`onKey` 入口也做同一判断（或在 keydown 处不调 onKey）。
- 只在「确实消费了该键」时 `preventDefault()`；Tab/Space/Arrow 的 `preventDefault` 只对 `document.pointerLockElement === canvas` 的 gameplay 生效；对话框打开时由对话框自己处理 Tab 陷阱与按键。
- 设置页的 Tab 陷阱要写成 window 级 capture 并 `preventDefault` 后自己 step 到下一个可聚焦元素（或者让浏览器默认 Tab 工作 + 用 `inert` 做焦点约束）。
- 回归测试请用 `page.keyboard.press/type` 而不是 `page.fill`（现有 audio e2e 用 fill，直接绕过 keydown，所以没抓到，见 §5）。

---

### CUI-02 [P1] 听山「问山」输入框里打字，输入 u 会直接关掉整个面板

**位置**
- `src/game/app.ts:3066-3069`：`if (this.audioGuidePanel?.isOpen()) { if (code === 'Escape' || code === 'KeyU') this.audioGuideToggle(false); return }` —— 优先级高于其它分支，且没有检查事件目标是否可编辑。
- `src/game/input.ts:70`：所有 keydown 都会无条件 `onKey`（见 CUI-01）。
- `src/ui/audioGuidePanel.ts:180` 是 `<input id="ag-ai-input" type="text">`；`223-225` 的 root keydown 只对 Escape 调 stopPropagation。

**实测（✅ probe1）**
- 打开听山 → focus `#ag-ai-input` → 输入 `hello world` 得 `helloworld` → 再输入 `u` 后：`window.__openworld.audioGuide().open === false`（整块面板被关掉，输入值停在 `helloworld`）。
- 输入 `ab cd` → `helloworldabcd`（空格依旧被吞，见 CUI-01）。

**影响**
- 用户问导游的时候只要问题里含字母 u（拼音输入里 u 极常见、英文、API Key 几乎必有 u）面板就闪关；文本输入框基本不可用。
- `U` 是听山开关的全局热键；这条把「输入 u」和「按 U 开/关听山」混为一谈。同源问题也会让 M / P 等在其它可输入控件的场景触发游戏动作（当前仅听山有文本框，所以先炸在这里）。

**建议**
- 与 CUI-01 同一修法：可编辑目标短路（input/textarea/select/contenteditable）时完全不进入 `onKey` 的全局热键分支；听山自己的 Escape 由输入框 keydown 内自己处理。
- 额外把 `onKey` 的 `KeyU` 分支限制到非可编辑目标；不要用「面板已开就整键盘只剩 Esc/U」的二值判断。
- 回归：在 `#ag-ai-input` 里键入 u，断言输入值含 u 且 `audioGuide().open === true`。

---

## 2. P2

### CUI-03 [P2] localStorage getter 抛异常时 app 构造即崩：加载页永远「正在入山…」，fatal 也不显示

**位置**
- `src/core/settings.ts:286`：`constructor(storage: Pick<Storage, 'getItem' | 'setItem'> | null = globalThis.localStorage ?? null)` —— 默认参数在 try 之外读取 `globalThis.localStorage`。默认构造在字段初始化时立即执行。
- `src/game/app.ts:730-731`：`private settingsService = new SettingsService()` / `private settings = this.settingsService.load()`。
- `src/main.ts:110-111`：`const app = new OpenWorldApp()` 外层没有 try/catch；`app.init().catch(...)` 接不到构造期的异常。
- 对照正确写法：`src/core/saveStore.ts:83-91` 的 `getDefaultSyncStorage()` 已用 try/catch 包住 `globalThis.localStorage`。

**实测（✅ probe3）**
- 新 context 用 `context.addInitScript` 把 `window.localStorage` 的 getter 改成抛 `DOMException('Access denied by privacy settings', 'SecurityError')`（等价 Chrome「屏蔽所有 Cookie」/受限 iframe）。
- `goto('/?zone=street&quality=standard')`，等 8 s：
  - pageerror: `SecurityError: Access denied by privacy settings`；
  - `typeof window.__openworld === 'undefined'`；
  - `#load-layer` 仍可见、`#load-phase === '正在入山…'`；`#fatal-layer` 仍是 `is-hidden`；控制台无其它提示。

**影响**
- 隐私设置 / 第三方存储被禁的浏览器上，整站永久白屏加载中，没有错误文案。saveStore 早已有 storage 不可用的优雅降级（返回 null → 内存存档），但 settings 的构造把这层兜底绕过去了。

**建议**
- `SettingsService` 构造默认值改成 `safeLocalStorage()`（try/catch 返回 null），与 `getDefaultSyncStorage` 共用同一个 helper；`load/save/hasSaved` 已有 try/catch，可继续用。
- `main.ts` 在 `new OpenWorldApp()` 外包 try/catch，构造失败时至少 `showFatal`（或静态 HTML 里先显示「请允许本站使用本地存储」）。
- 加一个单测：`Object.defineProperty(globalThis, 'localStorage', { get() { throw ... } })` 时 `new SettingsService().load()` 返回默认值；再补一个 init script e2e。

---

### CUI-04 [P2] playtimeSec 不是累计时长而是当前页 performance.now()/1000：读 70 分钟旧档再保存 → 变回 2 秒

**位置**
- `src/game/app.ts:2017`：`state.playtimeSec = Math.round(performance.now() / 1000)`（`persistProgress` 内；上一行刚用 `previous.state` 读到了旧档的 playtimeSec，下一行直接覆盖）。
- 消费端把它当「游玩时长」：`src/ui/saveManager.ts:46-54`（`formatPlaytime`，`287` 显示「时长 …」）、`saveStore.ts:330/688` 的 summary/backups 也是同一字段。
- `src/core/saveMigration.ts:213` 初始 `playtimeSec:0`。

**实测（✅ probe5，street）**
1. ready 后 `gameplaySave('probe-before')` → 读 `state.playtimeSec === 2`。
2. 把 `state.playtimeSec` 改为 `4200`，用 `saveStateChecksum` 重算 checksum 后写回 localStorage（模拟读入一份已玩 70 分钟的档）。
3. 调 `gameplaySave('probe-after')` → 读回 `playtimeSec === 2`，`reason === 'probe-after'`。
4. 换路径也一致：玩家一刷新页面（performance.now() 归零），下一次任何 `persistProgress`（对话结束 / 盖印 / 暂停 / pagehide）都会把时长写回「加载后秒数」。

**影响**
- 「时长」显示与备份环的 playtimeSec 完全不可信（读档越频繁越短）；无法做「累计游玩 10 小时」之类的玩家向统计。与字段名 / 存档 UI「时长」的语义直接冲突。
- 另一种读法若是「本次页面会话秒数」，那不该叫 playtime 并写进存档；无论如何现在都是错的。

**建议**
- 维护 `sessionStartAt` 与 `playtimeBaseSec`：`initGameplay` 从 `saved.state.playtimeSec` 初始化 base，`persistProgress` 写 `Math.round(playtimeBaseSec + (performance.now() - sessionStartAt)/1000)`；读档后不要立即写脏值。
- 在 SaveSlotStore / migration 测试里加一条「load 4200 → save → playtimeSec >= 4200」的断言；加 playtimeBase + session 的边界（切槽 / reload）案例。

---

### CUI-05 [P2] 保存失败完全静默：persistProgress 忽略返回值，暂停菜单仍提示「已保存此程山行」

**位置**
- `src/game/app.ts:2010-2028`：`persistProgress()` 返回 `void`；`this.saveService.saveSlot(...)` 的 `SaveSlotSaveResult`（ok、error）被丢弃，`lastError` 从未反馈给 UI。
- `src/game/app.ts:2892-2895`：`saveFromPause()` 调 `persistProgress('pause-menu')` 后无条件 `setSaveNote('已保存此程山行 · ' + new Date().toLocaleTimeString())`。
- `src/ui/settingsPanel.ts:662`：默认文案「暂歇时，已为你记下山行进度。」也是无条件显示。
- 其它落盘点（`app.ts:1354/1369/1373/1375/1587` 等）同样不检查 `saveSlot` 的失败。

**实测（✅ probe5，street）**
1. ready → `startForTest()` → `Escape` → screen=paused。
2. 记录 `localStorage['shuyou-ts.save.v1']` 快照；把 `Storage.prototype.setItem` 临时改成抛 QuotaExceededError（模拟配额满/隐私模式写失败）。
3. `page.click('#pause-save-btn')` → `#pause-save-note` 文案变成「已保存此程山行 · 07:51:52」；但 localStorage 原始串**完全没变**（before === after），无 toast 也无任何错误提示。
4. 此时 `saveService.lastError` 有值（saveSlot 设置过），但 app 没有读取它展示。

**影响**
- localStorage 配额满（存档含 gameplay/timeWeather/npcSchedule，单档几十 KB 起，反复存档 + 3 份备份会持续涨）或隐私模式下，用户点「记下此程」看到「已保存」，实际丢档。属于假成功提示，数据损失风险。
- pagehide 自动存档失败更是完全没有路径让用户知道。

**建议**
- `persistProgress(reason): SaveSlotSaveResult | null` 返回结果；`saveFromPause` 只在 `ok` 时写「已保存」，失败时 `setSaveNote('保存失败：' + (saveService.lastError ?? '存储空间不足'))` + toast；其它调用点至少切换一下 `#pause-save-note`。
- `persistProgress` 里对 `saveSlot` 返回的 `result.backedUp === false && backupRingSize>0` 也给出 warning（目前只存了 warnings，没展示）。
- 测试：把 setItem 或 localStorage 写满后点击保存，断言文案含「失败」且不出现「已保存」；再补一次成功恢复的对照。

---

### CUI-06 [P2] worldVersion 写入但恢复时从不校验：旧世界（旧 contentHash）的存档仍按其 s 传送

**位置**
- `src/game/app.ts:2014`：`state.worldVersion = this.worldDb.manifest.contentHash` 每次保存都写。
- `src/game/app.ts:1288-1297`：恢复只看 `const sameRoute = saved !== null && saved.state.routeId === this.zone.id`；随后 `restorePlayerAtS(saved.state.s)` 和 gameplay/timeWeather/npcSchedule 都按 sameRoute 恢复，worldVersion 从未参与判断。
- `src/core/saveMigration.ts:236`：worldVersion 只校验「非空字符串」。
- 全仓 worldVersion 除写入/校验/迁移归一化外无其它消费点（grep 确认）。

**实测（✅ probe6）**
- 新 context 的 `addInitScript` 预置一份合法 v2 存档：`routeId:'street'`、`s:1667`、`worldVersion:'OLD-WORLD-HASH-000'`、正确 checksum。
- 打开 `/?zone=street&quality=standard` → ready(title) → `state().s === 1666.6`（旧 s 被还原了）；此时 localStorage 的 state.worldVersion 仍是 OLD 值（下一次 persist 才会被改写）。
- 对照：正常当前 world hash 为 `7e4c5242ed684f3a`（启动时 gameplaySave 写出的值）。

**影响**
- 世界数据/路线几何/站点锚点一改（这批任务里改过多次：W9 terrain、W16 台阶、W22 入口…），旧档还是会被拿来还原旧 s。轻则落点错位/嵌进模型，重则瞬移到崖外触发 fall 恢复。
- 同一个 routeId 下 sMax / 站点位置都可能变，`Math.max(0, Math.min(guide.sMax, s))` 的 clamp 只是数值保护，不代表语义还成立；gameplay 里的区域锚点（interaction.s / reach region）也随之错位。
- contentHash 存了却没人读，属于「看似有版本校验、实际没有」。

**建议**
- `initGameplay` 里加 `const worldMatches = saved.state.worldVersion === this.worldDb.manifest.contentHash`；不匹配时**不要** `restorePlayerAtS`（存档 flags / stamps / 任务仍可保留），并给一次性提示「旧版本存档：已回到起点，进度已保留」。
- 若需要真迁移，就写显式 worldVersion → s remap（按 station id 重定位），一并写 migrations 记录。
- 测试：worldVersion 不匹配时不还原 s；匹配时还原。

---

### CUI-07 [P2] 站点到达演出期间未封锁热键：按 P 可在飞览中进 photo，演出在 photo 状态下继续跑完

**位置**
- `src/game/app.ts:2920-2943`（photoEnter）没有 `stationArrivalPhase !== 'idle'` 的检查（作为对照，`openMap` 在 `2327` 有 `if (this.stationArrivalPhase !== 'idle') return false`）。
- `src/game/app.ts:3093-3096`：`if (this.gameRoot.state === 'playing') { if (code === 'KeyP') { this.photoEnter(); return } }`。
- `src/ui/stationArrivalCine.ts:179-187`：window capture 的 `onKey` 只拦 Space / Enter / Escape；P、U、L、R、V… 照样到 app.onKey。
- `src/game/app.ts:3312-3327`：`frame()` 的 `if (this.stationArrivalFlight) … else if (this.gameRoot.state === 'photo') this.applyPhotoCamera()` 顺序 → flight 在 photo 期间仍覆盖相机。
- 旁证：`src/game/app.ts:4715` 的 `tourEnterStation` 里有 `if (this.gameRoot.state === 'photo') this.photoExit()`；在更早的 veil 阶段按 P 会被这句瞬间 photoExit 掉（状态闪一下又回 playing）。

**实测（✅ probe7b / 7c，默认 mainline）**
- 7c：`__openworld.startForTest()` → 启动 `__openworld.enterStationCine('doumugong')`（mode:'tour'）→ 等 `stationArrival().phase === 'reveal'` 时 `page.keyboard.press('p')`：
  - 150 ms 后：`{phase:'reveal', active:true, screen:'photo', photo:true, flightActive:true}`；
  - 等 arrival 的 promise resolve 后再看：`{phase:'idle', active:false, screen:'photo', photo:true, result:{ok:true, stationId:'doumugong', mode:'tour', …}}` —— 演出结束时整个界面还停在 photo；
  - 再按 Esc → `screen:'playing', photo:false`。
- 7b：在 veil 阶段（t+250ms）按 P，稍后看到 screen 仍是 playing —— 是 photoEnter 进去了又被 `tourEnterStation` 的 photoExit 弹回，形成隐式状态抖动。
- 类似未封锁的还有 KeyU（此时 audioGuide 可开在到达演出之上）、KeyL（entryVistaOpenOverview）、KeyR（resetPlayer）等，都在 `entryVistaOwns()` 为 false 的时段生效。

**影响**
- 状态机交叠：photo 的相机由 `applyPhotoCamera()` 驱动，但 flight 分支优先 → 取景界面显示的是飞览相机；站点名/rail 的 arrival 覆盖层还在最上层；photoUi 的按钮被盖住。结束之后 screen==='photo' 与用户预期（到达即步行）不符。
- veil 阶段的 P 造成 photo→photoExit 的闪烁；其它热键还可能破坏到达落点/看景相机。

**建议**
- `onKey` 最前面（在 entryVista 之后、其它分支之前）加 `if (this.stationArrivalPhase !== 'idle') return`（StationArrivalCine 的 capture 已经处理了 Space/Enter/Esc 的 skip）。或者至少给 photoEnter 加 `if (this.stationArrivalPhase !== 'idle') return false`，并同样限制 U / L / R / V。
- `tourEnterStation` 里的 `if (state === 'photo') photoExit()` 保留可以，但不应被键盘在演出中触发到。
- 回归：在 reveal 阶段按 P 断言 screen 仍 playing；arrival 结束后再按 P 能进 photo。

---

### CUI-08 [P2] 拍照模式没隐藏「♪ 听山」浮动按钮：可在取景界面上打开听山面板（state 仍 photo）

**位置**
- `src/ui/audioGuidePanel.ts:711-721` 的 `#audio-guide-fab` 是 `position: fixed; z-index: 36`；CSS 只藏 `#audio-guide-layer.is-hidden`，**没有** `body.photo-mode #audio-guide-fab` 的规则。station-arrival-active 会藏它，photo-mode 不会。
- `src/ui/photoMode.ts:285`：`body.photo-mode #hud-root, body.photo-mode #gameplay-root { display: none !important; }`（fab 不在两者之内）。
- `src/game/app.ts:2844-2856` `onOverlayScreenChange` 只在 screen 非 playing/title 时关听山；进入 photo 的瞬间 fab 已在层上，点击 fab → `AudioGuidePanel.open()` 直接执行（app 的 audioGuideToggle 有 onOpen 回调，但没有状态校验），screen 不会变。

**实测（✅ probe4，street）**
- `photoEnter()` 返回 true → `state().screen === 'photo'`。
- `#audio-guide-fab`：`display:block, visibility:visible, rect [1351.2, 16, 68.8, 30.1]`；`document.elementFromPoint(center)` 命中 `audio-guide-fab` —— 它盖在 `#photo-layer`（z-index 15）之上。
- `page.click('#audio-guide-fab')` 之后：`{screen:'photo', agOpen:true, photoActive:true}` → 听山面板（z 46）盖住取景界面，photo 状态没退。

**影响**
- 拍照模式的「干净取景」被一个浮动的听山按钮破坏；点进去后相机、HUD 状态与覆盖层（photo-layer / audio-guide-layer）叠在一起；Esc 先关听山再退拍照，层级语义混乱。
- 与 CUI-07 同属「overlay 状态没有相互排斥」的一类。

**建议**
- 加 CSS `body.photo-mode #audio-guide-fab { display:none !important; }`（以及 body.photo-mode 下的 toast / 其它浮动元素检查）。
- photo 时 onOverlayScreenChange 强制 close 听山；AudioGuidePanel.open / audioGuideToggle 入口加状态守卫（只在 playing/title 可开）。
- 回归：photoEnter 后断言 fab 的 computed display === none；点击那个点不会打开听山。

---

## 3. P3

### CUI-09 [P3] 关「昼夜流转」会连 tickTimeWeather 一起停掉 → 「天气变化」开着也永远不变化

- 位置：`src/game/app.ts:1434` —— `if (this.settings.timeCycleEnabled !== false) this.gameplay.tickTimeWeather(FIXED_DT)`；`syncWeatherVisual()` 也在同一个 if 块里（1435-1436）。`tickTimeWeather` 是天气状态机（雨/雾/雪切换、wetness 衰减）的唯一推进点（`src/world/timeWeather.ts:1025`；另一处 `gameplayController.ts:402-405` 的 `advance` 只被 simulate() 调用）。
- 设置 UI：`src/ui/settingsPanel.ts:284-285` 两个 checkbox 的文案互相独立 —— 「昼夜流转（关：定格白昼 10:00，天色长明）」「天气变化（关：常晴，不再雨雾雪）」。但关掉前者时 weatherEnabled 仍为 true、weatherSettingForcedClear 仍为 false，UI 的 panoLiveLine 还会显示「天气 流转」。
- 复现：`settingsUpdate({timeCycleEnabled:false, weatherEnabled:true})` → `gameplayTimeWeather().clockText === '10:00'` 且始终不动；等多久 weather 都不会切换（天气 tick 被同一个 if 跳过）。
- 反向不一致：`simulate()` 走 `gameplayController.advance()` 时又无条件 `tickTimeWeather`（无视 timeCycleEnabled），交互路径与 simulate 路径行为不同。
- 注意：`tests/unit/panoramaConfigUi.test.mjs:232` 用源码字符串 pin 了 `if (timeCycleEnabled !== false) tickTimeWeather`，说明这可能是「当时就这样写」；但用户向文案并未告知该耦合。建议至少改文案「关：定格白昼 10:00（天气也会停止变化）」，更好的做法是把「冻结时钟」和「冻结天气」解耦（tick 天气但仍把 clock 固定；或给 tickTimeWeather 加 freezeClock 参数）。
- 严重度 P3：不崩不丢档，但设置项的实际行为与标签不符。

---

### CUI-10 [P3] 可重绑键位可以占用隐藏热键（H/B/L/O/U/F3），原功能静默失效

- 位置：`src/ui/keybindings.ts:56-62` 的 FIXED_KEY_CODES 只有 Esc/Enter/Space/WASD/C/Shift/方向键/Digit1-9；`69-78` 的 keybindRejectReason 因此对 KeyH / KeyB / KeyL / KeyO / KeyU / F3 全部放行（BINDABLE_CODE_RE 覆盖 Key[A-Z] 和 F1-F12）；`settingsPanel.ts:224` 的状态提示也只列了「Esc / WASD / Shift / 空格 / 方向键 / 1–9 为固定操控键」。
- 这些键在 app.ts 里有硬编码的全局行为：KeyU（听山 3091）、KeyH（观相 3109-3110）、KeyB（跪拜 3111-3112）、KeyL（御道鸟瞰 3083）、KeyO（岱宗胜景 3084）、F3（山行数据 3092）。
- 实测（✅ Node）：`assignKeybind({...DEFAULT_KEYBINDS}, 'journal', 'KeyH')` → `{ok:true, changed:true}`；`assignKeybind(..., 'map', 'KeyU')` → `{ok:true, changed:true}`。
- 后果：用户把「山行手记」绑到 H 之后，按 H 触发的是 `resolveKeybindCode → 'KeyJ' → journal`，观相再也不可用；绑到 U 则听山被劫持。UI 不会警告「此键与隐藏功能冲突」，也没有地方能改回来（除非重置）。
- 建议：把 KeyH/KeyB/KeyL/KeyO/KeyU/F3 也并入 FIXED_KEY_CODES（报 reserved）；或把它们正式列入 KEYBIND_META 可重绑表。同时把 KEYBIND_STATUS_HINT 与 `keybindings.ts:9-10` 的固定键清单改成真实清单。
- 严重度 P3：需用户恰好把动作绑到这些字母才触发，但一旦触发是静默丢功能。

---

### CUI-11 [P3] 重绑后 HUD / 标题屏的按键提示仍是硬编码旧键

- 位置：`src/main.ts:45` 的 `<p class='keys'>… V 视角 … U 听山 … M 地图 … P 留影 … Esc 暂歇` 是静态 HTML；`src/game/app.ts:4215-4218` 的 `#hud-hint` 写死 V/U/M/Esc，并且拼了 `O 岱宗胜景 / L 御道鸟瞰`；`src/ui/audioGuidePanel.ts:133` 的 fab title 固定「（U）」、`src/ui/settingsPanel.ts:389` 的 start hint 固定 P/U。
- 重绑后只有 `mapPanel.setKeyLabel`（app.ts:2782）和 `#photo-open-btn` 文本（2784）会更新；HUD hint、标题 `.keys`、听山 fab title 都还是旧键。
- 复现：`settingsUpdate({keybinds:{map:'KeyN'}})` → 地图按钮变「地图 N」，但 `#hud-hint` 仍写「M 地图」；标题页仍写「M 地图」「V 视角」「P 留影」「U 听山」。
- 建议：把 `#hud-hint` / 标题 keys 行切成由 keybinds 生成的 span（`keybindCodeLabel(s.keybinds.map)` 等），在 `applySettingsToRuntime` 里刷新；听山 fab 的 title 同步。
- 严重度 P3（文案/可发现性）。

---

### CUI-12 [P3] 无障碍设置只生效一半：textSize 只管 4 个弹层；reducedMotion 只管 CSS，飞览/到达动画照旧 1.5 s

- a11y-text-large 在源码里只出现于 `settingsPanel.ts:209-210`（#settings-layer、#pause-layer）、`mapPanel.ts:275`（#map-layer）、`saveManager.ts:460`（#save-layer）。`src/styles.css` 没有 a11y-text-large / a11y-reduced-motion 规则；a11y-high-contrast 也仅有 styles.css:181-182 两行 HUD 变量覆盖（grep 确认）。→ 主 HUD、quest tracker、dialogue、prompt、听山面板、标题页的字号不变。
- a11y-reduced-motion 的 CSS 在 `settingsPanel.ts:208`：只压 CSS animation/transition；JS 驱动的镜头动画不受影响：entryVistaMotion / ENTRY_VISTA_DRIFT_MS（app.ts:4889-4904）、entryVistaHandoff（4918-4929）、stationArrivalFlight（3312-3325，1500 ms）、setCameraMode 弹簧臂过渡等仍照跑。
- highContrast 只覆盖部分 selector（settingsPanel / mapPanel / saveManager / 2 个 styles.css HUD 规则），其它 UI（听山、tour、entry-vista、gameplay / dialogue）没有规则。
- 建议：`body.a11y-text-large` 用根字号变量（body { font-size: 112% }）并把主要字号换成 em/rem；或在 body 上 zoom。reducedMotion 时把 ENTRY_VISTA_DRIFT_MS / HANDOFF_MS / STATION_ARRIVAL_FLIGHT_MS 置 0（或直接跳终帧），并停用镜头弹簧。把 `@media (prefers-reduced-motion: reduce)` 也接上（目前只有 stationArrivalCine 一处有）。
- 严重度 P3（无障碍承诺不完整）。

---

### CUI-13 [P3] PhotoController.dolly 的垂直范围是死代码：y 永远不变

- 位置：`src/ui/photoMode.ts:177-195`：`dolly(forward, strafe)` 只改 `_position.x / .z`，第 194 行 `this._position.y = clamp(this._position.y, anchor.y ± PHOTO_MOVE_VERTICAL)` —— 没有任何输入会把 `_position.y` 改成非 anchor 值（enter() 令 position = anchor；resetView() 同；全文搜索 `_position.y` 只有这几处赋值）。`PHOTO_MOVE_VERTICAL = 1.5`（58 行）和注释「Vertical dolly range around the entry anchor」是空转。
- 复现：`photoDolly(0,0)` 前后 `photo().position.y === anchor.y`；W/S/A/D/方向键都不改 y。
- 建议：删掉常量/clamp 与注释，或真的加 Q/E（或 R/F）升降并在 photoUI 文案中提示；否则「垂直 ±1.5 m」是误导性契约。
- 严重度 P3（死代码/契约）。

---

### CUI-14 [P3] 读档传送 restorePlayerAtS 未重置 TravelGuard.last-safe：保底点仍是出生点

- 位置：`src/game/app.ts:1026-1028` —— 在 initGameplay()（1033）之前就 `travelGuard.recordSafe({...this.snapshot, s: this.lastS, lateral:0})`（此时是门口出生点）；initGameplay 里 `1294-1296` 调 `restorePlayerAtS(saved.state.s)`（1958-1973）；restorePlayerAtS 里没有 `travelGuard?.resetSafe()`。对照 resetPlayer 在 3485 明确调用了 resetSafe()。
- 后果：读档落点后、下一次 grounded sample 之前的 `TravelGuard.observe`（3432-3441）若判定为「真坠落」（drop ≥ 0.95m / air-time / below-min-y），会 `restoreToGuardSafe(guard.safe)` → 把玩家传回**出生点**，而不是读档位置。
- 是否触发取决于第一条 fixedTick 时 snap.grounded：`teleport()` 给的是 `p.y + 0.08`，第一 tick 有概率仍未落地（warm-up 未稳），而 safe.y 是出生点海拔。对 street（出生点为最低点）drop 通常为负不易触发；但读档 s 在低洼/封路地形、或以后世界版本改动后就是实打实的「读档后瞬移回起点」。
- 建议：`restorePlayerAtS`（以及任何 teleportAtS / teleportAtPoint 路径）统一切 `travelGuard?.resetSafe()`；等第一 tick grounded 自然重建 safe。
- 严重度 P3（条件触发）。

---

### CUI-15 [P3] begin() 的 requestPointerLock 被拒时没有 catch：unhandledrejection 进 errors，screen 已 playing 但 pointer 没锁

- 位置：`src/game/app.ts:3167` `await this.canvas.requestPointerLock?.()` —— begin() 无 try/catch；`src/game/app.ts:1178` 的 `#resume-tip` click `() => void this.canvas.requestPointerLock?.()` 也无 catch。对照 resumeFromPause（2889）已经用 `Promise.resolve(...).catch(()=>{})` 包住。
- 实测（✅ probe8）：把 `HTMLCanvasElement.prototype.requestPointerLock` 改成返回 rejected Promise → 真实 `page.click('#start-btn')` 后：`screen === 'playing'`、`locked === false`、`__openworld.errors() === ['unhandledrejection: SecurityError: denied by fake']`，并有 console error。用户看到的是：开始层已消失，但没指针锁，需再点一下画布。
- 建议：用与 resume 相同的 catch，并在失败时给 `#resume-tip` 提示 / toast「点击画面继续」；或者 `requestPointerLock` 返回 Promise 的浏览器才 await，旧版用 try。失败时不要记录到 errors（会被 e2e 判为 run 失败）。
- 严重度 P3（边缘环境/浏览器拒绝 pointer lock 时会触发；headless 实测正常）。

---

### CUI-16 [P3] 备份恢复（heal）后的第一次保存会向备份环写入重复条目，并挤掉最旧的第三份备份

- 位置：`src/core/saveService.ts:222-226` load() 在 recoveredFromBackup 时调 healSlot → `saveStore.ts:650-652` → writeEnvelope → persistEnvelope；persistEnvelope 在 `583-589` 会把现有 valid 主档（此时就是刚恢复的备份 B1）appendBackup。
- 推演：原 main 损坏，ring = [B1, B2, B3]。load→recover→heal：main = B1，ring 仍 [B1,B2,B3]。下一次 persistProgress 用 previous=B1 → ring.unshift(B1) → 裁到 3 → [B1, B1, B2]：**B3 被挤掉**；再保存一次 [B1(新), B1, B1]。
- 影响：恢复后的备份多样性丢失（旧 B3 不可再恢复）；备份环里出现完全相同的两份。`saveMigration.test.mjs` 有「heal 后 ring 仍在」的断言，但没有「heal 后再保存一次」的断言。
- 建议：persistEnvelope 里若 previous 与 envelope.state 的 checksum 相同（或无新内容）就跳过 append；或在 evaluateSlotLoad 返回 recoveredFromBackup 时记录已使用的 backup 索引，heal 时把那一条从 ring 里移除。加一条恢复→再保存→ring 长度/内容断言。

---

### CUI-17 [P3] 多个 aria-modal 对话框没有焦点入口 / 焦点陷阱 / 关闭后回焦

- `src/ui/saveManager.ts:526-564`：root 设了 role=dialog aria-modal=true，但整个 class 没有 keydown 监听；show()（568-585）只 focus 了 `#save-close-btn`；hide() 不回焦，关闭后焦点留在已隐藏的按钮上。
- `src/ui/audioGuidePanel.ts:141-144` aria-modal；open()（245-259）既不 focus 也不记 opener；close() 不回焦。
- `src/ui/mapPanel.ts:310-313`、`entryVistaOverlay.ts:196-197` 同样只有 aria-modal，没有初始焦点/焦点陷阱；mapPanel 的 keydown 只挂在列表项 Enter/Space 上（355-363），且 SVG 节点不可聚焦（见 CUI-18）。
- 对照 SettingsPanel 做了 opener 记录/回焦/焦点陷阱（398-427、552-563），但因为 CUI-01 的全局 Tab preventDefault，实际 Tab 也动不了。
- 建议：抽一个 openDialog helper：记录 document.activeElement → 给背景 inert / aria-hidden → focus 第一个可聚焦项 → 捕获 Tab 循环 + Escape → 关闭时回焦。至少保证 save manager 与听山有 Escape 与回焦。
- 严重度 P3（a11y；大部分操作仍可用鼠标/Enter）。

---

### CUI-18 [P3] 小项：孤儿文件、SVG 节点键盘不可达、监听器未清理

- `src/ui/mapData.ts.new`（51 行，git status: ?? 未跟踪）是旧版 mapData 残留，全仓无引用（grep 0 命中）；加载器只会 import `./mapData.ts`。建议删除，避免以后被误改误读。
- `src/ui/mapPanel.ts:196` 的 26 个地图节点是 `<g ... role='button'>`，没有 tabindex=0，keydown 处理也只找 `#map-stations [data-station-id]`（355-362）；键盘用户只能走右侧列表（这个倒是可达，所以只是重复入口不可达）。补 tabindex=0 + Enter/Space + aria-label。
- `src/game/app.ts` 的 this.listeners 数组只 push、从不遍历（grep 确认无消费点）；dispose()（3885-3927）没有调 `this.input.dispose()`，也没有移除 pagehide / pointerlockchange / photo pointer 监听。当前 app 是单实例、dispose 仅测试调用（文档也写 render loop keeps running），所以是卫生问题，不是线上泄漏；但 dispose 后再建第二个 app 会双监听。建议要么真正清理，要么把 dispose 改名为 disposeVisuals 并注明。
- `initPhotoSettingsUi` 对 `#settings-open-btn / #settings-title-btn / #photo-open-btn` 的 addEventListener（2111-2113）直接挂 DOM，无退订。

---

## 4. 已核对、未发现问题的部分（防止误伤）

- **Save 格式/校验**：saveMigration 的 stableStringify / fnv1a64 checksum / v1→v2 normalize / 未来版本拒绝 / 迁移链校验，与 saveStore 的备份环、损坏保底、配额保护、slot id 校验都写得细；相关 132 个单测通过。CUI-16 是「heal + 再保存」这一条未覆盖组合，不是基础逻辑错。
- **keybind 的 canonical 映射**：resolveKeybindCode 对「已解绑的默认键返回空串」、以及「把 map 和 camera 对调后仍各按各的」经过推演自洽；assignKeybind 拒绝冲突/保留键；问题只在 CUI-10 的隐藏键清单缺失与 CUI-11 的文案不同步。
- **GameRoot 迁移表**：NEXT 的 8 个状态与 app 里的 transition 调用逐条对照：playing→paused/dialogue/photo，photo→playing，dialogue→playing，title→playing，paused→playing 都有；未发现对非法 transition 的调用（除 API 可以制造读档/传送时 state 一致的极端组合）。
- **pointerlock 丢失自动暂停的豁免**：app.ts:1197 检查了 tour / entryVista / justLeftTour / journal / shop / settings / map / audioGuide，与各入口的 exitPointerLock 顺序匹配；photo/dialogue 的 pointerlockchange 不走 pause。CUI-07 是「演出期间还能触发别的 transition」，不是这条豁免本身的错。
- **keyboard 的 Fixed 键清单**：WASD 在 heldSpeedTier / intent 中按 e.code 直接判，未被 canonical 覆盖；按 ArrowLeft/Right 时 intent 会同时 yaw 旋转（1.8 rad/s）+ 前进，与注释一致；ArrowUp/Down 走 forward。
- **onScreenChange 调用顺序**：syncInputContext → onGameplayScreenChange → onOverlayScreenChange 三条注册；暂停时 audio pause、日志/商店 close、settings/map/save 自动收起的路径均读到。onOverlayScreenChange 里听山在 screen 非 playing/title 时会关 —— 但 photo 不是由 transition 进入听山（CUI-08 的洞）。

---

## 5. 覆盖与测试缺口（为什么这些 bug 之前没被抓住）

1. **e2e 填输入框用的是 page.fill，绕过了键盘事件**：`tests/audio-experience-e2e.mjs:132` `await page.fill('#ag-ai-input', '十八盘有多少级台阶？')` —— fill 直接改 value，不会经过 window.keydown，所以 CUI-01/02 必然逃过。建议至少一条用 `page.keyboard.type` / `press` 走真键盘的回归。
2. **没有保存失败路径的 e2e**：所有 save e2e 都是 setItem 正常或 svc 单元（内存 storage 不抛 quota）；没有「写入抛错 → UI 不能显示已保存」的断言。CUI-05 因此存在。
3. **没有「读档后 playtime」的断言**：e-save-migration-e2e 只查了迁移时 legacy 字段保留（:116 的 playtimeSec === 42），之后再 gameplaySave 不查 playtime。CUI-04 因此存在。
4. **没有 worldVersion 不匹配的用例**：只测「迁移时保留 legacy worldVersion」（e-save-migration-e2e:116），没测「不同于当前 contentHash 时不还原 s」。CUI-06 因此存在。
5. **到达演出期间的键盘隔离没有 e2e**：pano-w17 e2e 只验证到达成功，没在 reveal 中打 P/U。CUI-07 因此存在。
6. **无障碍设置没有按「键盘可操作」验收**：cPhotoSettings 单测只验 accessibilityClassNames 返回字符串（:160-168），没有在 DOM 里按 Space/Arrow/Tab 的 e2e。CUI-01/12 因此存在。
7. 现有 e2e 全是 headless Chromium / dev host；没有真机、Safari 或 localStorage 受限的隐私模式用例（CUI-03）。

---

## 6. 复现脚本索引（仓库外 D:/Temp，非交付物）

| 脚本 | 覆盖 | 关键断言/输出 |
|---|---|---|
| `review-core-ui-probe1.mjs` | CUI-01/02 听山输入 | type 'hello world' → 'helloworld'；type 'u' → open=false |
| `review-core-ui-probe2.mjs` | CUI-01 设置页键盘 | Space checkbox 不变；Arrow range 不变；Tab 不动 |
| `review-core-ui-probe3.mjs` | CUI-03 | localStorage getter 抛 SecurityError → __openworld undefined、load-layer 可见、fatal hidden |
| `review-core-ui-probe4.mjs` | CUI-08 | photo 下 fab visible / elementFromPoint=fab / click → agOpen true, screen photo |
| `review-core-ui-probe5.mjs` | CUI-04/05/06 | 4200→2；改 setItem 抛错后 note 仍已保存、storage 未变 |
| `review-core-ui-probe6.mjs` | CUI-06 + pointerlock | OLD worldVersion 下 s 还原为 1666.6；正常 start click locked=true |
| `review-core-ui-probe7b/7c.mjs` | CUI-07 | reveal 时按 P → screen=photo, flightActive=true；结束仍 photo；Esc→playing |
| `review-core-ui-probe8.mjs` | CUI-15 | requestPointerLock reject → screen playing, locked false, errors=[unhandledrejection…] |
| `review-core-ui-probe9.mjs` | CUI-01 按钮 Space | Space on settings-close → panel 仍开；Enter → 关 |
| `review-core-ui-keybind-probe.mjs` | CUI-10 | assignKeybind journal=KeyH → ok:true；map=KeyU → ok:true |

**限制**：没有改代码，也没有在修复后复测；没有做屏幕阅读器实测；没有测试 Safari/Firefox；没有覆盖所有 UI 入口（例如 mainline 的 entry-vista 交互、到达演出里 U/L/R 的实际后果只做了静态推断）。

