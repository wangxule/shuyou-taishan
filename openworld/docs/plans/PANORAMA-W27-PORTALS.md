# W27/W29 门洞穿越收口 — portal-cross e2e 12/20 → 20/20 PASS

> task-146 · owner pano-travel-guard · 2026-12-21 10:58 · world 2012082d / app 06bc3ff6 / travelGuard a3a69933

## 结论
- `tests/pano-w27-portal-cross-e2e.mjs`：10 站（daizongfang / hongmengong / wanxianlou / hutian / zhongtianmen / chaoyangdong / shengxianfang / nantianmen / bixiaci / yuhuangding）沿 guide 锚点 s±8 的 fixedTick 双向走路 → **20/20 PASS**（before 12/20）。
- **未改任何 collision / world / app**；改动仅 `tests/pano-w27-portal-cross-e2e.mjs`（+ 本文件 + evidence）。
- evidence: `evidence/pano-w27/portal-cross-e2e.json` generatedAt 2026-12-21T02:58:48.356Z。

## 诊断 1：7 个 .R fail 是测试测量方式错，不是碰撞堵塞
- 现象：daizongfang.R / wanxianlou.R / hutian.R / zhongtianmen.R / chaoyangdong.R / bixiaci.R / yuhuangding.R 均 1200 tick 后 endS 停在起点（a.s+8）附近；maxStall 全满；但 **x/z 一直在移动**（probe: z −628.33→−627.15 / 35 tick），grounded。
- 根因：`app.state().s` = app.lastS，fixedTick 内部用 `guide.nearest(snap.x, snap.z, this.lastS)`，其 hint 窗口为 `[lastS−0.5, lastS+2]`（routeGuide.nearest → nearestCorridorRow）。W23 阶梯 profile 大量同 s 行 / s 平台让反向走时 state.s 卡住（每次只能退 lastS−0.5，台阶平台 >0.5 m 就原地小数）。**不是物理 block**。
- 验证：从 702.6 反向移动 1.2 m 后 `guide.nearest(x,z,702.6)` 仍回 702.6，而 `guide.nearest(x,z,701.2)` 返回 701.61（hint 窗口内同坐标）。
- 修：测试不再用 state.s 判进度，而是像 `app.simulate(direction=−1)` 那样用 `guide.nearest(f.x, f.z, dir===1 ? last : last−2)` 的 projected s 作为 `progress`；stall/reached 都基于 progress。state.s 仍返回在 sample.stateS 作参考。

## 诊断 2：shengxianfang.F 是远距 teleport 后 streaming 尚未稳定
- 现象：从 8367.04 走到 8382.26 (y 1344.88) 停住，1.74 speed、grounded、raycast 只命中 route-ground（无 shell 墙）。
- 实验：同一位置从 8382.0 起走可到 8383.2；从 8378 起在新页面 300ms settle 仍 stall，但同一页面多试几次后通过；**teleport 后等 1200 ms 而不是 300 ms → 8378 直接通过**。
- 结论：不是门洞 collision，是 teleport 后 coverage/settle 不足（W23 阶梯段）。
- 修：teleport 后 `ensureCoverage` + settle wait 300 → **1200 ms**。去掉临时 startS/lateral workaround，恢复统一 anchor±8。

## 其它测试对齐
- autopilot 改用 app.simulate 默认 lookAhead=4 + 按 lookAhead/1.5 缩放 steerCorrection（clamp 0.32×scale、gain 0.24×scale），与真实路线 simulate 一致。
- 保留 W25 physicalRoam 下的真实 fixedTick 路径；0 fall、reached 硬判。

## 文件/哈希
- tests/pano-w27-portal-cross-e2e.mjs sha16 **5bb8fa1987c73eec**（5345 B）
- app.ts **06bc3ff6d5c383b8**（未改）；travelGuard.ts **a3a6993322eb0cff**（未改）；world contentHash **2012082d530306d1**（未改）
- evidence/pano-w27/portal-cross-e2e.json（20/20）
