# M22 → man18 full propagation（638.6 m, 1633 steps, 11 chunks）

> 用户："把模型更新到 openworld" → M22 已推广到 man18_000..010.glb；allpaving 保持 M14 未动；M14 hero 样本未动（M22 hero candidate 单独保留）。
> 2026-12-20 11:37 · 等待 openworld-art-integrator 复制/重建 → openworld。

## 做了什么
- 生成器：`scripts/v4/build-corridor-v4-full-m22.mjs`（由 full-m14 builder 演化）
- 每 chunk 重建：**M21 动态 2/3 块布局**（small|BIG|small / 2-block 0.35–0.65）、**3–5cm 深缝**（侧壁+缝底+鼻端端盖）、倒角/AO、tilt/chip、每块 variant a/b/c + flip/offset/tint；**M22 泥土缝色** `v4_seam_dirt`（joint_dirt_512 texture + 暖深棕灰 COLOR_0 梯度）；**granite_face a/b/c** 贴图；parapet 墙/压顶改物理 UV（u=s/4 v=y/4 ; cap u=lat/4 v=s/4），parapet 用 granite_face_a。
- 逐 chunk 每步 dynamic columns；riser 用相邻两步列 union 插值（无 T-junction）；chunk 边界 riser 用上一 chunk 末步插值。
- **allpaving 62 个 chunk 未动**（mtime 仍 12-19 15:48；totals 170,391 v / 312,984 t / 11,369,504 B 不变）。
- hero：`yudao-man18-start-60m-v4.glb` 仍为 M14（sha eca97a…，未动）；M22 hero candidate = `yudao-man18-start-60m-m22-dirt-joints.glb`（69,184 v / 34,592 t）单独保留。

## Totals / QA（`man18-full-qa.json`，13/13 PASS）
- **1,050,376 v / 525,188 t / 52,591,792 B**（11 chunks, 1633 steps, s 8251.5–8890.1）
- centerTopDev ↑0.018–0.030（±0.04 内）· 每 chunk 5 prims（3 stair variants + parapet + dirt）· 4 mats `v4_granite_face_a/b/c` + `v4_seam_dirt` · 10 images = 9 granite_face + joint_dirt_512
- allpaving M14 unchanged ✓ · hero M14 present ✓ · M22 hero candidate present ✓

## Chunks
| idx | file | s (m) | steps | n | verts | tris | MB |
|---|---|---|---|---|---|---|---|
| 0 | man18_000.glb | 8251.5–8311.9 | 0–107 | 108 | 69,208 | 34,604 | 3.47 |
| 1 | man18_001.glb | 8311.9–8372.3 | 108–215 | 108 | 70,160 | 35,080 | 3.51 |
| 2 | man18_002.glb | 8372.3–8432.7 | 216–323 | 108 | 69,408 | 34,704 | 3.48 |
| 3 | man18_003.glb | 8432.7–8493 | 324–455 | 132 | 85,316 | 42,658 | 4.27 |
| 4 | man18_004.glb | 8493–8553.3 | 456–630 | 175 | 112,556 | 56,278 | 5.63 |
| 5 | man18_005.glb | 8553.3–8613.6 | 631–805 | 175 | 112,520 | 56,260 | 5.63 |
| 6 | man18_006.glb | 8613.6–8673.9 | 806–980 | 175 | 112,964 | 56,482 | 5.65 |
| 7 | man18_007.glb | 8673.9–8734.2 | 981–1155 | 175 | 112,880 | 56,440 | 5.65 |
| 8 | man18_008.glb | 8734.2–8794.4 | 1156–1339 | 184 | 117,980 | 58,990 | 5.91 |
| 9 | man18_009.glb | 8794.4–8854.5 | 1340–1523 | 184 | 117,836 | 58,918 | 5.90 |
| 10 | man18_010.glb | 8854.5–8890.1 | 1524–1632 | 109 | 69,548 | 34,774 | 3.48 |

## Files changed (for integrator)
- `public/v4/corridor/man18_000.glb` … `man18_010.glb` (replaced; old M14 in `.tmp/m14-man18-backup/`)
- `public/v4/corridor/man18-full-manifest.json`（schema `m22-corridor-v4-full-1.0`）
- `public/v4/corridor/man18-full-qa.json`（13/13 PASS）
- `public/v4/corridor/corridor-v4-manifest.json`：`linked.full18pan` 更新为 M22 数字 + `m22_propagation` 块（hero 字段仍 M14）
- 新增 `public/v4/corridor/corridor-v4-m22-manifest.json`, `corridor-v4-m22-qa.json`, `preview-m22.html`, hero candidate glb

## 回滚
- `.tmp/m14-man18-backup/` = M14 的 11 个 man18_*.glb + man18-full-manifest.json + man18-full-qa.json。
- 重新生成：`node scripts/v4/build-corridor-v4-full-m22.mjs`（~15 s）然后 `node scripts/v4/qa-corridor-v4-full-m22.mjs`。

## 备注
- chunk 0（108 steps, s 8251.5–8311.9）与 M22 hero candidate 同源同参数（独立生成，verts 69,208 vs 69,184 差在 hero 的 base-row 细节）。
- openworld 侧既有流程（M13/M14）为：`scripts/prepare-assets.mjs` 复制 ../public/v4 → public/data/v4，stairs cells 由 man18_*.glb 重建；integrator 按原流程重跑即可。
## Full-chunk sanity screens
- docs/v2/screenshots/m22-full-chunk0.png (chunk 0, 108 steps) · m22-full-chunk5.png (chunk 5, 175 steps) — via preview-man18.html?chunk=N; matches hero candidate look (blocks+joints+granite_face+dirt).
- preview-man18.html label updated to M22.

