# B1 S14 快照 — M22 楼梯 visual 升级 + 全景 P0 合同后 B1 全链重冻（task-92 · pano-b1-refreeze · 2026-12-20）

**结论：B1 gate 29/29 PASS，0 FAIL，0 NOT_DONE，0 ADVISORY，exit 0；`npm run check` exit 0（typecheck + world:validate + 813/813 unit + check:b1 + b6:camera）。**

本轮是 M22 stairs visual 升级（world contentHash `7dc11b8179f2715b` → **`deb17775e7544583`**，sha `ecd8561a…` → **`fc28790c…`**，459,116 → **459,131 B**）与 panorama P0 合同对 `build-world.mjs` / `validate-world.mjs` 的修改之后的**全链 B1 证据重冻**。
geometry / collision / nav / full-profile 逐字节未变（`f3e1fc83…`，13,042 行，sMax 9869.632718558894）；M22 只改 stairs 走廊 visual；`world.v3` 仍为 staged。

## 快照

| 对象 | sha256 | 备注 |
|---|---|---|
| `public/data/world.v2.json` | `fc28790c7c7573de…8fff376a` | contentHash **deb17775e7544583**；459,131 B；generatedAt 2026-12-20T03:45:30.689Z；= `world.v2.b2/b3/b4.json` 逐字节 |
| `public/data/generated/full-profile.json` | `f3e1fc83b92845da…e58f197349ee` | 未变；1,921,500 B；13,042 行；sMax 9869.632718558894 |
| `test-results/world-v2-validation.json` | `d625ecdd96365786…f86d5782535828bc` | 0 errors / 240 warnings；3 routes / 80 cells |
| `world-src/route-audit/after-bypass-audit.json` | `b07aeeb1c2623678…3dd5508025b36b` | 0 flagged / 0 zones；generatedAt 2026-12-20T04:02:01.789Z；两份 evidence 副本逐字节相同 |
| `evidence/b-full-route-probe.json` | `0893c2c664921b06…` | F 278753 / R 267794 ticks；grounded 275358 / 100931；0 fall / 0 stuck / 0 errors；42,115 B |
| `evidence/b-full-route-probe-repeat.json` | `8d325e3e07a6600c…` | 与 run1 严格一致（tick fields / groundedTicks / traceTail） |
| `evidence/b-full-route-probe-bi.json` | `a449271ad739061b…` | repeatRun2IdenticalTicks=true；allEqual=true；bound 当前 world/probe |
| `evidence/b-full-route-walk-extras.json` | `5c6f19f40b2b4382…` | 43/43 PASS；roundtrip **546539** ticks；7/7 robustness variants |
| `evidence/b-full-route-walk-trace.json.gz` | `eb50185a26c1b67b…` | 546,539 rows；7,326,609 B |
| `public/data/generated/full-visual-manifest.json` | `1525c6b9bdb0fe40…` | 仅 generatedAt 变（03:45:30.689Z）；counts 66 / 170391 / 312984 / 11373392 未变 |
| `world-src/route-audit/visual-source-audit.json` = `evidence/b1-visual-source-audit.json` | `7795c29a684e84ff…` | V1–V10 PASS 10/10；band topmost 0 flagged / 0 noSurface；full-13-col disclosure 6 high / 1 zone |
| `evidence/b1-visual-source-shots.json` | `fe372ccee74ac361…` | 20 shots；0 console/page/request errors；bound 当前 world/profile/manifest |
| `world-src/route-audit/g2-topology-audit.json` | `069f11203787db38…` | 10/10 PASS；golden 20/20；selftest 7/7（S5-post-station-reroute-f3e1fc83） |
| `world-src/route-audit/overpass-disposition.json` | `f70a73d797698906…` | 19/19 closed-by-candidate-rework；0 owner waiver；snapshotKey `S14-pano-m22-deb17775e7544583` |
| `world-src/route-stations.json` | `b50c52646cfd68c6…` | 26 stations；bound `deb17775e7544583`（M22 rebuild 时 regen；ledger 同步） |
| **ledger** `evidence/b1-arc-reparam.json` | `400367f7583715ed…` | S14；**28/28 assertions**（A1–A28）；18/18 hashes；110,573 B |
| **gate report** `evidence/b1-gate-report.json` | `ecc310849383d953…` | **29 PASS / 0 FAIL / 0 NOT_DONE**；generatedAt 2026-12-20T04:10:14.221Z（npm run check 的 check:b1 写入） |
| S13 旧 ledger 存档 `evidence/b1-arc-reparam.s13-final-archive.json` | `25462553892e41d4…` | 重冻前 S13 f-saveui 状态 |
| S13 最后一次 PASS gate 存档 `evidence/b1-gate-report.s13-final-archive.json` | `55968a680c985769…` | = `b1-gate-report.s13-fsaveui-archive.json`；post-M22 预重冻的 FAIL 19/29 report sha `921eebb1…` 记入 `reFreeze.postM22PreRefreezeGate` |

## 相对 S13 的变化

- world contentHash `7dc11b8179f2715b` → **`deb17775e7544583`**；sha `ecd8561a…` → `fc28790c…`；bytes 459,116 → 459,131；generatedAt 2026-12-20T03:45:30.689Z。
- M22：stairs corridor man18_000..010 → M22（1,050,376 v / 525,188 t / 52,591,792 B；同 s 8251.5–8890.1，1633 步）；stairs 11 cells 531,526 t / 52,743,060 B；full 66 cells 312,984 t 不变。**只改 visual**。
- panorama P0：`scripts/build-world.mjs`（`WORLD_V3_STAGE=1` branch）与 `scripts/validate-world.mjs`（接受 world.v3）修改 → `buildWorldSha256` / `validateWorldSha256` 变；`world.v3.json` staged only（585,711 B）。canonical v2 校验输出 sha 仍是 `d625ecdd…`。
- `full-visual-manifest` 仅 generatedAt 变 → sha 变；`route-stations` 在 M22 rebuild 已重绑 `b50c5264…`。
- 18 个 snapshotChain hash 里 **9 项变**：worldV2Sha256、afterBypassAuditSha256、validationSha256、probeSha256、buildWorldSha256、validateWorldSha256、fullVisualManifestSha256、visualSourceAuditSha256、visualShotsSha256；元数据 7 项变：worldV2ContentHash、worldV2GeneratedAt、probeBytes、probeGeneratedAt、probeRepeatSha256、probeBiSha256、routeStationsSha256。其余 9 个 hash 未变（fullProfile、boundary、v4Overlay、stairsWorld、appTs、probeScript、fullVisualSource、auditVisualSource、probeFullVisual）。
- walk 数字与 S13 相同：F 278753 / R 267794；grounded 275358 / 100931；run1 == run2 严格一致（groundedTicks、traceTail）。walk-extras roundtrip 546,544 → **546,539**（43/43）；7 个 robustness 变体全 PASS。
- after-bypass 重新扫描：0 flagged / 0 zones（新 generatedAt 04:02:01.789Z）。
- 未重跑、只沿用既有快照证据：B2 QA / B2 determinism（S12 evidence）、B4 all-routes e2e（S12）、C/D/E/F gates。它们不在 S14 B1 gate 的 29 项里；本快照不宣称它们已重新绑定。

## 重跑

```bash
node scripts/validate-world.mjs --report test-results/world-v2-validation.json
node scripts/audit-after-bypass.mjs           # + 逐字节复制到 evidence/b1-after-bypass-audit-{final,arc}.json
node tests/probe-full-route.mjs                # run1 → evidence/b-full-route-probe.json
$env:B1_PROBE_OUT='.tmp/pano-b1-refreeze/probe-repeat.json'; node tests/probe-full-route.mjs   # run2
node .tmp/pano-b1-refreeze/write-bi.mjs        # → evidence/b-full-route-probe-bi.json + repeat copy
node tests/probe-full-route-walk.mjs           # → evidence/b-full-route-walk-extras.json + trace.gz
node scripts/validate-walk-extras.mjs --json
node tests/probe-full-visual.mjs               # → evidence/b1-visual-source-shots.json（20 shots）
node scripts/audit-visual-source.mjs           # → world-src/route-audit/visual-source-audit.json + evidence 副本
node scripts/audit-g2-topology.mjs --json --check --out world-src/route-audit/g2-topology-audit.json
node scripts/audit-g2-corners.mjs --check      # golden 21/21 PASS
node .tmp/pano-b1-refreeze/build-disposition.mjs   # → overpass-disposition.json (19/19)
node .tmp/pano-b1-refreeze/refreeze-s14.mjs    # → evidence/b1-arc-reparam.json (S14, 28/28 assertions)
node scripts/validate-b1-gate.mjs --report evidence/b1-gate-report.json   # 29/29 PASS
npm run check                                  # exit 0
```

脚本、日志、备份在 `.tmp/pano-b1-refreeze/`（backup/、gate-preliminary.json、gate-final.log、npm-check.log、walk.log、visual-probe.log、visual-audit.log、topology-audit.log、corners-audit.log）。

## 说明

- ledger `reFreeze` 记录 previous ledger sha `25462553892e41d4…`、previous gate report sha `55968a68…`、16 项 mismatchesBefore、完整 reruns；`m22P0Refreeze` 记录 M22 / P0 / reRunEvidence / unchanged / notClaimed。
- S13 的 amendment 块（b5Wire、b4NpcRuntime、cSliceIntegration、cAppExtend、cPhotoSettings、cWeatherVisual、cNpcSchedule、cMapKeybinds、dMainlineIntegration、eNpcRuntime、fSaveUi）作为历史保留；它们的 world-bound 输入由本次重冻覆盖。
- `npm run check` 的 `b6:camera` 也重写了 `evidence/b6-camera-collision.json`（PASS，contentHash deb17775e7544583，trace 546539 rows）；B6 gate 自身未在本 task 重跑。
- 观测：`npm run check` 里 `check:b1` 的 `evidence/b1-gate-report.json` 与直接 `--report` 调用的 generatedAt 不同（重跑时间），但 verdict 均为 29/29 PASS。
