# B1 S11 快照 — B4 导航层 canonical cutover（task-54 · b4-cutover · 2026-12-19）

**结论：B1 gate 29/29 PASS，0 FAIL，0 NOT_DONE，0 ADVISORY，exit 0。** 本快照把 B4 nav v1 从 staged 提升为 canonical：`public/data/world.v2.json` 与 staged `world.v2.b4.json` 逐字节相同，full 66/66 cells 挂 `layers.navigation`，full `streaming.requiredLayers` = `["collision","navigation"]`、`legacyRequired` 移除。**未改任何 B1 几何 / collision / visual 数据**（full-profile / collision docs / visual GLB 字节未变）。

B4 整体**不宣称通过**：nav v1 只覆盖 full 66 cells（street 3 + stairs 11 无 navigation 层），无 NavWorld/NPC 寻路，无动态障碍过滤，不是 Recast NavMesh。

## 快照

| 对象 | sha256 / 值 | 其它 |
|---|---|---|
| `public/data/world.v2.json` | `97cd6970…342fd4` | contentHash **42aded411afd8f0d**；445,731 B；generatedAt 2026-12-19T12:15:17.121Z（未变）；= staged `world.v2.b4.json` 逐字节 |
| `public/data/world.v2.b4.json` | `97cd6970…342fd4` | 提升后被 canonical 覆盖（现为 canonical mirror） |
| `public/data/world.v2.b3.json` | `97cd6970…342fd4` | S10 alias 重新同步为 canonical mirror；`route-stations.b3.json` 同步 |
| `public/data/world.v2.b2.json` | `97cd6970…342fd4` | 两次 `B4_NAV=1` stage bake 产物，与 canonical 逐字节相同 |
| `public/data/generated/full-profile.json` | `f3e1fc83…` | 未变；1,921,500 B；13,042 行；sMax 9869.632718558894 |
| `world-src/route-stations.json` | `9d614be8…` | snapshot 绑 42ade…；14/14 hard；26 站；high16/medium10/low0；maxOffset 19.28 m |
| `test-results/world-v2-validation.json` | `b2473bc5…` | 0 errors / 256 warnings（254 explicit-null + 2 legacy-steps street/stairs）；3 routes / 80 cells；navigation 66 blocks / 39,126 nodes / 116,916 intra edges / 65 portals / 455 portal edges |
| `evidence/b4-world-validation.json` | `b2473bc5…` | 同 sha（b4 alias 与 canonical 同字节） |
| `evidence/b-full-route-probe.json` | `e5bb3fac…` | F 266,620 / R **256,160** ticks；grounded 264,092 / 102,393；0 fall / 0 stuck / 0 errors；elapsed 25.6 s |
| `evidence/b-full-route-probe-repeat.json` | `61805e64…` | 与 run1 完全一致（tick fields / groundedTicks / traceTail）；elapsed 24.9 s |
| `evidence/b-full-route-probe-bi.json` | `8ce50341…` | repeatRun2IdenticalTicks=true；allEqual=true |
| `evidence/b-full-route-walk-extras.json` | `3b3f9ffb…` | 43/43 PASS；roundtrip 522,775 ticks；7/7 variants |
| `evidence/b-full-route-walk-trace.json.gz` | `f358d20a…` | 522,775 rows；7,080,493 B gz |
| visual audit / shots | `492447c1…` / `3f81dd0d…` | 10/10 PASS；20 shots；band 0 flagged；full-13-col 6 high / 1 zone |
| g2 topology / disposition | `14480de3…` / `df29d4c7…` | 10/10 PASS；19/19 closed-by-candidate-rework，0 waiver |
| after-bypass audit | `ad7b30ff…` | 0 flagged / 0 zones；= 两份 evidence copy（final/arc） |
| nav canonical browser probe | `27a8e30f…` | `evidence/b4-cutover-e2e.json` 9/9；wallReady 944 ms；simulate(120) endS 210.63 / 5,351 ticks |
| **ledger** `evidence/b1-arc-reparam.json` | `9174e842…c10d796` | S11；22/22 assertions；18/18 hashes；S10 存档 `evidence/b1-arc-reparam.s10-b4nav-archive.json` |
| **gate report** | `8bb0f5df…` | 29 PASS / 0 FAIL / 0 NOT_DONE；generatedAt 2026-12-19T16:07:35.458Z；evidence 与 test-results 同 sha；S10 存档 `evidence/b1-gate-report.s10-b4nav-archive.json` |
| B2 QA canonical | `bfd9ea72…` | waiver-aware PASS（literalPass=false，waived=true，Q05-G1a / Q09-R1，failures 0，warnings 5）；determinism 双 bake 42ade… 80/80 docs 等 |
| b3:e2e / check:e2e | `b009624d…` / `f18224d1…` | 26/26 PASS；check:e2e PASS（4/4 quadrants，probe-state） |
| build / prod surface | `dist/data/world.v2.json` = canonical | `npm run build` PASS；4181 apiPresent=false、errors []、HUD 1654.6→1655.6、locked view |

## 相对 S10 的变化

- world contentHash `14fc8245e0574982` → **`42aded411afd8f0d`**；sha `9be89483…` → `97cd6970…`；bytes 398,474 → 445,731；generatedAt 未变。
- 变化只有：full 66 cells 增加 `layers.navigation`（nav-cell-v1）、route 级 `navigation` manifest provenance、full `streaming.requiredLayers` 改为 `["collision","navigation"]` 并移除 `legacyRequired`；66 个 full cell contentHash 重算。collision 文档 / full-profile / visual GLB / cell.s / guide 不变。street/stairs 无变化。
- warnings 323 → **256**：explicit-null 320−66=254，legacy-steps-missing 3−1=2。
- 18 hash map 中 12 项变：worldV2Sha256、afterBypassAuditSha256、validationSha256、probeSha256、visualSourceAuditSha256、visualShotsSha256、worldV2ContentHash、probeBytes、probeGeneratedAt、probeRepeatSha256、probeBiSha256、routeStationsSha256。
- `scripts/build-world.mjs` 在 cutover 中再改一次（B4_NAV stage bake 保留 canonical b3Streaming 以复现 nav-source projection；B2 bake evidence 写 final post-B4 contentHash）→ `buildWorldSha256` `d0eee575…` → **`278e2757…`**（并入 S11 ledger）。
- `scripts/stage-b3-streaming.mjs` 支持 B4 canonical 的 full navigation gate（b3 mirror 同步）；`tests/unit/worldDatabase.test.mjs` / `b4Navigation.test.mjs` / `navGraph.test.mjs` 改为 B4 canonical 断言。
- **tick 变化**（navigation gate；outcome 全不变）：见下表。

| 项 | S10 | S11 | Δ |
|---|---:|---:|---:|
| probe forward ticks | 266,620 | 266,620 | 0 |
| probe reverse ticks | 256,159 | 256,160 | +1 |
| probe grounded (F/R) | 264,140 / 102,404 | 264,092 / 102,393 | −48 / −11 |
| probe ungrounded (F/R) | 2,480 / 153,755 | 2,528 / 153,767 | +48 / +12 |
| walk roundtrip ticks | 522,774 | 522,775 | +1 |
| walk return ticks | 256,154 | 256,155 | +1 |
| walk grounded / ungrounded | 366,461 / 156,313 | 366,398 / 156,377 | −63 / +64 |
| trace rows / bytes | 522,774 / 7,080,097 | 522,775 / 7,080,493 | +1 / +396 |
| variants | baseline 266,621；la1.0 266,764；la1.8 266,520；la2.0 266,441；lat+ 266,626；lat− 266,625；fps33 266,622 | 266,622；266,764；266,520；266,440；266,626；266,628；266,622 | +1;0;0;−1;0;+3;0 |

原因：navigation gate 让每个 cell 多等一个 nav-cell-v1 block，physics 步时点略变；**outcome 不变**：双向到达、0 stuck、0 fallRespawns、0 errors；probe run1 == run2 完全一致。

## 重跑

validate-world → update-route-stations → after-bypass → probe ×2 → bi → walk extras（含 trace）→ probe-full-visual → audit-visual-source → audit-g2-topology → disposition → nav canonical browser probe → S11 ledger → gate 29/29 → B2 re-bake + QA + validator → b3:validate → b3:e2e → check:e2e → `npm run check` → build + prod surface。

详情见 `docs/gates/B4.md` §9 与 `evidence/b4-cutover.json`；ledger 细节在 `evidence/b1-arc-reparam.json`。
