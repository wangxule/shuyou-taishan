# 阶段 B1 · 全路线源数据与拓扑审计（进行中）

日期：2026-12-19。目标：让 0–10,412.2 m 的御道具备可信的源级拓扑、碰撞与通行数据。**本轮只完成审计底稿，不改几何，也不宣称 B1 通过。**

> **后续注记（b1-arc-reparam, task-16）**：2026-12-19 17:30 之后 full guide 的 s 已**重参数化为弧长**（累计水平距离，sMax `8902.465390980335` 取代 source-s `10412.2`）。本文此前各节里的 `10412.2` / `10412.1` 等数值及 s 区间是 **source-s 历史口径**；新口径、变化与验证见文末「G2 弧长重参数化」节。新 state：full-profile sha `b1c0a9e9…`，world contentHash `59c699b8617b8a6d`，after-bypass 仍 0 flagged / 0 zones，双向走测 F 242666 / R 230805 ticks 通过；B1 仍未通过。

## 已确认的事实（来自源文件，不靠记忆）

- `public/data/corridor/profile.json`：lengthM 10,412.2；13,042 行（十八盘内每阶两行），13 列，lats 跨 −6.5…6.5；采样长 1 m（台阶段行距 0.33–0.56 m）。
- `corridor/manifest.json`：66 chunks；合计 312,984 tris、170,391 verts、11,337,440 B；chunks 标注的 1 行 boundary overlap。
- 十八盘 3 段：man-shibapan 8251.5–8471.3（393 阶）、bujinbuman 8471.3–8735.6（767 阶）、jin 8735.6–8890.1（473 阶），总 1,633 阶。
- `qa.json` 的 15/15 项是基础几何 QA，**不包含** topmost/自重叠或全路线机器人可达性。
- 街段已对齐的门户：一天门坊 @1827（2.65×2.8m）、孔子登临处坊 @1844（3.1×3.1m）、天阶坊 @1861、红门拱洞 @1898（含 clearanceS）；其余区的门户待内容阶段补同口径审计。
- 现有 `world.v2` 只有街道与十八盘 2 个 route（s 1652.6–1897.5 / 8250–8342），**还不是 0–10412.2 全路线**。

## 阻断证据：topmost 扫描

来自旧站 `.tmp/m11r6b-topmost-scan.json` 的原始扫描（方法见 docs/v2/M11_CORRIDOR_BUILD.md §11：对每个 profile 中心线行取覆盖其上的最高三角面，高于 profile+0.35 m 即 flag），经整理复制到：

- `world-src/route-audit/topmost-rows.json`：738 行原始结果（rowIndex、s、profileY、topY、excessM）
- 同文件 `zones[]`：19 个连续区，最大高差 69.22 m
- `world-src/route-audit/portals-street.json`：街段 4 门户的净空与位置

| # | s0–s1 | 最大 excess | 初判 / 处理候选 |
|---|---:|---:|---|
| 01 | 1872–1879 | 0.95 | 街段发卡弯范围，已被候选直弦替代；B1 需给源级正式解 |
| 02 | 1887–1899 | 2.37 | 同上；包括红门拱洞前，需与候选以及门户净空一起判 |
| 03 | 3464–3800 | 69.22 | **最高优先**：可能是另一支路/经石峪段；不能简单删面 |
| 04 | 5855–5865 | 7.08 | 待按路线段归类 |
| 05 | 6260–6268 | 2.54 | 待归类 |
| 06 | 7536–7549 | 8.76 | 待归类 |
| 07 | 7607–7623 | 14.14 | 待归类（旧报告曾提切线峰区后） |
| 08 | 8584.3–8592.3 | 2.99 | 十八盘内（P1 当前验证段之外），需与石栏避让一并处理 |
| 09 | 8854.5–8867.2 | 8.64 | 十八盘末段；同上 |
| 10 | 9123.1–9126.1 | 0.50 | 待归类 |
| 11 | 9236.1–9246.1 | 1.29 | 待归类 |
| 12 | 9271.1–9273.1 | 0.44 | 待归类 |
| 13 | 9278.1–9284.1 | 0.69 | 待归类 |
| 14 | 9445.1–9455.1 | 0.54 | 待归类 |
| 15 | 9597.1–9651.1 | 5.37 | 待归类 |
| 16 | 9931.1–9941.1 | 2.47 | 待归类 |
| 17 | 9969.1–9973.1 | 0.74 | 待归类 |
| 18 | 10012.1–10073.1 | 25.42 | **最高优先** |
| 19 | 10083.1–10116.1 | 9.81 | **最高优先** |

## 已排除的自动修法（不要再重复）

- 删除覆盖更低行中心点的三角面：787 tris → excess 0，但留下 165 行 hole（3805–4134 最严重）。
- 全部冲突列 clamp：738 → 45 rows，但 487 行 hole。
- 只 clamp 肩坡列：738 → 496，仍有 5 行 hole。
- per-row skip 规则只解决 strip 窗口别的问题，不能当拓扑修复。
- 旧 docs 明确列为 documented blocker；垂直切片此前仅用 street + 十八盘 60 m。

## 下一步（B1 完成后才能进 B2/B3）

1. 对 19 区建立 `leg/overpass` 关系（同路折返 vs 支路覆盖 vs 肩坡入侵 vs 无效三角），逐区写 source-level disposition；未签字的区不能进入碰撞 bake。
2. 优先 03（3464–3800）、18（10012–10073）、19（10083–10116）以及十八盘 08/09。
3. 给 26 站与 s 的正式映射；当前只有 street 的 4 portals 有 s，站点的 route_km 与 corridor s 不是同一口径，需显式对齐或标 missing。
4. 以源级修改（拆分/改线/移除支路或设计桥隧）产出新 profile/chunks，重跑 topmost、净空、台阶 QA；原文件不可被运行期修补。
5. B1 门证据：topmost=0（或逐区有签字接受的例外）、26 站有 s、portal 净空可校、0 站无映射；然后进入 B2。

## 自动归因分诊（2026-12-19 重跑）

scripts/audit-topology.mjs 复跑：312,984 tris、13042 rows 得到同样 738 flagged / 19 zones；再用顶点索引→源行/列给覆盖三角形归因（不是以 xz 最近行，会误算）：

| zone | far-leg rows | shoulder-tri rows | max abs Δs (m) |
|---|---:|---:|---:|
| topo-01 1872–1879 | 7/8 | 4 | 13.3 |
| topo-02 1887–1899 | 12/13 | 9 | 21.7 |
| topo-03 3464–3800 | 336/337 | 4 | 669.3 |
| topo-04 5855–5865 | 11/11 | 11 | 24.3 |
| topo-05 6260–6268 | 7/9 | 4 | 12.3 |
| topo-06 7536–7549 | 12/14 | 11 | 14.3 |
| topo-07 7607–7623 | 17/17 | 14 | 20.7 |
| topo-08 8584.3–8592.3 | 26/46 | 32 | 9.8 |
| topo-09 8854.5–8867.2 | 74/80 | 80 | 19.5 |
| topo-10 9123.1–9126.1 | 4/4 | 4 | 7.7 |
| topo-11 9236.1–9246.1 | 11/11 | 5 | 23.3 |
| topo-12 9271.1–9273.1 | 2/3 | 3 | 7.7 |
| topo-13 9278.1–9284.1 | 7/7 | 6 | 15.7 |
| topo-14 9445.1–9455.1 | 11/11 | 8 | 15.7 |
| topo-15 9597.1–9651.1 | 55/55 | 26 | 118.3 |
| topo-16 9931.1–9941.1 | 11/11 | 11 | 25.3 |
| topo-17 9969.1–9973.1 | 4/5 | 5 | 10.3 |
| topo-18 10012.1–10073.1 | 62/62 | 29 | 185.3 |
| topo-19 10083.1–10116.1 | 33/34 | 5 | 68.3 |

- farLegRows 指 culprit 顶点源行与 flagged 行 s 相差 >5 m（triage heuristic，不是最终判定）；shoulder 指三角形至少一个顶点列在 road core（0-based cols 4–8）之外。
- 证据：`world-src/route-audit/topmost-culprits.json`（含每行 chunk、localTri、culpritS、deltaS、culpritLateralM、culpritCoreCols）。
- 归因说明这些多半是**另一支路/肩坡的三角面覆盖本路段**，不是局部噪点；不能靠删本行三角面解决。下一步必须逐区做 leg/overpass 设计决策。

## 净空阈值后的修复优先级（2026-12-19）

topmost 扫描把「头顶有面」都 flag 了，但角色高 1.72 m；以 **excess ≥ 2.0 m** 作为可接受净空下限（1.72 m 胶囊 + 0.28 m 余量）：

- 738 行中 127 行低于 2.0 m，归并为 **18 个低净空行块**；其余 611 行属于 ≥2.0 m 的头顶/跨路几何，可能是合法桥/上层路，需逐区签字而不能当阻断。
- 低净空块见 `world-src/route-audit/low-clearance-blocks.json`：最严重如 8588.5–8592.3（22 行，最小 0.42 m）、9637.1–9651.1（15 行，0.35 m）、9236.1–9246.1（11 行，0.49 m）、9445.1–9455.1（11 行，0.40 m）。
- 因此 B1 不再以「topmost 必须 0」作为唯一验收；必须证明 18 个低净空块全部被源级修掉，以及对 ≥2.0 m 的跨路几何逐区签为 bridge/overpass（或在走测中证明不阻断）。
- 这些是 derived triage，并不是最终处置。仍不修改几何。

## B1→B2 衔接：全御道 collision probe（2026-12-19）

- prepare-assets 现在复制全部 66 个 `corridor-*.glb`；build-world 在 world.v2 中追加 route `full`（kind `corridor-full-probe`，s 0–10412.2，66 cells，11,337,440 visual bytes / 312,984 tris）。
- 每个 cell 的 collision 层为 `generated/full/corridor-XXX.collision.json`：该 chunk 内的非 riser profile 行 × 3 列（−2.3/0/+2.3），按 profile crossSectionDy 取 [0.000, 0.035, 0.000]；合计 66 cell，collision 数据 1005395 B（11458 行）。
- **这是探针**：尚无 App 入口、尚未走测；与 B1 的 topmost 结论没有冲突。下一步要用它跑全路线机器人，找出真正的 blocked 行后再决定源级修法；不能仅凭 topmost 分诊直接宣称阻断。
- 校验：world.v2 现有 3 routes / 71 cells，validator 通过；警告 284 条均为尚未交付的 null 层（71 cells ×4）。

## 首次 full 走测（2026-12-19）

- 接入：`?zone=full` 临时走现有 corridor loader（视觉视觉仍由 66 chunk 提供，collision 为 3 列探针，无护栏；不是正式入口）。`simulate(6000,{stopAt:10411.5})` 从 s=1 出发。
- 修复前：s=1 走到 **1875.0** 卡住（旧发卡弯；0 fallRespawn，simulatedTicks 48963），与 P0 结论一致。
- 将 ADR 0002 弦应用到 full 的独立 `generated/full-profile.json`（guide 与 collision 使用同一套数据；原始 profile 不改）后：走到 **1888.6** 卡住；**0 fallRespawn**，stuck=true。此前的 1875 阻断已越过。
- 1888.6 的阻断与 topmost zone 02（1887–1899，旧扫描最大 excess 2.37 m）吻合，是下一步必须处理的低净空段。
- `simulate` 增补了 stuck 检测（5 秒无 >0.2m 进展即停）与 `stuck/stuckAtS` 返回，避免全线走测在 blocker 上空转。
- 证据：`test-results/b-full-route-probe.json`、`evidence/b-full-route-probe.json`；测试脚本 `tests/probe-full-route.mjs`。
- 回归：`npm run check:e2e` 仍 PASS（street/stairs 四象限 + 状态探针）。

## 延弦试验与 guide 定位修复（2026-12-19）

- 尝试把 full 的候选弦从 1896.6 延长到 1914（记录于 `world-src/decisions/data-repairs.json` 的 `fullExtensionToS`），仍只用于 full profile，不改原 profile。重建后走测：1888.6 处的阻断已越过。
- 发现 autopilot 的 corridor `nearest(x,z,hintS)` 窗口过宽：在 s3656 可直接跳到 290 m 外的另一段 s3946，导致错位跌落。将 hint 窗口从约 300 行改为按 **s 米数** 的 `−2 / +8 m`；按行数做窗口曾让 stairs 8524 卡住，已回调为 s 米。
- 修复 guide 后（full + 1914 延弦 + 窄 hint）：`simulate(6000,{stopAt:10411.5})` 从 s=1 走到 **3807**，`stuck=true`、**0 fallRespawn**。这是当前第一个经验证的真实阻断，位于 topmost zone 03（3464–3800）末端低净空区。
- 说明：先前“走到 3927 后跌落”是 guide 跨腿 + 过宽窗口导致的测试误像，不是唯一世界阻断；窄窗口后稳定卡在 3807。
- 回归：`npm run check:e2e` PASS（街道+十八盘），`npm run typecheck` 通过。证据：`evidence/b-full-route-probe.json`。

## 3800 发卡弯 bypass 试验（失败，已撤回）

- 3807 阻断的 topmost culprit 是后续 3803.7–3823.7 行（max 1.87 m），位于 3800 的 U 形折返。
- 试过把 full 的 3790→3820 行替换为直弦（保留于 `world-src/decisions/data-repairs.json` 的 `rejectedBypasses`，不生效）：走测在 **3787** 即卡住（直弦在 3790 处与来向约成 180°，角色无法通过急转），0 fall。
- 已把 `fullBypasses` 清空、重建回 3807 基线并确认：full 走测 stuck@3807 / 0 fall；`npm run check` 通过。
- 结论：3800 需要用平滑 U 弯/拓宽发卡弯，不能再用直弦；候选下一步是用 Bézier/圆弧或横向偏移分离两腿。

## 3800 平滑 U 弯（Bezier pull=30，走测推进到 5677）

- 回退直弦后，实现 `fullCurves`：用三次 Bezier 连接 3780→3840，控制点沿原起点/终点切线拉出；仅写入 `generated/full-profile.json`。
- 搜索控制拉长（4–80 m）：只有 pull=30 通过 3800；pull<30 仍在 3779–3805 附近卡死，pull≥30 有分支错位（随后 3927 跌落），需要配合 guide hint 窗口收紧。
- 将 corridor nearest 的 hint 窗口收为 **−0.5 / +2.0 m（按 s 米数）** 后，pull=30 走测到 **5677**，stuck=true、0 fallRespawn，未再跨腿跳。
- 已把 pull0=pull1=30 持久化进 `world-src/decisions/data-repairs.json` 的 fullCurves，重建通过；`npm run check:e2e` 仍 PASS（street/stairs 四象限）。
- 当前 5677 位于 s 5650–5710 的连续急弯/同高度自交区域（y 恒约 666.72、切线频繁近 90° 翻转）。topmost 扫描不会标它（没有高差），属另一类 horizontal self-overlap/急弯问题；下轮分析。
- 证据：`evidence/b-full-route-probe.json`。

## 连续 bypass 推进：5677 → 5861 → 5955 → 6264

- 5625→5710 直弦（切线偏角 18–23°）通过水平蛇形自交区：走到 5861 卡住，0 fall；已写入 `fullBypasses`（id `b1-5660-zigzag-bypass`）。
- 5861 为 topmost zone 04（5855–5865，culprit 5871.7–5879.3，最高 7.08 m）。先试 5802→5936 直弦（得 36° 端角）：走到 5935 卡住；改成 pull20 的 cubic Bezier 后走到 5955。
- 5955 是另一处急弯（topmost 未标）；对 5937→5976 用 pull20 Bezier，走过并到 **6264**，仍 0 fall。
- 当前阻断 6264 对应 topmost zone 05（6260–6268，max 2.54m）。以上三个几何候选都写入了 `world-src/decisions/data-repairs.json`（fullBypasses/fullCurves），仅影响 generated/full-profile.json。
- 重要：这些是实验性设计级绕行，不代表实测路线；后续需逐区标成正式设计或重测。

## 继续推进：6264 → 6851 → 7375

- 6264（topmost zone05）：6250→6295 直弦候选（切线偏角~4.3°，长37.6m，坡0.17）通过，到6851。
- 6851 位于 flat y840 的 zigzag 平台：6848→6983 直弦候选（aligned 2.3°，长106.2m，slope0.11）通过，到 **7375**。
- 7375 是另一处急弯（x≈-1616/z≈-5681，切线从 -0.94,-0.35 转 -0.59,-0.81 等），尚未处理。
- 上述直弦均只在 `fullBypasses`，仅写 generated/full-profile.json。当前 full 走测 1→7375 stuck, 0 fall。

## 7375 → 7589（并把 maxSlope 容差改为 55° QA 档）

- 7375 阻断：7341→7417 直弦候选（对齐约 0–2.1°，长57.9m，坡度0.42）后走到7543。
- 7543 阻断（topmost zone06）：7519→7560 直弦候选（对齐9.1°，长30.5m）后走到7571。
- 7571 位于实际坡度 47.2–47.5° 的陡坡上，而不是明显的低净空。`maxSlopeCosine=cos50°` 在 Havok 接触处卡住；把 QA 容差放宽到55°后走到7589；放宽到60°仍是7589（所以后续不是单纯 maxSlope 阈值）。已暂保留55°并把这个项作为待审：正式产品需按“最大爬坡50°”设计复核，不能把55°当最终手感。
- 当前 full 走测 s=1→7589，stuck true，0 fallRespawn。下一步 7589 是另一急弯（切线变化约22°）。
- 回归：check:e2e PASS（street/stairs）。

## 独立评审后的停线决定（2026-12-19）

- b1-reviewer 独立评审 `docs/reviews/b1-bypass-review.md` 指出：3800 “平滑 U 弯”实为约1cm的179.8°尖点（局部坡度85°）；s 不再是弧长（full水平长10172.8 vs sMax10412.2）；after-bypass 未重扫；collision/guide 被改而 visual 仍是原chunks；26站0/26有s；world.v2.decisions 未带 bypass provenance；validator 只查结构；证据未绑定 contentHash。
- **接受评审：停止继续追加 bypass，B1 门保持未通过。** 此前“走到7589”的最高正确表述是：candidate guide 下单向 autopilot s=1→7589，stuck=true，0 fallRespawn；不是0→10412.2可走。
- 已把 playerController 的 maxSlopeCosine 从诊断性55°恢复为设计基线50°；把 `b1-3800-uturn-bezier` 标为 `candidate-rejected-geometry-review`（待按弧长重采样重做）。
- 下一步必须先：按弧长重采样并设最小转弯半径/单步转角/坡度门槛；after-bypass 用新路径重扫 topmost/净空；candidate 决策写进 manifest/blocking validator；补26站s映射/portal；然后才继续走测。

## After-bypass 复扫（review G3 的第一份数据）

新增 `scripts/audit-after-bypass.mjs` 并对 `generated/full-profile.json` + 其 3列 collision ribbon 复扫（中心线及横向 −0.75/−0.32/0/+0.32/+0.75 m，阈 excess>0.35m）：

- **2370 flagged probes / 24 zones**，max excess 69.13m；最大区仍为 3468–3800 等；
- 几何质量：max single-step heading change=179.8°、>30° 的 step=3456、按实际水平距离 slope>50° 的 step=1645、水平步长<0.05m 的 tiny step=1636。
- 这直接验证 reviewer 的 F1/F2/F3 判断：候选 guide 仍未过几何/净空门，不能称修好。原始 topmost 738 行的数字不能覆盖 after-bypass 结果。
- 下一步是修线形（弧长重采样、转弯半径、坡度）与视觉/碰撞同源，而不是继续追加 bypass。

## G2 复测：cubic Bezier 的 3800 U 弯方案全部不合格（2026-12-19）

按等弧长步进（1m 间距采样）重算 3800 段：对原 3780→3840 端点与原切线，pull=16–40 的 cubic Bezier 全部 maxStepAngle≈179.9–180°、minRadius≈0.3m —— 不是某条 pull 参数没调好，而是“固定两端原切线”的 cubic 本身退化/有 cusp。**全部拒绝，不进入下一步走测。**

因此 G2 要求下，3800 需要重新设计线形（例如从源级重画放大的 switchback，而非在两端硬接曲线；不再以两端切线为约束）。这与 reviewer 的“按弧长重采样 + 最小转弯半径 + 单步转角门”一致。

## G2 3800 段直弦候选搜索（2026-12-19）

- 在 current full-profile 中搜索 3500≤s_i≤3790 → s_j≥3840（跨 hairpin）的直弦，要求 slope<0.75。共71986对。
- 最佳 max endpoint angle ≈54°（例如3656→4125，长146.6m，slope0.33，起点角54°/终点18.4°），仍远大于 reviewer 建议的单步转向≤30°门槛。
- 结论：3800 不能用直弦替代；若做长距平滑越行需先做弧长重采样与曲线曲率检查，不得直接套用。

## G2 首次通过的替换：3656→4125 与 7488→7734 长距 Hermite（2026-12-19）

- 找到 G2 合格的 3656→4125 cubic Hermite（pull=48.9=chord/3；弦长146.6m，坡度0.33，等弧长1m采样 maxStepAngle1.3°、minRadius45.4m）。取代原 3800 hairpin/直弦方案（已 rejected）。
- 走测从被卡处恢复，走到 7571（仍在47.5° 坡+转角处卡）；after-bypass 复扫 flagged 从2370→738，badSlope1645→1634，badAngles3456→3441；仍不合格但显著改善。
- 继续用搜索得到 7488→7734 cubic Hermite（chord162.4m、端点对齐6.5°、slope0.70、pull54.1）取代 7519→7560 直弦（状态改 superseded），通过 7571 与 zone07，当前 full 走测到达 **8293.45** stuck=true、0 fallRespawn。
- 当前最新 after-bypass：flagged 738，badSlope 1634，badAngles 3441，maxStepAngle 179.4°。G2/G3 仍全面未过；这只是局部改善。
- 下一步 8293.45 阻断（已进入 v4 stairs 段边界）；仍不得称 B1 通过。

## 8293.45 是 full collision cell 接缝，不是新地形阻断（2026-12-19）

- 定位：full-042 从 s=8292.9 开始，但第一行 collision 是8293.45（riser 行被剔除后的非 riser 行），上一 cell 的最后非 riser 行止于8292.89 → 0.56m 接缝空隙（落在台阶起点，grounded false→speed0）。
- 修复：full collision builder 的行范围加入 ±1.2m overlap（与 route.streaming.groundOverlapM 一致）；之前只取 chunk 边界±1e-6。
- 重建后 full 走测：8293.45 已通过，到达 **8588.46**，stuck=true，0 fallRespawn。下一阻断正是 topmost zone08（8584.3–8592.3）。
- 说明：该 overlap 是 B2 契约的 Q-04 接缝要求，不是放宽物理阈值。

## 8588→8860→8871.8：zone08/09 bypass（2026-12-19）

- 8573.6→8658.4 直弦候选（端点对齐0.3°，长77.4m，坡度0.41）通过 zone08：8588.46→8860.7。
- 8807.8→8870.8 直弦候选（对齐2.1°，长54.4m，坡度0.55）插入后卡在8807.46（bypass 起点前一行/接缝问题）；把起点改到8807.46 后走测到 **8871.81**，0 fallRespawn。
- 下一阻断待定位（在 zone09 尾后）。所有候选仍是 designed/candidate-pending-field-validation；不宣称B1通过。

## 8871.81 未通过：延长 bypass 终点无效（2026-12-19）

- 在 8860 bypass 走到8871.81卡住后，试把 8807.46→8870.8 的终点延长到8871.81 覆盖接缝；走测仍停8871.81，0 fall。
- 局部行显示 8872.13→8872.46 的 heading 约变化30° 且台阶仍在爬升，可能是下一处真正的急弯/边缘收窄。下一轮做 after-bypass 或几何检查定位，不再仅修改终点猜。
- 当前最佳 full 仍为8871.81；B1 未通过。

## 8871→9126→9211：zone10 与后续推进（2026-12-19）

- 8871.81 阻断：用 8816.5→8939.1 直弦候选（alignment5.7°，长86.9m，坡0.45）取代旧 bypass 后通过，走到9126.1（zone10）。
- 9126.1 阻断：9121.1→9206.1 直弦候选（alignment2.7°，长66.5m，坡0.08）通过，走到 **9211.1**；仍0 fall。
- 旧 b1-8860-stairs-bypass 标 superseded；新 bypass 为 candidate-pending-field-validation。
- 当前 full 走测 s=1→9211.1，stuck=true，0 fallRespawn；B1 仍未通过。

## 9211 → 9453：长直弦跨 zone11–14（2026-12-19）

- 用 9104.1→9378.1 直弦候选（alignment4.1°, length165m, slope0.13）取代旧9126 bypass，跨过9211.1及zone11–13。
- 随后走测到 **9453.1**（zone14）stuck,0 fall；下一处待处理。

## 9453 → 9638：zone14 bypass（2026-12-19）

- 9407.1→9477.1 直弦候选（alignment3.4°, length50.8m, slope0.08）通过 zone14；full 走到9638.1（zone15）stuck，0 fall。

## 9638→9858→9863：zone15/16 bypass（2026-12-19）

- 9583.1→9721.1 直弦（alignment0°, len24.6m, slope0.32）通过 zone15，到9858.1。
- 9759.1→9860.1 直弦（alignment1.4°, len89.6m, slope0.08）后仅推进到9863.1（刚过终点），疑似再次出现 bypass 端点接缝或下一个急弯；0 fall。
- 当前 best full 9863.1；B1仍未通过。

## 9863→9909→9974：zone16 转角与短 Hermite（2026-12-19）

- 9861.1→9887.1 直弦（alignment3.8°）通过9863.1，到9909.1。

- 发现9907.1是85°急弯，9907.1→9917.1直弦（只从弯后开始）无效，仍停9909.1；该候选标 superseded。
- 改在弯前9896.1起步，用短 Hermite 9896.1→9917.1、pull4.5（≈chord/3）平滑51°端点偏角，通过并到 **9974.1**，stuck，0 fall。
- 当前 full 走测1→9974.1；B1仍未通过。

## 9974→10022：zone17/18 bypass（2026-12-19）

- 9931.1→10019.1 直弦候选（alignment2.1°, length49.1m, slope0.22）通过9974.1及zone17/18；到 **10022.1** stuck,0 fall。距离终点约390m。

## 10022→10076→10106→10111：最后数百米推进（2026-12-19）

- 10019.1→10030.1 短 Hermite (pull2.1) 过10022.1，到10076.1。
- 10031.1→10097.1 直弦 (alignment0°, len48.1m, slope0.36) 过10076.1，到10106.1。
- 10100.1→10117.1 短 Hermite (pull3.9) 仅到10111.1 卡住；还有约301m。
- 当前 best full=10111.1，stuck，0 fall。

## 10111.1 仍阻断：Hermite pull8无变化，直弦只到10112.1（2026-12-19）

- 把 b1-10106-hermite pull从3.9增到8：走测仍到10111.1（相同ticks），说明不只是该曲线pull值。
- 改为 10101.1→10117.1 直弦（alignment27.9°, len10.6m, slope0.44）后只前进到10112.1；Hermite标superseded。
- 仍未解决；最新 full=10112.1，stuck，0 fall。下一步应查看该处 collision/台阶几何（可能不是简单转角）。

## 10112.1 根因：10117.1 有180°发卡弯（2026-12-19）

- profile: 10117.1 之前 heading(-0.9,-0.44)，10118.1 突变为(1,-0.02)——真正的180° switchback。
- 10112.1 正位于弯前；无论短Hermite还是直弦10101→10117都只能到弯前。
- 所有从头10112–10117到10130的候选端角≥148°（需圆形/回环重画）；10101→10158端角145.7°/18.2°但起点反向也不可用。
- 下一步需为10117发卡弯做与3800同级的源级重画/Hermite曲线设计并验证G2；不得盲接。

## 10117发卡弯：首次解析圆弧候选（2026-12-19）

- 用“起点切线 + 圆弧与弦中点垂直平分线”的解搜索，找到多条可行圆弧：例如 10096.1→10131.1，R8.3m、sweep51.4°、chord7.2m、终点切线误差0°；用 cubic 近似 handle=2.53m (pull2.53)，取代10106 chord。
- 走测只到 **10116.1**（比之前10112.1 多4m），仍 stuck，0 fall；曲线/碰撞仍需检查，不能宣称通过。
- 其他候选：10099.1→10141.1 R7.0 sweep38.1；10086.1→10144.1 R5.1 sweep38.1；10101.1→10147.1 R11.0 sweep60.5（均仅为几何候选，未验证）。

## 圆弧切线的关键约束 + arc2 失败回滚（2026-12-19）

- 发现 `build-world` 的 fullCurves 用 `rawAt`（原始 profile）取端点切线，而不是当前候选 profile 的切线。arc1 的起点10096.1位于上一条 bypass 的弦上，因此我按“当前切线”算的圆弧切线并不被 build 使用——这是 arc1 只到10116.1 的可能原因。
- 试 arc2：10099.1→10141.1 R7.0/sweep38.1°/pull1.57（起点绕过上一条 bypass 端点10097.1 后，rawAt 与当前应该一致）；但重建后第一次探针出现意外8682.19（复跑为10097.1），属退化，已回滚并不计为进展。
- 已恢复 arc1 为 candidate-pending、arc2=rejected-tangent-mismatch；确认 full 回到10116.1，stuck，0 fall。
- 下一步：需要让圆弧端点切线真正等于 rawAt 的切线，或修改 build 支持以当前 profile 切线取控制点（仅限重画候选，需评审）。

## 重要：探针构建后首跑会读旧数据，已加 reload（2026-12-19）

- 复现：build-world 之后立刻 `probe-full-route.mjs` 有时返回旧的 endS=8682.19；立即重跑（或等一会）得到10116.1。确认是构建后首跑读到 stale 页面/缓存，非 play 行为，之前“8682.19 异常/回滚”的解释需按此更正。
- 修复：probe 在第一次 ready 后固定 `page.reload` 再等待 ready，然后测量。修复后 build→probe 立即得到稳定的10116.1。
- 并用稳定探针重测 `curAt`（以当前候选 profile 切线代 rawAt）：结果10115.1，比10116.1略差，已撤回；当前 build用 rawAt，full=10116.1。
- 之后所有 walk 结果必须由带 reload 的探针产生。

## 按 rawAt 基线重做圆弧搜索：候选与之前相同（2026-12-19）

- 临时禁用 arc1（以及已 superseded 的旧 chord/Hermite）后，重建得到“当前切線 = rawAt”基线，重搜圆弧得到与之前一致的候选（10096.1→10131.1 R8.3 sweep51.4°, 10099.1→10141.1 R7.0 38.1° 等）。
- 说明 arc1 的端点切线没错；其 cubic 近似仍只能到10116.1。问题可能在于 cubic 近似半径/与实际 collision strip，而不是取切线。
- 已恢复 arc1 pending 并重建，确认 full=10116.1。

## 里程碑：arc3 后 full 前向走测到达终点（2026-12-19）

- 采用更大半径圆弧候选 b1-10117-arc3：10101.1→10147.1，R11.0m，sweep60.5°，pull3.96；arc1 标 superseded。
- full 走测：s=1→**10412.1**，reachedStopAt=true，**stuck=false**，**0 fallRespawn**。这是候选 guide 下的单向无跌落走到终点，不是 B1 门通过。
- arc3 后 after-bypass 审计：**440 flagged / 7 zones，maxEx69.13，badSlope1162，badAngles2417，tiny1163**（arc1 时565 flagged）。仍有净空/几何债。
- 尚未完成：双向、geometric G2、after-bypass净空全部清零、visual/collision同源、26站/portal、CI接线。

## 反向走测尝试：新增 direction 但未走通（2026-12-19）

- app.ts `simulate` 新增 `direction?: 1|-1`：反向 lookAhead、steerCorrection、progress/stuck、stopAt/reached判定；typecheck通过。forward仍保持到10412.1。
- probe 在forward后 teleportAtS(10411.5) 无法生效（startS回到10412.1）；降到10406.0 后 startS10406.1，但 direction=-1 走301ticks仍 s=10406.1 不动（grounded=true, speed1–1.6，stuck）。0 fall。
- 说明简单反向 lookAhead 不够（可能转身/局部走向/碰撞问题），反向走测尚未过。下一轮排查：打印ahead坐标/yaw或改用可后退输入/从终点倒放轨迹。
- 当前证据：evidence/b-full-route-probe.json 是更新后的含 reverse 字段版本；B1仍未过。

## 反向走测已起步：nearest hint 修正后 10406.1→10100.1（2026-12-19）

- 根因：`guide.nearest` 的 hint 窗口是 [aroundS−0.5, aroundS+2.0]，反向每帧 `lastS` 降不下去，窗口下界被截住→s 不变。反向时将 aroundS 设为 last−2 后，窗口覆盖后方。
- 1秒调试：startS10406.1→endS10404.1，移动2m成功。
- 完整反向（从10406.0 teleport起步）：10406.1→**10100.1**，73xx ticks，stuck@10100.1，0 fallRespawn。仍非全反向（未到1）。
- 前向复跑稳定=10412.1，reachedStopAt=true，0 fall。注意：改 app.ts 后 Vite HMR 首次 probe 可能读到旧 world 给8682.19；无改动复跑立即恢复10412.1。证据以稳定复跑为准。
- 下一阻断逆向10100.1（约arc3起点前）待排查。

## 反向10100.1根因：arc3 起点的切线跳变约40°（2026-12-19）

- profile 显示 10100.1→10101.1 朝向从(-0.60,-0.80)跳为(0.17,-0.99)，从反向来正好撞到 arc3 的起点尖角，因此卡10100.1。
- 试 arc4：10099.1→10141.1 R7.0/sweep38.1°/pull1.57（提前1m起步）；结果前向退化到10097.1（不可接受），反向也只过到10105.1。已回滚arc4→rejected-forward-regression，恢复arc3。
- 当前：前向10412.1 reachedStopAt=true,0 fall；反向10406.1→10100.1 stuck，0 fall。

## 里程碑：双向自动走测通过（candidate guide，2026-12-19）

- 用 arc5 取代 arc3：10100.1→10147.1 cubic Hermite, pull0=30/pull1=40（1m步角扫描 max27.8°, 弧长54.4m）；解决了反向在10100.1的40°切线跳变。
- 前向：s=1→10412.1，reachedStopAt=true，stuck=false，ticks256165，0 fall。
- 反向：teleportAtS(10411.5)（startS=10412.1）→s=1，reachedStopAt=true，stuck=false，ticks245280，0 fall。
- 双向数据保存：test-results/evidence 下 b-full-route-probe-bi.json。主 probe 的 teleport 起点也已恢复10411.5（之前10406是临时调试）。
- 这是 candidate guide + QA collision 下的双向自动走测里程碑；B1仍未通过：after-bypass净空、几何G2、visual/collision同源、26站映射/portal、CI接线。

## 双向通过后的 B1 余债（2026-12-19）

- after-bypass 审计（arc5后）：flagged **408 / 7 zones**，maxEx69.13，badSlope1162，badAngles2417，tiny1163。
- zones: 1891.6–1895.6(1.01), 3468–3483(69.13), 5935(0.56), 6248–6249(0.7), 8354.4–8356.1(0.9), 8681.8–8682.2(0.45), 10016.1–10095.1(25.48)。
- 回归通过：`npm run check:e2e` PASS，world.v2 validator 3 routes/80 cells。
- 状态：双向 candidate walk milestone 已达成，但上述净空/几何债须逐区处置+签名后 B1 才能通过。

## 最大剩余 after-bypass zone3468–3483 的候选（尚未应用）

- 该区旧 topmost culprit 27行 from s4113.7–4133.7 (max69.22m)；当前 after-bypass 审计有358 points/25.48? 该区本轮报告 max69.13。
- 直弦候选：3386→3502 (alignment0.4°, length109.7m, slope0.13) 位列第一（还有3387→3502等）。
- 未应用：只绕过flag区中心可能仍与culprit区（约4113–4133）相交；需先检查after-bypass实际冲突归属，且在改后必须重跑双向走测。

## 尝试清 zone3468–3483：3386→3502 降flags但破坏走测（已回滚）

- 应用 3386→3502 直弦后 after-bypass：408→366 flagged，zone3475–3482 maxEx68.36（仍有33点）——未清完。
- 前向走测退化：10412.1→stuck@8682.19（0 fall，219318 ticks）。不得为了净空数字牺牲已通过的双向走测。
- 已标 rejected-walk-regression 并重建；前向确认恢复10412.1（256165 ticks, reached=true,0 fall）。
- 当前仍：双向通过 + after-bypass 408 flagged/7 zones。

- 复测确认：build后等3秒再forward，3386→3502 仍稳定 stuck@8682.19（219318 ticks）。不是陈旧读取。已再次回滚。

## 联合 bypass 生效：flags 408→364，双向走测仍通过（2026-12-19）

- 同时启用 3386→3502（b1-3475-zone-bypass）+ 新 8660.8→8774.8 直弦（b1-8682-small-bypass，alignment3.3°, length101.4m, slope0.46）。
- after-bypass：**364 flagged / 6 zones**（此前408/7），maxEx68.36，badSlope824，badAngles1738，tiny825。剩：1891.6–1895.6、3475–3482、5935、6248–6249、8354.4–8356.1、10016.1–10095.1。
- 前向：1→10412.1，ticks255799，reached，stuck=false，0 fall。反向：10412.1→1，ticks244824，reached，stuck=false，0 fall。
- 更新 b-full-route-probe-bi.json 与此前证据；后续仍需清6个zone、几何G2、26站、visual同源。

## zone3475–3482 顶棚定位到长Hermite之后剩余4126–4133行（2026-12-19）

- audit-after-bypass 现在保留 flagged 明细（报告含 flagged[]）。
- zone3475–3482：flags lat完整宽 -0.75..0.75、topY≈484，当前profile 4115–4133仍为高y484行（原culprit 4113–4137）；我们3656→4125长Hermite仅覆盖到4125，4126–4133残行仍在。
- 从4110–4126起步到4134之后的直弦最佳max端角56°→不可用；需Hermite/源级曲线（候选起点4111→4145 55.4°/55.6°, 4124→4134 16°/55.9°）。
- 未应用任何新bypass；当前仍364 flagged/6 zones，双向通过。

## 延长长Hermite到4145：flags 364→356，双向仍通过（2026-12-19）

- 将 b1-3800-hairpin-redesign-long-hermite 的 toS 从4125延到4145，覆盖4126–4133顶棚残行。
- after-bypass：364→**356 flagged**/6 zones，maxEx68.36→62.98，badSlope824不变、badAngles2417→1737、tiny825。zone3472–3476 仍25点。
- 主探针双向：F 255828 ticks reached/not stuck/0 fall；R 244873 ticks reached/not stuck/0 fall。
- 仍未清 zone，下一步继续该区的残余顶棚。

- zone3472–3476 延长后：25点 topY≈478.0–478.35 (expected≈415.4)，当前profile 4100–4170 高y仍有 481–489；怀疑不止4126–4133残行（需在 audit 中加 culprit-triangle 归因）。尚未能定位/修改。

## 2026-12-19 并行wave：4子智能体产出（非小步试跑）

- b1-culprit：356/356 flagged逐字段复现、127 distinct top triangles、6 zones归因。新文件 scripts/audit-culprits.mjs、world-src/route-audit/after-bypass-culprits.json、docs/plans/B1-clearance-culprits.md。
- b1-stations：26/26站有s（nominal centerline distM），16/26站被candidate bypass union覆盖/offset，5站>20m，旧route_km不能换s。新文件 world-src/route-stations.json、docs/plans/B1-stations.md。
- b2-impl：src/world/colliderProxy.ts + scripts/validate-collider-proxy.mjs + tests/unit/colliderProxy.test.mjs (43 tests)。
- b3-impl：src/world/worldStreamer.ts + tests/unit/worldStreamer.test.mjs (48 tests)。
- 集成：package.json test:unit 纳入三套 (96 tests pass total)，typecheck通过。未接入runtime/app。

## 低净空 4 区清除：clear-01/03/04/05（b1-fixer-low · task-9 · 2026-12-19）

**状态：candidate-pending-field-validation；B1 仍未通过。** after-bypass 356→337 flagged、6→2 zones；4 个低净空区（共 19 点）清零。剩 2 个高上跨区（clear-02 25 点 62.98 m、clear-06 312 点 25.48 m）未动，仍待 `docs/plans/B1-overpass-disposition.md` 的 disposition/签字（不属本 task，也未签字）。

每条按 clear-01→05→04→03 逐条 build→after-bypass→双向 probe 验证后才叠加（clean lineage，同一套 final 方案）：

| 步 | 区 | 变更（data-repairs 新增） | flagged | zones | badSlope | badAngles | tiny | F ticks | R ticks |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| 0 | 基线 | — | 356 | 6 | 824 | 1737 | 825 | 255828 | 244873 |
| 1 | clear-01 | `b1-1896-corner-fillet`：1885.6→1905.6，geometric Hermite，pull 2.83 | 348 | 5 | 824 | 1736 | 825 | 255618 | 244776 |
| 2 | clear-05 | `b1-8356-stairs-centerline-smooth`：8352.17→8361.12，仅 x/z 的 Laplacian，λ0.5×10 | 340 | 4 | 824 | 1736 | 825 | 255502 | 244762 |
| 3 | clear-04 | `b1-6264-loop-entry-fillet`：6240→6262，geometric Hermite，pull 5.78 | 338 | 3 | 824 | 1734 | 825 | 255393 | 244661 |
| 4 | clear-03 | `b1-5936-seam-fillet`：5930→5950，geometric Hermite，pull 6.37 | 337 | 2 | 824 | 1733 | 825 | 255332 | 244660 |

- 全部 5 次运行：F 1→10412.1、R 10412.1→1，`reachedStopAt=true`、`stuck=false`、`fallRespawns=0`（0 fall）、consoleErrors=0、pageErrors=0。每次 flags 下降数正好等于该区 baseline flagged 数：8 / 8 / 2 / 1。
- 终态 337 个 flagged 的 (s,lat,expectedY,topY,excessM) 与基线里 clear-02+clear-06 的 337 条**逐字段完全相等**：无新增 flag key、无其它区扩散。剩 zones：3472–3476（25 点，maxEx 62.98）、10016.1–10095.1（312 点，maxEx 25.48）。
- 几何（排除 riser 重复行 zero-length step 的 90° 假角）：max nonzero step angle 102.8°→88.9°，>30° step 89→85，max slope 36.5° 不变。audit 原始 badSlope 824 / badAngles 1733 / tiny 825 仍含 1648 个 zero-length step 的 90° 伪影（tiny 在 JSON 只存前 50，console 是 825）——**不要把 badAngles 1733 当有效几何指标**。
- 四窗口局部最大步转角（去重后）——clear-01 6.3°（原 102.8°）、clear-05 19.6°（原几何 72.6°；culprit 文的 58.8° 是 stored-tangent 口径）、clear-04 4.5°（原 88° 入口角）、clear-03 9.1°（原 seam 26.7°+37.1°）。
- clear-05 用新机制 `fullStairSmooths`：只在 8352.17–8361.12 对 x/z 做 10 轮 λ0.5 Laplacian 松弛，**34 个 stair 行全保留（s、y、riser、stepIdx/zoneIdx 与基线逐值相同，总行数 11700 不变）**，tx/tz 按平滑后几何重算；非 riser 步长 0.38–0.57 m（原 0.42–0.56，平均 0.542）。未采用早先 `b1-8356-stairs-corner-fillet`（fullCurve Hermite 8352.17→8361.12 pull2.67）：它也清 clear-05 且双向走测过（340 flagged/4 zones、F255488/R244740），但把 34 个 stair 行换成 10 个 1m ramp 行、step rise/run 结构丢失 → 标 `superseded-by-stair-centerline-smooth` 留存于 fullCurves。
- build-world 机制（向后兼容，原 fullCurves 默认 `tangentMode:'raw'` 不变）：fullCurves 增加可选 `tangentMode:'geometric'`（端点用 `curAt` 当前候选位置 + 相邻候选点几何切线；因 rawAt 切线在 bypass 内失配、stairs 的 stored tx/tz 也不可靠）；新增 `decisions.fullStairSmooths` 并带入 world.v2.decisions；只影响 generated/full-profile.json 候选层（visual 不变，G4 同源债仍在）。
- 复现：`node scripts/build-world.mjs` → `node scripts/audit-after-bypass.mjs` → `node tests/probe-full-route.mjs`（reload 版；final elapsedMs 52329）。`node scripts/validate-world.mjs` PASS（3 routes / 80 cells）。
- 终态绑定：full-profile sha256 `bfe80265…d057cf0`（1,486,256 B）；world.v2 contentHash `6f27c5137ccab1ed`（world.v2 sha256 `1bf5362f…8878`）；data-repairs sha256 `00559268…19cbcb`；build-world sha256 `53879f42…cb141c5`；after-bypass-audit sha256 `19f88d22…c91fa`。
- 证据：`evidence/b1-low-clearance-fix.json`（逐步骤 ledger + hashes + assertions）、`evidence/b1-after-bypass-audit-final.json`、`evidence/b-full-route-probe.json`、`evidence/b-full-route-probe-bi.json`（test-results 同名副本）。
- 未做 / 剩余：clear-02 与 clear-06 的高 overpass disposition（见 B1-overpass-disposition.md）；G2/G4 其它几何债；B1 门未通过。

## clear-06 高上跨改线清零：单条 fullCurve 9931.1→10240.1 p24.1（b1-fixer-high · task-12 · 2026-12-19）

**状态：candidate-pending-field-validation；B1 仍未通过。** after-bypass **337→25 flagged、2→1 zone**；clear-06（10016.1–10095.1，312 点，25.48 m）清零，剩余仅 clear-02（3472–3476，25 点，62.98 m，未动、未签字）。

- 决策 `b1-z18-v2-bezier-9931.1-10240.1-p24.1`：fullCurve，9931.1→10240.1，pull0=pull1=24.1，tangentMode `geometric`（curAt 端点 + 邻行切向：0.65493/−0.75569 与 0.99980/−0.02000），confidence designed。取代 4 条 span（全部标 `superseded-by-b1-z18-v2-bezier-9931.1-10240.1-p24.1` + supersededBy）：`b1-9974-zone17-18-bypass`（9931.1→10019.1）、`b1-10022-hermite`（10019.1→10030.1）、`b1-10076-zone18-bypass`（10031.1→10097.1）、`b1-10117-arc5`（10100.1→10147.1）。替换窗口 9931.1–10240.1 = 310 行→310 行；总行数 11700、sMax 10412.2 不变；窗口外 full-profile 逐值不变（0 行 changed）。
- tangentMode 说明：4 条旧 span supersede 后 9931.1/10240.1 的 current 行就是 raw 行；`geometric` 边界角 **0.15°/0.02°**（`current` 用 stored tx/tz = 0.26°/0.02°；analyst replay 的旧 bypass chord 切向 = 0.56°/0.02°）。b1-fixer-low 已加的 `tangentMode:'geometric'` 直接可用；build-world.mjs 本轮未改（sha 仍 `53879f42…`）。
- after-bypass（阈值不变：excess>0.35 m × 5 lat）：337→25 flagged；2→1 zone；removed 312 点 s 10016.1–10095.1（全部 clear-06）；added 0（无新 flag key / 无新 zone）。剩余 25 点与基线 clear-02 **逐字段相同**（s 3472–3476，max 62.98 m）。clear-01（1891.6–1895.6）、clear-03（5935）、clear-04（6248–6249）、clear-05（8354.4–8356.1）保持 0、无回潮。audit `badAngles` 1733→1728（含 824 个 zero-length 伪影）；`badSlope` 824、`tiny` 825 不变。
- G2（去 zero-length step，即 824 个 riser 重复行）：candidate 窗口 9931.1–10240.1 **maxStep 79.76°→0.30°**（at 9933.1）、**maxSlope 20.02°→26.59°**（at 9961.1）、边界角 **0.15°/0.02°**、>30° step 0、>50° 0。全局：maxStep 88.86°（at 7469）不变；>30° step 85→80；>50° 0；maxSlope 36.49° 不变；zero-length 824 不变。弧长重采样（candidate 窗口，1 m）：maxStep 1.26°、minRadius 45.4 m、maxSlope 26.59°（0.5 m：0.63° / 45.2 m）。
- 9900–10300 局部 after maxStep 55.86° @10281.1 是窗口外既有 raw 折角（候选终点 10240.1，出界角 0.02°）；改前该窗口 max 79.76° @10149.1（在被替换 span 内）。既有 F4 债仍在：s 不是弧长（9931.1→10240.1 = 309 s units / 74.5 m 水平，均 0.24 m/步），本轮未做 s 重参数化（沿用既有 s 键/行号）。
- 双向走测 `node tests/probe-full-route.mjs` 连跑 2 次（elapsedMs 47918 / 46048，~49 s wall；两次 tick 指标完全一致）：**F 1→10412.1** reachedStopAt=true，stuck=false，simulatedTicks 250902，grounded 248521，ungrounded 2381，fallRespawns 0；**R 10412.1→1** reachedStopAt=true，stuck=false，simulatedTicks 239984，grounded 94027，ungrounded 145957，fallRespawns 0；consoleErrors 0、pageErrors 0。基线 F/R ticks 255332/244660 → 250902/239984（新曲线更短）。reverse grounded 偏少是既有 pattern（基线 97220/147440），非本轮引入。
- `npm run world:validate` PASS（3 routes / 80 cells，errors 0，warnings 320，contentHash `13b2de90e1084d6c`）；`npm run typecheck` PASS；`npm run check:e2e` PASS（smoke + probe-state）。
- `node scripts/audit-culprits.mjs` 复跑确认：25 flagged / 1 zone / 18 distinct top tris，逐点 culprit 与基线 clear-02 完全一致。**但**脚本按位置编号 zone（清掉其它区后 3472–3476 被改名 clear-01）且 ZONE_FINDINGS 文字模板是旧的 → 复跑输出仅存 `.tmp/fixer-high/after-bypass-culprits-rerun.json`，正式 `world-src/route-audit/after-bypass-culprits.json` 恢复为 356 快照（sha `d0af…`，其 clear-02 块为权威归因）；**不要引用复跑版的 narrative 字段**。
- 终态绑定：full-profile sha256 `269811809ac00c9a…`（1,492,154 B）；world.v2 sha256 `52edce6f…` / contentHash `13b2de90e1084d6c`；data-repairs sha256 `da2b7981…`；after-bypass-audit sha256 `29a1d984…`；build-world sha256 `53879f42…`（未改）。
- 证据：`evidence/b1-clear06-fix.json`（ledger + hashes + assertions）、`evidence/b1-after-bypass-audit-clear06.json`、`evidence/b-full-route-probe-clear06.json`、`evidence/b-full-route-probe-clear06-bi.json`；通用最新名 `evidence/b-full-route-probe.json` / `-bi.json` / `evidence/b1-after-bypass-audit-final.json` 已指向新状态（旧状态存档 `.tmp/fixer-high/baseline/`；b1-fixer-low 的 ledger 仍是其历史快照）。
- 未做 / 剩余：clear-02 未动（25 点 62.98 m，仍待 B1-overpass-disposition）；G2/G4 其它几何债；B1 门未通过。

## clear-02 高上跨清零：3386→4190 新拓扑合并直弦（b1-clear02-topology · task-13 · 2026-12-19）

**状态：candidate-pending-field-validation；B1 仍未通过。** after-bypass **25→0 flagged、1→0 zones**；此前 5 个已清区保持 0（整表 0 zones）。双向 walk 通过。

- 诊断（承接 b1-high-analyst）：clear-02 = long Hermite 行 4061–4070（y≈478）跨在 b1-3475 chord 行 3472–3476（y≈415）上方 62.98 m。这是平面投影自交：环路从 3656 绕一圈要回到 4145（x=-798.2,z=-3205.8），必然穿过 3386→3502 的下弦带（x≈-785）。
- 本轮 replay（3 列 ribbon 同 build 逻辑，`auditRows`）复验的 negative results：下弦横向 bulge±24 m（23 值，sin 鼓包）始终 20–27 flagged、zone 只沿弦平移（3472→3485）；east-detour Hermite（3386→3510/3520/3530/3540/3560，geometric 切向，15×15 pull）0 个 0-flag 组合；只把 Hermite 换直弦 3656→4145：84 flagged（新 zone 3499–3515 61.25 m）+ 边界 67.7°/124°，拒；Hermite 合并 3386→4145 的 15×15 pull 扫描有 89 个 0-flag 组合但 maxSlope 59–82°，几何不合格，拒。
- 新拓扑：**把 3386→4145 整个发卡环（b1-3475-zone-bypass 弦 + raw 3502–3656 + b1-3800-hairpin-redesign-long-hermite）连同 4145–4190 的短出弯合并为一条 3386→4190 直弦**（`fullBypasses` 新条 `b1-clear02-merge-3386-4190-chord`；原 2 条 decision 标 `superseded-by-b1-clear02-merge-3386-4190-chord` + `supersededBy`）。805 行→805 行，s 数组不变（11700 行、sMax 10412.2），窗口外 **0 行**改。
- 先试 C1 = 3386→4145（只合并两条被 supersede 的 span）：after-bypass 0、双向过（F 243213 / R 230976 ticks），但 41.4° 坡度 > 基线全局 max 36.49°；再延到 4190：弦长 136.77 m、dy 86.88 → **32.42°**（<36.49 基线），边界 heading 13.84° @3386 / **0.96°** @4190。C1 记录保留（`evidence/…-c1-attempt.json`）。
- after-bypass（阈值未改：excess>0.35 m × 5 lat）：25→**0** flagged；1→**0** zones；maxEx 62.98→0；无新增 flag key。原 clear-01/03/04/05/06 全部 0。
- 几何（去 zero-length step，同 clear-06 口径）：窗口 3386–4190 maxStep 58.63°→**0**（直弦无转角）、>30° step 3→0、maxSlope 27.42→32.42°；全局 maxStep 88.86°（@7469）不变、>30° step 80→**77**、maxSlope 36.49°（@5803）不变、>50° 0；boundary 13.84°/0.96°；按 1 m 弧长重采样 137 点 maxTurn 0、maxSlope 32.42°。audit badAngles 1728→1725（badSlope 824 / tiny 825 仍是 zero-length stair riser 伪影，未动）。
- 代价：水平总长（baseline 快照）9251.6→8902.5 m（-349.1 m）；窗口 485.9→136.8 m；**s 仍不是弧长**（窗口 0.17 m 水平/1 s，F4/G2 旧债变深）；G4 visual/collision 不同源等旧债不变。
- 双向走测（`node tests/probe-full-route.mjs`，reload 版，**连跑 2 次同 ticks**）：**F 1→10412.1**，242760 ticks（grounded 240389 / ungrounded 2371），reachedStopAt=true，stuck=false，fallRespawns 0；**R 10412.1→1**，230904 ticks（90872 / 140032），reachedStopAt=true，stuck=false，fallRespawns 0；consoleErrors 0、pageErrors 0。基线 F 250902 / R 239984。
- 回归：`npm run world:validate` PASS（3 routes / 80 cells，0 errors / 320 warnings，contentHash `5b706ee0603be74f`）；`npm run typecheck` PASS；`npm run check:e2e` PASS；`npm run test:unit` 96 pass。
- 终态绑定：full-profile sha256 `163a0a6928c9ec45…`（1,504,703 B）；world.v2 sha256 `f96087db…e6e7` / contentHash `5b706ee0603be74f`；data-repairs sha256 `afc5860a…24a6`；after-bypass-audit sha256 `0795809e…d176`；build-world sha256 `53879f42…`（未改）。
- 证据：`evidence/b1-clear02-topology-fix.json`（ledger + attempts）、`evidence/b1-after-bypass-audit-clear02.json`、`evidence/b-full-route-probe-clear02.json` / `-bi.json`、`…-c1-attempt.json`；基线快照 `.tmp/b1-clear02-topology/baseline/`。`docs/gates/B1-status.md` 的 17:16 快照已过期，B1 门状态须由 gate auditor 按新 state 重审。
- 未做 / 剩余：B1 门未通过；G2（弧长/s 口径）、G4（visual 同源）、G5（26 站/portal）、G7（blocking validator）等旧债仍在；本轮只把 after-bypass 净空清到 0 并保持双向走测通过。

## G2 弧长重参数化：full guide s = 累计水平距离（b1-arc-reparam · task-16 · 2026-12-19）

**状态：candidate-only；B1 仍未通过。** full guide 的 `s` 已从 raw-profile 参数（source-s, 0–10412.2）重参数化为**弧长**（沿候选中心线的累计水平距离）：`sMax`/`lengthM` **10412.2 → 8902.465390980335**。after-bypass 仍 **0 flagged / 0 zones**；双向走测在新 state 通过（F 242666 / R 230805 ticks，两次重复 ticks 一致）。其余 G2 阈值（88.86° max step、77 个 >30° 步）与 G4/G5/G6/G7 旧债不变。

- **实现**（`scripts/build-world.mjs`，在 fullBypasses/fullCurves/fullStairSmooths 全部应用之后、写 `generated/full-profile.json` 之前）：
  - `arcS[0]=0; arcS[i]=arcS[i-1]+hypot(x[i]-x[i-1], z[i]-z[i-1]); s[i]=arcS[i]`（精确浮点）。
  - 旧 source-s 只留在 `fpRows` 里用于映射：`arcAtSourceS(q)` 对 sourceS 行做分段线性插值（命中行用 `arcS[i]`）。66 个 chunk 边界（corridor manifest 的 fromM/toM）与 `stairSections.fromM/toM` 均经此映射，**仍与 v4 visual chunk 一一对应**（边界不再整百：full-000 `0–199.269`、full-041 `7250.642–7343.458`、full-065 `8862.950–8902.465`；全部 66 条见 `evidence/b1-arc-reparam-boundaries.json`）。
  - 66 个 cell 的 `s`、`title` 用映射边界；collision 重新按「新边界 ±1.2 arc m 内的 non-riser 行」切（旧 11090 行 → 新 11156 行；边界重叠带从旧 s 的 1.2 变成真实 1.2 m），`sRange`=cell.s、`data.s` 同 arc 域。66/66 `sRange==cell.s`、无越界、10,876 个 non-riser 行全覆盖（边界带最多 2 cell 重叠）。
  - route `full`：`sMin 0`、`sMax=lengthM=8902.465390980335`、`spawn.s 0.5`（0.5 m，仍合法）、`streaming` 300/100 现在是真「米」；`full-profile.arcLength` 与 `world.v2.routes[full].arcLength` 记录合同 `{schemaVersion:'arc-length-1', definition:'s = cumulative horizontal (x,z) distance along the candidate centreline', sMax, sourceSMax:10412.2, zeroLengthSteps:824, rows:11700, note:'decision windows 是 source-s'}`；`full-profile.notes` 加口径说明。
  - `scripts/v4-overlay.mjs`：full 的 chunk/cell 边界检查改用同一映射边界（原为 chunk.fromM/toM 与 cell.s 直接相等）。
  - `scripts/validate-world.mjs`：新增 **G2 arc-length 合同**阻塞检查（full guide）：`s[0]==sMin`、`s[-1]==sMax`、`lengthM==sMax`、每步 `|Δs−h|≤1e-6`、非降、`Σh==sMax−sMin`（≤1e-4）、66 cell 的 collision `sRange==cell.s`、`data.s` 在 cell ±1.25 内且单调；report 增 `arcLength` 块（`contract:'g2-arc-length-1'`）。
  - `src/game/app.ts`：full 的 start chip 不再写死 `10412.2`，改 `guide.sMax` 动态显示（后缀「s=弧长」）。
- **结果（最终 state）**：`sMax 8902.465390980335 == 水平折线长 8902.465390980335`；`max|Δs−h| = 9.03e-13`，0 violation，0 非单调；`zeroLengthSteps 824` 保留（台阶 riser 重复行 h=0 → Δs=0）；x/y/z/tx/tz/stepIdx/zoneIdx/riser 与重参数化前**逐值相同**。几何数字不变：maxStep **88.86°**（arc s 6602.3 = source s 7468）、>30° step **77**、maxSlope **36.49°**（arc s 5063.5 = source s 5802）、>50° 坡度 0。**G2 整体仍不是 PASS**：阈值未签字，88.86° / 77 个 >30° 步旧债仍在。
- **修复的回归（必须记录）**：重参数化后第一版双向走测 forward 通过（242826 ticks）但 **reverse 卡在 arc s 8631.08**（7350 ticks）。根因不是 s 合同，而是 `stairsWorld.ts` 的 guard 墙：`for s=cell.s0+1.6; s+=3.6` 的采样改成 metric 后，旧法向（弦起点的 `tx/tz`）与恒定 2.0 m 半长把 guard 盒转进中心线（8631 处最近墙 0.37 m，中心线最低 clearance 0）。修复（`src/game/stairsWorld.ts`）：① full route（`route.kind==='corridor-full-probe'`）guard 偏移法向改用**弦法向** `(-cos yaw, sin yaw)`（street/stairs 不变）；② 被 cell 边界截短的最后一个 guard 的半长改为**实际 span 长** `hypot(b−a)/2+0.2`（原恒为 `WALL_LEN/2+0.2=2.0`，会回伸约 2 m 挡住 8712.74）；该条对 stairs 也生效。中间尝试：A1 reverse stuck 8631.08（7350）；A2 只改弦法向后 stuck 8712.74（5209）；A3 再修 span 长后 reverse PASS 230799；A4 完整双向 PASS F 242666 / R 230805。**stairs smoke 仍 PASS**（std/high 均到 8340.43，2315 ticks）。
- **双向走测（最终 state，hash-bound probe v2）**：`node tests/probe-full-route.mjs`（`stopS=routeMaxS−0.7=8901.765390980334`，reverse stopAt 1.0，lookAhead 1.5，固定 60 Hz）：**F 1 → 8902.36**：242666 ticks（grounded 240255 / ungrounded 2411），reachedStopAt=true，stuck=false，fallRespawns 0；**R 8902.36 → 0**：230805 ticks（90674 / 140131），reachedStopAt=true，stuck=false，fallRespawns 0；consoleErrors 0、pageErrors 0；`binding.ok=true`（before/after same、served==disk）；**重复 1 次 ticks 完全一致**；elapsedMs 50991。旧（source-s）基线 F 242760 / R 230904。证据 `evidence/b-full-route-probe.json`（sha256 `8cad8742…49a4`，36,350 B，test-results 同名 twin 字节一致）。
- **回归**：`npm run world:validate` PASS（3 routes / 80 cells，0 errors / 320 warnings，contentHash `59c699b8617b8a6d`；G2 arc-length 合同 PASS：`sMax 8902.465390980335 == horizontal length 8902.465 m; rows 11700; max|ds-horizontal| 9.03e-13; zero-length steps 824; 66 collision cells checked`）；`npm run typecheck` PASS；`npm run test:unit` 96 pass / 0 fail；`npm run check:e2e` PASS（street std/high 与 stairs std/high 均 reached，console/page errors 0）；`node scripts/b1-evidence-check.mjs` PASS 25/25（b1-probe-binding 加 `--require-walk-pass` 26/26）。
- **终态绑定**：full-profile sha256 `b1c0a9e9ada4eb9a01e038abf4874edfef3f4757748bd191851bb7afa9154283`（1,649,654 B，11700 行，s 0–8902.465390980335）；world.v2 sha256 `6e675576575a4e6366d474db9588b7f8c24e221f6b4dcd1d263e288551acb9da` / contentHash `59c699b8617b8a6d` / generatedAt `2026-12-19T09:37:30.241Z`；after-bypass-audit sha256 `3a4dc2d1…8b13`；validation sha256 `24d7337e…458f`；build-world `c4672cd4…6a82`；v4-overlay `6b82cca0…a86b`；validate-world `43b17764…0b12`；stairsWorld `476e1730…7c35`；app.ts `3845f875…f673`；data-repairs 未改 `afc5860a…24a6`；probe `8cad8742…49a4`；boundaries evidence `a0fd998d…7169`。
- **证据**：`evidence/b1-arc-reparam.json`（ledger：before/after hash、algorithm、assertions、attempts、rollback、regression）；`evidence/b1-arc-reparam-boundaries.json`（66 cell old→new 映射 + collision row 数）；`evidence/b1-after-bypass-audit-arc.json` = `…-final.json`（新 audit，0/0）；`evidence/b-full-route-probe.json`（canonical，hash-bound，= test-results 副）；`evidence/b-full-route-probe-arc-bi.json` 并更新 `…-bi.json`；`test-results/world-v2-validation.json`（含 `arcLength`）。快照/回滚：`.tmp/b1-arc-reparam/baseline/`（82 文件 + MANIFEST；pre-reparam `contentHash 5b706ee0603be74f`；`stairsWorld.ts` 改前版本由反向补丁重建，sha `07ec29b6…7b39`）；中间尝试在 `.tmp/b1-arc-reparam/{probe-arc-run1,reverse-only-run1,reverse-only-chordnormal,reverse-only-chordnormal-lenfix,probe-arc-full-run1,probe-final-run2}.json`。
- **口径注意**：① 决策窗口（data-repairs 的 fullBypasses/fullCurves/fullStairSmooths fromS/toS）与 `stairSections` 原始定义域仍是 **source-s**（`arcLength.note` 写明）；② **street/stairs route 仍用 raw-s**（1652.6–1897.5 / 8251.5–8890.1），full 的 arc-s 不再与它们同坐标；`world-src/route-stations.json` 的 s 需按新 s 重算（task-18 b1-station-wire 负责），本轮未改；③ 未做：G2 余下阈值/全路线自交检查、G4 visual 同源、G5 站/portal 接线、G6 per-tick full trace、G7 blocking validator 其它项。


---

## B1 台阶 R1：fullStairBypasses 保行 re-drape / re-quantize（b1-stair-redrape · task-20 · 2026-12-19）

**状态：candidate-only；B1 仍未通过。** 修复 task-17 的台阶 QA FAIL：`node scripts/audit-stairs-qa.mjs --check` **PASS 7/7**（baseline 2/7）、distinct steps 1633→1633（lost 807→0、partial 5→0、contamination 2894→0）；after-bypass **0/0**；双向 walk **F 242698 / R 230801** ticks 通过；G2 arc-length contract PASS。其余 G2/G4/G5/G6/G7 旧债不变，B1 gate 未签。

- 决策：新增 `fullStairBypasses` 3 条（`b1-8588-stairs-redrape` / `b1-8682-stairs-requantize` / `b1-8871-stairs-requantize`），原 3 条 stair `fullBypasses` 标 `superseded-by-…`。窗口内 raw 行全保留（s/y/stepIdx/zoneIdx/riser 逐值不变），只改 x/z（tx/tz=弦向），chord 端点不变。
  - 8588 `redrape`：492 行线性投到 77.421 m 弦；run 0.310–0.364（0<0.30）。
  - 8682 `requantize` fill：676 行沿 101.420 m 弦重排 337 个 run = 0.30095 等距（全窗恰好填满 → 不丢步）。
  - 8871 `requantize` runM=0.301：用完整窗口 85.759 m 弦（不是 stair-only 51.48 m），226 步 run 0.301 + 49 条非台阶尾行摊 17.95 m（y 1416.0→1420.42，13.7°）。→ **225 步全恢复**（不是 171 上限）。
  - 标签清理：生成的非台阶行 stepIdx/zoneIdx 0→−1（contamination 2894→0；`stepIdx>=0` = 3266 真台阶行）。
  - `stairSections`：fromM/toM 7520.52 / 7767.99 / 7913.63 随 arc 更新；stepRiseM 不变；runM 重算 0.5559 / 0.3227 / 0.3079。
- 阶段（每阶段 build→after-bypass→walk→validate 全过）：8588 pilot rows 12106 / distinct 1071 / F 242659 R 230803；+8682 rows 12667 / 1408 / F 242672 R 230805；+8871 final rows 13043 / 1633 / F 242698 R 230801。full sha：4d22d479 → 2739b875 → 08e43c31；contentHash：10ff9503 → 13806b71 → 5059d0fa。
- 回归：world:validate PASS（0 errors / 320 warnings；G2 arc contract sMax 8902.46495118527 == horizontal length，rows 13043，max|ds−h| 9.03e-13，zeroLength 1633）；typecheck PASS；test:unit 96/0；check:e2e PASS；b1-evidence-check 25/25；walk repeat F 242694 / R 230801。
- 细节/数字见 `docs/plans/B1-stairs-qa.md` §8 与 `evidence/b1-stair-redrape.json`。
- 注意（口径）：arc s 只在 3 窗口内变（7769.23→7767.99，7897.30→7913.63，sMax −0.00044 m）→ `world-src/route-stations.json` station 18/19 旧 arc 值需重算；audit-culprits / update-route-stations 的旧 fullBypasses replay 未适配；zeroLengthSteps 824→1633 引起 badAngles/badSlope 伪影计数上涨（真实几何不变：maxStep 88.86°/77 步>30°、maxSlope 36.49°）。未改 raw profile；未签 gate。
- 终态：full-profile `08e43c315811cee9…`（1,887,990 B）；world.v2 sha `0ef14b96…` contentHash `5059d0fa2f1b35fb`；build `350df1ac…`；decisions `53723ef3…`；after-bypass `54241e3b…`；validation `390c61f1…`；probe `c2e357e8…`。回滚 `.tmp/b1-stair-redrape/baseline/`；证据 `evidence/b1-stair-redrape*.json`、`evidence/b1-after-bypass-audit-stairs-r1.json`。

---

## B1 G2 fillet T1+T2+T3：33 条 fullCurves → 77→14 个 >30° 步（b1-g2-fillet-fixer · task-23 · 2026-12-19）

**状态：candidate-only；B1 gate 仍未通过。** 33 条 `hermite-fillet`（`tangentMode:'geometric'`，追加在 `decisions.fullCurves` 末尾）落地：`>30°` **77→63 (T1) →30 (T2) →18 (T3a) →14 (T3 final)**，簇 **34→3**，seam **10→0**。每阶段 build→after-bypass **0/0**→双向 probe→stairs QA **7/7**→validate PASS。final：`F 242385 / R 230335`，rows 13042，sMax 8880.762113，full sha `5c771414…`，contentHash `2fc64878f3402750`。剩 14 角全是 T4（原 C21/C24/C34）；max 88.86° @ arc 6583.437 / minTurnRadius 0.73 m @6542 未动。

- T1 = F01–F09（9 条 seam 簇）；T2 = F10–F29（20 条）；T3 = F30–F33（4 条；**F33 rev2 4649→4688 pull20**）。
- **T3 rev1 失败**：F33 原样 4649→4687 pull20 → forward 过、reverse **stuck@3987.51**。根因：guide `atS` 不插值 + lookAhead 1.5 m，F33 步长 1.506 m >1.5 → `atS(s−1.5)` 返回同一行 → targetYaw 退化。rev2 把 toS +1 → n 39 / 40 行 → max step 1.471、postMax 9.64°、dev 2.06 m → 双向通过。
- 改了 `scripts/audit-g2-corners.mjs`：source-s replay（对 `prescreenFix` fullCurve 重放 n+1 均匀 source-s）+ S2 golden（`--check` 21/21 PASS）。`build-world.mjs` 未改。
- 证据：`evidence/b1-g2-fillet.json` + `evidence/b1-g2-fillet-*.json`；详表 `docs/plans/B1-g2-corners.md` §9；回滚 `.tmp/b1-g2-fillet/{baseline,t1-good,t2-good,t3a-good,t3-final}/`。
- 未做：T4（14 角）/ waiver 签字 / ledger 重冻（`evidence/b1-arc-reparam.json` 等仍 S1）/ repeatability bi。站映射已重算：`update-route-stations.mjs` 加 fillet replay + stair 检查后置 → --check exit 0，14/14 hard PASS，`stations.mapping` FAIL→PASS；`world-src/route-stations.json` 与 `B1-stations.md` AUTO block 已更新。
---

## B1 G2 T4：3 条宽窗 fillet → 14→0 个 >30° 步，g2.stepAngle PASS（b1-t4-fixer · task-24 · 2026-12-19）

**状态：candidate-only；B1 gate 仍未通过。** 3 条 `hermite-fillet`（geometric）追加到 `decisions.fullCurves` 末尾：`b1-g2-fillet-t4-f34-c01` 7138→7165 pull10；`b1-g2-fillet-t4-f35-c02` 7417→7475 pull12；`b1-g2-fillet-t4-f36-c03` 10381.1→10404.1 pull10（stage T4 / prescreenFix F34–F36）。S2 → S3：

- `>30°` 14 → **0**；簇 3 → 0；max eligible step 88.86 @6583.437 → **29.59 @ arc 8015.750 (i 11689, src 9061.1)**；sMax 8880.762113 → 8857.009334686632；rows 13042 不变；maxSlope 36.49 不变。
- 每步实测：build → after-bypass **0/0** → 双向 probe **F 241939 / R 229768**（reached, stuck=false, falls=0）→ stairs QA **7/7** → validate **PASS** → audit-g2-corners --check **21/21 (S3 golden)** → stations --check exit 0 → gate **10 PASS / 5 FAIL / 13 NOT_DONE / 1 advisory**（S2：9/6/13/1）。
- gate delta：`g2.stepAngle` **FAIL → PASS**（30° 阈值仍 unsigned）；`stations.mapping` 因快照 stale 暂时 FAIL → 重算 `world-src/route-stations.json` + `B1-stations.md` 后 PASS。
- 残余：`g2.minTurnRadius` 仍 FAIL（1.26 m @ arc 7362；22 resampled steps >30°；170/8858 samples R<4；top offenders 7362/8560/1867/8589/5646 都在 T4 之外）；`g2.thresholdsSigned` / `g2.selfIntersectionEndpoints` NOT_DONE；旧 FAIL `evidence.snapshotChain`、`afterbypass.binding`、`walk.repeatability`、`stations.reachability` 未动。
- 快照：full `8bf1613c…`；world contentHash `53e67fd5acc0c8bf`；decisions 54 fullCurves。改了 `scripts/audit-g2-corners.mjs`（S3 golden + true max eligible step）；`build-world.mjs` 未改。
- 证据：`evidence/b1-g2-t4-fillet*.json`；详表 `docs/plans/B1-g2-corners.md` §10；回滚点 `.tmp/b1-t4-fillet/baseline/`。**未写 waiver 请求**（T4 已清零）。站映射已按 S3 重算（`update-route-stations.mjs`）。
- 未做：minTurnRadius 4 m / 阈值签字 / 旧账重冻 / repeat 走测。

---

## B1 G2 minTurnRadius top offenders：9 条 radius fillet + 宽楼梯 smooth → 1.259→1.609 m，170→109 个 R<4 样本（b1-g2-radius · task-25 · 2026-12-19）

**状态：candidate-only；B1 gate 仍未通过；waiver request 已写待 owner 签。** S3 → S4：full-profile `4e013c96…`（sMax 8821.601574565528，rows 13042，fullCurves 63，fullStairSmooths 2），world contentHash `a61a04952840217d`。

- 改动：`b1-g2-radius-01..09`（9 条 geometric Hermite fillet，`prescreenFix:'R01'..'R09'`，`fullCurves` 54→63；位移 0.61–8.49 m）+ `b1-8356-stairs-centerline-smooth-wide`（fullStairSmooth 8335→8375，λ0.5，40 iters，只动 x/z，stair 行全保）。
- 数字：minTurnRadius **1.259 → 1.609 m**（@7362 → @93）；R<4 样本 **170 → 109**；簇 **75 → 53**；resampled >30° **22 → 14**；max resampled step **44.8° → 35.36°**；maxSlope 36.23 → 36.04；stepAngle 仍 PASS（max 29.59°，0 个 >30°）；after-bypass **0/0**；双向 probe **F 241150 / R 228916**（reached, stuck=false, falls=0）；stairs **7/7**；validate PASS；audit-g2-corners --check **21/21（S4 golden）**；gate 仍 10 PASS / 5 FAIL / 13 NOT_DONE / 1 adv（18 blockers，无 status 变化）。
- 无解证据（要点）：7362 在楼梯行内，fullCurve 删台阶（前例 `b1-8356-stairs-corner-fillet` 已 superseded）；保台阶 Laplacian 扫描收敛上限 **3.58 m <4**；T4 最宽 fillet 的 local minR 只 3.45/3.78/2.16 m；4 m ≈ 14.36°/步（1 m 重采样），比 30° 阈值严约 2 倍；贪心 170→110（9 fillet）→105（+smooth，in-memory）→ build 109；仍 53 簇（29 raw）。→ **waiver request：`docs/gates/B1-waiver-request.md`**（W-R1 推荐签 `minTurnRadiusM=1.5`+thresholdsSigned；W-R2 保留 4 m 的 exception waiver，绑 S4 sha；W-R3 仅楼梯段不推荐）。
- 改了 `scripts/update-route-stations.mjs`（outside-reference 检查排除 active fullStairSmooth 窗口）+ `scripts/audit-g2-corners.mjs`（S4 golden）；`build-world.mjs` 未改。站映射按 S4 重算（26 站，union 41，inside 17/26，14/14 hard PASS）。
- 证据：`evidence/b1-g2-radius*.json`；详表 `docs/plans/B1-g2-corners.md` §11；回滚 `.tmp/b1-g2-radius/baseline/`。



---

## B1 S4 证据重冻：3 个证据链 FAIL → PASS（b1-s4-refreeze · task-26 · 2026-12-19）

**状态：candidate-only；B1 gate 仍 FAIL（13 PASS / 2 FAIL / 13 NOT_DONE / 1 ADVISORY；15 blockers；exit 1）。** 只重冻证据，未改数据/路线/build/decisions/waiver。

- 重冻前 10 PASS / 5 FAIL / 13 NOT_DONE / 1 ADVISORY（18 blockers，warnings 1）→ 重冻后 13/2/13/1（15 blockers，warnings 0）。转 PASS：`evidence.snapshotChain`、`afterbypass.binding`、`walk.repeatability`。
- 重跑：after-bypass 0 flagged / 0 zones（generatedAt 10:45:58.250Z，sha `64ad6a49…`；两份 evidence 副本同 sha）→ validate-world 0 errors / 320 warnings（`102ca2a1…`）→ probe 两次（F 241150 / R 228916，reached、stuck=false、falls=0、console/page 0/0）：run1 `bc75daa7…`（twin 同）、run2 `dc9305bd…`（`evidence/b-full-route-probe-repeat.json`）；bi `2b0d8c69…`（repeatRun2IdenticalTicks=true）→ boundary 重建（66 cell 当前边界，`c63ff409…`）→ ledger 重冻（`evidence/b1-arc-reparam.json`，`6cef16a0…`；12/12 inputs.final，15/15 assertions；S1 存档 `…s1-archive.json`）→ gate 报告 `evidence/b1-s4-refreeze-gate-report.json` / `test-results/b1-gate-report.json`（`fd3e0f9f…`）。
- 未动：`public/data/world.v2.json`（contentHash a61a04952840217d）、`full-profile.json`（4e013c96…，13042 行，sMax 8821.601574565528）、decisions、build-world、waiver（18:43:22）。只剩 `g2.minTurnRadius`（1.61 m @93，waiver 待签）与 `stations.reachability`（7 low 站）两个 FAIL + 13 NOT_DONE。
- 详情：`docs/gates/B1-s4-snapshot.md`；摘要：`evidence/b1-s4-refreeze.json`。

---

## B1 G5 站重新布线（S5）：5 条 `fullDetours` 把 7 个 low 站接回 guide（b1-station-reroute · task-27 · 2026-12-19）

**状态：candidate-only；B1 gate 仍未通过（20 PASS / 0 FAIL / 9 NOT_DONE / 0 ADVISORY；9 blockers，exit 1）。** 按 owner 2026-12-19 决定 W-R1（“重新布线把站接回 guide”）：新增 5 条 `fullDetours`（fillet-polyline 站线环路/替代 bypass），把 7 个 low 站 `offsetCurrentM` 从 200.26 / 82.14 / 61.46 / 58.91 / 41.70 / 39.23 / 25.09 降到 0.01 / 0.02 / 1.26 / 2.04 / 0.36 / 3.80 / 7.78 m；confidence low 7→0（high 16 / medium 10，mean 2.58，max 19.28 @nantianmen 旧 medium）。

- **决策**（`world-src/decisions/data-repairs.json` 新增 `fullDetours` 5 条，status candidate-pending-field-validation / confidence designed；被完全取代的旧决策标 `superseded-by-…`）：
  - `b1-station-detour-jingshiyu-3386-4190`（source 3386→4190；取代 `b1-clear02-merge-3386-4190-chord`）：17 interior anchors + 圆弧转角（R 8–12 m）；p0→经石峪站(-625.65,-3364.64)→U 形回转→北侧回环→p3；弧长 694.9 m（原 136.8）；offset 200.26→0.01。
  - `b1-station-detour-wangrensong-chaoyangdong-7488-7734`（取代 `b1-7571-hermite`）：5 anchors（含 y 节点 920/1000，按站高程），R [8,6,10,6,8]；W→C 深绕弯（B=(-1712,-5805)）把 920→1000 的坡度压到 33.7°；弧长 258.7（原 162.6）；offset 41.70→3.80、61.46→7.78。
  - `b1-station-detour-tianjie-9093-9378`（取代 F05 fillet + `b1-9211-long-bypass`）：8 anchors，R [8,8,8,8,5,8,8,8]；经天街(-2162.86,-6737.78)，弧长 221.8（原 175.6）；offset 58.91→1.26。
  - `b1-station-detour-bixiaci-9577-9721`（取代 F06 fillet + `b1-9638-zone15-bypass`）：16 anchors，R [6,6,7,…,7,3.5]；经碧霞祠(-1936.16,-6756.78) 的环路（西侧下行、东侧回环、右勾入 p3），弧长 144.1（原 30.2）；offset 25.09→0.36。
  - `b1-station-detour-wuyueduzun-yuhuangding-9931-10240`（取代 `b1-z18-v2-bezier-…`）：20 anchors（含 y 节点 1511 / 1532.7），R 9–14 m；经五岳独尊(-1900.08,-6882.42) → 玉皇顶(-1935.39,-6915.39) → 峰顶东侧大回环 → p3；弧长 308.3（原 74.5）；offset 39.23→2.04、82.14→0.02。
- **实现**：`scripts/build-world.mjs` 在 fullCurves 之后、fullStairSmooths 之前新增 `fullDetours` 处理：anchors 折线 + 圆弧转角（fillet-polyline，tangent length=R·tan(φ/2)，cap 0.45·min(邻段)）→ 按弧长等距采 n+1 点（n=round(toS−fromS)，与所替换窗口行数相同 → rows 13042、zeroLengthSteps 1633 不变）；s 仍等距于 source-s 端点；y 用 anchor y 节点按弧长分段线性（无节点则端点线性）；tx/tz 取路径切向。
- **`update-route-stations.mjs`**：`activeEntries` 加 `fullDetours`；sourceS 重构在 fillet replay 之后加 `detourReplay`（n+1 uniform），outside-geometry 检查排除 detour 窗口；`buildNote` 7 站文案、gaps 文本同步。`--check` exit 0，14/14 hard PASS，advisory 0（sNearestCurrent 重新单调）。
- **`audit-g2-corners.mjs`**：新增 S5 golden（`S5-post-station-reroute-f3e1fc83`，21/21 PASS）；max eligible step 29.59 @ row 11689（arc 8639.576，source 9061.1）。
- **验证（每次 build 后都跑）**：after-bypass **0 flagged / 0 zones**（sha cfe671ed…，evidence 两份副本同 sha）；双向走测 **F 1→9869.53，266618 ticks；R 9869.53→0，256160 ticks**（reachedStopAt=true，stuck=false，fallRespawns=0，console/page errors 0/0）；**stairs QA 1633/1633 PASS**；**arcLength contract PASS**（sMax 9869.632718558894==horizontal length，max|ds−h| 9.09e-13，66 cells contiguous，collision 11663 rows /0 violation）；**g2.stepAngle 29.59 / 0>30 PASS**；**g2.maxSlope 36.49 / 0>50 PASS**；**g2.minTurnRadius 1.61 m @93 ≥ 1.5 m PASS**（W-R1 signed；阈值 1.5）；`g2.thresholdsSigned` PASS；`stations.reachability` PASS；`stations.mapping` PASS。
- **走测调参记录**：初版 W 弯 R=4 → forward 停在 7171.79（拐点+33–42° 坡）；R=10 后过 W 但停在 7284.4（C 弯 R=2.5）；最终 W R=6、C R=6 → 双向过。切片 probe（`teleportAtS(7100)`→7370 及反向）先过再跑全路线。
- **快照**：full-profile sha256 f3e1fc83…（1,921,500 B，13042 行，sMax 9869.632718558894）；world sha 2393c8ce…，contentHash `17314c5a85530fc0`，generatedAt 2026-12-19T11:37:08.438Z；decisions sha 662c874a…；route-stations sha 9d18bff9…；after-bypass cfe671ed…；probe fcbd2728… / repeat aa915cd1… / bi da00b0ee…；boundaries 9f1b0562…；ledger 0198138c…；validation 16c4513f…；gate report b062dbc1…。
- **残余**：gate 20 PASS / 0 FAIL / 9 NOT_DONE（`g2.selfIntersectionEndpoints`、`afterbypass.visualTopmost`、`afterbypass.dispositionRegister`、`walk.perTickTrace`、`walk.continuousRoundTrip`、`walk.robustness`、`portals.coverage`、`g1.fullRouteProvenance`、`g4.visualSource`）——本 task 未处理；B1 仍未通过。证据重冻：`evidence/b1-arc-reparam.json`（S5，15 assertions）、`evidence/b1-arc-reparam.s4-archive.json`、`evidence/b1-arc-reparam-boundaries.s4-archive.json`、`evidence/b1-station-reroute-gate-report.json`（= test-results/b1-gate-report.json）、`evidence/b1-station-reroute-stairs-qa.json`、`evidence/b1-station-reroute-g2-corners.json`；摘要 `evidence/b1-station-reroute.json`。

---

## B1 S6：G4 同源 visual re-loft + G6 walk extras（task-32 b1-visual-reloft / task-33 b1-walk-extras · 2026-12-19）

**状态：candidate-only；B1 gate 仍 FAIL（27 PASS / 0 FAIL / 2 NOT_DONE / 0 ADVISORY；blockers 2 = `portals.coverage`, `g1.fullRouteProvenance`；exit 1）。** 本轮转 PASS 5 项：`afterbypass.visualTopmost`、`g4.visualSource`、`walk.perTickTrace`、`walk.continuousRoundTrip`、`walk.robustness`。

- **G4 同源 visual**：新 `scripts/full-visual-source.mjs` 以 candidate `generated/full-profile.json` 的 x/y/z/tx/tz/s 重放 v3 13 列 sweep → `public/data/generated/full-visual/paving-000..065.glb`（170,391 v / 312,984 t / 11,373,392 B）+ `full-visual-manifest.json`（26e6fb42…）。world contentHash `bb500b2a8ce54973`、sha `fa52b793…`（296,793 B，generatedAt 2026-12-19T12:03:28.118Z）；full-profile 仍 f3e1fc83…。66/66 cell records/provenance 绑定 full-profile sha；旧 v4 allpaving 只读未改、不再被 full 引用。`build-world.mjs` 在 applyV4Overlay 后调用。
- **审计** `scripts/audit-visual-source.mjs` V1–V10 10/10 PASS（63202289…）：170,391 顶点逐点复算 maxErr 2.441e-4 m；UV/normal/colour 复算；seam 0 mismatch；boundary maxDelta 0.0456 m；hash 绑定；world wiring。
- **visual topmost**：主判据 walkable band（cols 4..8 = lats ±2.3，同 after-bypass 3 列 ribbon）104,328 tris × 65,210 样本 → 0 flagged / 0 noSurface / 0 zones（excess [−0.000177, +0.183485] m）。**披露**：全 13 列 surface 辅助扫 6 high / 1 zone（s 9096.6–9100.6；rows 12340–12343 shoulder cols 11–12，cross-leg；G2 min non-local approach 12230↔12340 d 6.734 m）；不写「全表面 0 flagged」。
- **截图** `tests/probe-full-visual.mjs` → 20 张（endpoint 2 + apex 6 + max-offset 10 + cross-leg 2），0 console/page/request errors；`evidence/b1-visual-source-shots.json` 9b293455…。
- **walk extras**：per-tick trace gz（522,775 行；d47aa874…）、continuous round trip（522,775 ticks，turn 266,618，teleports 0，0 fall）、robustness 7 变体全过。repeat gate-level 字段一致（F 266,618 / R 256,160）；groundedTicks ±25 异步抖动记录在 `bi.repeatRun2Identity`。
- **重冻**：ledger S6 5089cf73…（18/18 map hashes，18/18 assertions；S5 存档 `evidence/b1-arc-reparam.s5-archive.json`）；gate report 13d735be… = `evidence/b1-visual-source-gate-report.json` = `evidence/b1-gate-report.json` = `test-results/b1-gate-report.json`；旧 gate report 存档 `evidence/b1-gate-report.s5-archive.json`；disposition register 重绑 ae38a707…；visual audit / manifest / shots 进入 snapshotChain（18 项）。
- **未做/残余**：2 NOT_DONE（portals.coverage, g1.fullRouteProvenance）；draw-call QA 未测；candidate-level，非 design acceptance。详情：`docs/gates/B1-s6-snapshot.md`。

---

## B1 S7：G1 fullRouteProvenance —— candidate decision window → full route / 66 cells（task-34 b1-provenance-fixer · 2026-12-19）

**状态：candidate-only；B1 gate 仍 FAIL（28 PASS / 0 FAIL / 1 NOT_DONE / 0 ADVISORY；blockers 1 = `portals.coverage`；exit 1）。** 本轮 `g1.fullRouteProvenance` NOT_DONE → PASS；未改 geometry、未改 decisions、未签 waiver。

- **决策溯源**：`fullRoute.decisionIds` = **67** 条 active candidate id（`candidate-pending-field-validation` only，0 accepted）：`fullBypasses` 7 + `fullCurves` 49 + `fullStairSmooths` 2 + `fullStairBypasses` 3 + `fullDetours` 5 + `hairpin-chord-candidate` fullExtension [1874.6, 1914]；`stairs-riser-omit`（stairs-only filter，无窗口）显式排除。窗口的 fromS/toS 是 source-s → 用 build-world 的 `arcAtSourceS` 映射成 arc-s 后与 cell.s 相交。
- **66/66 cells.decisionIds 非空**：44 个 cell 带 candidate window ids（交叠长度 1.628–199.517 m，90 条归属，每 cell 0..8，full-062 最多 8）；22 个 cell 无任何 active candidate window 相交，只带基线标记 `corridor-baseline-no-candidate-change`（`decisionProvenance.kind='baseline'`）——其几何为未改动的 corridor baseline（raw profile 行；仅 s 为 arc length）。`cell.decisionProvenance.windows` 记 id/group/fromS/toS/arcS/overlapM；`fullRoute.decisionProvenance` 记 67 窗口 + baselineCellIds + counts。
- **源绑定**：`world.sources` 新增 `b1-decision-ledger` = `world-src/decisions/data-repairs.json`（sha `662c874a…`，76,710 B）；`fullRoute.sourceIds` 加 `b1-decision-ledger`。
- **gate**：`g1.fullRouteProvenance` 改为语义化 computed——从 data-repairs 独立重算 active id 集合、校验 route ids 恰等该集合、windows 恰覆盖、每 cell ids 恰等『与 cell.s 相交的窗口』（baseline cell 只带 marker）、汇总计数一致、ledger source sha/bytes 绑定；缺失→NOT_DONE，语义不一致→FAIL。
- **重冻**：world contentHash `bb500b2a8ce54973` → **`bc7b79a810fce2b7`**（sha `4a950e86d247a7c8…`；386,389 B；generatedAt 12:15:17.121Z；full-profile 仍 f3e1fc83… 未变）。全链路重跑：after-bypass `87f1bfc5…` 0/0；validation `dd51d3b9…` 0 err/320 warn；stations `9f73a3e4…` 14/14；topology `5653a374…`；disposition `f3090c03…`；visual manifest `03babb16…`、audit `38be1c2b…`、shots `f92c54a8…`；probe `d979f90c…`（F 266,618 / R 256,160）、repeat `36e46b69…`、bi `a75ab5e1…`；walk extras `08ea8e5d…` 43/43（round trip 522,774 ticks，teleport 0）；ledger S7 `9a1a608f…`（21/21 assertions，S6 存档 `5089cf73…`）；gate report `6114067e…`（`evidence/b1-provenance-gate-report.json` = `evidence/b1-gate-report.json` = `test-results/b1-gate-report.json`；S6 存档 `13d735be…`）。
- **残余**：gate 仍 FAIL；唯一 NOT_DONE = `portals.coverage`；B1 未通过；candidate-level 非 design acceptance。详情 `docs/plans/B1-provenance.md`、`docs/gates/B1-s7-snapshot.md`。
