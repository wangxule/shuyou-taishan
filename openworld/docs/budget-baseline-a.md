# A 阶段预算与截图基线（开发机）

这些数字是阶段 A 的起始记录，不是目标中端机承诺。后续 Gate 必须按同一方法和同一口径比较。

## 来自 P1 的生产（本机 Arc B390 / Chrome 159 headless）记录

| 项 | 值 | 来源 |
|---|---:|---|
| 首发街段 wallReady（50 Mbps / 30 ms） | 约 1.8–1.9 s | `evidence/p0-matrix-p1-prod-throttled.json`（历史 P1） |
| 首发十八盘 wallReady（50 Mbps / 30 ms） | 约 1.05–1.21 s | 同上 |
| 主入口 + 共享 JS gzip | 约 294 + 191 KB | `P1_GATE.md`、最终 dist 量测 |
| 首 cell 静态资源 | 街段 4.83 MB / 十八盘 0.29 MB | world.v2 validation report |
| 开发机 steady fps | 116–119（headless 120 Hz rAF） | P1 smoke 历史；本轮 demo 数字见 `a2-dev` |
| WebKit headless | 35–38 fps，仅功能证据 | `p1-webkit.json`；world.v2 已复跑，结果在 `test-results` |
| CPU throttle 1×/4×/8× | 本轮未得到稳定数字（4× 80.7 / 8× 10.1，另有进程负载）；此前 P1 为 96.5 / 38.1 | 不能作为发布门槛，待中端实机验证 |

## 视觉截图基准（现存）

- `evidence/p0-street-high-hud.png`、`p0-street-standard-hud.png`、`p0-stairs-high-hud.png`、`p0-stairs-standard-hud.png`（P1 时保存）。
- 本轮迁移 world.v2 后 smoke 生成同名截图（`test-results/`）；A 门尚未建立自动像素对比阈值，只要求人工核对关键机位。
- `tests/smoke.mjs` 记录每个用例的 start/hud/end 截图；后续要加统一基线目录和对比脚本。

## 当前 A 门已知缺口

- 没有真实的 `p95 ≤16.7ms` 中端设备闭环，没有正式预算回归 gate。
- 没有自动截图 diff；没有统一 CI runner 覆盖 Playwright + WebKit + CPU throttle。
- A 门先不声称已满足发布性能，只保留可复现测量与清单。
