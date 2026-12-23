# 阶段 B 门禁报告（进行中）

日期：2026-12-19。B1 审计底稿已生成：`docs/plans/B1-route-cleanup.md`；证据在 `world-src/route-audit/`。

## 当前状态

- B1：已复制并结构化 738 topmost 行 / 19 区、街段 4 门户；`scripts/audit-topology.mjs` 重跑确认 738/19，并按源顶点行/列归因（大多数区是 far-leg / shoulder 覆盖）；自动修法失败数据已列；逐区 disposition 与 26 站 s 映射未完成。
- B2–B6：未开始。

## 下一步

B1 新分诊：127/738 行 <2.0m 净空，归并为 18 个低净空块（`low-clearance-blocks.json`）；其余可能是 ≥2m 的 overpass，需逐区签字。下一步优先源级修 18 块并测双向走；在此之前不把「10.4 km 可走」写为事实。

## 本轮追加
- 已生成 full 探针 route（66 cells，0–10412.2，3 列 profile 坡面碰撞，riser 省略）写入 world.v2；validator 通过（3 routes / 71 cells）；仍无 App 入口/走测，不能称可走。
- 现有 street 探针在 v2 变更后仍通过（0 error）。

## 首次 full 走测结果（in progress）
- `?zone=full` 探针已接通；从 s=1 最多走到 1888.6（stuck=true，0 fallRespawn）。此前 1875 的阻断通过 ADR 候选弦的 full guide/collision 独立 profile 已越过。
- 下一个 blocker=1888.6（topmost zone 02）。B1/B2 尚未通过；仍需逐区解决低净空/走测阻断。

- latest full walk (candidate chord extended to 1914 + narrow guide window −2/+8m): start 1 → stuck at 3807, 0 fallRespawn; check:e2e PASS. Next blocker=zone03 end (3464–3800).

- 3800 段试过 3790→3820 直弦 bypass → 3787 急转卡死（0 fall），已撤回；当前回到 3807 阻断基线，需平滑 U 弯/横向偏移方案。

- Bezier U 弯 3780→3840（pull30）+ guide hint −0.5/+2m 后：full 走到 5677，stuck 0 fall；A 门 check:e2e PASS。下一个阻断为 5650–5710 的同高度急弯自交区。

- 连续 bypass：5625→5710 直弦 + 5802→5936 Bezier pull20 + 5937→5976 Bezier pull20 → full 走到 6264（stuck, 0 fall）；下一个 topmost zone05 (6260–6268)。

- fullBypasses 6264→6295、6848→6983 后，full 走测到 7375（stuck,0 fall）；下一处是 7375 急弯。
