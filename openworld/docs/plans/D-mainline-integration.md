# D 主线接 app：可选全路线主线模式（task-78）

> **作者**：d-mainline-integrate · task-78 · **2026-12-20 10:15 +08**
> **对象**：`world-src/gameplay/d-mainline.content.json` → `src/game/app.ts` / `GameplayController` / `GameplayUi`（可选 `?zone=full&mainline=1` 全路线模式）
> **状态**：✅ 可选接线完成 + 真实 app e2e **450/450**；C slice e2e **308/308**、unit **655/655**、B1 gate **29/29** 保持；未做 git。

## 0. 一句话结果

`?zone=full&mainline=1` 现在把 D 四章主线内容挂到**真正的 app** 上：同一个 `GameplayController`，s 轴用 full route 的 arc-length（0 → 9869.63 m），26 站锚点来自 `world-src/route-stations.json` 的 `stations[].s`。e2e 用真实 DOM + 键盘（G / Enter / 数字键 / J / M / Esc）逐站走完 **26 个里程碑**（reach → seal → stop → [talk]），中途在 ch1→ch2 边界做 save→reload 续玩，最后 4 章 completed / 26 印章 / 83 codex，再做 2 个可选 chat 到 85/85。

**这是可选模式，默认关闭**：`zone=street`（默认）仍是 C 垂直切片（代码路径未改）；`zone=stairs` 仍无 gameplay；**裸 `?zone=full` 仍是 QA probe，不挂 gameplay controller**（e2e `optin.plainFullRouteHasNoGameplay` 断言 `gameplay() === null`）。

**不宣称 D 门通过**：本次只完成 D-EXIT-3/4/8 的 **design-level + app runtime（s-proximity 交互模型）**证据；场景实体（26 个印章装置 / 停点物件 / NPC 网格）、portal、60fps、预算等 D 门其它条款仍归其它任务/审计。

## 1. 入口与体验

- URL：`/?zone=full&mainline=1`（别名：`?zone=full&gameplay=dmain`、`mainline=true`、`mainline=dmain`；**只在 `zone=full` 时生效**）。
- 标题页「验证区」多一个链接 **`一日登顶（全路线主线）`**（`#zone-link-mainline`，由 `app.ts` 动态注入，`main.ts` 未改）；激活时高亮。
- 标题页文案切为：`一日登顶 · 四章主线 · 26 站（设计级）· 全御道 0 → 9869.6 m` / `全路线 arc s 0 → 9869.6 m · G 驻足 / 盖印 / 交谈 · J 行记 · M 地图`；HUD eyebrow `TAISHAN YUDAO · D MAINLINE · 一日登顶`。
- `GameplayUi` 新增 `GameplayUiOptions.contentId`（默认 `cslice`，文案不动）；`dmain` 时：任务 eyebrow `任务 · 一日登顶（设计级）`、图鉴标题 `一日登顶 · 主线行记`、图鉴说明换 task-75 设计级主线文案、对话 tag `设计级主线对话`。
- `GameplayDebugInfo.mode: 'cslice' | 'dmain'`（e2e 以此断模式）。
- 质量切换链接在主线模式下保留 `mainline=1`（`updateQualityLinks`）。
- 主线模式没有 shop/wallet；`npcScheduleBook: []`（C 街市摊主不出现在 D 主线）；`timeWeather` 仍用 08:00 春·晴（C 同款默认，HUD 时间条可见）。

## 2. 接线（只加性改动）

| 文件 | 行 | 改动 |
|---|---|---|
| `src/game/app.ts` | L28, L55 | import `d-mainline.content.json` → `D_MAINLINE_CONTENT`（不拼 C 表，s 轴不同） |
| `src/game/app.ts` | L466-467, L492-497 | `mainlineRequested` / `gameplayMode`；query 解析：仅 `zone=full` 且 `mainline∈{1,true,dmain}` 或 `gameplay=dmain` |
| `src/game/app.ts` | L772-834 | `initGameplay()`：`mainline` 时 new `GameplayController({ content: D_MAINLINE_CONTENT, initialS: this.lastS, npcScheduleBook: [], ...同款 save 恢复 })`；street 分支原样 |
| `src/game/app.ts` | L644-658 | `updateQualityLinks()` 注入 `#zone-link-mainline` 并维护 is-active；质量切换带 `mainline=1` |
| `src/game/app.ts` | L1723-1740 | `applyZoneCopy()` mainline 版 title/lead/chip 文案；裸 full probe 文案不变 |
| `src/game/app.ts` | L1187 | `gameplayDebugInfo()` 增加 `mode` |
| `src/ui/gameplayUi.ts` | L31-35, L62, L133-155 | `GameplayUiOptions.contentId` → `applyContentCopy()`；默认 C 文案逐字不变 |
| `tests/d-mainline-e2e.mjs` | 新文件 | 450 条 check 的 full-route mainline app e2e |

未改：`world-src/gameplay/d-mainline.content.json`（task-75 落盘，sha `5965f66c…`）、`route-stations.json`、`world.v2.json`、`GameplayController`、`package.json`、`scripts/check-e2e.mjs`。

## 3. route-stations s 的用法

- 26 站 s 取自 `world-src/route-stations.json` `stations[].s`（**current arc s**，非 `sNearestCurrent`）；`d-mainline.content.json` 的 `stamps[].s` / `interactions[].s` / `regions[].s` 镜像该值（e2e `boot.stampsFollowRouteStationsS` 逐站断言 `|stamp.s - station.s| ≤ 0.0015 m`）。
- 每站 e2e 调 `window.__openworld.teleportAtS(station.s)`（走真实 full-route guide；不是直接改 controller 的 s）→ `teleportS` 断言物理 settle 后 s 与站 s 差 ≤1.5 m（26/26 通过；最大 +0.903 m @ duisongshan，见 `samples.milestones[].sAfter`）。
- 站点之间的 `reach` 由真实 `GameplayController.setS()`（app 的 fixed tick / teleport 调用）触发；盖印/驻足/交谈由真实 `G` 键 → DOM prompt → `GameplayController.interact()` → 对话状态机（Enter / 数字键）。

## 4. e2e：26 站里程碑（真实 app + DOM + 键盘）

命令：`node tests/d-mainline-e2e.mjs`（默认 `OPENWORLD_URL=http://127.0.0.1:4180`；`D_MAINLINE_E2E_OUT` 可改输出）
结果：**450/450 PASS** → `evidence/d-mainline-e2e.json`；截图 `evidence/d-mainline-{title,start,dialogue,complete,journal,map}.png`。

流程：boot（4 quests / 26 stamps / 模式 / 文案 / 26站地图 / 无手势无音频）→ 点开始 → 越级门控 → 26 站 → ch1 后 save+reload → 余下 22 站 → 4 章完成 → J 图鉴 → M 地图 → 2 个可选 chat → 通关后重复 talk 幂等 → 裸 `?zone=full` 无 gameplay 断言 → 错误预算（console/page/api 全 0）。

26 站实跑（`samples.milestones`；`promptIds` 全部由真实 G 键使用；每站断言 prompt 可用、required objectives 全 1、印章唯一递增、stage 推进）：

| # | 站 id | 名 | s (m) | 实际 G 交互序列 | 章内 stage 后 | 停留 stage |
|---|---|---|---|---|---|---|
| 1 | `daimiao` | 岱庙 | 0 | daimiao.seal → daimiao.stop → daimiao.talk | 1 | 1 |
| 2 | `daizongfang` | 岱宗坊 | 665.089259 | daizongfang.seal → daizongfang.stop | 2 | 2 |
| 3 | `guandimiao` | 关帝庙 | 1649.246776 | guandimiao.seal → guandimiao.stop | 3 | 3 |
| 4 | `yitianmen` | 一天门·孔子登临处 | 1868.781819 | yitianmen.seal → yitianmen.stop | 4 | 3 |
| 5 | `hongmengong` | 红门宫 | 1874.418792 | hongmengong.seal → hongmengong.stop | 5 | 1 |
| 6 | `wanxianlou` | 万仙楼 | 2271.097984 | wanxianlou.seal → wanxianlou.stop | 6 | 2 |
| 7 | `doumugong` | 斗母宫 | 3147.055721 | doumugong.seal → doumugong.stop | 7 | 3 |
| 8 | `jingshiyu` | 经石峪 | 3710.840885 | jingshiyu.seal → jingshiyu.stop → jingshiyu.talk | 8 | 4 |
| 9 | `hutian` | 壶天阁 | 5420.274529 | hutian.seal → hutian.stop | 9 | 5 |
| 10 | `huimaling` | 回马岭 | 5566.889189 | huimaling.seal → huimaling.stop | 10 | 5 |
| 11 | `zhongtianmen` | 中天门 | 5991.865985 | zhongtianmen.seal → zhongtianmen.stop → zhongtianmen.talk | 11 | 1 |
| 12 | `kuaihuosanli` | 快活三里 | 6550.709632 | kuaihuosanli.seal → kuaihuosanli.stop | 12 | 2 |
| 13 | `yunbuqiao` | 云步桥 | 7017.067589 | yunbuqiao.seal → yunbuqiao.stop | 13 | 3 |
| 14 | `wudafusong` | 五大夫松 | 7056.164896 | wudafusong.seal → wudafusong.stop | 14 | 4 |
| 15 | `wangrensong` | 望人松 | 7176.413789 | wangrensong.seal → wangrensong.stop | 15 | 5 |
| 16 | `chaoyangdong` | 朝阳洞 | 7254.766872 | chaoyangdong.seal → chaoyangdong.stop | 16 | 6 |
| 17 | `duisongshan` | 对松山 | 7700.720079 | duisongshan.seal → duisongshan.stop | 17 | 7 |
| 18 | `shibapan` | 十八盘 | 8069.35945 | shibapan.seal → shibapan.stop | 18 | 8 |
| 19 | `shengxianfang` | 升仙坊 | 8354.219422 | shengxianfang.seal → shengxianfang.stop | 19 | 9 |
| 20 | `nantianmen` | 南天门 | 8502.566253 | nantianmen.seal → nantianmen.stop | 20 | 9 |
| 21 | `tianjie` | 天街 | 8792.819026 | tianjie.seal → tianjie.stop | 21 | 1 |
| 22 | `bixiaci` | 碧霞祠 | 9149.167898 | bixiaci.seal → bixiaci.stop → bixiaci.talk | 22 | 2 |
| 23 | `tangmoya` | 唐摩崖 | 9349.005082 | tangmoya.seal → tangmoya.stop | 23 | 3 |
| 24 | `wuyueduzun` | 五岳独尊 | 9511.146939 | wuyueduzun.seal → wuyueduzun.stop | 24 | 4 |
| 25 | `yuhuangding` | 玉皇顶 | 9583.069102 | yuhuangding.seal → yuhuangding.stop | 25 | 5 |
| 26 | `riguanfeng` | 日观峰·拱北石 | 9869.632719 | riguanfeng.seal → riguanfeng.stop → riguanfeng.talk | 26 | 5 |

每站检查（8 条/站，部分站多 1 条 reach）：`teleportS` `promptSealShown` `stageActive` `reachDone` `stampCollected` `stampCount` `stampsUnique` `stampCountUi` `requiredObjectivesDone` `interactionsUsed` `promptsAvailable` `stageAdvanced` `screenPlaying`。

### 4.1 关键断点

- **越级门控**：start 后 `teleportAtS(daizongfang.s)` → prompt `int.d.daizongfang.seal`，`data-available=false` / `data-reason=conditions` / hint `先走到第 2 站「岱宗坊」，完成前面站点后再来盖印。`；按 G → toast 同 hint，stamps 0、stage 0 不变、无对话（`gate.*` 6 条）。
- **save → reload（ch1→ch2 边界，4/26 站后）**：`gameplaySave()` → `page.reload()` → ready 后：mode=dmain、title、stamps=4、ch1 completed、ch2 active stage 0、stamps 4 枚都还原、permit/flags 保留；再点开始 → 第二章追踪恢复 → 继续 5→26 站（`reload.*` 17 条）。
- **终局**：4 quests completed、`stampCount=26`（unique 26，26 个 `stamp.d.<id>` 全有）、`dmain.complete/sunrise`、`dmain.chapters=4`、`mainline.completions=1`、talked=5、codex 83（缺的正好是 2 个 chat）、奖励 6 件；tracker 4 个 completed（`final.*`）。
- **图鉴（J）**：`一日登顶 · 主线行记`、`印章 26 / 26`、`图鉴 83 / 85`、四章名 + `已完成`（`journal.*`）。
- **地图（M）**：26 站 full-route 地图，`s=9869.63`、`sMax=9869.63`、`percent=100`（`map.*`）。
- **可选 chat（s+1.5）**：`kuaihuosanli` chat → `item.d.tea` + `codex.d.culture.tea`（84）；`tianjie` chat → `codex.d.culture.tianjie`（85/85）。
- **通关后重复 talk**：`riguanfeng` 的 talk（无 once）再次对话后 stamps 仍 26 unique、codex 85。
- **opt-in**：新开页 `?zone=full`（无 mainline）→ ready 且 `gameplay() === null`、`errors=[]`。
- **错误预算**：console / page / api errors 全 0；reload 前 api errors 0。

### 4.2 一次 flake 与修正（如实披露）

- 初版 e2e 在 run1 / run4 各失败一次：reload 后第一段对话（hongmengong.stop，2 节点）被极快 Enter-Enter 关闭后，**异步 `pointerlockchange`** 才到，app 的 lock-loss handler 把 `playing` 切成 `paused`（check detail `screen=paused locked=false input=pause`）→ 后续 prompt 全错位。
- 这是既有 pointer-lock 行为的时序窗口（C 切片同理），不是 D 接线逻辑错误；**只改 e2e 节奏**：对话打开后加 180 ms 阅读拍，让事件在 `screen==='dialogue'` 内到达（并在每站第一段 stop 对话处截图，也天然给足时间）。
- 修正后连续 **5 次** 完整 e2e（run6–run10）全部 **450/450 PASS**；`evidence/d-mainline-e2e.json` 为最后一次 run10 的产物（generatedAt `2026-12-20T02:13:15.448Z`）。

## 5. 回归保持（本机实测）

| 检查 | 命令 | 结果 | 证据 |
|---|---|---|---|
| typecheck | `npm run typecheck` | exit 0 | `evidence/d-mainline-final-typecheck.log` |
| unit | `npm run test:unit` | **655 / 655**, 0 fail（含 `dMainline.test.mjs` 14） | `evidence/d-mainline-final-unit.log`（基线 `evidence/d-mainline-unit-baseline.log`） |
| C slice e2e | `node tests/c-slice-e2e.mjs` | **308 / 308**, ok=true | `evidence/c-slice-e2e.json`（已重跑）, `evidence/d-mainline-final-c-slice-e2e.log` |
| B1 gate | `npm run check:b1` | **29 / 29 PASS**, 0 fail, 0 NOT_DONE | `evidence/b1-gate-report.json`, `evidence/d-mainline-final-b1.log` |
| B6 gate | `npm run b6:gate` | waiver-aware PASS（24 PASS + 5 waived + 4 ADVISORY；literalVerdict NOT_PASS） | `evidence/b6-b-gate-report.json`, `evidence/d-mainline-final-b6-gate.log` |
| D mainline e2e | `node tests/d-mainline-e2e.mjs` | **450 / 450 PASS** | `evidence/d-mainline-e2e.json` |

### 5.1 B1 快照链 amendment（必须披露）

- `src/game/app.ts` 在 B1 gate 的 `evidence/b1-arc-reparam.json.inputs.final.appTsSha256` 哈希链里；app.ts 一改，`evidence.snapshotChain` 立刻 17/18 → gate 28/29 FAIL。**这是既有流程**（B5/C 各轮都做过 app.ts 单 hash 重绑）。
- 本轮按同一惯例：先存档 `evidence/b1-arc-reparam.s13-dmainline-archive.json`（旧 ledger sha `b01a8805…`）→ 只改 `inputs.final.appTsSha256`：`91ba78a9…` → `4e5b218d…` → 增 `dMainlineIntegration` amendment 记录（旧/新 hash、改动清单、archive、note）→ `lastAmendedAt/lastAmendedBy`。
- 重绑后 `npm run check:b1` → **29/29 PASS**（snapshotChain 18/18）。world / full-profile / validation / after-bypass / probe / walk evidence 全部逐字节未动；**未重跑 546,544 tick 的 B6 走测**（route 数据未变，`simulate()` 未改）。
- 因 ledger + b1-gate-report 的 sha 变化，`evidence/b6-b-gate-report.json` 旧快照 2 项 stale → 已跑 `npm run b6:gate` 刷新快照（同 waiver-aware PASS，24/5 waived/4 ADVISORY，literal NOT_PASS）；live typecheck/unit/validate-world/B1 gate 全过，`validate-world` 为 stdout-only 不改文件。
- 新 ledger sha `0738ceb5…`；新 b1-gate-report sha `05cbabe3…`；新 b6 report generatedAt `2026-12-20T02:15:14.353Z`。

## 6. 文件哈希（本机实测）

| 文件 | bytes | sha256 |
|---|---|---|
| `src/game/app.ts` | 110843 | `4e5b218da13a2174987d01994511429920d970a21d813bd32f1cc796d6c22de1` |
| `src/ui/gameplayUi.ts` | 40095 | `4d1e3c5387f496a0bb737bc3bf43fd546a79331a9e1224d9e4d59b693caa1234` |
| `tests/d-mainline-e2e.mjs` | 28775 | `697323dd6c8370224ba30a0d5c9a77c7a21a48c051ced7e207b6359512d8c56e` |
| `world-src/gameplay/d-mainline.content.json` | 137668 | `5965f66cc08ef1c9c7fe31c3bb18979b5fb0046dd1857ac04c5a0920ec617633` |
| `world-src/route-stations.json` | 90029 | `0f1245d1218864703810cade8322211ee00666a269d1a3897139a21f114429ec` |
| `evidence/d-mainline-e2e.json` | 76017 | `d3197ceb5eeeff9a807015b6b0c2147c79060732e65dac6063bb8ed03b4135d1` |
| `evidence/d-mainline-integration.json` | (manifest) | 见文件内 `evidenceHashes` |
| `evidence/b1-arc-reparam.json` | 91798 | `0738ceb55946f85b931d0c3504b775ae9735fefac999351427c8cd5a52bdd36b` |
| `evidence/b1-gate-report.json` | 54619 | `05cbabe35a9cd06e1671a65e16a2d0a6f17362a1b749510e53a64f565b03bab6` |
| `evidence/c-slice-e2e.json` | 56278 | `a4017375618cd24568bd61ee63c8d71b5e595f3103cc8910f001f6efbc3c746c` |

机器可读 manifest：`evidence/d-mainline-integration.json`（`ok:true`、`appWired:true`、`mode:'dmain-full'`、world contentHash `7dc11b8179f2715b` 绑定、tests/ranges/hashes/samples.milestones）。

## 7. 边界 / 未宣称

- **内容为 design-level**（task-75 的「设计级」文案），未做文化/史实校核；不是 D 门 PASS 声明。
- **玩法模型与 C 切片相同**：`GameplayController` 的 s-proximity（`promptsAt(s)`），26 站没有场景实体/装置/NPC 网格绑定；e2e 用 `teleportAtS(route-stations s)` 到站（不是物理走完 9869 m）。
- **full-route 物理走测**仍是 B6（world 未改，沿用）；本任务未重跑 546k tick 走测。
- **C 地图 `mapData.ts`** 的站 s 仍为旧 `sNearestCurrent`（既有 C 设计，未改）；因此主线 e2e 的 M 地图只断言 26 站/百分比/开合，地图 counter 显示 `已过 25 / 26 站`（最后站 sNearestCurrent 与 arc 差极小所致）。D 主线锚点/传送不用 mapData。
- **timeWeather 时钟**在主线仍随 fixed tick 走（08:00 起）；D 主线无 time 条件，无影响；`npcScheduleBook=[]` 故无 NPC 活动 chip。
- **未改** `package.json` / `scripts/check-e2e.mjs`（不在本任务写范围）：`d-mainline-e2e.mjs` 尚未进 `check:e2e` / `npm run test:*`；lead 若要收口可加 `node tests/d-mainline-e2e.mjs`（或 `d:mainline:e2e` script）。
- 未做 git。

## 8. 复现

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
# 需要 dev server: npm run dev（127.0.0.1:4180）
npm run typecheck
npm run test:unit                      # 655/655
npm run check:b1                       # 29/29 PASS
$env:OPENWORLD_URL='http://127.0.0.1:4180'
node tests/c-slice-e2e.mjs              # 308/308 → evidence/c-slice-e2e.json
node tests/d-mainline-e2e.mjs           # 450/450 → evidence/d-mainline-e2e.json
npm run b6:gate                         # waiver-aware PASS → evidence/b6-b-gate-report.json
```

## 9. 后续（lead）

1. 把 `tests/d-mainline-e2e.mjs` 接进 `scripts/check-e2e.mjs`（或新 `d:mainline:e2e` script）；当前需手动运行。
2. 若要 D 门正式引用：`scripts/validate-d-gate.mjs` 已读 `evidence/d-mainline-integration.json` + `evidence/d-mainline-e2e.json`（`ok`/`appWired`/`summary` → runtime PASS）；d-gate-automation 负责出 `evidence/d-gate-report.json` + `docs/gates/D-status.md`。
3. 场景实体化：26 站印章装置 / 停点物件 / 5 个 talk NPC + 2 个 chat NPC 的网格与交互绑定仍是 D 后续。（当前是 controller-only 的 s 触发，与 C 切片同级）。
4. `pointerlockchange` 竞态可考虑在 app 侧做短暂宽限（本轮未改，避免动 C 切片行为；只在 e2e 加了 180ms 阅读拍）。

## 10. 相关文件

- `evidence/d-mainline-integration.json`（manifest）
- `evidence/d-mainline-e2e.json`（450 checks + 26 milestones + samples）
- `evidence/d-mainline-e2e-run{6..10}.log`（连续 5 次 PASS 日志）；`run1..run5` 留作 flake 排查记录
- `evidence/d-mainline-final-{typecheck,unit,b1,c-slice-e2e,b6-gate}.log` + `evidence/d-mainline-final-c-slice-e2e.log`
- `evidence/d-mainline-*.png`（title/start/dialogue/complete/journal/map）
- 相关：`docs/plans/D-mainline-content.md`、`docs/gates/D-status.md`（d-gate-automation 重审）
