# W14 验证记录 — 文案 / 版式 / 字幕

快照：after 截图 + 下列 e2e 均跑在 **e2e-mode build**（`npm run build:e2e` → `b-e45747c7ee7e`，world `e18aeadfd14da843`）的静态 preview `http://127.0.0.1:4182`（避开 dev HMR 被其它 W 改文件打断）。
构建时源码快照：`src/game/app.ts` = `6daa8f5e…`（21:18:29，W14 最后一改），`src/main.ts` = `290b169a…`（21:06:42），`src/styles.css` = `7bbb0272…`（21:04:52）。
> 之后 21:26:29 另一条线 W17（stationArrivalCine）改过 app.ts（现 `083eb154…`）；已复核 W14 文案/plainUiCopy/zoneDisplayTitle/panoLiveLine 字符串仍在、`npm run typecheck` PASS。after 截图对应 21:18 快照。

## 截图（1280×800，真实 app）

- `evidence/pano-w14/before/`：01-title, 02-establishing, 03-hud, 04-map, 05-settings, 06-pause, 07-subtitle, 08-audio-guide, 09-tour-overview, 10-journal, 11-photo, 12-hud-walk（+ ref-*；来源见 `SOURCES.md`）。
- `evidence/pano-w14/after/`：01-title, 02-establishing, 03-hud, 04-map, 05-settings, 06-pause, 07-subtitle, 08-audio-guide, 09-tour-overview, 10-journal, 11-photo, 12-hud-walk（`capture.json`）。
- 截图脚本：`node tests/pano-w14-ui-capture.mjs --phase after --url http://127.0.0.1:4182`（after 12 shots, errors=0）。
  - establishing 需等待 W15 landmark gate（脚本 wait 180s）；handoff 后 pointer lock 生效，后续 M/Esc/O/J/P 用键盘（GUI 点击会移动视角）。
- 关键对比：before `07-subtitle`（780×86 三行居中、压住地名/仪表）→ after `07-subtitle`（单行、右缘与仪表对齐）。

## 字幕单行 + 右下仪表对齐（copy-audit geometry，真实 1280×800）

```
subBox:    left 401.33  right 1256.00  top 679.06  bottom 720.00  (854.67 × 40.94)
readoutBox:left 872.16  right 1256.00  top 727.13  bottom 782.00  (383.84 × 54.88)
rightEdgeDeltaPx = 0           → 右缘严格同缘（--hud-edge 24px）
gapAboveReadoutPx = 7.13       → 位于仪表正上方
cueLineCount = 1               → cue 单行（getClientRects 只 1 条）
cueWhiteSpace = nowrap, cueClipped = false
```
另：字幕在 journal / shop / dialogue / settings / map / save / photo / pause 开启时自动隐藏（不进模态/留影画面）；`guideSubtitles` 开关仍有效。

## 文案扫描

`node tests/pano-w14-copy-audit.mjs`（OPENWORLD_URL=4182）→ `evidence/pano-w14/copy-audit.json`
- 13 个界面 innerText：title / settings / map-title / establishing / hud / map-playing / pause / settings-playing / tour-overview / journal / audio-guide / photo / subtitle
- 禁用开发词（设计级, P1 运行时, 全景 P1, D MAINLINE, FULL ROUTE, HOTSPOT, LOD0/1, DPR, WGS84, arc s, 碰撞体, 三角面, 场景已就绪, QA 探针, PAUSED, SETTINGS, PHOTO MODE, SAVE ARCHIVE, 流式 cell, 固定 tick, B5, legacy, WebGPU, WebGL2, localStorage, TTS…）命中：**0**
- 结果：**W14 COPY AUDIT PASS** — screens=13, failed=0, errors=0。
- 内容数据里的「（设计级）」「设计级测试道具」等（unit-test 仍要求保留在 JSON）在 `gameplayUi.plainUiCopy` 显示层清理（不改数据 / id）；toast 也走 plainUiCopy。

## 测试结果（本机，preview 4182，OPENWORLD_URL 指向它）

| 检查 | 结果 |
|---|---|
| `npm run typecheck` | PASS (0 errors) |
| `tests/unit/panoW14Copy.test.mjs`（新增 3 条 plainUiCopy 单测） | 3/3 PASS |
| UI 相关单测（panoramaConfigUi / cMapKeybinds / cPhotoSettings / entryVista / panoramaAudio / audioDirector / saveManager / audioBus） | 115/115 PASS |
| `tests/c-slice-e2e.mjs`（含改后文案断言） | **309/309 PASS** → `evidence/c-slice-e2e.json` |
| `tests/pano-config-ui-e2e.mjs` | **53/53 PASS** → `evidence/pano-config-ui/pano-config-ui-e2e.json` |
| `tests/audio-autoguide-e2e.mjs` | **39/39 ok** → `evidence/pano-audio/audio-autoguide-e2e.json` |
| `tests/audio-experience-e2e.mjs` | **44/44 PASS** → `evidence/pano-audio/audio-experience-e2e.json` |
| `tests/pano-single-route-e2e.mjs` | **25/25 PASS** → `evidence/pano-polish-travel/pano-single-route-e2e.json` |
| `tests/pano-map-entry-e2e.mjs` | **221/221 PASS** → `evidence/pano-polish-travel/pano-map-entry-e2e.json` |
| `tests/f-save-ui-e2e.mjs` | **89/89 PASS** → `evidence/f-save-ui-e2e.json` |
| W15（pano-entry-vista）`entry-vista-e2e` | 72/72 PASS → `evidence/pano-entry-vista/entry-vista-e2e.json` |
| W15 `d-mainline-e2e` | 450/450 PASS → `evidence/pano-entry-vista/w15/d-mainline-e2e-w15.json` |
| W15 `panorama-e2e` | 513/523（10 FAIL 全为 `g.*` ground-terrace / walkOnTerrace，W9/W8 地形线领域，与本 W14 无关）→ `evidence/pano-entry-vista/w15/panorama-e2e-w15.json` |

> 全量 `npm run test:unit` 在本轮跑时出现若干 `worldDatabase/pwa` hash 期望旧值 `a55922c3…` ≠ 当前数据 `e18aeadf…` 的失败（W8/W9 改数据后的基线漂移，非 W14 文案/CSS 相关）；W14 涉及的 UI 单测子集 115/115 通过、`panoW14Copy` 3/3 通过。

## e2e 断言更新（仅文案，不降覆盖）

- `tests/pano-single-route-e2e.mjs`: D MAINLINE→泰山御道+一日登顶；开始行走→启程+正阳门；PANORAMA→岱庙全景。
- `tests/d-mainline-e2e.mjs`: mainlineCopy → 新 eyebrow / lead / 山行手记。
- `tests/panorama-e2e.mjs`: 契约占位 0 → 待续 0；dmainCopyPreserved 新文案；title 隐藏 HUD 后 `#tour-open-btn` 改 mounted 断言 + 新增 `start.hudChromeVisible`（playing 后可见）。
- `tests/pano-config-ui-e2e.mjs`: live 行 渲染/DPR/视距/地标 LOD0/NPC 视距/时间天气 HUD → 画面/精细/远山/近景/山客/节气天气；节约 GPU → 省画境。
- `tests/c-slice-e2e.mjs`: 设计级演示→山行手记；路线图→御道全图；暂停→暂歇。
- `tests/entry-vista-e2e.mjs`: W15 负责更新（望岳之门 / 启程 / 御道鸟瞰 / gate）。


## W14 v2 — 用户反馈「美化这两个界面」（主线行记 + 左上任务手记；1386×1199 截图）

用户截图中的「（设计级）」「item.cslice.stampbook ×1」来自旧构建。当前源已将内容数据的设计口径标记在 **显示层** 清除（`plainUiCopy`），并修掉未识别物品 id：`item.cslice.stampbook` → 红门文牒（`gameplayController.journal()` fallback；未知 `item.*` → 山行旧物）。字幕在 journal 打开时隐藏（`audioGuidePanel` modal guard）。

### 行记（#gp-journal）重设计
- 卡宽 880 → **1140**，flex 纵向：头部（eyebrow + 30px 宋体标题 + 副题）/ **数据条**（印章 0 / 26 · 图鉴 1 / 85 · 行囊 1 件 · 右「数游泰山 · 泰山御道」）/ 可滚动双栏（左山行手记 / 右文牒）—— 头部与底部备注固定，不再整卡滚动。
- 任务：四章卡片 = 朱砂序号「壹贰叁肆」+ 章题 + 状态胶囊（进行中/未开始/已完成）+ 章节·站题 + 目标清单；**当前章展开叙述**，未至/已完成章的「此章行止」折叠（`<details>`）；去掉重复的「一日登顶 · 第一章 · …」行。
- 印章：26 格 **三列徽章网格**（未盖/已盖 区分）；顶部进度条；
- 图鉴：默认折叠（`图鉴 83 / 85` summary + 进度条，点开看 85 条，含已解锁/未解锁）；行囊：chip 列表；`印章 26 / 26`、`图鉴 83 / 85`、`已完成`、`已解锁` 等 e2e 文本保持。
- 滚动条细化（6px 金线），`#gp-journal` 遮罩加深（radial + blur 8），卡片金顶线。

### 左上任务手记（#gp-quest）重设计
- 去掉与标题重复的 chapter 行；补 **章节进度 pips**（4 段，当前金/已过金褐/未至淡白）；step 做成胶囊；目标行间距/字号优化；
- 通关文牒摘要下加 **金色进度条**（0% → 26 印）；行囊从「行囊：…」长句 → 「行囊」标签 + 每个物品一枚 chip（`gp-bag-item`）；
- 保留 `.gp-quest-item[data-quest-id]` / `.gp-obj[data-objective-id]` / `#gp-stamp-count` / `.gp-stamp[data-stamp-id]` 等 e2e 钩子；完成态 ✓ 不变。

### 新截图 / 结果
- `evidence/pano-w14/after/10-journal.png`（1280×800，v2 重拍）、`03-hud.png`、`12-hud-walk.png`（v2 重拍）。
- `evidence/pano-w14/after/13-journal-1386.png`、`14-hud-1386.png` + `detail-capture.json`（1386×1199，用户截图同尺寸；`scripts: tests/pano-w14-detail-capture.mjs`）。
  - detail: journal hasDesignLevelWord=false, hasItemId=false; hud hasDesignLevelWord=false, hasItemId=false。
- 重拍后：`c-slice-e2e` **309/309 PASS**，`d-mainline-e2e` **450/450 PASS**，copy-audit **PASS**（journal innerText 734 chars, 0 禁用词），typecheck PASS；字幕几何不变（rightEdgeDelta 0 / cueLineCount 1）。
- 本轮改动：`src/ui/gameplayUi.ts`（renderJournal/renderQuest/CSS）、`src/ui/gameplayController.ts`（inventory fallback name）、`tests/pano-w14-detail-capture.mjs`；e2e 未改断言（旧断言全部通过）。
