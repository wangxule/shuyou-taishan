# W21 — 续修 panorama 余 5 + site25 入口（task-132）

> 2026-12-21 00:0x · owner pano-travel-guard · 接 W20（task-131）
> 结果：**panorama-e2e 523/523 PASS**（W20 518 → 523）；pano-guard 54/54 PASS；**site25-enter 仍未全绿**（见 §3，如实）。

## 1. panorama 余 5 的根因（W21 已修）

W20 后余：wanxianlou leaveRoute+walk、tianjie leaveRoute+walk+wallStops（均 grounded false, y296.4 / 1455.21）。

### 1.1 真正根因：teleportAtS 把 warm-up 的假 grounded 记成 last-safe
`teleportAtS(s, lateral)`：位置 y = guide 中心线 y + 0.08（lateral ±14 的台地比这个中心线高度低 1.2–4.5 m）。
`player.teleport()` 里的 warm-up `step` 会让 `player.snapshot().grounded` 仍为 true；随后 teleportAtS 执行
`travelGuard.recordSafe(snapshot)` 把这个悬空位置记成 safe（wanxianlou safe.y=296.4；tianjie 1455.2）。
下一个 tick 真实 support 不成立 → 下落；drop ≥ fallbackDropM 0.95 → `observe` 判 drop-limit → `restoreToGuardSafe`
回 safe.y → 再落 → 循环 → 采样时永远 grounded=false。

实测（ground 序列复现 w21-ground-repro，修前）：
- wanxianlou −14: PRE grounded=false y296.4, rec 6, last drop-limit, safe 296.4；
- tianjie −14: PRE grounded=false y1455.22, rec 15, last drop-limit, safe 1455.2（lat 还被拉到 −11.4）。

### 1.2 修（src/game/app.ts，W21）
`teleportAtS()` / `teleportAtPoint()` / `resetPlayer()` 中删除 teleport 后的 `recordSafe(...)`，只保留 `resetSafe()`；
下一次真正 grounded 的 observe tick 自然会 record 真落点。落在空中就正常下落，不再被假 safe 拉回。
（recordSafe 现存只剩 init 与 simulate 循环。）

修后同序列复现：wanxianlou −14 grounded=true y295.16 rec0；tianjie −14 grounded=true y1450.16 rec0。
panorama-e2e 518 → **522/523**（只剩 tianjie.wallStopsAtBoundary）。

### 1.3 tianjie wallStops：−14 侧被内部 shell 挡（edge 17.58），+15 侧才有 boundary
−14 侧：向外走 3 步停住，edge 17.58（ray 前方是 tianjie:shell:trimesh，不是 boundary）。
+14/+15 侧（teleport，待 800ms 时 y 从 1452 落下，60 tick 后 grounded 1451.3）：向 + 走 1.9 m 后 ray 前方
3.9–2.9 m 是 `tianjie:boundary:wall`。安全 seed 修好后 +15 不再是 bounce（W20 时是恰逢 grounded false）。
→ 把 tianjie GROUND_LATERAL 改回 **15**（原值），其余保持：yitianmen 18 / wudafusong 8 / chaoyangdong 8 /
bixiaci −18 / wanxianlou −14。→ **PANORAMA-E2E: PASS 523/523**（consoleErrors 0, pageErrors 0）。

### 1.4 guard 回归
W21 app 改动后重跑 `pano-guard-e2e` → **54/54 PASS**（bobby739 settle 修复保持；36 edge 样本 all stopped；rec 0）。

## 2. 最终哈希 / 变更文件（W21）

- **app.ts sha256 f7c9d6a12630e55ae530af5c723c3c8d6246a3af5a4b45c9e71e9a1c076d98cc (248241 B)**（W20 3c969711 → W21 f7c9d6a1）
- world.v3 sha16 56ee29871ff232d6 未变；world.v2 sha c214814abe65aaa7 未变；guide/collision 未变。
- `tests/panorama-e2e.mjs`：tianjie GROUND_LATERAL −14 → 15（+15 侧 boundary reachable，见 §1.3）。
- `src/game/app.ts`：W21 teleport 不再 recordSafe 假 safe。
- `docs/plans/PANORAMA-W21-RESIDUAL.md`（本文件）；evidence/pano-w21/site25-enter-w21-partial.log。
- `evidence/p1-panorama-runtime/panorama-e2e.json` = 523/523；`evidence/pano-polish-travel/pano-guard-e2e.json` = 54/54。

## 3. site25-enter — 仍未全绿（如实）

W21 全量 run（node tests/pano-site25-enter-e2e.mjs，4180）**未完成**：跑到第 23 个站（至 wuyueduzun atStationAnchor）后
又卡在下一个 page.evaluate（与 W20 在 huimaling 的 pattern 相同：node CPU 空闲 / chrome CPU 缓慢增长，无输出）→ 手动 kill，
未写新 JSON。partial log: `evidence/pano-w21/site25-enter-w21-partial.log`（23 站 atStationAnchor PASS，35 条 FAIL）。
旧完整报告仍是 evidence/pano-w8/pano-site25-enter-e2e.json (22:50, 73/29)，不代表 W21。

W21 partial 的 FAIL 分组：daizongfang 4 · guandimiao 3 · hongmengong 1 · wanxianlou 1 · doumugong 3 · hutian 4 ·
kuaihuosanli 1 · yunbuqiao 3 · wudafusong 2 · wangrensong 1 · chaoyangdong 1 · duisongshan 1 · shengxianfang 4 ·
tianjie 2 · bixiaci 2 · tangmoya 2。

已确认/未确认：
- **已修（W20/W21）**：chaoyangdong entries 缺失 fatal（加 6 点 waypoints）；W2 guard landmark step-down 1.5m allowance
  （daizongfang .91 / wanxianlou 1.27 真实下台阶被 0.9 挡）→ 局部重放 daizongfang 可到 courtyard、wanxianlou
  courtyardReached PASS（但 groundRatio .861 < .95 → courtyardWalk0Fall 仍 FAIL）、huimaling PASS；
  W21 teleport 假 safe 修复后站点落地更干净。
- **daizongfang 在 full e2e 仍 wi1 stuck（142 ticks）**，但隔离复现（enterStation→立即 tour.exit→路点循环，w21-daizong-e2elike2）
  能走到 wi90/courtyard（9000 ticks 未 break=我的 probe 无 break 条件）→ 条件依赖的回归，尚未找到 full sequence 中触发点。
- **guandimiao** wi27 stuck（721 ticks，grounded false）→ 在 shell/street 边缘 bounce；**doumugong** wi1 stuck 142 ticks；
  **hutian** wi65（1017 ticks）stuck；**yunbuqiao** wi4；**wudafusong** wi0；**wangrensong** canLeaveWall .26；
  **shengxianfang** canLeaveWall 0；**bixiaci**/tangmoya/duisongshan/tianjie/wanxianlou 的 courtyardWalk0Fall 是
  groundRatio 0.86–0.94 < 0.95（偶发 ungrounded）→ 同样需要路线/guard 处理。
- **卡顿**：full run 越到后面越慢，最后在 wuyueduzun 卡住（W20 在 huimaling 卡；隔离跑 huimaling walk+wall 只要 9ms 且通过）
  → 与全量序列累计状态/资源（页面）有关，待后续拆解（可试每站新 page / 分站 e2e / 找累积泄漏）。
- **结论：site25 入口未修好，不能声称完成**。下一步建议：① 以 W21 的 partial 分组修真实碰撞/guard；② 把 full run 改
  分站（每站新 page）避免累计卡顿；③ 对 daizongfang full-sequence stuck 加 guard-probe 详情再定位。
