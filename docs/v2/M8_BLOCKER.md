# M8 十八盘 blocker（Round 4）

经过连续 4 个 goal rounds，十八盘的“更高露出率”与“可用观景相机”仍不能同时成立：

- 25-hint fitted 1249/r120：tight18 可见台阶+城楼+蓝天，但 LOD0 露出约 57%（紧十八/升仙坊上段被地形盖住）。
- 72.8% path-chain：露出率 72.8%，但 tight18 视角在 1.8m 相机避让后仍整屏绿色地形墙。
- 85.5% path-chain+gate hint：露出率 85.5%，tight18 同样绿墙；Round 4 把 shibapan/shengxianfang 的相机避让改成无条件 +20m 也不行。
  - 日志：tight18 camY 1373.6 → ground 1369.6 → 实际抬到 ≥1389.6，仍是被路径地形挡死的绿色画面。
- 已回滚到 25-hint 冻结状态（`scripts/v2/world-assets/restore-25hint.mjs`），当前 WalkWorld 回到 `5b53000` 的只对 tangmoya/nantianmen 生效避让。

## 需要决策

1. 是否允许对十八盘模型做**路径级非刚体水平压缩**（799.1m → 638.6m，台阶宽度/高度不变）以对齐 OSM 中心线并重建路线地形；
2. 或允许**重做十八盘地形**为与全局 DEM 对齐的专门 patch（不再只用 hint）；
3. 或接受当前 57% 露出、但 tight18 画面可见的回退状态，停止精调十八盘。

继续堆更多 hint / 调相机高度没有产生可用的新状态；在选项 1/2 的授权前，自动化调参已到尽头。
