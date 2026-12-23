# B1 S10 快照 — B3 M4 canonical streaming cutover（task-52 · b3-m4-cutover · 2026-12-19）

**结论：B1 gate 29/29 PASS，0 FAIL，0 NOT_DONE，0 ADVISORY，exit 0。** 本快照只把 B3 的 additive `route.streaming` 字段并入 canonical，未改任何 B1 几何 / collision / visual 数据。

## 快照

| 对象 | sha256 / 值 | 其它 |
|---|---|---|
| `public/data/world.v2.json` | `9be89483…7aea9` | contentHash **14fc8245e0574982**；398,474 B；generatedAt 2026-12-19T12:15:17.121Z；= 原 staged `world.v2.b3.json` 逐字节相同 |
| `public/data/generated/full-profile.json` | `f3e1fc83…` | 未变；1,921,500 B；13,042 行；sMax 9869.632718558894 |
| `world-src/route-stations.json` | `470efe4a…` | snapshot 绑 14fc…；14/14 hard；26 站；high16/medium10/low0 |
| `test-results/world-v2-validation.json` | `b90cf1ee…` | 0 errors / 323 warnings（320 null-layer + 3 legacy-steps-missing）；3 routes / 80 cells |
| `evidence/b-full-route-probe.json` | `a615214c…` | F 266,620 / R 256,159 ticks；0 fall / 0 stuck / 0 errors；elapsed 24.1 s |
| `evidence/b-full-route-probe-repeat.json` | `17e0e418…` | 与 run1 完全一致（tick fields / grounded / traceTail） |
| `evidence/b-full-route-probe-bi.json` | `26882e18…` | repeatRun2IdenticalTicks=true；allEqual=true |
| `evidence/b-full-route-walk-extras.json` | `cbc12433…` | 43/43 PASS；roundtrip 522,774 ticks；7/7 variants |
| `evidence/b-full-route-walk-trace.json.gz` | `8b10c03e…` | 522,774 rows；7,080,097 B gz |
| visual audit / shots | `169c05d6…` / `16b09847…` | 10/10 PASS；20 shots；band 0 flagged；full-13-col 6 high / 1 zone |
| g2 topology / disposition | `e6d2b4e9…` / `3e60a60f…` | 10/10 PASS；19/19 closed-by-candidate-rework，0 waiver |
| after-bypass audit | `156bf69c…` | 未变（0 flagged / 0 zones） |
| **ledger** `evidence/b1-arc-reparam.json` | `96bead2c…349b41` | S10；21/21 assertions；18/18 hashes；S9 存档 `evidence/b1-arc-reparam.s9-archive.json` |
| **gate report** | `9756cdf8…fd9fe` | 29 PASS / 0 FAIL / 0 NOT_DONE；generatedAt 2026-12-19T15:37:17.451Z；S9 存档 `evidence/b1-gate-report.s9-archive.json` |

## 相对 S9 的变化

- world contentHash `9ee23d194051617a` → `14fc8245e0574982`；sha `0d5973f9…` → `9be89483…`；bytes 396,418 → 398,474；generatedAt 未变。
- 变化只有 route 级 additive `route.streaming`（B3 字段）；cell contentHash / collision 文档 / full-profile / visual GLB 未变。
- 代码：`src/game/app.ts` 默认所有 route 走 WorldStreamer（`appTsSha256` 更新）；`scripts/build-world.mjs` 把 B2 bake evidence 的 worldContentHash 写成最终 post-B3 hash（`buildWorldSha256` 更新，ledger amendment）。
- 18 hash map 中 6 项变（world / validation / probe / app / visual audit / shots），meta 6 项变（contentHash/probeBytes/probeGeneratedAt/repeat/bi/routeStations）→ ledger mismatchesBefore 12 + amendment 1。
- 数值：probe ticks 266,620 / 256,159（原 266,623 / 256,158）；grounded 264,140 / 102,404（原 264,118 / 102,375）；walk extras roundtrip 522,774（原 522,779）；warnings 320 → 323。原因：v2 gate 只等 collision + simulate 更快。outcome 不变（reached / 0 stuck / 0 fall / 0 errors）。

## 重跑

validate-world → update-route-stations → probe ×2 → bi → walk extras → probe-full-visual → audit-visual-source → audit-g2-topology → disposition → ledger S10 → gate 29/29 → B2 QA canonical（re-bake determinism + validator + QA）→ nav graph rebuild → unit/typecheck/check:e2e/build。

详情见 `docs/gates/B3.md` 与 `evidence/b3-m4-cutover.json`；ledger 细节在 `evidence/b1-arc-reparam.json`。
