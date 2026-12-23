# evidence/pano-w10 — W10 泰山台阶研究 / 审计 / 提案

task-120 · owner pano-stair-research · 2026-12-20 · 只读研究（未改 world / 未 gate / 未 git）。

基线快照：`public/data/generated/full-profile.json` sha256 `436613883dd5ce55…`（13,042 行 / sMax 9887.019）· `world.v2` contentHash `a55922c3543c803e`。
**W8 正在改 full-profile 的 y**（lead 20:38 通知）：W8 落盘后必须重跑审计、按新 y 复核本方案。

## 文件
- `w10-stairs-audit.json` — 只读审计主账本（summary / stairs / ramp / flat / descents / referenceReconciliation / planValidation / findings）。
- `w10-stair-plan.json` — 20 unit 的「平路 + 阶梯」提案（机器可读；PROPOSAL ONLY）。
- `w10-research-sources.json` — 16 条联网来源、原文摘录、count variants、conflicts。
- 主文档：`docs/plans/PANORAMA-W10-STAIRS.md`；脚本：`scripts/audit-w10-stairs.mjs`。

## 复跑
```
node scripts/audit-w10-stairs.mjs --quiet
```
审计读 `full-profile.json` + `route-stations.json` + 本目录 `w10-stair-plan.json`，只写 `w10-stairs-audit.json`（`generatedAt` 会刷新）。
改后应仍满足：`planValidation.checks` 10/10 PASS；若 W8 改了 y 导致失败，按主文档 §4.3 重算 Δy / meanRise / 阶数。

## 一句话结论
现状：只有十八盘 1633 阶（609.4m / 6.2%，rise 241.7m / 17.5%）；其余是 9277.6m 平滑坡，含 74% max（≥25% 长 1266.6m）。
提案：新增 12 个阶梯窗 4616 阶 → 6249 阶（+可选 128=6377）；台阶长度 27.0% / rise 76.7%；非阶梯 max 11.19%；≥25% → 0；平路 ≤3% 从 1716.9→2697.1m。