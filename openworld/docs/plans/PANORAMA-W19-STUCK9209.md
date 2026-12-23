# W19 — B1 走测 s≈9206.7 / 9211.7 双向 stuck 修复（task-130）

> 2026-12-20 22:2x · owner pano-travel-guard · 接 W8 shell / W9 terrain 后最终 B1 走测
> 基线：world contentHash 7e4c5242ed684f3a · app.ts 4c54286e8ce291cc · guide 2d09eb0687e58b28

## 0. 结论（PASS）

- 根因：**W8 bixiaci 结构壳 trimesh 的低矮台阶/台面边/抬升地板条**留在 guide 走廊里（W8 carve 的 capsule band 从 guide y+0.25 起，漏掉顶高只有 y+0.0..+0.24 的三角）。不是 travelGuard，也不是 profile y / fall。
- 修：`scripts/landmark-shell-collision.mjs` 增加 W19 bixiaci 额外 carve（s 9198–9223、R 2.2 m、y−0.35..+2.2），移除 **72** 个 shell 三角（5371→5299），只重烘 bixiaci collision；world/guide/collision-ramp 未改动。
- 官方 B1 probe：**F/R 都通过**；roundtrip 通过（533,900 ticks，0 stuck，0 fall）；7 个鲁棒性变体 allPass；B1-EVIDENCE-CHECK 25/25；validate-world 0 errors；panorama gate 33/33。

## 1. 症状 / 复现

- `tests/probe-full-route.mjs`（改前）：F from s=284.3 stuck at **s=9206.72**，R from 9886.92 stuck at **s=9211.72**；profile y 1480.3–1480.4 平滑，0 fall，cell full-061。
- 局部复现：teleportAtS(9185)→simulate(60,{stopAt:9230,lookAhead:1.5})：F 在 tick 601 速度 **2.2 → 0.17 m/s** 停住（x −1918.06, y 1480.44, z −6735.71, lateral 0.001）；反向从 9235 在 z −6730.50 停住。
- 逐 tick trace：停住前位置平稳前移，停住后位置完全不变；grounded 保持 true，0 fall —— 是真实碰撞顶住，不是掉崖也不是 guard recovery。
- **travelGuard 无关**：`simulateTicks()` 直接调 `player.step()`，不经过 `fixedTick()` 的 W2 edge guard；probe 的 stuck 判定只看 s 进展。`?guard=0` 结果相同（同一条 simulate path）。

## 2. 诊断：哪块 collider 挡路

在 stuck 点用 raycast + 逐 proxy 归因（`ray.body.transformNode.name` 可读到 `col:<cell>:<proxy id>`）：

- 地面：`col:full-061:full-061:ramp:route-ground` 在 s9202–9216 连续：y 1480.33（z−6737.71）→1480.40（z−6735.1）→1480.44（z−6734）→1480.43（z−6730.5）→1480.41（z−6727.5），与 profile y 1480.30–1480.40 一致。
- 挡路：`col:landmark:bixiaci:bixiaci:shell:trimesh:02`（landmark-structure-trimesh）在 s≈9204.7–9215.7、距中心线 0.02–1.68 m 的 shell 三角。
  - 顶面/台面：y 1480.40 / 1480.52–1480.64 的 floor slabs；
  - 低台阶边（riser）：y 1477→1480.4（或 1480.3→1480.52）的竖直面，例如 z=−6735.27（x −1919.84..−1916.44）、z=−6733.12、z=−6729.77；
  - 抬升板：x −1932.9..−1917.9、z −6731.69..−6730.85、y 1480.52–1480.64（高出 guide 0.24 m）。
- F 顶在 z −6735.3 的 riser（顶端 1480.4，恰在脚底）；R 顶在 z −6730.85 的板边。这两个面都在脚底上 0–0.24 m，水平射线（0.3/0.8/1.2/1.6 m 高）反而从它上面穿过（所以之前“射线看前方是空的”假象）。
- W8 carve 逻辑：band 判定 `if (mxY < ry + 0.25 || mnY > ry + 2.2) continue` → 这些低矮三角被跳过，没被 1.15 m corridor 修掉（W8 §6 的“主路穿模残留”）。

## 3. 修复

`scripts/landmark-shell-collision.mjs`：在 W8 corridor carve 之后加 W19 段（只在 id==='bixiaci' 且 W19_BIXACI_CARVE!=='0'）：

    s ∈ [9198, 9223] 采样 full-profile，R = 2.2 m；
    bbox 相交 & 垂直 band [ry−0.35, ry+2.2] & dTri ≤ R → carve；
    结果：removed 72 tris（kept 5371 → 5299），shellTris 5299，proxies 3，trees 9，bytes 1466317。

下面 route-ground ramp 连续，所以把该段 shell 的悬浮 floor slab 一起 carve 也安全（玩家落到 guide y 的 ramp 上）。

重烘链：

    node scripts/landmark-shell-collision.mjs --write --id bixiaci --report evidence/pano-w19/shell-report-bixiaci.json
    node scripts/merge-landmark-manifest.mjs bixiaci
    node scripts/build-nav-graph.mjs                 # 见 §6：gate-rebind 22:11 的 staged 重建污染了 nav，需对齐 world.v2
    node scripts/stage-world-v3.mjs
    node scripts/validate-panorama-gate.mjs

## 4. 验证（全部在最终数据上）

| 检查 | 结果 |
|---|---|
| 局部 F 9185→9230 | ok, endS 9230.66, 1236 ticks, ungr 1, 0 fall |
| 局部 R 9235→9200 | ok, endS 9199.71, 975 ticks, grounded 975/975, 0 fall |
| tests/probe-full-route.mjs | **PASS**：F ok endS 9886.92（272055 ticks, grounded 271926, ungr 129, fall 0, stuck false）；R ok endS 283.17（261852 ticks, grounded 261852, fall 0, stuck false） |
| tests/probe-full-route-walk.mjs | **PASS**：roundtrip 533900 ticks, grounded 533771, ungr 129, fall 0, stuck false, turnS 9886.918, endS 283.17；7/7 变体 allPass（lookAhead 1.0/1.5/1.8/2.0、lateral ±0.6、fps33）|
| WALK-EXTRAS-CHECK | 43/43 PASS |
| b1-evidence-check.mjs | 25/25 PASS（world contentHash 7e4c5242, guide 2d09eb06） |
| validate-world（stage 内） | 0 errors / 242 warnings |
| validate-panorama-gate | 33/33 PASS，0 errors，1 warnings |
| npm run test:unit | 1019 tests（1017 pass / 2 skip / 0 fail） |
| npm run typecheck | PASS |

证据：`evidence/b-full-route-probe.json`、`test-results/b-full-route-probe.json`、`evidence/b-full-route-walk-extras.json`、`evidence/b-full-route-walk-trace.json.gz`、`evidence/pano-w19/shell-report-bixiaci.json`、`evidence/p0-panorama-contract/*`。

## 5. 最终哈希

- bixiaci collision sha256 **1820fde3543b5823e32f164a9bac75f5481040e767c4675498c52a74b0edab1b**（1466317 B；sha16 1820fde3543b）
- world.v3 sha256 **56ee29871ff232d6a3d33192fc26e5f633e4399ae6287d886af0c207314d5de5**（1017281 B）
- attractionsHash **5e201d612ccc6f97**
- world contentHash **7e4c5242ed684f3a**（不变；world.v2 routes 未动）；world.v2 sha256 c214814abe65aaa7…
- nav manifest sha16：full ab7cd17fe5b87dbf · street 554861bebbbbadc8 · stairs ae310bf925019247
- app.ts 4c54286e8ce291cc（未改）· guide 2d09eb0687e58b28（未改）

## 6. 变更文件 / 备注

- `scripts/landmark-shell-collision.mjs`（+W19 段；`W19_BIXACI_CARVE=0` 可关）
- `public/data/landmarks/bixiaci/collision.json`、`world-src/landmarks/bixiaci/manifest.json`、`world-src/panorama/attractions.json`、`public/data/world.v3.json`
- `public/data/generated/nav/**`：gate-rebind 在 22:11:40 用 staged build 误改 nav + world.v2.b2；我按 canonical world.v2 7e4c5242 重跑 `build-nav-graph.mjs`，3 个 manifest sha16 回到原值（上面）。world.v2.b2.json 我没动，仍为污染版（sha16 06796ef0…），不应被采用。
- `evidence/pano-w19/shell-report-bixiaci.json`、`evidence/p0-panorama-contract/*`、`evidence/b-full-route-probe.json`、`evidence/b-full-route-walk-extras.json`、`evidence/b-full-route-walk-trace.json.gz`、`test-results/b-full-route-probe.json`
- `docs/plans/PANORAMA-W19-STUCK9209.md`（本文件）

未改：world.v2 routes、guide、collision ramp、任何 src/TS、gate 绑定。gate-rebind 需按新 world.v3/collision hash 重绑 gate 证据（不属本轮）。
