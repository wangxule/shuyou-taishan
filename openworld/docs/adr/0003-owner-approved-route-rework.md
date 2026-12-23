# ADR 0003 · 用户批准的设计级路线重做

状态：接受（用户2026-12-19明确授权）。原 blocked 目标已 resume。

## 决定

- 用户批准全部选项：按原计划继续完整开发；在缺少实测数据的前提下，采用 **design-level** 重做路线，不把设计值称为实测。
- 不采用“缩小为 street+stairs 垂直切片”作为永久范围；全10.4km 仍是目标，但下一阶段先修整 geometry quality gate，再继续提高路线覆盖。
- 按 b1-reviewer G1–G7 的要求执行：G1 candidate decisions 进 manifest provenance；G2 弧长重采样、无cusp、最小半径/单步转角/坡度≤50°；G3 after-bypass 新几何净空重扫；G4 源级 visual+collision 同源；G5 s口径与26站/portal；G6 双向全trace走测；G7 blocking validator。
- 在 G2 与 G3 解决前，不再添加新的 bypass；拒绝的 3800直弦/Bezier 不再应用，maxSlope 回到50°。
- 设计级 route 的每次改动都需要 evidence 与 contentHash 绑定；不提交 Git，直到所有阶段完成。
