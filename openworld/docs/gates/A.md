# 阶段 A 门禁报告 · PASS

日期：2026-12-19。完成《development-plan.md》阶段 A 的契约、运行时骨架与验收底座。任何阶段都没有执行 Git 提交。

## 退出条件逐项检查

| 条件 | 结果 | 证据 |
|---|---|---|
| `world.v2` schema、哈希、引用完整 | PASS | `npm run world:validate`：2 routes / 5 cells；`test-results/world-v2-validation.json` |
| 当前 5 个 cell 一键重建 | PASS | `npm run assets` 重跑成功，contentHash `ac45491f6aa8efff`；来源：`world-src/` |
| 四象限回归、流式事件 | PASS | `a-check` 4/4；street 结束 loaded 仅 `street-c`，stairs 仅 `stairs-b`；`a2-dev` 4/4；`a2-e2e-prod` 4/4 |
| tsc 与生产构建零错误 | PASS | `npm run check`；`npm run build`、`npm run build:e2e` |
| 生产构建无调试全局 | PASS | `a-prod-surface`: apiPresent=false、windowKeys=[]，真实 pointer lock 与 HUD 行走正常 |
| 来源许可与 confidence | PASS（桌面审阅） | 9 个 source 标注 `MIT-project-original` + `licenseEvidence`；详情 `world-src/sources.json`；商用前需所有者确认 |
| 候选修法 ADR | PASS | `docs/adr/0002-candidate-data-repairs.md`；manifest decisions 写 `candidate-pending-field-validation` / `designed` |
| 测试入口 | PASS | `npm run check`（静态+单测）；`npm run check:e2e`（复用 dev 或自起 e2e preview，跑 smoke+状态探针）；`test-results` + `baselines/a/` |

## A 阶段产物

- 数据：`world-src/`（sources / routes / decisions）、`public/data/world.v2.json`、`scripts/validate-world.mjs`；manifest 具 layer 记录、cell contentHash、world contentHash。
- 运行时：`src/world/worldContract.ts`、`worldDatabase.ts`；`streetWorld`/`stairsWorld` 只通过 WorldDatabase 的 route/cell layers 取资源；App 不再 fetch 旧 manifest。
- 核心骨架：`src/core/eventBus.ts`、`gameRoot.ts`、`inputContext.ts`、`settings.ts`、`saveService.ts`。GameRoot 实际驱动 `loading→title→playing→paused→playing`；输入上下文随 state 切换；设置加载应用；存档在 pointer unlock/pagehide 写 v1 骨架。
- 质量：`npm run check`；`npm run check:e2e`；`npm run world:validate`；`npm run test:unit`（5/5）；`tests/probe-state.mjs`；`tests/probe-prod-surface.mjs`；`docs/budget-baseline-a.md`；`baselines/a/`（12 张人工基线 + manifest）。
- 验收：`a-check` 四象限 4/4（0 errors、0 重生、流式事件完整）；WebKit 四象限功能通过；CPU 降速本轮数字受共享主机负载影响。

## 接受的技术债（不阻塞 A，B 阶段持续清理）

- `app.ts` 仍是 orchestrator 大文件（~750 行），UI DOM 更新、HUD 渲染与 autopilot 尚未拆成独立模块；GameRoot 已接管状态/输入上下文，dialogue/photo 状态待玩法接入。
- Visual diff 仍是人工对照（`baselines/a`），尚未实现自动像素差异阈值；没有云 CI 平台配置，`check:e2e` 是本地可复现的 CI 入口。
- CPU throttle 重跑数值不稳定（共享主机），不得作为性能结论；真实中端机基准挪到 C 阶段门禁。

## 下一步（阶段 B）

进入 B：10.4 km 源路线与 26 站拓扑清理；独立碰撞代理；全路线导航；Streaming v2（提前量、取消、重试、覆盖保护所有 cell）；双向自动行走机器人；先 B 门通过再进入 C。