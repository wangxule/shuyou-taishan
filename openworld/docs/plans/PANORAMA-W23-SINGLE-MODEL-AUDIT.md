# W23 follow-up — 单模型/重复渲染审计（用户反馈「原登山路和阶梯没重叠」）

> **FINAL UPDATE（courtyard-cut fix，09:xx）：** `w23-paving-full-001` 已改回 s=284.302 起始（row 258；旧 W16 284.302），pav bytes 6,353,784 / tris 174,120；**contentHash 2012082d530306d1**、world.v2 `d87b73c182da996c`、world.v3 `544f88cb75d8efe6`、route-stations `dffa7be938b97f7b`、nav `2a2dd164ab0c0dc1`、w23-visual `d8c2c367ab5053c1`、pwa `f58fad92c1a9086a`、attractions `71afb6a172cdf018`、inventory `692ccdf2cb96cdc8`、attractionsHash **33740da972f85b4d**（site25 FINAL）、profile `e73bd7d4`。terrain-fusion audit 已按新 worldContentHash 重跑；全部 audits/e2e/probe 重跑 PASS。**下方正文的 ce98/6139… 为 courtyard 修复前快照，最终以本行与 `w23-final-hashes.json` 为准。**

> task-141 follow-up · pano-stair-research · 2026-12-21 · WORLD FROZEN (visual hash 见 `evidence/pano-w23/w23-final-hashes.json`) · 未 gate 重绑 / 未 git

## 0. 结论

1. **full 主线没有同时渲染 W16/man18arc 或旧 paving。** 66 cells 共 89 条 visual records，全部是 `w23stair_*`（40）或 `w23-paving-*`（49）；0 条 `man18arc_` / `generated/full-visual/paving-*` / `man18_*`；每 cell 无重复 URL；89 文件 bytes 全部匹配。旧 `man18arc_*.glb`（17）、旧 `full-visual/paving-*.glb`（66）、旧 `w16-paving-*`（2）仍留在磁盘但 full 不再引用。`w16StairsVisual` 仅作历史 metadata（`supersededBy: w23StairsVisual`）；`full.visualSource.manifest` → `w23-full-visual-manifest.json`。旧 `stairs` route 的 `man18_000..010` 仍是旧路线自己的视觉，**默认 full 不加载**。
2. **runtime 也确认单模型**：e2e 57/57（0 旧 URL 请求，0 man18arc，0 旧 paving）；单模型 scene 审计 15/15：6 个采样（4000/7100/7272/7914/8140/9400）visible mesh 中 `FullVisual_*`/`Yudao_Man18Arc_*`/`man18arc_*` = **0**，只有 `Yudao_W23Stair_*` 与 `W23Paving_*`（加上 landscape/bench/landmark 场景）。
3. **用户看到的“原登山路和阶梯没很好重叠”有两个真实来源（都不是 W16 双模型）**：
   - **(a) W23 man18 generator 的 cross-gap riser bug**：chunk 首 step 的“上一 step”属于另一个楼梯窗（中间是休息段）时，generator 把 riser 从上一个窗最后一步直接拉到当前 step → 跨 368m（U04→U05）、69m（U14→十八盘）、37.9m（U12→U13）等巨大斜面带（10 个 chunk 各有 90–230 个早期顶点）。已修：仅当 `prevStep.sB ≈ step.s`（<0.05m）才 merge，否则用本 step 的 `yBelow`。重生成 40 个 w23stair chunks：**verts 4,023,108→4,022,376 / tris 2,011,554→2,011,188 / bytes 201,421,228→201,384,616**；full-038 gap 内 walking-height top tris **56→0**。**受影响 10 chunk / 10 cells**：full-011,015,018,028,034,036,040,041,061,062（W28 说的 12 可能含 manifest/邻接计数）。
   - **(b) W9 terrain/bench 仍按旧 full-profile**（W23 y 后未重烘）：terrain/bench 在 W23 之前被抬得比新路径高（`evidence/pano-w9/terrain-fusion-audit`: beforeOver05 10856/17114, worst +85.3m；最新 W28 重烘前 beforeOver05 3912, worst +84.0m）。**pano-terrain-fusion 已在 08:45 / 08:56 按 W23 profile 重烘**：terrain-high `b5ae555d…` / landscape `b5632998…`，`afterOver05=0`、`afterWorstOver=−1.143`（terrain 永远低于路线 ≥1.14m）。这把「原登山路」（旧 W9 terrain/bench）去掉，不再与楼梯叠层。
4. **路径↔阶梯共面**（数字）：full-profile guide y = 台阶基准；man18 顶面 = y + 0.018–0.030（`centerTopDev`）；collision ramp 中线 = y + 0.035；paving 中线 = y + 0.035。**collision 高于 man18 顶 0.005–0.017 m（≤1.7cm）**；paving 与 collision 同高。没有 z-fighting：顶面是凸起的石材，collision 拥有脚点；两者只在平面/弧长上对齐。
5. **弧长覆盖**：删掉 courtyard 段（0→219.2，同前，full-000 suppressed）后 continuous 到 9887.02；接缝 gap ≤0.0005m（manifest s 取 3 位小数的舍入，不是真洞）。同 cell 内表面"重叠"：仅 2 个 coarse range（full-038 的 rest-gap paving 36.8m，位于跨 U12+U13 的 man18 chunk coarse range 内；以及 full-057 的 0.37m sliver gap）。GLB 检查确认 full-038 rest gap 没有 man18 行走面（修后 0 top tris），只有 paving trim——**不是两套模型**。

## 1. 审计/证据

| 文件 | 内容 | 结果 |
|---|---|---|
| `scripts/audit-w23-single-model.mjs` → `evidence/pano-w23/w23-single-model-audit.json` | 静态：旧引用/重复 URL/文件存在/coverage/overlap/gap geometry/terrain/共面 | **11/11 PASS** |
| `tests/pano-w23-single-model-e2e.mjs` → `evidence/pano-w23/w23-single-model-runtime.json` | runtime scene：6 采样 visible mesh 名（oldNamed=0）、W23Stair 可见、0 旧 URL、0 errors | **15/15 PASS** |
| `tests/pano-w23-stairs-route-e2e.mjs` → `w23-stairs-route-e2e.json` | 12 采样 man18 材质/正确 chunk/无旧请求/budgetSkips0 | **57/57 PASS** |
| `scripts/audit-w23-stairs.mjs` → `w23-stairs-audit.json` | 6249 阶、旧 1633 保留、平路保留、arc/anchors | **13/13 PASS** |
| screenshots | 12 窗 `evidence/pano-w23/screens/w23-s*.png` + montage；6 张单模型/接缝 `evidence/pano-w23/single-model/single-model-s{4000,7100,7272,7914,8140,9400}.png` | — |
| terrain | `evidence/pano-w9/terrain-fusion-audit.json`（worldContentHash ce981b25…, afterOver05=0, afterWorstOver=−1.143） | pass |

## 2. 变化 hash / 谁改的

- **08:35 W23 freeze** `01b39b5b…` → **08:52:39 contentHash ce981b251e6ba171**：这轮 `01→ce98` 是**我**（pano-stair-research）的 riser-fix follow-up（不是 W24/W28）。10 w23stair chunk 重生成 → w23 visual manifest → world contentHash → nav manifest 重绑 (`cdbc799f…`) → route-stations `a649755e…` → pwa。full-profile `e73bd7d4…` 未变、collision（除 full collision hash 联动）/walk 未变；full 双向走测重跑 PASS (ce981b25 绑定)。
- `01b39b5b → ce98` 也包含：w23stair manifest `2e690440…`、w23 visual manifest `bf30db88…`；world.v2 `6139c33577c0fdd8` (497,329 B)。
- **08:55:07** world.v3/attractionsHash 有并发写入（我先看到 50fc4710… / 9298606e…；随后 site25 的 anchor fix 继续改 → 09:02 后 world.v3 `702b8f8e…` / attractionsHash `bb826a52…`；09:05 还在改 wangrensong/wuyueduzun）。**当前最终 hash 以 `w23-final-hashes.json` 最新快照为准**；contentHash 保持 ce981b25 不变。
- **08:56 / 09:04** landscape 由 pano-terrain-fusion 再重烘（terrain-high `b5ae555d…` 924,340B / landscape 最新 `b5632998…`）；world 未动。
- 其它 W23 后并发：pano-site25-fix 移动 `wangrensong`（Δ+48.20281）/ `wuyueduzun`（Δ+21.6954）landmark 模型锚 + bounds + lod + shell（lead 批；只这两站 stationAnchor.y 在旧 bounds 外；其它站虽 stationAnchor 变但 bounds 覆盖）；attractionsHash/world.v3 会随之变。

## 3. 仍未解决 / 不是本审计可修

- **anchor/模型高程**：W23 抬了 stationAnchor（wangrensong 925.0→968.2、jingshiyu 449.6→464.8、chaoyangdong 978.7→1000.2、wudafusong 915.55→914.63…）；**wuyueduzun 1532.70 是 W23 前既有**。site25 只搬 wangrensong/wuyueduzun；其余 stationAnchor.y 在 bounds 内不搬。
- **jingshiyu arrival 机位被新地形埋**（pano-terrain-fusion 报）：arrival (−660.44,466,−3348.72) 处 terrain 478.3 vs y 466（before W23 也 481.3）→ 需 W24/site-arrival-landings 或 views 改高 16–20m。
- **W22 zhongtianmen wp12** 仍需按新 ground 重算（见 W23 主文档 §5）。
- **岱庙 courtyard cut 视觉**：W23 `w23-paving-full-001` 从 s=219.2 起（旧 W16 从 284.3 起）；这是 W23 visual 重生成时没有沿用 courtyard cut prefix，如需可与 W12 一起修（不影响 stairs/single-model）。
- 未重烘 terrain 以外：W11 pines / W18 roadside / street-c 等（pano-terrain-fusion 已处理 terrain；其余见主文档 §5）。

## 4. 复现

```
node scripts/audit-w23-single-model.mjs        # 11/11 PASS
OPENWORLD_URL=http://127.0.0.1:4208 node tests/pano-w23-single-model-e2e.mjs   # 15/15 PASS
node scripts/audit-w23-stairs.mjs             # 13/13 PASS
```

说明：4208 = 由 `.tmp/pano-w23/e2e-dist2`（最新 public data + app build）起的 vite preview；重建后 e2e 57/57。
