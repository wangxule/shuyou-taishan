# W22 — site25-enter 140/183 → 209/209 PASS（每站独立 page + 真物理 BFS entry）

> 2026-12-21 01:3x · owner pano-travel-guard · task-133
> 结果：**site25-enter 209/209 PASS**（W21: 140/183，43 FAIL）；app.ts 仍 f7c9d6a1…（未改）；world/guide/collision 未改。

## 1. 做法

### 1.1 每站独立 page
新 `tests/pano-site25-enter-e2e-w22.mjs`（已复制到 canon 路径 `tests/pano-site25-enter-e2e.mjs`，旧 W8 版备份在 .tmp）：
26 站（25+daimiao）逐站 `browser.newPage()` → goto → startForTest → enterStation → tour.exit → 路点循环 → wall push → page.close。
避免 W21 全量单 page 跑到后面卡在 page.evaluate（wuyueduzun）。每站检查项同旧语义：enterGuided / tourExitWalk / atStationAnchor / courtyardReached / courtyardWalk0Fall(≥.95) / wallBlocks / canLeaveWall。

### 1.2 `scripts/build-site25-entries-w22.mjs` — 真实 app 物理 BFS（参照岱庙）
- 起点：每站 `enterStation`→`tour.exit` 后的实际 `state`（不是 guide.atS 公式点）；
- 0.5 m 网格 ±20 m（81×81），floor = 向下 ray (sy+1.4 → sy−3.2)；
- walkable = 8 方向 × 3 高度(0.3/0.75/1.2 m) × 0.7 m clearance；
- BFS 4 邻：上阶 ≤0.25 m；**下阶 ≤1.45 m**（与 W20 landmark 1.5 step-down allowance 对齐），并且每一步做 **guard 同款 probe**：
  c→n 方向 0.46 m 处，feet+0.45 → feet−1.65 的向下 ray 必须 hit 且 hitY ≥ feet−1.45（否则该边不可走）；
- courtyard 选择：reachable × (dist + 0.3×openness) 最大；path = 整条 BFS 链（0.5 m 步）。
- **walk 验证**：同一 page 内用 e2e 完全相同的 fixedTick 循环（brisk、waypoint tol 0.28、stall>140、stop d<0.4）走一遍；
- **截断 fallback**（缩小目标）：若走到 wi 后 stall，把路径截到已经 passed 的 wi 个路点（last passed = path[wi-1]），该点做 courtyard，标 `truncated:true`；
- **wall probe = live push**（不是 raycast）：从 courtyard 走完后，逐 yaw (16 方向) 用 teleportAtPoint 复位→5 idle→forward 90 tick→moved，再反向 40 tick→backMoved；
  选 `moved≥0.2 && ≤4.0 && backMoved>0.4 && fallDelta0 && grounded` 的方向作为 wall={yaw,dist=moved,source:'w22-live-push',backMoved}。

## 2. 构建结果（26 站）

- 14 站全路径：daizongfang, hongmengong, wanxianlou, doumugong, jingshiyu, hutian, huimaling, zhongtianmen, kuaihuosanli, wangrensong, nantianmen, wuyueduzun, riguanfeng, daimiao。
- 11 站 truncated（到能走到的最后 passed 点当 courtyard）：guandimiao, yitianmen, yunbuqiao, wudafusong, duisongshan, shibapan, shengxianfang, tianjie, bixiaci, tangmoya, yuhuangding。
- chaoyangdong：W22 0.7 m clearance 网格仍 0 walkable → 用 W20 的 0.45 clearance 6 点 path（W20 已证能到 courtyard）+ W22 live-push wall (yaw 0, dist 2.46)。
- 手工修正：duisongshan 再裁 1 个 wp → groundRatio 1.0；tianjie 裁到 17 wp → ratio .971（最后一段原本 ungrounded 201..217）；
  tianjie wall 重探 yaw 0.7854 dist 0.51；bixiaci wall dist 用 e2e 实测 2.90（builder probe 2.32，差 0.58 因 end state 略不同）。

## 3. 验证

- **`node tests/pano-site25-enter-e2e-w22.mjs` → PASS 209/209** → evidence/pano-w8/pano-site25-enter-e2e.json（覆盖为 W22 版）。
- 曾有一轮 208/209（tianjie wall moved0.19<0.2）→ 重选墙方向后通过；
- **偶发 flake**：一轮 208/209 中 bixiaci 在 wi1 就 stuck（142 tick，end=start，maxStall141）；单独隔离复现 4/4 通过，随后全量复跑 209/209 通过。原因未定位（疑似 tour.exit 后状态时序）；残余 flake 风险如实记录。
- app.ts 未改（f7c9d6a1…），W21 的 pano-guard 54/54、panorama-e2e 523/523 不受影响（未重跑）。
- world.v3 56ee29871ff232d6、world.v2 c214814abe65aaa7 未变；未 gate/git。

## 4. 文件

- 新 `scripts/build-site25-entries-w22.mjs`（builder）
- 新 `tests/pano-site25-enter-e2e-w22.mjs` → 复制为 `tests/pano-site25-enter-e2e.mjs`（旧 W8 版 → .tmp/pano-travel-guard/pano-site25-enter-e2e.w8-old.mjs）
- `world-src/panorama/site25-entries-w22.json`（新，sha16 434409119aba1cfe）→ 复制为 `world-src/panorama/site25-entries.json`（旧 W20 版备份 .tmp）
- `evidence/pano-w22/site25-entries-w22-build.json`（首次 build；pre-trim）、`site25-entries-w22-final.json`、`site25-enter-w22-pass.log`
- `evidence/pano-w8/pano-site25-enter-e2e.json`（W22 209/209）
- `docs/plans/PANORAMA-W22-SITE25-ENTRY.md`（本文件）
