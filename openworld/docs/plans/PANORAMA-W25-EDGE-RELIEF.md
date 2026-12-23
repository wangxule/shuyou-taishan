# W25 — 路线侧向碰撞放宽 / 拐角卡 / 卡进路面（task-143）

> 2026-12-21 08:5x · owner pano-travel-guard · 基于 W23 final world（contentHash 01b39b5b…）
> 结论：W8 shell carve 1.15→**2.4 m**（band 下沿 ry+0.25→ry−0.05）+ travelGuard probeAhead 0.46→0.34；**corner stress 272/272 PASS**；validate PASS。

## 1. 诊断（用户：路线左右碰撞太窄、拐角易卡、很多地方卡进路面）

- route-ground ramp 只有 3 列 `lats [-2.3, 0, 2.3]`（4.6 m 宽）；W8 shell carve 只 1.15 m。
- 我在 W23 final profile 上扫所有 landmark structure-shell 三角：W8 carve 后仍有 **2026** 个三角形在 lateral 1.15–2.3 m 的可行带内（且 y 在 capsule band 内）：doumugong 275、riguanfeng 380、tangmoya 380、shibapan 270、shengxianfang 218、tianjie 135、hutian 105、yuhuangding 112、wudafusong 55、wanxianlou 22 等 → 走者在路面左右 1.2–2.3 m 范围内撞到『藏在路里的』壳 → 用户说的『卡进路面』。
- travelGuard edge: 侧向推在 lateral ≈1.85 就停（= ramp 2.3 − probeAhead 0.46 + capsule 等）→ 侧向安全边很窄；拐角斜走容易一次被整步 block。

## 2. 修改

### 2.1 W8 shell carve 放宽（scripts/landmark-shell-collision.mjs）
- `CORRIDOR_R = +(process.env.W8_CORRIDOR_R || 2.4)`（原 1.15）。
- band 下沿 `ry+0.25` → `ry−0.05`（顶点低矮的 kerb/台阶也 carve；route-ground ramp 在下所以安全）。
- 全 25 站 `--write`：shell tris 总数 **125459**（carve 详见 evidence/pano-w25/shell-report-w25.json）。W19 bixiaci 特判保留（removed 0，已被 2.4 carve 覆盖）。
- 之后：W23 freeze 后，我只更新 attractions 的 collision/collisionSummary/budget 三字段（**保留 W23 同步好的 stationAnchor/navigation**，第一次 bulk merge 覆盖 anchor 已回退修正）→ attractionsHash 70ab4460；stage world.v3 a4da668e（W23 改 budgets 后 final）；validate-world PASS / panorama gate 33/33 PASS。

### 2.2 travelGuard 侧安全边（src/game/travelGuard.ts）
- `DEFAULT_TRAVEL_GUARD_CONFIG.probeAheadM: 0.46 → 0.34`（仍 > capsule radius 0.32，unit 测试要求 >0.32；把探针放在胶囊前沿而不是前方 0.14 m 之外）。
- 实测侧向可达 |lateral|：**1.85 → 1.99**；未改任何阈值 `maxStepDownM`/fallback。
- 其它文件未改：playerController (radius .32 / maxStepHeight .26 等) 不变；app.ts 未动（W24 正在改 app.ts）。

### 2.3 corner stress e2e（新 tests/pano-w25-corner-stress.mjs）
- 从 full-profile 曲率聚出 32 个 corner（peak ≥35°）。
- **corner rounds**：每角 9 个 lateral offset [0,±0.8,±1.4,±1.8,±2.2]；teleport 到角前 4 m；固定 tick autopilot（lookAhead1.5+centring）360 ticks；PASS = 过角 prog≥2.5 m & rec0 & fall0。
- **lateralReach**：直段 s=520/3600/6400 两边 strafe 150 tick 的最大 |lateral|；目标 ≥1.95（W25 放宽后 1.99；s520 在 city street 宽 5.35）。
- **cornerHug**：16 角 × 两侧，从 lateral ±1.4 起 forward+0.45 outward strafe 240 tick；PASS = prog≥1.0 & 0 fall。
- 测试自身修正：每角 `page.reload()` + `routeWebSocket('**', ws=>ws.close())` 避免 (a) 远距 teleport 后 streaming 未覆盖导致 fall（命中 224.9 假失败）与 (b) 其他线改 src 的 Vite HMR reload。
- 结果：**W25-CORNER-STRESS 272/272 PASS** → evidence/pano-w25/corner-stress.json。

## 3. 验证 / 哈希

- `node scripts/validate-panorama-gate.mjs` → 33/33 PASS（0 err）。
- unit travelGuard 10/10 PASS；typecheck PASS。
- 关键 hashes：world contentHash **01b39b5bb4558e0c**；w2 sha 98a96457665d15ae；w3 sha a4da668ee68e2d4b；attractionsHash 70ab4460；profile e73bd7d4；route-stations d4295468（W23 final）。
- src/game/travelGuard.ts sha16 **5698f92970d649f3**（W25 后）。app.ts 由 W24 正在更新（最后见 8f1ebfef…，非我改）。
- roundtrip：`tests/probe-full-route-walk.mjs`（W25 后）+ HMR WS block → 见 §4 结果。

## 4. 待补/验证记录

（roundtrip 结果见补记；如果最终仍未拿到，则 W23 的 roundtrip 结果 + 我 corner stress 为证）

## 5. 后续（08:52-08:55 W28 重烘）
- pano-site25-fix（task-145 / W28）在 08:52–08:55 重烘 25 站 ground/shell（ground-rebake.log 08:53:45 / shell-rebake.log 08:54:02）→ world contentHash **ce981b25** / attrHash **9298606e** / w3 50fc4710 / w2 6139c335。
- W28 shell-report 里 corridorRadiusM 仍 = 2.4（我 W25 的 carve 保留）、corridorCarved yitianmen 122。W25 的 travelGuard probeAhead 0.34 与 corner stress 证据是在 W23 final 01b39b5b 上取得；W28 后未重跑 corner stress。
- 我 08:40 后未再改 world。

