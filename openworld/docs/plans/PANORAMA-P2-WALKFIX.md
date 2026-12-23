# PANORAMA P2 — WALKFIX：s≈8040 走测卡死根因分析（task-108）

> 状态（2026-12-20 16:33）：**已闭环 —— task-109（pano-batch1）修 ground terrace rim 后，原版 app 复测 F/R/roundTrip/7 变体全通。**
> 按 lead 裁决：**不采用 autopilot jump 脱困，不改 D-EXIT-1『不靠跳跃过门槛』判据**；`src/game/app.ts` 保持原版
> sha256 `49581C75863A9BC54ACAEB98FF8E8C58DC89F5AD1761D679975F0734E51B1703`（walkfix 前，diff 0，本轮最终 0 app 改动）。
> 几何修复（task-109）：`scripts/landmark-ground-collision.mjs` 对距中线 ≤5m 的 terrace grid vertex 做 cap（`h ≤ min(5m 内中线 y) − 0.2`），重烘 25 站 collision + world.v3（contentHash 不变 a55922c3543c803e）。

## 1. 现象（原版 app，?zone=full&mainline=1&quality=standard）

| 试验 | 结果 |
|---|---|
| F 284 → sMax，lookAhead 1.5 | **stuck @ s=8040.45**，218859 ticks，0 fall，未到 sMax |
| R sMax−0.7 → 284，lookAhead 1.5 | ok，260587 ticks，0 stuck，0 fall（下降方向 rim 不挡） |
| 8030 → 8230，lookAhead 1.5 | ok，6110 ticks（**从 8030 出发能过**，从 8020/284 出发卡在 8040.45 → 双稳态） |
| 8020 → 8060，lookAhead 1.0/1.5/2.0 | stuck @ 8040.45（task-107 从 284 的 1.0–2.0 全挂） |
| 8020 → 8100，lookAhead 0.3 / 0.5 / 0.8 | 能过；2.5 / 3 / 4 / 6 仍 stuck @ 8040.45 |
| 从 stuck 态改 lookAhead 0.3 再 simulate | 能救活并走到 8100（steering 只在 8040 偶然有效，见 §3） |

## 2. 根因：P2 平滑后 full route 压到 task-105 的 estimated ground terrace 小台阶（rim ledge）

- task-105 的 20 个 `landmark-ground-terrace`：`h(x,z)=nearest centreline y`，且 staircase 处 **deduped by s keep upper y**（生成器注释：'profile has 2 rows per stair step; keep upper y'）。
  于是 terrace 顶面在 stair 段比 walkable route ramp 高一个 riser（0.1747m）。
- P2 turn-smoothing（§11 of PANORAMA-P2-DAIMIAO-ROUTE.md）重排了 route s/x/z 之后，route 在 3 个 terrain rect 的边界处进入 terrain：
  **8040.45 (shibapan)**、**8326.29 (shengxianfang)**、**8473.72 (nantianmen)**；边界 rim 高 0.10–0.21m。
- 原版 autopilot 在 rim 处被挡住后 lateral 从 ~+0.1 一路滑到 −0.5…−0.7，最后 speed→0（300 tick watchdog ⇒ stuck）。
- 复现探针（原版 app）读到 controller manifold（唯一接触）：

| stuck s | lateral | contact normal (x,y,z) | ny | distance | contact point |
|---|---|---|---|---|---|
| 8040.45 | −0.703 | (0.118, 0.551, 0.826) | 0.551 | 0.138 | (−2118.34, 1215.04, −6351.75) |
| 8326.29 | −0.484 | (0.130, 0.564, 0.815) | 0.564 | 0.145 | (−2242.87, 1320.57, −6605.04) |
| 8473.72 | −0.551 | (0.129, 0.429, 0.894) | 0.429 | 0.121 | (−2326.23, 1390.68, −6726.41) |

三者 `ny < maxSlopeCosine = cos50° = 0.6428` ⇒ 被 solver 当成非可行走面 ⇒ 卡住；`maxStepHeight` 0.26/0.35/0.45/0.60 均无效（不是 stepHeight 不足）。
沿 route 全路扫描（每条 row × lat −1/−.5/0/.5/1）：terrace 高于 route y 的样本很多（centerline diff>0.1 共 669 rows；max **+0.291 m @ s=9119.6, lat=1.0, bixiaci**；
按 cluster 的 max：shibapan .207 / huimaling .173 / shengxianfang .166 / nantianmen .162 / …）。**真正把原版 autopilot 卡住的只有上述 3 处**。

### 2.1 不是 lookAhead/转向参数问题（证据）

- 从 stuck 态做固定 yaw 扫描（debug 下用 app 的 player.step，120 tick）：8040 处 yaw+0.15 rad（−8.6°，朝右/回中线）→ 通过（z −6351.37→−6354.15）；yaw 不变仍 stuck。
- 8326 / 8473：固定 yaw（不变）也能走开；yaw−0.15 同样通过。
- 说明：只要车头稍微朝回中线，capsule 就能从 rim 上爬过去 → 几何 rim 是主因，autopilot 只是没『抬头』。
- 因此『自适应 lookAhead 降曲率』不能稳健解决：la 0.3 过 8040 但 8050→sMax la 0.3/0.5/0.8 仍 stuck @ 8325.99–8326.29。

## 3. 试过的 autopilot 方案（均未采用，记录以备核查）

| 方案 | 结果 | 结论 |
|---|---|---|
| 自适应居中 escalation（\|lateral\|>0.25, +0.6·(\|lat\|−0.25)·steerScale） | 8040 仍 stuck（lat −0.452，s 8039.9） | 不稳 |
| 更强 escalation（\|lat\|>0.15, ×1.2） | 8040 仍 stuck（lat −0.342，s 8039.9；中途 step-up 成功 2 次又掉回） | 不稳 |
| sim 内无进展 >18 tick 时 `jump:true`（stalledTicks%40<2） | F/R/roundTrip/la 变体全部通过 | **lead 裁决不采用**（D-EXIT-1 有 jumpFalseCount>0『不靠跳跃过门槛』）→ 已回退 |

rescueJump 轮次数据（仅记录；已撤销，app.ts 现为原版）：F la1.5 270932 ticks；R 260586；roundTrip 531517（forward 270932 / return 260585）；la1.0 271029；la1.8 270887；la2.0 270776；均 0 stuck / 0 fall。

## 4. 正确修复方向（task-109，pano-batch1）

- 改 `scripts/landmark-ground-collision.mjs` 生成：**route corridor 内把 terrace cap 到 route y − margin（或 cut trimesh 不阻挡）**，重烘 25 站 collision + manifest/world.v3。
- 验收：沿 route（lat −1…+1）terrace−route diff ≤ 0；3 个 rim 不再有 ny<cos50 的接触法线；panorama-e2e 原 524 项不破。
- world contentHash 应保持 `a55922c3543c803e`；app.ts 不需改。

## 5. app.ts 状态

- 当前 = 原版：sha256 `49581C75863A9BC54ACAEB98FF8E8C58DC89F5AD1761D679975F0734E51B1703`（179210 B，mtime 15:35:52）。
- 本轮对 app.ts 的所有改动（debug hook、escalation、rescueJump）均已回退，diff 0（对照 `.tmp/pano-walkfix/app.ts.orig`）。

## 6. 证据文件（`.tmp/pano-walkfix/`，探针脚本 + 原始 trace）

| 文件 | 内容 |
|---|---|
| `probe-fix-roundtrip.mjs` | 原版 app：F 284→sMax / R sMax→284（lookAhead 1.5） |
| `probe-variants-mainline.mjs` | lookAhead 1.0/1.8/2.0 + roundTrip（rescueJump 轮次用） |
| `probe-lookahead-matrix.mjs` | 8020 起 la 0.3–6.0 矩阵 + stuck 态 rescue |
| `probe-debug-ctrl.mjs` / `probe-debug-8326.mjs` / `probe-debug-8473.mjs` | controller manifold + 固定 yaw 扫描 |
| `trace-stuck.json` | 8020→8060 每 tick trace（原版 app，stuck 8040.45） |
| `trace-from8030.json` | 8030→8100 每 tick trace（通过） |
| `trace-la03.json` | 8020→8100 la 0.3（通过） |
| `analyze-*.mjs` | terrace/route 高度、rim step、法线、scan 脚本 |

## 7. 待办（blocked on task-109）

1. pano-batch1 重烘 collision 后（新 world.v3 / collision sha），用原版 app（4198 isolated e2e build）复测：
   - F 284.3→sMax（lookAhead 1.5）0 stuck 0 fall，reachedStopAt；
   - R sMax−0.7→284 0 stuck 0 fall；
   - roundTrip 284→sMax→284 一条连续 simulate（无 teleport）；
   - lookAhead 1.0/1.8/2.0 变体；33fps 变体；lateral ±0.6 变体（与 gate-rebind 的 walk-extras 新语义对齐）。
2. 复测通过后把数值回报 lead / pano-gate-rebind（app sha 仍 49581C75…），由 gate-rebind 落 ledger amend。

## 8. 复测结果（task-109 terrain rim fix 之后，原版 app，无 autopilot 改动）

- 数据：pano-batch1 重烘（world.v3 969,460 B，sha256 53241ebe…；contentHash **a55922c3543c803e 未变**；collision sha16 shibapan 2c8e2b6f… / shengxianfang 091cbfeb… / nantianmen 18e6404b…）。
- 独立 e2e build：`.tmp/pano-walkfix/e2e-dist`（`vite build --mode e2e`，含新 public/data）+ preview 4198；URL `?zone=full&mainline=1&quality=standard`。
- terrain 高度复扫（route rows × lat −1…1）：terrace−route **max = −0.200 m**（修前 +0.291），centerline diff>0.1 rows **669 → 0**。

### 8.1 官方更新版 `tests/probe-full-route-walk.mjs`（gate-rebind 改 s=284 新语义）

- 输出重定向到 `.tmp/pano-walkfix/official-walk-extras.json` + `official-walk-trace.json.gz`（未覆盖 gate-rebind 的 canonical evidence）。
- **WALK-EXTRAS-CHECK: PASS (43/43)**；轨迹 532,214 rows，trace sha256 3bca6b52…，gzip 7,152,317 B。
- continuousRoundTrip：ok=true，startS 284.3 → turnS 9886.918 → endS 283.17，reachedTurn+reachedStopAt，simulatedTicks **532214**（F 271631 / R 260583），stuck=false，fallRespawns=0，grounded 364631 / ungrounded 167583。

| variant | ok | endS | ticks | stuck | fall |
|---|---|---|---|---|---|
| baseline-la1.5 | true | 9886.92 | 271630 | false | 0 |
| lookAhead-1.0 | true | 9886.92 | 271725 | false | 0 |
| lookAhead-1.8 | true | 9886.92 | 271551 | false | 0 |
| lookAhead-2.0 | true | 9886.92 | 271439 | false | 0 |
| lateral-plus-0.6 | true | 9886.92 | 271635 | false | 0 |
| lateral-minus-0.6 | true | 9886.92 | 271634 | false | 0 |
| fps-33 | true | 9886.92 | 271633 (frames 149399) | false | 0 |

### 8.2 独立 F/R probe（原版 app）

- F 284.3 → 9886.92，lookAhead 1.5：ok，**271631 ticks，stuck=false，fall=0，reachedStopAt=true**。
- R 9886.92 → 283.17，lookAhead 1.5：ok，**260586 ticks，stuck=false，fall=0**。
- 以上两条通过 `probe-fix-roundtrip.mjs`（4198）测得；与官方 probe 数字一致（±1 tick 因起始 settle）。

### 8.3 其它

- 原版 app sha256 全程未变：`49581C75863A9BC54ACAEB98FF8E8C58DC89F5AD1761D679975F0734E51B1703`。
- 无 mainline 的非 mainline 走测不加载 landmark collision → 行为不变（本轮未改 app）。
- 复测证据：`.tmp/pano-walkfix/official-walk-extras.json` / `official-walk-trace.json.gz` / `official-walk.log` / `official-full-route-probe.json`（待）；canonical evidence 由 pano-gate-rebind 重跑落盘。
### 8.4 遗留（terrain cap 副作用）

- pano-batch1 16:30 的 panorama-e2e：**523/524**，唯一 fail `g.zhongtianmen.wallStopsAtBoundary`（stalled steps 4, edge 6.08, lat 18.4；cap 前 steps 11, edge 1.14）。
- 原因方向：cap 修了 3 处 rim，但 zhongtianmen 外侧 ~lat 18.7 处出现新的陡坡（terrace 839.25→842.83 的 Voronoi 陡坎被 cap 后的网格插值提前），walker 在离边界 6m 处就被坡挡住。
- 已报 pano-batch1；待其二次修正后复测 walk（应仍全通）+ 等 panorama-e2e 恢复 524/524。
