# B1 candidate bypass 策略 · 独立评审

- 评审人：b1-reviewer（独立子智能体）
- 日期：2026-12-19
- 对象：阶段 B1 · full route（0–10412.2 m）的 candidate bypass 策略、证据与验收口径
- 方式：只读评审。未运行 build / probe，未改动既有文件；数值来自读源码与 JSON，及对 `public/data/generated/full-profile.json` 的只读统计。

**结论：不接受当前证据把 B1 判为通过，也不接受把当前 bypass 称作已验收的设计级路线。** 当前可接受的最高口径是：

> 在 candidate guide + 3 列 collision 探针下，固定 tick 的前向 autopilot 从 s=1 走到 s=7589，stuck=true，0 fallRespawn，未到 10411.5。

这是有效的探针进展（说明 bypass 让 autopilot 越过了此前的 stuck 点），不是 0→10412.2 可走的证据，也不是 bypass 几何/设计合格的证据。

## 1. 证据判定

### 1.1 有证据、可引用

- **topmost 原扫描**：`world-src/route-audit/topmost-culprits.json` 记 312,984 tris / 13,042 rows / **738 flagged rows / 19 zones**；`low-clearance-blocks.json`：threshold 2.0 m、**127 rows → 18 blocks**。本次只读核对，数值与 [B1 计划](../plans/B1-route-cleanup.md) 一致。注意这是对原几何、原中心线的扫描（见 F2）。
- **候选决策**：`world-src/decisions/data-repairs.json` 有 `fullBypasses` 5 条、`fullCurves` 3 条、`rejectedBypasses` 1 条；8 条都是 `status: candidate-pending-field-validation`、`confidence: designed`；[B1 计划](../plans/B1-route-cleanup.md) 第 146 行也明说这些是“实验性设计级绕行，不代表实测路线”。**设计级标注本身是对的**，问题在它没进 manifest / validator（F7）。
- **当前单向走测（1 次）**：`evidence/b-full-route-probe.json`（与 `test-results/b-full-route-probe.json` 字节一致）：ready=true、startS=1、endS=7589、simulatedTicks=196,962、groundedTicks=194,636、ungroundedTicks=2,325、**fallRespawns=0、stuck=true、reachedStopAt=false**、consoleErrors=[]、pageErrors=[]。这支持“候选 guide 下，到 7589 前没有 fallRespawn，也没有在 7589 前触发 stuck 判定（300 tick 无 >0.2 m 进展）”。
- **结构校验**：当前 `test-results/world-v2-validation.json`：0 error、320 warning（80 cells × 4 个 null 层：gameplay/navigation/audio/hlod）、3 routes / **80 cells**（street 3、stairs 11、full 66）；world contentHash `a2cb3b48bb864854` 与 `world.v2.json` 一致。它只证明结构、哈希与文件存在性（见 F7）。
- **改动范围**：`build-world.mjs:454–487` 的 `fullBypasses` / `fullCurves` 只替换 `generated/full-profile.json` 的行；`full` route 的 guide 就是该文件（`schemaVersion: guide-1-candidate-chord`，sha256 `be0936575abf703f`），collision 是同一文件的 3 列 strip（lats −2.3 / 0 / +2.3，`build-world.mjs:489–516`）；**visual 仍是 66 个原始 `corridor-*.glb`**（312,984 tris）。

### 1.2 不成立 / 未证明

| 被当作结论的说法 | 现状 |
|---|---|
| “full 路线已可走 / B1 通过” | 未到终点；单向；只走 s=1→7589；stuck=true；B1 自己定的门条件也未满足 |
| “topmost 已清 / 候选区已净空” | 没有 after-bypass 扫描；topmost 是对原几何、原中心线的扫描 |
| “3800 是平滑 U 弯，所以过了” | 实际是 1 cm 级的 180° 尖点，见 F1；autopilot 过 ≠ 几何合格 |
| “bypass 是 design-level accepted 路线” | 只在 decisions 文件里是 designed；未进 `world.v2.decisions` 的 provenance；无源级新 chunk；无视觉；无质量门 |
| “26 站已对齐 s” | 0/26 有映射；`route_km` 与 corridor s 不是同一口径 |
| “maxSlope 55 只是 QA 档” | 改的是全局 `PlayerController.maxSlopeCosine`，street/stairs/full 都受影响 |
| “validator 通过，所以可接受” | validator 只查结构；不查 bypass 质量、覆盖、净空、站映射 |
| “证据对应当前构建” | 证据无 contentHash / guide sha；修改时间早于当前 world.v2 / full-profile；无法绑定 |

## 2. 关键发现（按阻断程度）

### F1 [阻断] 3800 的 `fullCurves` 不是平滑 U 弯，是 1 cm 的 180° 尖点

`public/data/generated/full-profile.json` 的实际行：

- s=3802→3803：朝向 157.4° → −22.8°（**翻转 179.8°**）；水平步长 0.047 m → **0.010 m**；该步 Δy≈0.117 m → **Δy/Δh≈85°**。s=3803→3804：h≈0.0666 m、Δy≈0.117 m → 60.3°。
- 存储切向也在 3803 从 (+0.38, −0.92) 翻为 (−0.39, +0.92)。

所以 `b1-3800-uturn-bezier`（pull=30）不是“C1 平滑 U 弯”，而是控制点退化后的近似原路折返尖点。autopilot 能跨过它，靠的是按 s 的 lookAhead（1.5 m）与 1 cm 步长上的 autostep；这不能证明“U 弯可走”。**该 candidate 应撤回/重做**：按弧长重采样，并设最小转弯半径 / 单步转角上限（建议：无 cusp、最小半径 ≥4 m、单步朝向变化 ≤30°，最终阈值由 owner 签）。另外，逐行位移方向显示 5936→5937（5860 与 5955 两段衔接）约 37°、6250 入弯约 42–46° 的端点朝向跳变，也该纳入端点连续性门。

### F2 [阻断] topmost / 净空扫描是对原几何、原中心线的；bypass 后没有重扫

- `scripts/audit-topology.mjs:10–12` 读的是旧站 `../public/v3/corridor/profile.json` 与旧 corridor chunks；全脚本没有 `generated/full-profile.json`；`topmost-culprits.json.generatedAt` 为 06:54:49Z。扫描对象是**原 13,042 行 / 原 312,984 tris**，早于并独立于 candidate。
- 把 hairpin chord（1874.6–1914）也算进候选修改范围后，**738 flagged 中仅 73 行**落在被替换的 s 区间；**665 行仍在修改范围外**。低净空 **127 行中仅 27 行**落在候选范围（4 个 block 全覆盖：1891–1899、3794–3800、5865、6264–6268；1872–1879 只覆盖 5/8 行）；**100 行 / 13 个 block 完全未动**（含 8588.5–8592.3 的 22 行、9637.1–9651.1 的 15 行、9236.1–9246.1 的 11 行、9445.1–9455.1 的 11 行等）。
- 旧扫描按中心线每行的最高三角面 − profileY 计 excess，不检查胶囊半径 0.32 m / 车道横向 ±2.3 m / 新 collision 地高；2.0 m 是分诊阈值，不是完整净空测试。修改后的路径可能落在原扫描行之外。

→ 不能写“候选区 topmost=0”或“低净空已解决”。需要**按修改后的 path（至少中线 + 胶囊；建议覆盖车道宽度）对修改后的几何重新扫**，并输出新证据。

### F3 [阻断] bypass 只改 guide+collision，不改 visual；collision 是自造的 3 列 ribbon

- `full` route 的 66 个 visual 记录仍是原 `corridor/corridor-XXX.glb`（312,984 tris），未重切、未重做。candidate 只写 `generated/full-profile.json`，没有新的 source profile / chunks / visual。
- 新 collision 是 `full-profile` 非 riser 行 × 3 列的 strip（`build-world.mjs:409–418, 489–516`），**没有护栏，也不从原 GLB 几何派生**。s=3780–3840 等处的原视觉仍是旧发卡弯/旧支路，collision 与 guide 却已切走。
- 因而 “0 fallRespawn” 只证明角色踩在新造 ribbon 上没掉；不证明脚下有可见路面，不证明没悬空、没穿墙、没穿树、没与台地错位。按 [B1 计划](../plans/B1-route-cleanup.md):57 的源级要求，改线应“产出新 profile/chunks，重跑 topmost、净空、台阶 QA”。**在补齐视觉或明确准入为 probe-only 前，不能称 design-level accepted。**

### F4 [阻断] s 不再是距离：改线后全长对不上，26 站 / 100 m cell / 流式口径都会错

- 原 raw profile：s 跨度 10412.2 m，水平路径长 10370.0 m（已差 42.2 m）。当前 full guide：s 仍 0–10412.2，但水平路径长 **10172.8 m**（差 239.4 m）。
- 8 个候选把 **615 m 的 s 跨度压成 428.9 m 水平路程（差 186.1 m）**。逐项：5660 85→39.6（s 是水平的 2.15×）、6264 45→37.6、6851 135→106.2、7375 76→57.9、7543 41→30.5、3800 60→48.2、5860 134→73.7（1.82×）、5955 39→35.2。
- `s` 被 `atS`、`simulate` 的 lookAhead（1.5 m）、`streaming.lookaheadM:300` / `unloadBehindM:100`、200 m cell 边界、station s 等当作“米”使用。bypass 后这些全部失真；`s=10412.2` 也不再是“10.4 km 御道”的真实长度。**要么按弧长重参数化并同步所有 s 派生合同，要么显式改口径**；不能沉默地把 s 当参数。

### F5 [阻断] QA autopilot 与 guide 强耦合，是单向单次探针，不能独立证明可走

- `src/game/app.ts:609–685` 的 `simulate`：用 `this.zone.guide.nearest(feet,last)`（hint 窗口约 −0.5/+2.0 m，`src/game/data.ts:128–144`）找当前行，用 `guide.atS(now.s + lookAhead)`（探针传 1.5）取目标 yaw；**guide、collision 来自同一份 full-profile**。不是独立 nav / 输入 / 视觉校验；窄窗口看不到其他腿，路线错了也测不出。
- 只有 **1 次、前向、从 s=1 起**；没有反向/往返；`reachedStopAt=false`；没有 33 fps 变化、没有 portal/台阶/栏杆/相机断言；没有独立输入或横向扰动；`screen=title`，直接 `?zone=full` 临时入口，不是正常入口。
- trace 只保存最后 30 个 1 s 采样（无 x/z/cell）；B6 要的是每 tick 的 s/x/y/z/grounded/速度/cell。`npm run check:e2e` 只跑 smoke + probe-state（street/stairs，`scripts/check-e2e.mjs`）；`tests/probe-full-route.mjs` 不在回归内，`npm run check` 也不含它。
- **maxSlope 55°**：`src/game/playerController.ts:56–58` 直接改 `controller.maxSlopeCosine = cos(55°)`，是全局产品参数（street/stairs/full 都变），不是测试档；注释也自认“verify steepness rules separately”。按 50° 基线，当前 full guide 仍有 9 个 h>0.05 m 的步长 >50°：3804（60.3°）与 **7617–7624（最高 68.3°，8 行）**；另有 3803 一步 h≈0.01 m、坡度≈85° 未计入该 9 行。把 55 放宽只是把门推到别处，不是解决陡坡。“放宽到 60 仍停在 7589”只说明 7589 不是阈值问题，没有检验 7617 之后。
- 证据未绑定构建：JSON 无 world contentHash / guide sha / 命令；其文件修改时间（15:15:24）早于当前 full-profile / world.v2（15:17:59）与 validation（15:18:03）。须重建后用 hash 绑定重跑。

### F6 [阻断] 26 站 s 映射与完整 portal 审计仍未交

- `world-src/` 没有 station→s 表，也没有 build 产物含 station。只有旧站 `../../../data/stops.json` 的 26 条 `route_km`（max **8.406**；`route-info.json` 标称 9.5 km），与 corridor sMax **10412.2 m** 不是同一口径。当前 **0/26 有 s**。
- 门户只有 street 4 个（`world-src/route-audit/portals-street.json`）；其余 portal 没有同口径 s / 宽 / 高清单。“7 个 portal”的全量审计不可校。
- 按 B1 计划自己的门（line 58）：topmost=0 或逐区签字、26 站有 s、portal 净空可校、0 站无映射——目前无一完整满足（portal 只覆盖 street 的 4 个）。

### F7 [阻断] validator 与 manifest 不承载 bypass 的 provenance，也没有质量门

- `validate-world.mjs:54–59` 只强制两条 A 阶段 decision（hairpin-chord-candidate、stairs-riser-omit）；`63–109` 只查 schema、哈希、字节数、cell 连续、层存在；`111–117` 只做 JSON 可解析。**不查**：guide 的坡度/曲率/弧长/连续性、topmost/净空、26 站映射、bypass 是否登记、修改是否越界。
- `world.v2.decisions` 只有 2 条 repairs（无 8 条 fullBypasses/fullCurves；字符串搜索也没有 `b1-5660` 等）；`full` route 的 `sourceIds` 仅 `corridor-profile`、`corridor-manifest`，未引用 decisions；guide `schemaVersion = guide-1-candidate-chord` 把 5 个直弦 + 3 个 Bezier 混为一谈。违反 ADR 0002 的“修法必须显式进入 sources/provenance、不得悄悄溶入测量数据”。`npm run check` 在 B1 未通过时仍绿，也是因为它只查结构。
- 需要：把 candidate 决策写进 `world.v2.decisions`（带 appliesTo=full、fromS/toS、status、confidence、evidence）；validator 对“被应用的 candidate 未登记 / 修改行越出声明范围 / 缺 quality 结果 / 缺 hash 绑定”直接 error。

### F8 [高] 证据卫生与文档口径不同步

- 当前 B1 计划仍写 validator “3 routes / 71 cells … warnings 284”，实际 report 是 **80 cells（stairs 11）/ 320 warnings**（4 个 null 层 × 80）；应更新。
- 证据是 `evidence` 与 `test-results` 的同一份拷贝，无生成命令、无 hash；见 F5。B1 计划里“3800 平滑 U 弯（Bezier pull=30）”标题应改。
- 文档对“设计级”的总体措辞（第 146 行）是对的；需要把它贯彻到 manifest、validator 和验收句子里，而不是只在计划里。

## 3. 可接受的 gate 条件（建议）

### 3.1 现在可接受的表述（不改代码也可以先做）

1. B1 保持 **in progress / blocked**，不进入 B2，不用“full 可走”对外；把“full 走测”写为“candidate guide 驱动的单向 autopilot 探针：s=1→7589，stuck=true，0 fallRespawn”。
2. 8 条 candidate 保持 `candidate-pending-field-validation` / `designed`；不得升级为 accepted，不得称实测。
3. 立即撤回“3800 平滑 U 弯”说法；把 `maxSlopeCosine=55°` 标为待审的全局产品参数改动（建议先还原 50°），不算 QA 通过。
4. 不再继续追加 bypass；先补下面 3.2。

### 3.2 若要把任何 candidate 接受为 design-level route（进 B2 的必要条件）

- **G1 决策/来源**：每条 candidate 有独立 decision（`id, appliesTo=full, fromS, toS, type, geometry spec, status, confidence=designed, evidence[]`），并进 `world.v2.decisions` 与 full route provenance；guide sha、decision 内容、profile sha 可追踪；`sourceIds` 不能只写原始 corridor。
- **G2 几何质量**：按弧长重采样；相邻行 `|Δs − 水平长度|` 在容差内；无 cusp / 自交 / 重叠；单步朝向变化与最小转弯半径有阈值并通过；每步实际坡度（Δy/Δh）≤ **50°**（当前控制器设计值）；端点切向连续。当前 3800 未过（85° / 179.8° cusp）。阈值建议写进 validator，owner 签。
- **G3 改后重新扫描**：按修改后的 path（至少中线 + 胶囊半径；建议覆盖车道宽度），用修改后的 geometry 重跑 topmost / 净空并入档。19 个 zone 逐区 `disposition` 签字（fixed / bridge-overpass accepted / out-of-path with proof）；**18/18 低净空 block** 有对应证据或签字例外；不能再用原 738 的数字说清掉。
- **G4 源级与视觉一致**：bypass 有新的 source profile/chunks（或明确的新源级 design 文件），visual 与 collision 同源并都重烘；抽查各端点 / 弯心截图，无悬空、嵌入、穿墙；否则只能标 **probe-only**，不算 B1 设计验收。
- **G5 s 与站位**：解决 F4 的 s 口径（建议弧长重参数化并更新 cell / streaming）；出 26/26 station→s 映射表（id / name / s / 来源 / 误差 / confidence，0 missing）；补全 portal 清单与净空（4 street + 其余），否则 B1 门仍不过。
- **G6 走测证据**：clean rebuild 后绑定 contentHash + guide sha 重跑；**0→10412.2→0 双向**、固定 60 Hz，`ok:true`、`reachedStopAt:true`、`stuck:false`、`fallRespawns:0`、不缺 cell/collision；保存**每 tick** 的 s/x/y/z/grounded/speed/cell 全 trace；至少重复 2 次，并加 lookAhead / 横向偏移 / 33 fps 变化的鲁棒性；把 full 探针纳入 `npm run check`（现有 `check:e2e` 只覆盖 street/stairs）。
- **G7 validator 硬门**：上述 G1–G3 / G5 的关键项写入 blocking validator（candidate 登记、范围、hash、弧长、坡度、净空证据、station 映射）；0 error 才算过；不能再用现有结构 validator 的 PASS 代表质量通过。

## 4. 最优先下一步

1. **立即**：停止在 7589 处继续追加 bypass；B1 状态改回 blocked；修正“3800 平滑 U 弯”“maxSlope 55 QA”等表述；恢复 `maxSlopeCosine` 50°（或立 ADR 说明全局产品变更）。
2. **先修 3800 + 弧长**：按弧长重采样 Bezier；设最小转弯半径 / 转角阈值；重算 7617–7624 的 68.3° 陡坡如何解决（改坡道 / 改线，不是放宽阈值）。这是继续任何走测前最低成本的纠错。
3. **做 after-bypass 复扫**：用新 path + 新几何重跑 topmost / 净空；先覆盖 8 个候选范围，再补 13 个未动 block；输出新的 machine-readable 结果与 19 区 disposition 表。
4. **补齐来源/门**：把 8 条 candidate 写进 `world.v2.decisions` + provenance；加 blocking validator；重建后带 hash 重跑 probe；建 26 站 s 映射表与 portal 清单。
5. **之后才是 QA 扩面**：独立输入 / 双向 / 全 trace / CI 化。若只能做其中一件：先修 3800 与 after-bypass 复扫——否则只是在未验证的候选几何上越走越远。

## 附：本次只读核算的候选几何数字

由 `public/data/generated/full-profile.json` 相邻行计算（Δy/Δh 为原值，未过滤极小 h）。表中 s 跨度与水平长单位 m。

| 候选 | s 区间 | s 跨度 → 水平长 | 最大步进坡度 Δy/Δh | 备注 |
|---|---:|---:|---:|---|
| b1-3800-uturn-bezier | 3780–3840 | 60 → 48.2 | **85.0°**（h≈0.01 m；h>0.05 时 60.3°） | 3803 处 179.8° 尖点 |
| b1-5660-zigzag-bypass | 5625–5710 | 85 → 39.6 | 0.9° | s 跨度为水平长 2.15× |
| b1-6264-loop-bypass | 6250–6295 | 45 → 37.6 | 9.9° | |
| b1-6851-loop-bypass | 6848–6983 | 135 → 106.2 | 6.5° | |
| b1-7375-switchback-bypass | 7341–7417 | 76 → 57.9 | 22.8° | |
| b1-7543-switchback-bypass | 7519–7560 | 41 → 30.5 | 30.7° | |
| b1-5860-uturn-bezier | 5802–5936 | 134 → 73.7 | 36.5° | s 跨度为水平长 1.82×；接 5955 处约 37° |
| b1-5955-uturn-bezier | 5937–5976 | 39 → 35.2 | 31.3° | 端点处约 37° |

合计：8 个候选 s 跨度 615 m、水平长 428.9 m（差 186.1 m）。另：current full guide 的水平长 10172.8 m vs sMax 10412.2 m；raw profile 10370.0 m vs 10412.2 m。所有数字可复核。
