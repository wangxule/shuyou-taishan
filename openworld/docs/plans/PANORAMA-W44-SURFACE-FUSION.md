# PANORAMA W44 · 路肩/山体融合（task-161 · world-unify）

> 2026-12-21 · owner **world-unify** · 用户反馈：路两边走过去会陷进去，路模型两边没碰撞；要求路与泰山底模完全融合。
> 结果 hash 同 W43：world contentHash **4c379caa9a1961fb** · union **58aed72b75d9fc0d** · union manifest sha16 c6870a339dfcc52d · spatial-graph `25ab59c4d474125e` · profile `2ad6f730da7c47ac`。
> 证据：`evidence/pano-w44/{shoulder-build.json,sholder-validation.json}`。

## 1. 诊断（为什么路两侧会陷）

- W31 union 的 route-ground collision ramp 是 **3 列**：lats `[-2.3, 0, 2.3]`，dys `[0, 0.035, 0]`。
- 但 full route 的**视觉 deck** 是 **13 列** sweep（full-profile.lats / crossSectionDy）：lats `[-6.5,-5.5,-4.5,-3.2,-2.3,-1.6,0,1.6,2.3,3.2,4.5,5.5,6.5]`，dys `[-0.807,-0.567,-0.327,-0.015,0,0.018,0.035,0.018,0,-0.015,-0.327,-0.567,-0.807]` → 视觉路面到 ±6.5m 有平滑缓降，碰撞只覆盖 ±2.3m。
- 实测（W44 前）：4802 个 2m 采样行里，lat±3 大多 top ground 比 route 低 0.5–2.2m（如 s1847.6 两侧 −2.2m；s1902.5 ±2.5–3.5 −1.62m）；lat±8 有 137/182 void。即：出 ±2.3m 就掉到 terrain（−1..−2m），或直接 void。
- 结论：**视觉↔碰撞不同源**。第一优先：把 collision ramp 扩成与视觉 deck 同一 13 列；第二：6.5m 外的 cliff edge 补 shoulder band 到 terrain。

## 2. 实施

### 2.1 13 列 wide ramp（视觉↔碰撞同源）

`scripts/build-walkable-union.mjs`：对 route 源 doc 的 `route-ground` ramp（65 个 full chunk，full-000 无 route-ground，属 courtyard cut），把 `shape.lats/dys` 替换为 `full-profile.lats/crossSectionDy`（rows 原样）。13 列 ramp 的 tris = `(rows-1)*12*2`：union tris 503,722 → **780,602**。

### 2.2 shoulder band（6.5m → terrain）

`scripts/build-w44-shoulder.mjs --write` →
- 每个 full chunk 生成 1 个 `road-shoulder` ground trimesh proxy（`semantic:ground`），追加进 union doc；65 chunks → **162,564 tris / 108,964 verts**；
- 同时生成 65 个 GLB：`public/data/spatial/shoulder/w44-shoulder-<chunk>.glb`，共 **4,634,328 B**；`w44-shoulder-manifest.json` sha16 82e1825a3d2bd9ca；
- 几何：每行两侧各 4 列（t=0,1/3,2/3,1）：内缘 = deck edge（lat ±6.5, y=row.y−0.807，与 13 列 ramp 边完全重合）；外缘 = landing（lat 7→24m 的地表 top）；高度 smoothstep；
- landing 选法（v2 + corridor guard）：优先第一个 slope≤0.55（≈29°）& |diff|≤3m 的候选；不行则 12m 内 slope 最小候选；再不行 24m 内最小候选；否则 gap（记录）。**hairpin guard**：若候选带（t=0.34/0.67/1）落在别的路段 4.5m 内且 |Δs|>4m → 拒绝该候选（防止肩带盖住另一段路/中线；实测修掉 s9128–9134 的 1.147m 顶面入侵）；
- 视觉：`build-world-v4.mjs` 在投影时把每 chunk 的 shoulder GLB 追加进 `cell.layers.visual.records`（role `road-shoulder`, artSet `w44-shoulder`, materials `w44_shoulder_mossy_rock`），同步 `visual.bytes/triangles`、`stats.visualBytes/triangles`、cell.contentHash（幂等：重跑先剥离旧 road-shoulder record 再追加）。

`scripts/validate-w44-shoulder.mjs`（6 checks）。

## 3. 验收（`evidence/pano-w44/shoulder-validation.json` — PASS 6/6）

| check | 结果 |
|---|---|
| w44.wideRamp | 65/65 route-ground ramp lats/dys == full-profile 13 列；full-000 1 个无 ramp（courtyard cut） |
| w44.shoulderPresent | 65 chunks 各 1 road-shoulder trimesh；65 GLB 磁盘 bytes/sha 对 manifest 一致 |
| w44.lateralNoVoid | 95,900 samples（s 290–9880 step 1 × 两侧 × lats 2.5/3.5/4.5/5.5/6.3）：**void 0**；99.9% 在视觉 deck 剖面 ±0.23m 内（p0.1 −0.231、p1 −0.206、p50 −0.04）；<−0.5m 仅 12 samples（worst −3.69 @s7195，stair/terrace 切边） |
| w44.shoulderCoverage | 38,320 samples（s 300–9880 step 2 × 两侧 × lats 6.6/7/7.5/8）：void **515 = 1.34%** ≤2%；maxDrop −19.9m（少数 cliff） |
| w44.shoulderSmooth | 958 sweeps（s 300–9880 step 20 × 两侧，lat 2.3→8 step 0.25，20,998 steps）：p99 **0.19m**、p999 1.21m、>0.45m 81 = 0.39% ≤1%；max 14.12m；sweep void 78 |
| w44.residualDisclosure | gapRows 577 / 13,909 侧行 = **4.15%**；worstLandingSlope 28.36（terrain 洞/断崖无落点处） |

其它：`validate-spatial-assembly` **22/22 PASS**（含 ground.lateralBand、seam、portal 等）；validate-world v2/v3/v4 PASS；W31 e2e 87/87 PASS（worldContentHash d38126de…）。Union totals：proxies 2,818、triangles 943,166、bytes 24,181,485（byFamily road-shoulder 65）。

## 4. 限制 / 留待下一步

1. **不是全路面 0 void**：lat 6.6–8 的 void 1.34%（515/38,320）；shoulder 落点 gap 577/13,909 侧行（4.15%）集中在 terrain 本身有洞/断崖处（如 s 820、1420、4680、9120 附近）。这些位置 terrain corridor 没有可落点；需要重烘 terrain 或整张 merged mesh 才能彻底闭合 → **W45 world-merge-study 大静态网格候选**是下一步。
2. **少数 steep steps 残留**：p999 1.21m、max 14.12m（hairpin/台阶剖面/terrace 切边），81/20,998 samples >0.45m。
3. shoulder 只在 full 66 chunks（full-000 courtyard 无）；street 3、stairs 11 未做 13 列 widen / shoulder（它们有自己的 collision 宽度）；本轮范围按用户反馈的 full 主路。
4. shoulder visual 是单色 mossy rock PBR（`w44_shoulder_mossy_rock`），不是贴图融合；“完全融合重绘”的视觉候选（merged static mesh）由 W45 独立 study，接到后本可替换 65 条 shoulder record。
5. W44 使 union tris +40%（503k→780k，加 shoulder 943k）；union bytes 18.4MB→24.2MB；读取/内存未做上限测试（e2e 通过）。

## 5. 复现 / 文件

```powershell
node scripts/build-walkable-union.mjs      # 13-col wide ramp
node scripts/build-w44-shoulder.mjs --write # 65 shoulder trimeshes + 65 GLB + manifest
node scripts/build-spatial-graph.mjs; node scripts/build-world-v4.mjs --project
node scripts/rebind-w43-w44.mjs --write
node .tmp/pano-w31/rebind-nav-loop.mjs; node .tmp/pano-w31/rebind-min.mjs; node scripts/w23-sync-panorama.mjs; node scripts/pwa-chapters.mjs
node scripts/validate-w44-shoulder.mjs
```

- 新：`scripts/build-w44-shoulder.mjs`、`scripts/validate-w44-shoulder.mjs`、`public/data/spatial/shoulder/*`（65 GLB + manifest）。
- 改：`scripts/build-walkable-union.mjs`（wide ramp）、`scripts/build-world-v4.mjs`（shoulder visual records）、`scripts/validate-spatial-assembly.mjs`（maskCut 计入 partition）。
- 证据：`evidence/pano-w44/shoulder-build.json`、`shoulder-validation.json`。
## 6. W45 static-merge study 交叉引用（world-merge-study，task-162）

- `docs/plans/PANORAMA-W45-STATIC-MERGE-FEASIBILITY.md` + `evidence/pano-w45/`。结论：66-chunk merged static GLB 可一次加载（4.65M tris / 400.4MiB，2.67s / heap 432MB / 108.7fps headless），但按 s 分的 terrain 单 chunk bbox 会跨整山并出现拼布洞（merged-009-aerial 截图）→ **推荐不做 one global mesh，仍走本 doc 的 13 列 wide-ramp + shoulder**。
- W45 的 wide-ramp candidate 与 W44 落地数值一致：rampTris 55,376 → 332,256；±2.5m 平均落差 mean −1.75 → −0.003，void 483 → 0。
- W45 未写 world/public/world-src；其 evidence 绑定基线快照 b96bf9ba / 中间态 1bfe2e56，最终统一注明 d38126de / union ff9096d9。
## 7. FINAL addendum（4c379caa9a1961fb）

- **W37 回归修复**：6 个 W37 interior chunk（full-009/027/036/059/062/063）回退 pre-W44 **3 列** route-ground ramp（lats ±2.3），且**不生成 shoulder** → W37 e2e 180/180 PASS。其余 **59** full chunks 仍 13 列 wide ramp + shoulder。
- 最终 W44 数字：`w44.wideRamp` wideOk 65（59 宽 + 6 保护回退）/ noRamp 1；`w44.shoulderPresent` **59 chunks / 145,866 tris / 97,784 verts / 4,159,324 B**；`w44.lateralNoVoid` 85,200 samples（跳过 protected）void 0、p0.1 −0.232、below0.5 10；`w44.shoulderCoverage` 34,040 samples void 495 = **1.454%**；`w44.shoulderSmooth` 854 sweeps、p99 0.191m、p999 1.207m、>0.45 73=0.39%、max 14.12m；`w44.residualDisclosure` gap 550/12,498=**4.40%**。
- **W26 修**：关帝庙 3 段 W25 退役 boundary wall（03/04/05）退让移除（proxies 54→51；attractionsHash c7ee…）→ W26 audit PASS；**nav**：corridor half-width 回 2.3/2.7 nav 配置 → `build-nav-graph --check` OK。详见 W43 doc §7。
- FINAL 验收：validate-world v2/v3/v4 PASS；spatialAssembly 22/22；W44 6/6；W37 e2e 180/180；W31 e2e 88/88。
### FINAL 修订（4c379caa9a1961fb）

- 7f3e 冻结后 W41 指出：6 个 W37 protected chunk 的 `cell.layers.visual.records` 仍残留上一轮 `road-shoulder` record（65 records vs manifest 59）。
- 修：`build-world-v4.mjs` 的 shoulder 处理改为遍历全部 cell —— manifest 外的 chunk 剥离 `road-shoulder` 记录并重算 `visual.bytes/triangles`、`stats.visualBytes/triangles`、`cell.contentHash`；6 个 stale GLB 移出 `public/data/spatial/shoulder/`（`.tmp/pano-w43/stale-shoulder-glb/`）→ 现在 **world visual records = manifest = 59**。
- 该步后 world contentHash → **4c379caa9a1961fb**（v2 6f4e59fe55e79612 818,559B · v3 bc01687e642b78be 1,552,755B · v4 3bc18dec62abe2dd 1,292,843B）；union 58aed72b75d9fc0d / graph 25ab59c4d474125e / attr c7eecebed5e8dcd4 不变。**lead 裁决 f6e 为唯一 FINAL（不回滚 7f3e）**。
- 复验：validate-world v2/v3/v4 PASS；spatialAssembly 22/22；W44 6/6；W31 e2e 88/88；W37 e2e 180/180（均绑 f6e）。
### FINAL #3（4c379caa9a1961fb）— W44 switchback guard（full-061 回退 3 列）

- W41 after-bypass：4 flagged / 1 zone，s 9116.6–9119.6 lat 0.75 top 1489.8 vs expected 1473.6（excess 15.6–16.2m）。根因：full-061 hairpin 上层支路 s 9223.7–9232.6 (y1490.5) 距下层走廊 s 9116.6 (y1473.5) 仅 6.9–9.8m，13 列 wide ramp (±6.5) 盖住下层。
- 修：**full-061 整 chunk 回退 pre-W44 3 列 ramp（lats ±2.3）+ 无 shoulder**（same as W37-protected）→ protected 7 chunks（6 W37 + full-061）：wide 58 + 3-col 7 + noRamp 1；shoulder **58 chunks / 143,106 tris / 4,080,608 B**。
- 结果：after-bypass **0 flagged / 0 zones / maxEx 0**；validate-world v2/v3 PASS · spatialAssembly 22/22 · W44 6/6（58 chunk: lateral 2.5–6.3 void 0 / p0.1 −0.232；6.6–8 void 1.257%；p99 0.184m；gap 496/12239=4.05%）· W31 e2e 88/88 · W37 e2e 180/180（首轮 179/180 为 yunbu audio clear 时序 flake，重跑 180/180）· nav --check OK。
- FINAL hashes：contentHash **4c379caa9a1961fb** · v2 6f4e59fe55e79612 (818,559B) · v3 bc01687e642b78be (1,552,755B) · v4 3bc18dec62abe2dd (1,292,843B) · union 58aed72b75d9fc0d · manifest c6870a339dfcc52d · graph 25ab59c4d474125e · attr c7eecebed5e8dcd4 · shoulder 82e1825a3d2bd9ca。
> **post-FINAL#3 stationSource sync（18:52）**：route-stations.json 在 10:43Z 被 W41/W45 追加 w41/w45 字段（91802B, sha 085f24d49d2b4130）后重跑 `w23-sync-panorama`：world.v3 sha → **bc01687e642b78be**、attractions.json → **41e6cac48ca26e56**、inventory → **22665e731f415c24**；contentHash **4c379caa9a1961fb 不变**（v2 6f4e59fe / v4 3bc18dec / union 58aed72b / graph 25ab59c4 / attrHash c7eecebe 不变）；panorama gate 33/33 PASS。引用旧 w3/attract sha 的 evidence 请改绑新值。
