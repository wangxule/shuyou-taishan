# B1 S12 快照 — B4 导航扩到全路线（full 66 + street 3 + stairs 11 = 80 cells）canonical cutover（task-55 · b4-nav-allroutes · 2026-12-19）

**结论：B1 gate 29/29 PASS，0 FAIL，0 NOT_DONE，0 ADVISORY，exit 0。** 本快照把 B4 全路线导航从 staged 提升为 canonical：`public/data/world.v2.json` 与 staged `world.v2.b4.json` 逐字节相同（contentHash **7dc11b8179f2715b**，sha256 **ecd8561a…bb1aff8**，459,116 B），**80/80 cells** 挂 `layers.navigation`（nav-cell-v1），3 条 route 全部 **navigation gate**（requiredLayers `["collision","navigation"]`，legacyRequired 移除）。**未改任何 B1 几何 / collision / visual 数据**；full 的 66 blocks + manifest 与 S11 逐字节相同；新 nav 只有 street 3 cells / stairs 11 cells。

**B4 整体仍不宣称通过**：无 NPC 在游戏里按图行走；无动态障碍 / 净空过滤；3-lane 路点图（49,665 nodes）不是 Recast NavMesh；seam bridges 是 query-level 几何链接，不是 gameplay portal。详见 `docs/gates/B4.md` §11。

## 快照

| 对象 | sha256 / 值 | 其它 |
|---|---|---|
| `public/data/world.v2.json` | `ecd8561a…bb1aff8` | contentHash **7dc11b8179f2715b**；459,116 B；generatedAt 2026-12-19T12:15:17.121Z（未变）；= staged `world.v2.b4.json` 逐字节 |
| `public/data/world.v2.b4.json` / `world.v2.b3.json` / `world.v2.b2.json` | `ecd8561a…bb1aff8` | 全部与 canonical 逐字节相同（mirror） |
| `public/data/generated/nav/manifest.json` | `5d19f259…` | 91,142 B；**与 S11 逐字节相同**（full 66 blocks 7,807,659 B 同） |
| `generated/nav/street/manifest.json` | `0295957a97fe4da5…` | 7,085 B；3 cells / 738 nodes / 2,207 edges / 2 portals (14 edges)；blocks 135,676 B |
| `generated/nav/stairs/manifest.json` | `6ffb26b1076d7fd5…` | 17,253 B；11 cells / 9,801 nodes / 29,396 edges / 10 portals (70 edges)；blocks 1,906,235 B |
| `public/data/generated/full-profile.json` | `f3e1fc83…` | 未变；1,921,500 B；13,042 行；sMax 9869.632718558894 |
| collision docs / full-visual manifest | `80/80 valid`；`03babb16…` | 未变（同 S11 sha）；collider validator 80/80，0 err / 0 warn（890cf07d…） |
| `world-src/route-stations.json` | `0f1245d1…` | snapshot 绑 7dc11b8179f2715b；14/14 hard；26 站；high16/medium10/low0；maxOffset 19.28 m |
| `test-results/world-v2-validation.json` = `evidence/b4-world-validation.json` | `0988c13f…` | 0 errors / **240 warnings**（全部 explicit-null；0 legacy-steps）；3 routes / 80 cells；nav 3 routes：street 3/738、stairs 11/9801、full 66/39126 |
| `evidence/b-full-route-probe.json` | `c02019ea…` | F **266,622** / R **256,160** ticks；grounded 264,124 / 102,393；0 fall / 0 stuck / 0 errors；elapsed 26.0 s |
| `evidence/b-full-route-probe-repeat.json` | `05485548…` | 与 run1 完全一致（tick fields / groundedTicks / traceTail） |
| `evidence/b-full-route-probe-bi.json` | `7fa4ef24…` | repeatRun2IdenticalTicks=true；allEqual=true |
| `evidence/b-full-route-walk-extras.json` | `f1bd1fb1…` | 43/43 PASS；roundtrip 522,775 ticks；7/7 variants；trace 522,775 rows / 7,080,493 B / f358d20a…（同 S11） |
| visual audit / shots | `0246b4c8…` / `26a046e7…` | 10/10 PASS；20 shots；band 0 flagged；full-13-col 6 high / 1 zone（未变） |
| g2 topology / disposition | `d64705f1…` / `54c801d1…` | 10/10 PASS；19/19 closed-by-candidate-rework，0 waiver（snapshotKey S12-b4-allroutes-7dc11b8179f2715b） |
| after-bypass audit | `d562f414…` | 0 flagged / 0 zones；= 两份 evidence copy（final/arc） |
| `evidence/b4-allroutes-e2e.json` | `2d19348f…` | **30/30 PASS**；street/stairs nav gate + NavWorld + cross-route + full boot |
| `evidence/b4-cutover.json` | (S12 总账) | canonical / navigation / navWorld / tickChanges / reruns / refreeze / artifacts / notClaimed；S11 版存 `.s11-archive.json` |
| **ledger** `evidence/b1-arc-reparam.json` | `681de22f…` | S12；**27/27 assertions**（A1–A27）；18/18 hashes；S11 存档 `evidence/b1-arc-reparam.s11-archive.json`（9174e842…） |
| **gate report** | `d4adee3b…` | **29 PASS / 0 FAIL / 0 NOT_DONE**；evidence 与 test-results 同 sha；S11 存档 `evidence/b1-gate-report.s11-archive.json`（8bb0f5df…） |
| B2 QA canonical | `d783f8d4…` / `dbceead2…` | waiver-aware PASS（literalPass=false，waived=true，failures 0，warnings 5；Q05-G1a / Q09-R1）；physics worldContentHash 7dc… |
| B2 determinism | `539210ba…` / `60d3821e…` | 双 bake 80/80 docs 相等，staged == canonical；canonical 未变 |
| b3:e2e / check:e2e | `9ab53c9b…` / PASS | 26/26 PASS（worldContentHash 7dc…）；check:e2e 4/4 quadrants + probe-state |
| build / prod surface | `dist/data/world.v2.json` = canonical | `npm run build` PASS；prod probe apiPresent=false、locked='view'、HUD 1654.6→1655.6、errors [] |

## 相对 S11 的变化

- world contentHash `42aded411afd8f0d` → **7dc11b8179f2715b**；sha 97cd6970… → **ecd8561a…**；bytes 445,731 → **459,116**；generatedAt 未变。
- 变化只有：street 3 + stairs 11 cells 增加 `layers.navigation`（nav-cell-v1）、street/stairs 的 `route.navigation` manifest provenance、3 条 route 的 `streaming.requiredLayers` 全部改为 `["collision","navigation"]` 并移除 `legacyRequired`、14 个 street/stairs cell contentHash 重算；full 66 cells 的 layers.navigation 字节不变（cell contentHash 同 S11）。
- collision 文档 / full-profile / visual GLB / cell.s / guide 不变。
- warnings 256 → **240**：explicit-null 254−14=240，legacy-steps 2−2=0。
- 18 hash map 中 14 项变：worldV2Sha256、afterBypassAuditSha256、validationSha256、probeSha256、visualSourceAuditSha256、visualShotsSha256、worldV2ContentHash、probeBytes、probeGeneratedAt、probeRepeatSha256、probeBiSha256、routeStationsSha256、validateWorldSha256、appTsSha256。
- **tick 变化**（全 route nav gate；outcome 全不变）：full probe F 266,620 → **266,622**（+2）；R 256,160 不变；grounded 264,092/102,393 → **264,124/102,393**（+32/0）；ungrounded F 2,528 → 2,498；walk roundtrip 522,775 不变；7/7 variants 同 S11。run1 == run2 完全一致。
- 新增 code：`src/nav/navWorld.ts`（NavWorld + seam bridges + loadNavWorld）、`tests/unit/navWorld.test.mjs`、`tests/probe-nav-allroutes.mjs`；改：build-nav-graph / b4-nav-layer / stage-b4-nav / validate-world / stage-b3-streaming / app.ts（lazy nav debug API）/ tests / package.json。

## 重跑

build-nav-graph --check → stage-b4-nav（idempotent）→ update-route-stations → stage-b3-streaming → validate-world → after-bypass → probe ×2 → bi → walk extras → probe-full-visual → audit-visual-source → audit-g2-topology → build-disposition（S12）→ probe-nav-allroutes → B2 re-bake ×2 + B2 QA + collider validator → b3:e2e → check:e2e → b3:validate → b4:validate → S12 ledger → gate 29/29 → `npm run check` → build + prod surface。

详情见 `docs/gates/B4.md` §11 与 `evidence/b4-cutover.json`；ledger 细节在 `evidence/b1-arc-reparam.json`。
