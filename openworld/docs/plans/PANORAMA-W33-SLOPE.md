# W33 — 岱宗坊→关帝庙：连续斜上坡石道（数据重坡 + 专属视觉，不新增 stair）

> task-150 · owner pano-stair-research · 2026-12-21 · **FINAL — 12:48 lead 授权 W33 窗口已 apply；W31 world-unify 已重建 W33 baseline（union/spatial/world.v4）**

## 0. 结论

- **现数据**（W23 final `e73bd7d4`）：s 694.126→1677.313，983.19m，y 164.757→229.443（**+64.686m，均 6.579%**）；100m 滑动窗 5.81–8.27%（达标），但 **per-row 0–12.83%**：`1653–1674` 22m 的 **0% 平段** + `1618–1653` 11.4% 陡段 + 末端 12.8% → 视觉读成平路（见 `evidence/pano-w33/baseline/s*.png`）。
- **数据设计（W33 patch）**：重坡为 **渐进坡** `g(s)=5.60% → 7.558%`（线性坡率；`y(s)=y0+g0·x+0.5·k·x²`），端点 y 固定 = stationAnchor.y（164.75745→229.44344，Δ 64.686m）。结果：**100m 滑动窗 5.70–7.46%**、10m 窗 5.61–7.55%、**per-row 5.60–7.56%**、**无 flat break**（<1% run 21m→0m）、0 step/riser、15 stairSections / 6249 steps 不变。
- **视觉**：为 `full-003..008` 6 cells 换新 artSet **`w33-slope-daizong-guandi`**：条石重铺 deck（新的 banded 式样）+ **每 4.2m 的横嵌拦水条石**（0.32m 深 × 0.045m 高，234 条）+ 两侧 **路缘石**（0.13m）+ **每 16m 石望柱**（0.96m 高 ×126 根）+ **低石栏**（top 0.70m）。视觉一眼是“向上走的石坡道”，不再是大平广场。**非 stair**：无 stairSections、无 stepIdx/riser、无 6,249 新增。
- **状态 FINAL（12:48 window）**：已 apply 到 full-profile（2ad6f730…）/ world（contentHash **d38126de356a2a8b**）/ 6 cells W33 visual / collision+nav / terrain+terrain-collision / daizongfang+guandimiao ground+shell / derived；**W33 e2e 22/22 PASS**（`w33-slope-e2e.json`：runtime slopes [5.71→7.47]、6 点 W33 visual、双向 walk 26903/26825 ticks、0 ungrounded、0 fall、0 stuck）；audit **10/10 PASS (state applied)**；正式截图 `evidence/pano-w33/screens/w33-s*.png`。

## 1. 基线与设计（数据）

### 1.1 Before（`w33-slope-audit.json` state before 字段）

| 指标 | before | after（W33） |
|---|---:|---:|
| Δy (s0→s1) | 64.686m | 64.686m |
| 均坡 | 6.579% | 6.579% |
| 100m 滑动窗 | 5.81–8.27% | **5.70–7.46%** |
| 10 / 20 / 50m 窗 | — | 5.61–7.55 / 5.62–7.54 / 5.65–7.51% |
| per-row 局部 | **0–12.83%** | **5.60–7.56%** |
| 最大 <1% 平段 | **21.0m**（1653–1674） | **0m** |
| stairSections / steps | 15 / 6249 | 15 / 6249（range 内 0 step/riser） |
| stationAnchor.y 端点 | 164.75745 / 229.44344 | 同左（delta 2.5e-6m） |

### 1.2 公式

```
S0=694.126365  S1=1677.312876  D=S1−S0=983.186511  Δy=y1−y0=64.68599
g0=0.056  g1=2Δ/D−g0=0.07558437239788374  k=(g1−g0)/D
y(s)=y0+g0·(s−S0)+0.5·k·(s−S0)²
```

- **rows**：i=**667..1653**（987 行，含两端各 1 个 guard row；range 内 985 行）。guard 行使 `full-profile@station.s` 的线性插值仍等于 stationAnchor.y（Δ 2.5e-6m < 0.01 容差）。
- 只改 `arrays.y[i]`；s/x/z/tx/tz/stepIdx/zoneIdx/riser、stairSections、sMax=9887.018595794769 不动。max|Δy|=1.76m @s1133.6。
- 端点之外不改：`daizongfang` 164.75745、`guandimiao` 229.44344。前 30m 3.06%→5.63%、后 30m 7.53%→8.99% 的既有边界坡保留（仍 <9%）。
- 文件：`world-src/spatial/patches/w33-slope.json`（schema **`w31.slope-patch-1`**；`rangeS`、`rows[{i,s,yFrom,yTo}]`、`profileShaIn`=sha16 e73bd7d4…、`profileShaInFull`；`stats/window100/before/design`）。可复现：`node scripts/build-w33-slope-patch.mjs`。

## 2. 视觉设计：W33 斜上坡石道

**替换范围**：`full-003..008` 的 `layers.visual` 整体替换（原 `w23-paving`）。full-003（626.7–826.6）与 full-008（1624.7–1824）的**范围外**仍是原 w23 paving 外观（同一 chunk 内按旧配色重生成）；004–007 全在 W33 range 内。

| 部件 | 尺寸/间距 | 数量 | 作用 |
|---|---|---:|---|
| 条石 deck | 13-col，patched y，banded course 配色 | — | 与原 paving 衔接；色带 + 透视读坡 |
| **横嵌拦水条石** | 宽 0.32m × 抬 0.045m；lat −3.2..3.2；**每 4.2m** | 234 | 连续透视横条，明确“坡道”读感（**非 stair：无 stepIdx/riser，collision 不计**） |
| 路缘石 kerb | lat 2.62..3.12，顶 +0.13m；沿 s 连续 | 两侧 × 983m | 限定路面，压边 |
| 望柱 | 0.30m 方柱 × 0.96m + 0.12m 帽 + 0.18m 尖；lat 3.33；**每 16m** | 126 | 垂直元素给坡度参照 |
| 低石栏 | lat 3.33，宽 0.12m，顶高 +0.70m，高 0.15m；沿 s 连续 | 两侧 | 山道石栏，增强“山道”读感 |

- 材质：deck = `v4_paving_slab_all`（granite_paving albedo/normal/orm）；结构 = `v4_granite_face_a`（granite_face a）。各 GLB 2 primitives；6 GLB 共 **63,864 tris / 4,586,468 B**。
- 输出：`world-src/spatial/patches/w33-slope-visual/w33-slope-full-00{3,4,5,6,7,8}.glb` + `w33-slope-visual-manifest.json` + `w33-slope-visual-patch.json`（`schema w31.slope-visual-patch-1`：每 cell record url `generated/full-visual-w33/w33-slope-full-00X.glb`、bytes/sha16/三角数/rowFrom-rowTo/sFrom-sTo、artSet `w33-slope-daizong-guandi`）。
- 生成：`node scripts/build-w33-slope-visual.mjs`。当 profile还等于旧 `profileShaIn` 时用 patch 在内存里算（staged）；W31 apply 后重跑会自动读到新 profile 并写新 `sourceProfile.sha256`。
- 视觉是否“可见斜上坡”：见 `evidence/pano-w33/preview/sim-s*.png`（route 拦截模拟：patch y + W33 GLB；因 W31 未重烘 terrain，模拟时临时隐藏 landscape，等 W31 后出正式 screens）；`w33-s*.png` = 正式（待窗口后）；`w33-slope-chart.png` = before/after 曲线；`baseline/s*.png` = before。

## 3. W31 集成（唯一 writer = world-unify）

1. **我的 patch**：`world-src/spatial/patches/w33-slope.json`（数据）+ `world-src/spatial/patches/w33-slope-visual/`（视觉 staged）。**public/data 未动**。
2. **W31 窗口步骤**（world-unify 提议，已对齐）：
   a. apply `w33-slope.json` → `full-profile` y（新 profile sha）。
   b. 重烘：full collision ramps（`adoptColliderProxyV1` full）、terrain（`node scripts/build-landscape.mjs` → `audit-terrain-fusion.mjs --write` → `node --experimental-strip-types scripts/build-terrain-collision.mjs 30`）、`daizongfang`+`guandimiao` 的 ground+shell（`W8_ONLY_IDS=daizongfang,guandimiao node --experimental-strip-types scripts/landmark-ground-collision.mjs --write`；再 `landmark-shell-collision.mjs --write --id daizongfang` / `--id guandimiao`）。**只有这两站** ground/shell 顶点在 W33 范围（扫描 26 站：daizongfang 192 顶点 maxΔ0.13m；guandimiao 195 顶点 maxΔ1.39m；其余 0）。W11 古松 placements 0 在 694–1677；W18 roadside-life 0 在该段；street-c 1723.7–1841.6 不受影响。
   c. 我 rerun `node scripts/build-w33-slope-visual.mjs`（新 profileSha）→ world-unify copy GLB+manifest 到 `public/data/generated/full-visual-w33/` 并替换 6 cells `layers.visual`（或用我的 `scripts/apply-w33-slope-visual.mjs --apply`）。apply 还要：cell.stats/visualBytes/triangles、cell.contentHash、full.artSet、w33SlopeVisual、sources、world contentHash → route-stations snapshot / nav manifest / pwa / panorama 重绑。
   d. build-walkable-union → build-spatial-graph → validate-spatial-assembly。
3. **影响链提醒**：contentHash 会变；route-stations `snapshot.worldV2.sha256` 与 `contentHash`、nav manifest、`pwa-chapters`、attractions.json inputs/world、world.v3.panorama sourceSha 需随新 hash 重算（沿用 W23 的 w23-sync-panorama / pwa 流程）。terrain-high 与 terrain-collision 必须重烘，否则旧 terrain 会盖住新 deck（模拟时已见：s1100/s1300 新 deck 在旧 terrain 下）。

## 4. 验证（FINAL，applied）

- `node scripts/audit-w33-slope.mjs` → **10/10 PASS**（state=simulated；`evidence/pano-w33/w33-slope-audit.json`）。D01–D10：Δ/窗/局部/无 flat/无 stair/锚点/patch 范围/视觉 staged/世界是否已 apply。
- **模拟双向走测**（route 拦截：patch y + W33 visual；旧 collision 尚未重烘但可走）：forward 694.63→1677.71，ticks 26,908，grounded 26,908，ungrounded 0，fall 0，stuck false；reverse 1677.71→693.62，26,825 ticks，grounded 26,825，0/0/false。
- 预览：`evidence/pano-w33/preview/sim-s{700,900,1100,1300,1500,1620,1660,1690}.png`；基线 `baseline/s*.png`；chart `w33-slope-chart.png`。
- **正式（W31 窗口后已跑）**：`tests/pano-w33-slope-daizong-guandi-e2e.mjs` → **22/22 PASS**（`evidence/pano-w33/w33-slope-e2e.json`）；runtime slopes `[5.71,5.91,6.11,6.31,6.51,6.71,6.91,7.11,7.31,7.47]`（每 100m），yTotal 63.07m (700→1660)，6 点 W33 visual 各 12 meshes，6 W33 GLB 请求、0 旧 paving 003..008，0 console/page/request error；walk fwd 694.63→1677.71 26,903 ticks、rev 26,825 ticks、全部 grounded、0 fall、stuck=false；`screens/w33-s{700,900,1100,1300,1500,1620}.png` 已拍（terrain 已重烘）。

## 5. 文件/命令清单

- 数据：`world-src/spatial/patches/w33-slope.json`；生成 `scripts/build-w33-slope-patch.mjs`；审计 `scripts/audit-w33-slope.mjs`。
- 视觉：`scripts/build-w33-slope-visual.mjs` → `world-src/spatial/patches/w33-slope-visual/*`；应用 `scripts/apply-w33-slope-visual.mjs`。
- e2e：`tests/pano-w33-slope-daizong-guandi-e2e.mjs`。
- 证据：`evidence/pano-w33/{w33-slope-design.json,w33-slope-audit.json,w33-slope-chart.png,w33-slope-curve.json,baseline/,preview/,screens/,w33-slope-e2e.json,w33-visual-apply.json}`。
- 复现：`node scripts/build-w33-slope-patch.mjs && node scripts/build-w33-slope-visual.mjs && node scripts/audit-w33-slope.mjs`（simulated state）；W31 后 `node tests/pano-w33-slope-daizong-guandi-e2e.mjs`。

## 6. 备注 / 限制

- **未写 public/data**（等 W31 窗口）；未改 app/src；未 gate 重绑；未 git。
- 拦水条石是视觉构件（+0.045m，宽 0.32m / 4.2m）；**不是 stair**（stepIdx/riser 全 -1/0；无 stairSection；collision 为连续 ramp）。若 critic 认为太像台阶，可把 raise 减到 0.02m 而保留 234 条 band（改 `build-w33-slope-visual.mjs` 的 `0.045` 常量重生成）。
- 视觉只换 full-003..008；其他 W23 stairs/visual 不变（w23 e2e 57/57 应仍 PASS；样本 1920+ 不在 W33）。
- 本次没改 W9 environment 其它数据；terrain rebake 由 W31 串行执行避免写冲突。


## 7. FINAL hashes（W49 P1c FINAL `4997064cd74b8e0d`，18:45）

- **contentHash `4997064cd74b8e0d`** · world.v2 `e3bb50e0d4cd0036` (818,912 B) · world.v3 `bba552e5321ef8f7` (1,552,986 B) · world.v4 `01b2e7c389b3f044` (1,292,988 B)
- union `0a86a610cf984450` (manifest `ee401c17de3bd44d`, 126,604 B) · spatial-graph `25ab59c4d474125e` · profile `2ad6f730da7c47ac` (未变) · attractionsHash `ad9e1925a84a9366`
- attractions `c98e5c6a0d08f964` (549,840 B) · inventory `1d293ac0088cc790` · route-stations `aa92bee9366293cc` (91,802 B) · nav full `cfb15ec71e066e56` / street `4066df6901ca9e5f` / stairs `54bb839a2c419e7b` · pwa `48b417f07b596571`
- terrain-high `66a22fe4c59f6f7d` (未变) · terrain-collision `a59a26a12602535c` · landscape `d583be6163fa722d` (未变) · shoulder manifest `98875979d807b60b` · merged preview `31c134cb4cda8e5c` · interiors `2d000395`
- W33 visual manifest `60f6b658e382e74a` · visual-patch `0cb07823a53aeaac` · 6 W33 GLB 不变；W33 cells `artSet=w33-slope-daizong-guandi`，records=[w33-slope, w44-shoulder]。
- **W33 e2e 重跑 W49 P1c FINAL → 22/22 PASS**（`evidence/pano-w33/w33-slope-e2e.json`）：worldContentHash `4997064cd74b8e0d`、attractionsHash `ad9e1925a84a9366`、profile 2ad6f730；slopes [5.71→7.47]、6 W33 visual、6 GLB、walk 26903/26825 ticks、0 ungrounded/0 fall/0 stuck、0 error。
- 运行方式：W49 P1 后默认 dist 的 title/望岳之门流程在测试里需点击（`window.__openworld` 未就绪）→ 用 `npx vite build --mode e2e --outDir .tmp/pano-w33/e2e-dist-4997` 私有 e2e-mode dist（preview 4225）恢复 test-ready 路径。
- validators：validate-world v2/v3 PASS（six-layer 80/80）· panorama gate 33/33 PASS · pwa OK (worldHash 4997064c) · W33 audit 10/10 applied。
- W49 P1c 修复：shengxianfang shell carve → b6 camera collision @stairs s8746.71；W33 数据（profile/y/visual）未变。W49 P1/P1b 历史：d4d26458 → 2933e1e9 → 4997064c。
- 更早历史：bc70ee98 → b377130b → 4b4daf39 → d38126de → 7f3e4970 → f6e2015b → 4c379caa → 797d387c → 5624209596 → … → **4997064c (W49 P1c FINAL)**。
- 最终 hash 清单：`evidence/pano-w33/w33-final-hashes.json`。
