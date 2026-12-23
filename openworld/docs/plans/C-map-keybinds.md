# C-map-keybinds — 路线地图 + 键位重映射（task-73）

> 状态：**实现并验证**（C 阶段增量，**不是 C gate signoff**）。无外部资源、无 git 操作；未改 `validate-c-gate` / `docs/gates`。
> B1 gate **29/29 PASS**（S13 `inputs.final.appTsSha256` re-bind，同 task-60/62/65/66/67/70 流程）；B 门结论不变（waiver-aware PASS / literal NOT_PASS）。

## 0. 结果摘要

| 项 | 命令 | 结果 | 证据 |
|---|---|---|---|
| typecheck | `node node_modules/typescript/bin/tsc --noEmit` | exit 0（0 B 输出） | `evidence/c-map-keybinds-typecheck.log` |
| unit | `npm run test:unit` | **554 / 554 PASS**（537 既有 + 17 新 `cMapKeybinds`） | `evidence/c-map-keybinds-unit.log` |
| build | `npm run build` | exit 0（production，`✓ built in 1.02s`） | `evidence/c-map-keybinds-build.log` |
| C slice e2e | 由 check:e2e 执行 `tests/c-slice-e2e.mjs` | **308 / 308 PASS**（272 既有 + 36 新：map 21 / keybind 15）；consoleErrors 0 / pageErrors 0 | `evidence/c-slice-e2e.json`、`evidence/c-slice-e2e.log` |
| check:e2e | `node scripts/check-e2e.mjs` | **PASS**：smoke 4/4 + probe-state + b6 camera 11/11 + b4 npc 34/34 + c-slice 308/308 | `evidence/c-map-check-e2e.log` |
| B1 gate | `npm run check:b1`（amendment 后） | **PASS 29/29**（0 fail / 0 notDone） | `evidence/b1-gate-report.json`、`evidence/c-map-b1-gate.log` |
| 汇总/哈希清单 | — | 见 `evidence/c-map-keybinds-integration.json` | 文件 sha256、e2e/unit 计数、b1 绑定 |

## 1. 范围

- **地图面板**：全御道 26 站示意图（按 s 布点的真实站序折线）+ 26 站名称清单 + 当前路段 s 进度条 + 玩家位置/朝向/横向 + 最近/下一站 + 已过站数 + 当前路段内站。
- **可打开/关闭**：默认键 **M**（可重绑）、标题屏「路线图 · 26 站」按钮、HUD「地图 M」按钮；关闭 = `Esc` / 同键 / 「关闭」按钮 / HUD 按钮。
- **键位重映射**：11 个动作键可在设置面板里点「更改」→ 按下新键；冲突/保留键拒绝并提示；可「恢复默认键位」；写入既有 `shuyou-ts.settings.v1`（`GameSettings.keybinds`，schemaVersion 仍 2）→ 立即生效 + 重载后生效。
- **接线**：`src/game/app.ts`、`src/game/input.ts`、`src/core/settings.ts`、`src/ui/settingsPanel.ts` + 新 `src/ui/mapPanel.ts` / `src/ui/mapData.ts` / `src/ui/keybindings.ts`。

不在本轮范围（诚实未做，见 §8）：任务标记/任务点、地形底图、缩放平移、点击站快速传送、移动键重绑、手柄、按键组合。

## 2. 地图 UI（`src/ui/mapPanel.ts` + `src/ui/mapData.ts`）

### 2.1 数据（无外部资源）

- `src/ui/mapData.ts` 是 `world-src/route-stations.json` 的 26 站轻量投影：`order / id / name / s / chapter / type / altitudeM / x / z`；`s = sNearestCurrent`（全路线弧长 s，m）。
- `MAP_FULL_ROUTE_S_MAX = 9869.632718558894`（= `world.v2 routes[id=full].sMax` = route-stations 的 `snapshot.fullProfile.sMax`）。
- `tests/unit/cMapKeybinds.test.mjs` 逐站比对 id/order/name/s/chapter/type/altitudeM/x/z 与 `route-stations.json`，并校验 street/stairs 的 s 范围与在区内站（street: 一天门·孔子登临处 / 红门宫；stairs: 升仙坊 / 南天门 / 天街）。
- 不引入任何图片/网络/新依赖：地图用内联 SVG + DOM + 注入的一份 `<style id="c-map-ui-style">`（不改 `index.html` / `styles.css`）。

### 2.2 纯模型 `buildMapModel(input)`（DOM-free，单测）

- 输入：routeId/routeTitle、sMin/sMax（当前 zone guide）、s、lateral、x/y/z、yaw、mapKeyCode。
- `percent = clamp((s-sMin)/(sMax-sMin),0,1)*100`（1 位小数）；`fullPercent = s / 9869.63 * 100`；`fullS` clamp 到 [0, fullSMax]。
- 26 站状态：`deltaM = s - station.s`；`passed`（已过，delta > 25 m）/ `near`（±25 m 内，`MAP_NEAR_RADIUS_M`）/ `ahead`（未至）；`inZone = sMin ≤ station.s ≤ sMax`；`nearest` 唯一（|delta| 最小）；`nextStation` = 第一个 s 大于当前 s 的站（否则末站）。
- 输出还包括 `passedCount`、`nearCount`、`zoneStations`、`bearingDeg/bearingLabel`（与 HUD 同一 yaw→方位换算）、`playerSvg`。
- SVG 投影 `mapSvgPoint(x,z)`：viewBox `0 0 240 430`、padding 20；起点岱庙在底部、日观峰在上部；`mapPointAtS(s)` 在相邻站之间按 s 线性插值；`mapSubPathD(a,b)` 生成已过段/当前路段高亮；`buildMapSvgInner(model)` 生成 26 个编号节点 + 已过/区段路径 + `#map-player-marker`。

### 2.3 DOM 面板（`MapPanel`，z-index 45）

- `#map-layer`（`role=dialog`、`aria-modal`、`data-open`）→ `.map-card`：
  - 标题区：`ROUTE MAP · 御道全图 · 26 站`、`#map-zone-title`（当前路段 + s 范围 + 全路线 26 站）、`#map-close-btn`。
  - 进度区：`#map-s-text` `1654.6 m / 1897.5 m`、`#map-progress-pct`、`#map-progress-fill` width、`#map-full-progress-text`、`#map-counter`。
  - 左：`#map-svg`（26 个 `.map-node[data-station-id][data-station-state]`，编号 1–26；`#map-zone-path` / `#map-passed-path` / `#map-player-marker[data-s][data-x][data-z]`）+ 图例。
  - 右：`#map-stations` → 26 × `li.map-station[data-station-id][data-station-order][data-station-s][data-station-state]`（`.map-station-name` 全名、s 数值、已过/当前/未至；`.is-nearest`、`.is-in-zone`）；顶部 `#map-zone-stations`。
  - 底部：`#map-player-pos`（x/y/z/横向/朝向）、`#map-nearest-station`（最近站 + 距离 + 下一站）、`#map-key-hint`（当前键名 + Esc）。
- 入口：HUD `.top-actions` `#map-open-btn`（`body:not(.is-playing)` 隐藏）；标题屏 `.start-card` `#map-title-btn`「路线图 · 26 站」。
- 实时：地图打开期间 `renderHud()`（~120 ms）→ `mapPanel.render(mapModel())`；`teleportAtS` 后 s 文本与 marker 立即跟随（e2e `map.playerMarkerFollowsTeleport`）。

### 2.4 打开/关闭状态机（接 app）

- 打开：`state === 'playing' | 'title'`；`journal/shop/dialogue/photo/settings` 打开时不可开（`openMap()` 返回 false / 该状态下的键由既有的 handle* 消费）。
- `openMap()`：`input.releaseKeys()` → `mapPanel.show(mapModel())` → 若已 pointer-lock 则 `document.exitPointerLock()` → `updateResumeTip()`。
- **不会误暂停**：`pointerlockchange` 的自动暂停条件新增 `&& !this.mapPanel?.isOpen()`；地图打开时 `state` 仍为 `playing`、`inputContext` 仍为 `gameplay`。
- 关闭：`Esc` / 地图键（默认 M，经 keybind canonical 化）/ `#map-close-btn` / HUD `#map-open-btn`；关闭后 `state` 仍 `playing`，`#resume-tip` 出现，点击它（或画面）重新取得 pointer lock → 既有 `pause.pointerLockLossOpensMenu` 流程继续通过。
- `onKey` 顺序：settings → **map 打开时消费全部键**（Esc/地图键关闭）→ photo → paused → gameplay → playing（Esc 暂停 / KeyP photo / KeyM map）→ 其余 B5 键。
- 打开地图不清空/不冻结世界时钟（与 journal/shop 同语义：state 仍 playing）；这不是 pause。

## 3. 键位重映射（`src/ui/keybindings.ts`）

### 3.1 动作与默认键（= task-73 之前的硬编码键）

| action | 标签 | 默认 | 语义 |
|---|---|---|---|
| map | 路线地图 | KeyM | 打开/关闭御道全图（新） |
| journal | 任务手记 | KeyJ | 开/关任务手记 |
| interact | 交互 / 确认 | KeyG | 交互、交易、对话推进（Enter 始终保留） |
| photo | 拍照模式 | KeyP | 进入/退出拍照模式 |
| camera | 切换视角 | KeyV | 第一/第三人称 |
| tierMode | 速度档开关 | KeyT | 五档速度 / legacy |
| tierPrev | 降低速度档 | KeyQ | cycle -1 |
| tierNext | 提高速度档 | KeyE | cycle +1 |
| reset | 回到起点 | KeyR | 传送回起点 |
| hud | 隐藏 HUD | Tab | 显示/隐藏 HUD |
| fullscreen | 全屏 | KeyF | 浏览器全屏 |

- **固定键（不可绑定）**：`Esc`、`Enter`/`NumpadEnter`、`Space`、`W/A/S/D`、`C`、`ShiftLeft/Right`、方向键、`Digit1–9`（1–5 速度档、1–9 对话选项）。
- 可绑键域：`Key[A-Z]`、`Digit0–9`、`F1–F12`、`Tab` 与常用符号（`` ` - = [ ] \ ; ' , . / ``）。键名用 `KeyboardEvent.code`（与键盘布局无关）。

### 3.2 纯函数（见单测）

- `keybindCodeLabel(code)`：`KeyM→M`、`Digit0→0`、`F12→F12`、`Tab→Tab`、符号直显。
- `keybindRejectReason(code)` / `isBindableKey(code)`：`reserved` / `unsupported` / `null`。
- `sanitizeKeybinds(input)`：容错持久化数据——非法值回默认；重复键按 `KEYBIND_ACTIONS` 顺序先保留，落败者回默认/备用池；永远返回 11 键完整、无冲突、顺序固定的 map。
- `assignKeybind(current, action, code)`：成功 → `{ ok:true, keybinds, changed }`；同键 → `changed:false`；冲突 → `{ ok:false, reason:'conflict', conflict, message }`；保留/非法 → 对应 reason + 中文提示；不修改入参（不可变）。**冲突不自动交换**。
- `resolveKeybindCode(keybinds, code)`：把物理键映射到该动作的**默认 canonical code**（app.onKey 的既有 `code === 'KeyV'` 分支原样复用）；被改走的旧默认键返回 `''`（真正失效，不会回退触发）。默认 map 时自键 canonical 不变，未知键原样透传。
- `actionForCode` / `cloneKeybinds` / `DEFAULT_KEYBINDS`（冻结）。

### 3.3 设置集成（schema 仍 v2）

- `GameSettings.keybinds: KeybindMap`（默认 `DEFAULT_KEYBINDS`）；`SettingsPatch.keybinds?: Partial<KeybindMap>`；`sanitizeSettings` 对缺失/旧的 v1/v2 记录填默认；`applySettingsPatch` 浅合并 keybinds 并 sanitize；`freshSettings` 深拷贝 keybinds。
- **不新增 storage key**：keybinds 在既有 `shuyou-ts.settings.v1` JSON 里；`schemaVersion` 仍 `2`（既有 e2e `settings.persistedToLocalStorage` 的 `schemaVersion === 2` 不变）。
- `settingsReset()` / 设置面板「恢复默认」→ keybinds 也回默认；`#settings-keybinds-reset` 只重置键位；单测覆盖。

### 3.4 设置面板捕获 UI（`SettingsPanel`）

- 新 `ps-section`「键位（可重绑）」：11 行 `.kb-row[data-keybind-row]`，每行 `<kbd data-keybind-code=action>` + `#settings-keybind-<action>` 按钮（`data-keybind-edit`）。`#settings-keybinds-reset`、`#settings-keybind-status[aria-live=polite]`。
- 点「更改」→ `capturing = action`，在 **window capture 阶段**挂 `keydown` 监听（`preventDefault` + `stopPropagation` + `stopImmediatePropagation`），所以按键不会漏进 DesktopInput/simulation。
- 成功：`cb.onChange({ keybinds: result.keybinds })` → app `settingsUpdate` → 落盘 + 运行时 + 面板重绘；状态行显示「已绑定「路线地图」→ N（已保存并立即生效）」。
- 冲突：显示「该键已被「路线地图」占用，请先改掉它或选择其它键」，保持捕获（可继续按其它键或 Esc）；保留键：显示固定操控键提示，保持捕获；`Esc` 取消捕获**不关闭设置面板**；`未更改` 同键不写盘。
- `open()` / `close()` 清理捕获监听；`render()` 同步 `<kbd>` 文本 + `data-code` + 捕获态按钮文案。

### 3.5 运行时生效（app + input）

- `DesktopInput.resolveKeyCode: (code)=>string = identity`（新字段），keydown 时 `this.onKey?.(this.resolveKeyCode(e.code))`；`down` 集合仍存物理 code（WASD 移动等固定键不受影响）。
- app 在 `init()` 设 `this.input.resolveKeyCode = (code) => resolveKeybindCode(this.settings.keybinds, code)`；`onKey` 收到的是 canonical code，既有分支（KeyV/KeyT/Q/E/F/R/Tab/KeyJ/KeyG/KeyP）无需重写；新增 `if (code === 'KeyM' …) this.openMap()` 与 map 打开时 `Esc`/`KeyM` 关闭。
- 立即生效：`settingsUpdate` → `this.settings.keybinds` 更新；下一次 keydown 就按新 map 解析；**旧键失效**（e2e：按 M 无效 → 按 N 开图）。
- 重载生效：`SettingsService.load()` 恢复 `keybinds` → e2e 重载后按 N 开图、`#map-key-hint`/HUD 按钮显示 N。
- HUD 标签同步：`applySettingsToRuntime()` → `mapPanel.setKeyLabel(keybindCodeLabel(s.keybinds.map))`（`地图 N`、`#map-key-hint`）+ `#photo-open-btn` 文案。

## 4. 接线改动（文件清单）

| 文件 | 改动 |
|---|---|
| `src/ui/keybindings.ts`（新） | 11 动作默认键、keybind 纯逻辑、canonical 解析 |
| `src/ui/mapData.ts`（新） | 26 站投影 + 全路线 sMax |
| `src/ui/mapPanel.ts`（新） | `buildMapModel` / SVG / `MapPanel` + 注入 CSS + HUD/标题入口 |
| `src/game/app.ts` | `MapDebugInfo`、`initMapUi` / `mapModel` / `openMap` / `closeMap` / `mapToggle`、onKey 路由、pointer-lock 守卫、renderHud 实时渲染、`map()`/`mapToggle()` API、keybind 解析钩子 + 标签同步、`settingsDebug().mapOpen` |
| `src/game/input.ts` | `resolveKeyCode` 钩子（onKey 前翻译） |
| `src/core/settings.ts` | `GameSettings.keybinds`、`SettingsPatch.keybinds`、sanitize/patch/fresh 集成 |
| `src/ui/settingsPanel.ts` | 键位捕获 UI、状态行、重置按钮、CSS |
| `tests/unit/cMapKeybinds.test.mjs`（新） | 17 条单测 |
| `tests/c-slice-e2e.mjs` | 36 条 e2e（map 21 / keybind 15） |
| `package.json` | `test:unit` 追加 `cMapKeybinds.test.mjs`（只动这一处） |
| `docs/plans/C-map-keybinds.md`（新） | 本文档 |
| `evidence/…` | 日志 / 截图 / 集成 JSON / B1 amendment 归档 |

`index.html`、`styles.css`、`src/main.ts` 未改（地图/键位 UI 自挂 DOM + style）；world / geometry / collision / nav / streamer 未改。

## 5. 测试

### 5.1 新单测 17（`tests/unit/cMapKeybinds.test.mjs`）

- keybind：默认 11 键唯一/可绑；标签与保留/非法键；sanitize 默认/坏值/重复；assign 成功/同键/冲突/保留/不可变 + 冲突解除后可绑定；换键（临时键 swap）→ canonical 解析/旧键失效；actionForCode/clone。
- settings：默认/fresh 独立副本/旧记录迁移；applySettingsPatch 合并 + reset 回默认 + 不改入参；SettingsService 往返 + 坏 keybinds 修复。
- map data：26 站逐字段对 `route-stations.json`；全路线 sMax 对 `world.v2`；street/stairs 在区内站。
- map model：street spawn（0.8% / 最近关帝庙 / 已过 2 / 附近 1 / 下一站一天门 / 在区内 2 站）；s=1869.4（已过3 / 附近2 / 最近一天门）；full 两端（0 与 9869.63）；stairs（15.8% / 升仙坊 / 已过18）；yaw→方位；NaN 安全。
- SVG：投影边界/起终点上下关系/s 插值/路径点数/26 节点/玩家 marker 属性/无 NaN/`describeStationDelta`。
- 源码级 wiring：app/input/settingsPanel/mapPanel 的关键接线与 DOM id。

### 5.2 新 e2e 36（`tests/c-slice-e2e.mjs`，272→308；既有 272 条 ID 全部保留）

- **map 21**：标题入口存在/打开（state 仍 title）/26 行+26 SVG 节点/26 站名齐全/s 文本+百分比+题头；M 打开（playing / mapOpen / 释放 lock 不暂停）；非暂停/非 lock；26 行+26 节点+near 行数一致+nearest 唯一；s 文本=state.s 精确、pct、full 进度、fill 宽度、zone 标题；玩家位置文本、marker data-s/x/z 与 state 一致、SVG 尺寸；最近站/下一站/counter/键 hint；street 在区内 2 站；`teleportAtS` 后 s 文本+marker+进度实时跟随（1807.6→1787.6）；Esc 关闭仍 playing（不暂停、不锁、inputContext gameplay）；HUD 按钮开；关闭按钮关；`#resume-tip` 重新锁指针；重载后 N 开图 + hint/按钮显示 N + Esc 关。
- **keybind 15**：默认 11 键；11 行渲染；点更改→捕获态；按 N → settings.keybinds.map=KeyN + `<kbd>`=N + data-code + 状态行；localStorage 落盘；「恢复默认键位」→ M；再绑 N；按 W（固定键）拒绝保持捕获；按 N（已被地图占用）冲突拒绝保持捕获；Esc 取消捕获但设置面板仍开；关闭设置→Esc 恢复→旧 M 不生效→N 开图（keyCode KeyN / hint N）；Esc 关；点击 resume-tip 重锁；reload 后 keybinds 仍 KeyN。
- 截图：`evidence/c-map-title.png`、`evidence/c-map-open.png`、`evidence/c-map-rebound.png`、`evidence/c-map-keybinds-settings.png`。
- 既有 272 条 ID 与结果比对：0 缺失、0 失败；consoleErrors 0 / pageErrors 0 / api errors 0。

### 5.3 回归

- `npm run test:unit`：554/554（537 既有 + 17 新）；`npm run build` exit 0；typecheck exit 0。
- `check:e2e` PASS：smoke 4/4（street/stairs × standard/high）、probe-state、b6 camera 11/11（288 poses，0 violations）、b4 npc 34/34、c-slice 308/308。
- 说明：`src/game/animationState.ts`（task-74，独立单测 87 条，未入 test:unit）在 09:42:44 冻结后重跑过 typecheck + 全量 unit（仍 554/554）并刷新 `evidence/c-npc-unit.log` / `c-npc-typecheck.log`。

## 6. 证据与 B1 冻结（S13 hash amendment）

- 先归档：`evidence/b1-arc-reparam.s13-cmapkeybinds-archive.json`（sha `1aa3005679b28cc2…`）、`evidence/b1-gate-report.s13-cmapkeybinds-archive.json`（sha `28f3b6d84157502d…`）。
- 改前 `--json` 预检：**28/29，仅 `evidence.snapshotChain` FAIL**（17/18 hashes；唯一 mismatch `appTsSha256` a8fdf6ea… → 91ba78a9…；metaOk/assertionsOk true）。
- 仅改 `inputs.final.appTsSha256` → `91ba78a9ba77cce49b9833989356697f779c4f5af04bad90f07dc1165140b22c`；`lastAmendedBy='c-map-keybinds (task-73)'`；新增 `cMapKeybinds` 块（changed / archive / evidence / preAmendGate / notClaimed）；`cMapKeybinds.evidence.unitLog` 在动画冻结后 unit 重跑时更新 sha。
- 重跑 `npm run check:b1` → **29/29 PASS**；report `snapshot.arcLedger.sha256` = 当前 ledger sha `b01a8805dfc14a0d…`；18/18 hash chain + 27/27 assertions。
- **未改** world / geometry / collision / nav / visual / probe / walk 证据（byte-identical S13）；未重跑 546,544-tick B1 walk。
- `evidence/c-map-keybinds-integration.json`：generatedAt、appTsSha256、tests/c-slice-e2e.mjs sha、unit tests/pass/fail、e2e total/pass、b1 结果、文件/证据 sha256 表、新 check id 列表。

## 7. 复现

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
# 需要 :4180 dev server（vite dev），或 check:e2e 会自动起 preview
node node_modules\typescript\bin\tsc --noEmit
npm run test:unit
npm run build
node scripts\check-e2e.mjs          # smoke + probe-state + b6 camera + b4 npc + c-slice 308
npm run check:b1                    # 29/29（amendment 后）
```

## 8. 未完成 / 不宣称

- 地图是**路线示意图**（26 站坐标折线 + s 进度），不是地形底图/正射图；无缩放、平移、迷雾、任务标记/任务点、站点击传送、收藏；`x/z` 只用于画折线与玩家点。
- 地图只在 `playing` / `title` 打开（不是暂停菜单项）；打开时世界时钟继续走（state 仍 playing，与 journal/shop 同语义），若需要“暂停看地图”请用 Esc→暂停。
- 键位只重绑 11 个**动作键**；WASD/Space/Shift/C/方向键/数字 1–9/Esc/Enter 是固定操控键；无手柄、无组合键、无单键恢复（只有「恢复默认键位」/ 整组设置重置）；冲突拒绝而非自动交换。
- 未改 `validate-c-gate` / `docs/gates`；C gate 的 waiver / C-status 由 task-72 (c-gate-automation) 另行 regenerate。B1 gate 只做了 S13 app 哈希 amendment，不是重新走测。
- 未做 git 操作。
