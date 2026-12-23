# F 存档管理 UI · 多槽 / 切换 / 导出下载 / 导入校验 / 备份恢复（task-87）

> **任务**：task-87 · f-save-ui · 2026-12-20 · 状态：**实现 + 单测 + 浏览器 e2e 验证完成**（不是 F gate signoff）。
> **范围**：把 E 阶段已有的 SaveService / SaveSlotStore（多槽、导出/导入 JSON、备份环、校验）接到用户界面，并在设置 / 暂停里加入「存档」入口。
> **新文件**：src/ui/saveManager.ts · tests/unit/saveManager.test.mjs · tests/f-save-ui-e2e.mjs · docs/plans/F-save-ui.md · evidence/f-save-ui-*（验证输出）
> **改既有**：src/ui/settingsPanel.ts（存档 section + 暂停按钮 + context）· src/game/app.ts（active slot 存档路径、SaveManager 接线、debug API）· package.json（test:unit 追加 1 项 + f:save-ui:e2e 脚本）· evidence/b1-arc-reparam.json（仅 appTsSha256 换绑 + fSaveUi 块）· evidence/b1-gate-report.json / test-results 副本（重跑）· 旧 ledger / gate report 归档
> **未改**：SaveService / SaveSlotStore / saveMigration 的语义 · world / geometry / collision / nav / visual / walk 证据 · 既有 c-slice / d-mainline / e-npc / e-save 测试文件与检查数 · docs/gates/** · validate-f-gate.mjs · scripts/validate-b1-gate.mjs
> **未执行任何 git 操作。**

## 0. 结论

| 验证 | 结果 | 产物 |
|---|---|---|
| npx tsc --noEmit | exit 0（无诊断） | evidence/f-save-ui-typecheck.log |
| npm run test:unit | **799 / 799 pass**（781 基线 + 18 新增；0 fail） | evidence/f-save-ui-unit.log |
| node tests/f-save-ui-e2e.mjs（新） | **89 / 89 PASS**（真实 app + DOM + localStorage + 真实浏览器下载） | evidence/f-save-ui-e2e.json · f-save-ui-e2e.log |
| 回归 e-save-migration e2e（旧，未改） | **32 / 32 PASS** | evidence/f-save-ui-regression-e-save.json |
| 回归 e-npc-runtime e2e（旧，未改） | **72 / 72 PASS** | evidence/f-save-ui-regression-e-npc.json |
| 回归 c-slice e2e（旧，未改） | **308 / 308 PASS** | evidence/f-save-ui-regression-c-slice.json |
| 回归 d-mainline e2e（旧，未改） | **450 / 450 PASS** | evidence/f-save-ui-regression-d-mainline.json |
| B1 gate（app.ts hash 换绑后） | **29 / 29 PASS**，0 FAIL，0 NOT_DONE，exit 0；18/18 hash + 27/27 assertions | evidence/b1-gate-report.json（sha 413860ed…）、evidence/f-save-ui-b1-gate.log |
| B1 pre-amend（证据） | **28 / 29 FAIL**，唯一 blocker evidence.snapshotChain（17/18 hash，仅 appTsSha256 变） | evidence/b1-gate-report.s13-fsaveui-preamend-archive.json |

**一句话**：暂停菜单新增「存档管理」→ 存档面板可看 4 槽（auto + slot-1..3）摘要 / 当前槽、导出 JSON（真实 Blob 下载）、选择文件导入（逐条显示校验错误，失败不写槽）、切换槽（保存当前进度 → 改活跃槽 → 重新载入）、删除槽（二次确认；删活跃槽回退 auto 并重新载入）、展开备份环并恢复（二次确认；活跃槽恢复后重新载入）；设置面板也加了「存档」section 入口与当前槽摘要。

## 1. 界面与入口

- **设置**：设置面板新增 `存档` section（`#settings-save-summary` 显示「当前槽：… · 已用 N / 4 槽 · 合计 …」+ 按钮 `#settings-save-btn`「打开存档管理」）。
- **暂停**：暂停菜单新增按钮 `#pause-saves-btn`「存档管理」（保留原「保存进度」、设置等按钮）。
- **面板**：`#save-layer`（z-index 55，role=dialog，aria-modal）由 `SaveManager` 挂载，自带 `<style id="f-save-ui-style">`（不改 index.html / styles.css）。
- 打开路径：`openSaveManager(returnTo)`。从设置打开 → 设置关闭、存档层打开；Esc / 关闭 → 回设置；从暂停打开 → 暂停卡隐藏 → Esc / 关闭 → 回暂停。打开时若在 playing 会先 enterPause。
- 按键：Esc 在 `onKey` 最前处理——存档层打开时只关闭存档层，不穿透到设置/地图/暂停逻辑。
- 无障碍：dialog/aria-modal/aria-label、`aria-live` 状态区、`aria-expanded` 备份开关；高对比度 / 大字 CSS 兼容既有 body a11y class。

### 1.1 槽列表（每槽一行）

`#save-slots [data-save-slot="<slotId>"]`，`data-save-state` = active | saved | empty | corrupt，`data-active`。展示：
- 槽名（自动存档 / 存档 1..3 / 自定义 id）、槽 id、徽标（当前使用 / 空槽 / 损坏 / 备份恢复 / 已迁移）。
- 存档时间（本地 YYYY-MM-DD HH:mm:ss）、s、时长、bytes、revision、路线、原因、是否含玩法进度、版本。
- 按钮：`[data-save-switch]`（当前槽显示禁用「当前槽」）、`[data-save-export]`（空/损坏禁用）、`[data-save-backups]`（展开备份）、`[data-save-delete]`（空槽禁用）。
- 损坏行显示 store 返回的 error 原文（不吞错误）；可读的「备份恢复」「已迁移」行给出提示。

### 1.2 导出 JSON（真实下载）

- `[data-save-export]` → app `saveManagerExport` → `SaveService.exportSlot(slotId)` → 文本交回面板 → `triggerJsonDownload`：`Blob([json], 'application/json')` + `URL.createObjectURL` + `<a download>` 点击 + revoke。
- 文件名：`shuyou-taishan-save-<slotId>-<UTC yyyymmddThhmmssZ>.json`（`saveExportFilename`）。
- e2e 用真实 Playwright download 事件验证：文件名正则、下载内容 = `shuyou-ts.save.export` / exportVersion 1 / slotId / save.state.s / revision；样本落在 evidence/f-save-ui-export-sample.json（3081 B）。

### 1.3 导入文件与校验错误

- `#save-import-target` 选择目标槽（默认：第一个空的手动槽，否则另一个手动槽，否则当前槽）；`#save-import-file`（accept .json）+ `#save-import-btn`「导入所选文件」。
- 选文件只提示「已选择：name（N B）」；点导入才 `await file.text()` → app `saveManagerImport` → `SaveService.importSlot(slotId, text)` → `describeImportResult` 把 result.error 按 `; ` 拆成**逐条** `<li>` 列在 `#save-import-detail`，`#save-status` 变 data-kind=error（红色边）。
- 成功：data-kind=ok，消息含「已写入「存档 1」· v2 校验通过 / v1→v2 已迁移 · 导出于 … · 来源槽 自动存档 · revision · s · 旧档已进入备份环」；清空 file input。
- 目标 = 当前槽的成功导入 → 稍后重新载入；非当前槽 → 刷新列表并提示「切换到此槽后生效」。
- e2e 验证的错误：非法 JSON（`export: invalid JSON …`）、未来 exportVersion 99（`exportVersion: unsupported future export version 99 …`）、checksum 篡改（`checksum: mismatch (expected …, got …)`）、missing save payload（`export: missing save payload`）；每种失败后目标槽保持空、localStorage 无目标槽 key。
- 超过 4,000,000 字符等 store 层校验错误同样会原样出现在详情列表（importSlot 的 result.error）。

### 1.4 切换槽（active slot）

- **新增 active slot 概念**：localStorage `shuyou-ts.save.activeSlot.v1` 存当前槽 id；缺省 / 非法 / 不在 listSlots → `auto`（`readActiveSlotId`）。`writeActiveSlotId` 仅接受 isValidSlotId。
- 默认 active = `auto` → 跑的是旧 `shuyou-ts.save.v1` key，旧 e2e / 直接读 localStorage 的代码不受影响。
- `persistProgress` 改走 `loadActiveSave()` = `SaveService.loadSlot(activeSlotId)` 与 `SaveService.saveSlot(activeSlotId, state, reason)`（默认 auto 时与旧 save()/load() 等价）；boot 的 `initGameplay` 也读 active 槽 → 恢复 s / gameplay / timeWeather / npcSchedule / 背包等。
- 切换：暂停时先 `persistProgress('slot-switch')`（把当前进度写回**旧** active 槽）→ `setActiveSlotId(slotId)` → `scheduleSaveReload(550)` → `location.reload()`。重新载入后从新 active 槽按既有 boot 路径恢复（title → 开始即旧状态）。
- **pagehide 抑制**：原来 `pagehide` 会 `persistProgress('pagehide')`。切换 / 删活跃槽 / 恢复活跃槽备份 / 导入活跃槽后，active 已指向新槽而内存仍是旧状态，pagehide 会把旧状态写进新槽 → `suppressPagehideSave` 在 `scheduleSaveReload` 里置 true，pagehide listener 跳过保存（e2e 验证受控重载不再污染目标槽，reason 不再出现 pagehide；普通关页仍照常保存）。
- e2e 验证：切换前 auto rev4（当前 sB）→ 切到 slot-1 → 重载后 active=slot-1、s=sA、gameplay state 与槽内一致 → 之后的 pause / 暂停保存只写 slot-1（auto 保持 rev4 不动）。
- 切换到**空槽**：重载后 active=空槽且槽仍空 → 全新开始（s = 初始 boot s）；下一次 pause 保存才写入该槽 rev1（不写 auto）。
- 切换只通过整页 reload 生效（不尝试在运行中热替换 gameplay 控制器）；这是有意复用 boot 的完整恢复路径。

### 1.5 删除槽（两次点击确认）

- 第 1 次点 `[data-save-delete]` → 仅 arm：按钮变「确认删除？」+ data-armed=true，状态区提示「再次点击…不可撤销」；第 2 次同键才调用 `saveManagerDelete`。
- 删除调用 `SaveService.deleteSlot`（主档 + 备份环 + corrupt key 一并删）。
- 删非活跃槽：不重载，刷新列表；e2e 验证 localStorage 槽/备份 key 均消失、行变空槽、active 不变。
- 删**活跃**槽：`nextActiveSlotAfterDelete(active, deleted)` → 回退 `auto` 并 `writeActiveSlotId` → 重载（suppress pagehide）→ 从 auto 状态恢复。e2e：删 slot-1 后 active=auto，s 回到 auto 的 sB。
- 删空槽（无可删数据）返回失败消息（按钮在空槽上 disabled）。

### 1.6 备份环查看 / 恢复

- `[data-save-backups]` 展开该槽备份环（新→旧）：`[data-save-restore][data-backup-index]` 行显示 #序号、时间、rev、s、时长、bytes、reason、valid；空环提示「暂无备份（每次覆盖保存前自动保留上一份，最多 3 份）」。
- 第 1 次点恢复 → arm（「确认恢复？」），第 2 次才 `SaveService.restoreBackup(slotId, index)`。
- 恢复活跃槽 → `scheduleSaveReload(650)`（suppress pagehide）→ 重载后主档 = 旧 envelope（rev 与 s 回到备份值），备份环按 store 语义不变。
- e2e：slot-1 存到 rev3 sC，备份 #1=rev2 sA、#2=rev1 sA；对 #2 二次点击后重载：主档 revision=1 s=sA，环仍 [rev2, rev1]，auto 不动。
- 备份无效（valid=false）→ 恢复按钮 disabled；store 层 restore 失败会回显示 lastError。

### 1.7 debug / e2e API（HAS_E2E_ADAPTER）

- `window.__openworld.saveManager()` → { open, activeSlotId, slots, backups, storageAvailable }（SaveManagerDebugInfo extends SaveManagerView）。
- `window.__openworld.saveManagerToggle(force?)` → 与真实按钮同一路径打开/关闭。
- `window.__openworld.settings()` 增 `saveManagerOpen`、`activeSlotId`；`#settings-save-summary` 用 `buildSaveManagerModel(...).summary`。
- `OpenWorldApi` 类型与 `SettingsDebugInfo` 同步加字段。

## 2. 新模块 src/ui/saveManager.ts（39716 B）

**纯函数（DOM-free，单测覆盖）**
- `saveSlotLabel`、`formatSaveTime`、`formatPlaytime`、`formatSaveBytes`、`saveExportFilename`
- `splitValidationErrors`、`describeImportResult`（成功/迁移/失败详情）
- `ACTIVE_SLOT_STORAGE_KEY`、`readActiveSlotId`、`writeActiveSlotId`（可注入 storage，Node 可测）、`nextActiveSlotAfterDelete`
- `buildBackupRows`、`buildSaveManagerModel`、`pickDefaultImportTarget`
- `triggerJsonDownload`、`SAVE_MANAGER_CSS`

**DOM 适配**
- `SaveManager`：`mount()` / `show(view)` / `hide()` / `isOpen()` / `render()`；click 代理处理 switch/export/backups/delete/restore，change 处理导入目标与文件选择；内部状态 status / expanded / pendingConfirm / importTarget。
- 纯函数/视图模型与 DOM 分离；模块顶层不访问 document（Node import 安全；单测直接 import）。

**回调接口**：`getView()` · `onExport(slotId)` · `onImport(slotId, text, filename?)` · `onSwitch(slotId)` · `onDelete(slotId)` · `onRestoreBackup(slotId, index)` · `onClose()`。app 侧拥有 SaveService / active slot / reload。

## 3. 改既有文件

| 文件 | 变化 | bytes / sha256 前 16 |
|---|---|---:|
| src/ui/saveManager.ts | 新：面板 + 纯函数 | 39716 / d13b5ec0bb30cf4a |
| src/ui/settingsPanel.ts | 存档 section + settings-save-btn + saveSummary；pause-saves-btn + onSaveManager 回调；pause els 列表 | 29813 / 2d81caa80a98c4a4 |
| src/game/app.ts | activeSlotId / loadActiveSave / initSaveUi / saveManager* 回调与 debug API；load/save 改 active slot；pagehide 抑制；overlay 守卫；settings/pause onSaveManager；settingsDebug 两字段 | 127170 / 37729d2ea7c5dc46 |
| package.json | test:unit 追加 tests/unit/saveManager.test.mjs；新增 `f:save-ui:e2e` 脚本 | 5369 / 25fe9a31374b7e7c |
| tests/unit/saveManager.test.mjs | 新：18 单测 | 20751 / 84226f0f44c3f0c4 |
| tests/f-save-ui-e2e.mjs | 新：89 检查浏览器 e2e | 36251 / 5d524fd1d02d14d4 |
| docs/plans/F-save-ui.md | 新（本文件） | — |
| evidence/f-save-ui-* | 新（见 §8） | — |
| evidence/b1-arc-reparam.json | 仅 appTsSha256 换绑（+ fSaveUi amendment / evidence） | 100984 / 25462553892e41d4 |
| evidence/b1-gate-report.json = test-results/b1-gate-report.json | 重跑 29/29 PASS | 54620 / 413860eddbbdeb43 |
| evidence/b1-arc-reparam.s13-fsaveui-archive.json | 旧 ledger 存档 | 95042 / 6ef01dda6610c20d |
| evidence/b1-gate-report.s13-fsaveui-archive.json | 旧 29/29 gate report 存档 | 54620 / 55968a680c985769 |
| evidence/b1-gate-report.s13-fsaveui-preamend-archive.json | 换绑前 28/29 gate report（唯一 blocker snapshotChain） | 55246 / 8cead41dd176d402 |

## 4. B1 gate 29 / app.ts hash 换绑（既有流程）

- 改 app.ts 后首跑 B1 gate：**28/29**，唯一 blocker `evidence.snapshotChain`；17/18 hash，唯一 mismatch `appTsSha256: b96b2f34cd478e99 → 37729d2ea7c5dc46`；metaOk=true assertionsOk=true。pre-amend report 存 `evidence/b1-gate-report.s13-fsaveui-preamend-archive.json`。
- 旧 ledger / gate report 先归档（上表）。
- `evidence/b1-arc-reparam.json` **仅改** `inputs.final.appTsSha256`（→ 37729d2e…b648）+ `generatedAt/lastAmendedAt`（2026-12-20T03:16:03.912Z）+ `lastAmendedBy='f-save-ui (task-87)'` + 新 `fSaveUi` amendment 块（old/new sha、changed、mismatchesBefore、preAmendGate、archive、evidence、note）+ `status` 尾注。**未动** world / full-profile / validation / after-bypass / probe / walk / nav / visual 证据（逐字节未变）。
- 重跑 `node scripts/validate-b1-gate.mjs --report evidence/b1-gate-report.json` → **29/29 PASS**；18/18 hash、27/27 assertions；副本复制到 `test-results/b1-gate-report.json`（同 sha）。
- **不声称**新 B1 证据：这是 app.ts-only hash re-bind；未重跑 546,544 tick B1 走测（route 数据/模拟器未改）。C / D / B / E gate 的旧快照会因 app hash / ledger sha 变化而 stale，**本轮未重审**（非本 task 范围；F gate 由 f-gate-closure / lead 另跑）。
- ledger sha：旧 6ef01dda… → 新 25462553…；gate report sha：旧 55968a68… → 新 413860ed…。

## 5. 测试明细

### 5.1 tests/unit/saveManager.test.mjs（18 条，18 pass）

- 格式化 / 标签 5：saveSlotLabel（auto/slot-N/自定义/空）、formatSaveTime（非法 + 本地格式）、formatPlaytime + formatSaveBytes 边界、saveExportFilename 确定性 / 安全化、splitValidationErrors 去重。
- active slot 2：默认 auto / 写读回 / 非法 / 不在白名单 / 抛错 storage；nextActiveSlotAfterDelete。
- 导入反馈 2：成功 msg（revision/s）、非法 JSON / 未来 exportVersion / checksum 的 details、失败不写目标槽；v1→v2 迁移提示。
- 视图模型 5：空视图 4 行 / active / 默认导入目标；已存槽的 active 标记、备份计数、格式化、summary；备份行元数据 + 全部手槽占满时默认目标；损坏（有备份→回退提示；无备份→corrupt 行 + error）；malformed view 容错。
- store 级往返 1：export→import→覆盖→listBackups→restore→delete（SaveSlotStore）；SaveService 版 export/import/restore(无备份→null)。
- 纯 helper 1：SAVE_STATUS_DEFAULT + describeImportResult 不 mutate。
- 源码级接线守卫 2：app.ts 必须使用 loadActiveSave / saveSlot(activeSlotId, …) 且不再出现直接 saveService.load()/save()；settings/pause 入口 id 与回调；saveManager.ts 必要 id / data 属性 / 下载 / file.text / active 存储 key；模块顶部不触 DOM。

### 5.2 tests/f-save-ui-e2e.mjs（89 条，89 pass）

真实 app（dev 4180，?zone=street&quality=standard）+ 真实 DOM + localStorage + Playwright 下载；单一 browser context，从空 storage 开始。

- boot（6）：ready / title / saveManager API（4 空槽、active auto、storageAvailable）/ settingsDebug 两字段 / layer hidden / 无 active slot key。
- 首次存档 + 暂停（6）：Esc → paused；enterPause 写 auto rev1 sA；pause-saves-btn 可见；保存按钮仍在。
- 面板（10）：从暂停打开；层可见、暂停隐藏；4 行、auto active、slot-1..3 empty；auto 行详情；active line；默认状态文案；导入目标默认 slot-1；空槽按钮 disabled 状态。
- 导出（3）：真实 download 事件、文件名正则、下载内容 bundle 形状 / s / revision、状态文案。
- 非法导入（7）：invalid JSON / future exportVersion 99 / checksum mismatch / missing payload → data-kind=error + 逐条 details 含关键词；目标槽一直空。
- 合法导入（5）：导入到 slot-1 成功、状态 ok、槽 summary 更新、行 data-state=saved、已用 2/4。
- 关闭回暂停 + 第二次自动保存（7）：close 按钮回暂停 → Esc 继续；teleport sB → 暂停 auto rev2；pause-save-btn → auto rev3 + 备份 [2,1]；slot-1 不受影响。
- 切换（7）：切换前视图 auto rev3 / slot1 rev1；点 switch 后页面重载（marker 检测）；active 持久化 slot-1；旧 active 先存到 rev4 sB；重载后 title + s=sA；gameplay state 与槽内一致；开始后 s=sA。
- 活跃槽写入（4）：pause → slot-1 rev2（auto 保持 rev4）；备份 [1]；再 teleport sC → pause → slot-1 rev3。
- 备份（3）：展开 2 行、新→旧（rev2 sA 在前、rev1 sA 在后）、截图。
- 恢复（8）：第一次点击仅 arm（rev 仍 3 + 提示）；第二次 → 重载 → 主档 rev1 sA；title s=sA；环仍 [2,1]；auto 不动。
- 设置入口（7）：settings 的 summary「当前槽：存档 1 · 已用 2 / 4 槽」；按钮打开存档层、settings hidden；Esc 回 settings；再 Esc 回 title。
- 导入 slot-2 / 删除（9）：选择目标；导入两次 → 备份环 1 条；第一次删 arm（localStorage key 仍在）；第二次删 → key + backup key 消失，行空；active 不变。
- 删活跃槽（5）：二次确认 → 重载 → active auto / active key auto / slot-1 key 消失；重载后 s=sB（auto 的 rev4）；auto 行 active。
- 切空槽（8）：从 title 设置 → 存档 → 切 slot-3 → 重载 active=slot-3；s=bootS；slot-3 仍空；auto 不动；开始 → Esc → 写入 slot-3 rev1 s≈bootS；auto 仍 rev4；面板显示 slot-3 active。
- 错误预算（3）：console / page / api errors 均 0。

**环境提示**：验证时遇到 Vite dev server 的转换缓存滞后（同一文件多次快速修改后，新页面仍加载旧 ?t= 版本）。本次用「touch 改动文件等 watcher 重新转换 → 再跑 e2e」解决；复跑者若看到旧行为，请先确认 /src/game/app.ts 响应内容是最新（或重启 dev server）。另外 e2e 重载策略依赖 location.reload() 的 550–650ms 延迟 + 页面 marker，若机器卡顿可放宽 waitReloadAfter 的 12s 轮询。

### 5.3 回归（旧测试文件未改，输出到独立 evidence 文件）

- e-save-migration-e2e：32/32 PASS（v1 迁移 / 备份恢复 / 导出导入；active=auto 路径与旧完全一致）。
- e-npc-runtime-e2e：72/72 PASS。
- c-slice-e2e：308/308 PASS。
- d-mainline-e2e：450/450 PASS。
- 另：npm run test:unit 全量 799/799（旧 781 全绿 + 18 新）。
- 未跑：check:e2e 全链（会把 c-slice 等再刷一遍；上述 4 项核心回归已分别实跑）、B6/camera、PWA e2e、C/D/B/E gate 重审。

## 6. 已知边界 / 未做（诚实清单）

1. **切换 = 保存当前 → 改 active → 重载**：不做运行中热替换（gameplay/timeWeather/npcSchedule 等全量恢复复用既有 boot 路径，行为一致但会闪一下 loading/title）。
2. **仅 localStorage**：IndexedDB adapter 仍未接 app 默认路径（E 阶段既有决定）。存档面板读写 SaveService（localStorage）；无痕/无 storage 时面板显示警告与空列表。
3. **无跨标签页锁**：last write wins（E 阶段既有边界）；备份环可缓解误覆盖。
4. **导入不预检大小**：超 4M 字符由 SaveStore 错误返回并展示；不吞错。
5. **恢复备份不改备份环**（store 既有语义）：恢复会覆盖当前主档，当前主档不会自动进环。UI 用二次确认 + 提示「备份环保持不变」明示；如要保险可先手动导出当前槽。未改 SaveStore 语义（避免破坏 E 既有单测/契约）。
6. **删除活跃槽**回退 auto；**删除 auto（若它是活跃）**：删后 active 仍是 auto，重载后为全新（空）auto，下一次保存重建。e2e 未单测删 auto 分支（逻辑同 nextActiveSlotAfterDelete→auto，未另加 UI 保护）。
7. **备份最多 3 份**（DEFAULT_BACKUP_RING_SIZE），未做手动清理 UI。
8. **未改 docs/gates、未改 validate-f-gate.mjs**：F gate 的状态由 f-gate-closure 负责；本文件不是 gate signoff。
9. **e2e 的断言是真实 UI 行为**（点击、文件选择、下载、重载、确认两步），但 dev 环境依赖 4180；不覆盖生产 build / PWA 离线模式下存档 UI（沿用既有 F PWA 回归范围）。
10. 本次只做了 B1 gate 的 app hash 换绑；C/D/B/E 的旧 gate 快照会 stale，未重审、未声称。

## 7. 复现

    cd D:/project/opensource/shuyou-taishan/openworld

    npx tsc --noEmit
    node --experimental-strip-types --test tests/unit/saveManager.test.mjs
    npm run test:unit

    # 需要 dev server 在 127.0.0.1:4180 且提供最新模块
    node tests/f-save-ui-e2e.mjs
    $env:E_SAVE_E2E_OUT='evidence/f-save-ui-regression-e-save.json'; node tests/e-save-migration-e2e.mjs
    $env:E_NPC_E2E_OUT='evidence/f-save-ui-regression-e-npc.json'; node tests/e-npc-runtime-e2e.mjs
    $env:C_SLICE_E2E_OUT='evidence/f-save-ui-regression-c-slice.json'; node tests/c-slice-e2e.mjs
    $env:D_MAINLINE_E2E_OUT='evidence/f-save-ui-regression-d-mainline.json'; node tests/d-mainline-e2e.mjs

    node scripts/validate-b1-gate.mjs --report evidence/b1-gate-report.json
    Copy-Item evidence/b1-gate-report.json test-results/b1-gate-report.json -Force

## 8. 证据索引

| 文件 | bytes | sha256 前 16 |
|---|---:|---|
| evidence/f-save-ui-e2e.json | 14381 | 4df91b7a8b74201f |
| evidence/f-save-ui-e2e.log | 6266 | 1912fa41f44d8efd |
| evidence/f-save-ui-unit.log | 79194 | fa4822765cb26d62 |
| evidence/f-save-ui-typecheck.log | 183 | f3e9f84641b80df0 |
| evidence/f-save-ui-b1-gate.log | 9533 | 2db8be30edc21b4e |
| evidence/f-save-ui-export-sample.json | 3081 | 30242663841c4b77 |
| evidence/f-save-ui-panel.png | 150769 | 8dfc21d31b633c42 |
| evidence/f-save-ui-import-errors.png | 148052 | dbeeab3af648183b |
| evidence/f-save-ui-backups.png | 168667 | dcc2ef01b0cd5901 |
| evidence/f-save-ui-slot3-active.png | 150862 | aff751364e1a168d |
| evidence/f-save-ui-regression-e-save.json | 6774 | 195d6901a2b3a7b5 |
| evidence/f-save-ui-regression-e-npc.json | 35711 | 7daf2830eed01c5c |
| evidence/f-save-ui-regression-c-slice.json | 56427 | e2a40ce4e7640315 |
| evidence/f-save-ui-regression-d-mainline.json | 76017 | e81e1629d1b008d9 |
| evidence/b1-arc-reparam.json | 100984 | 25462553892e41d4 |
| evidence/b1-gate-report.json = test-results 副本 | 54620 | 413860eddbbdeb43 |
| evidence/b1-arc-reparam.s13-fsaveui-archive.json | 95042 | 6ef01dda6610c20d |
| evidence/b1-gate-report.s13-fsaveui-archive.json | 54620 | 55968a680c985769 |
| evidence/b1-gate-report.s13-fsaveui-preamend-archive.json | 55246 | 8cead41dd176d402 |
| evidence/f-save-ui-summary.json | — | 机器可读汇总（文件哈希 / 计数 / 未声称项） |
