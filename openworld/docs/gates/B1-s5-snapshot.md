# B1 S5 snapshot — 站重新布线后 gate 状态（task-27 b1-station-reroute，2026-12-19）

**结论：B1 gate 仍未通过（verdict FAIL，exit 1）：20 PASS / 0 FAIL / 9 NOT_DONE / 0 ADVISORY（29 checks；blocking 28，blockers 9）。** 与 S4 相比：0 FAIL（原 2 FAIL：`g2.minTurnRadius`、`stations.reachability` 均转 PASS）；NOT_DONE 13→9（`g2.thresholdsSigned` PASS，`stations.sNearestCurrentMonotonic` 转 PASS）；ADVISORY 1→0（sNearestCurrent 已单调）。

## 快照

| 对象 | sha256 (16) | 其它 |
|---|---|---|
| `public/data/generated/full-profile.json` | f3e1fc83b92845da | 1,921,500 B；13,042 行；sMax 9869.632718558894 |
| `public/data/world.v2.json` | 2393c8ce16f9b25a | contentHash 17314c5a85530fc0；generatedAt 2026-12-19T11:37:08.438Z |
| `world-src/decisions/data-repairs.json` | 662c874a7d84a8ba | +5 fullDetours；旧 8 条被 superseded（clear02 chord / 7571 hermite / F05+F06 / 9211 bypass / 9638 zone15 / z18 bezier） |
| `world-src/route-stations.json` | 9d18bff9df6dc5c6 | high 16 / medium 10 / low 0；mean offset 2.58；union 41 段 / 2905.05 m |
| after-bypass audit | cfe671ed4396a63c | 0 flagged / 0 zones；evidence 两份副本同 sha |
| probe run1 | fcbd2728a37e9bb4 | F 266618 / R 256160 ticks |
| probe repeat | aa915cd16c3a3711 | run1==run2（ticks/traceTail/errors） |
| probe bi | da00b0ee275ff2dc | repeatRun2IdenticalTicks=true |
| boundaries | 9f1b05622c71b223 | 66 mappings，11663 collision rows |
| ledger | 0198138ce401b78d | S5；15 assertions all true；12/12 inputs.final |
| validation | 16c4513f1059f82f | 0 errors / 320 warnings / 3 routes / 80 cells |
| gate report | 10a692e054b11588 | evidence/b1-station-reroute-gate-report.json = test-results/b1-gate-report.json |
| stairs QA | b8645b29f8a73bb6 | PASS 1633/1633，lost 0 / partial 0 / contaminated 0 |
| g2 corners (S5 golden) | 827969fa4c81970e | 21/21 PASS（`S5-post-station-reroute-f3e1fc83`） |

## gate PASS（20）

- world.validation
- evidence.snapshotChain
- afterbypass.zero
- afterbypass.binding
- evidence.probeBinding
- walk.bidirectional
- walk.repeatability
- g2.arcLength
- g2.maxSlope
- g2.stepAngle
- g2.minTurnRadius
- stairs.qa
- stations.mapping
- g2.thresholdsSigned
- walk.ciWired
- stations.reachability
- stations.wired
- stations.sNearestCurrentMonotonic
- g1.decisionsInManifest
- g7.gateWired

## gate NOT_DONE（9，未由 task-27 处理）

- g2.selfIntersectionEndpoints
- afterbypass.visualTopmost
- afterbypass.dispositionRegister
- walk.perTickTrace
- walk.continuousRoundTrip
- walk.robustness
- portals.coverage
- g1.fullRouteProvenance
- g4.visualSource

## 7 站 offsetCurrentM（before → after）

| 站 | before | after | confidence |
|---|---:|---:|---|
| jingshiyu | 200.26 | 0.01 | high |
| yuhuangding | 82.14 | 0.02 | high |
| bixiaci | 25.09 | 0.36 | high |
| tianjie | 58.91 | 1.26 | medium |
| wuyueduzun | 39.23 | 2.04 | medium |
| wangrensong | 41.70 | 3.80 | medium |
| chaoyangdong | 61.46 | 7.78 | medium |

## 复算

```
node scripts/build-world.mjs                        # fullDetours -> full-profile/world
node scripts/audit-after-bypass.mjs                 # 0 flagged / 0 zones
node scripts/validate-world.mjs --report test-results/world-v2-validation.json
node scripts/audit-stairs-qa.mjs --json .tmp/stairs-qa/stairs-qa-audit.json --quiet
node tests/probe-full-route.mjs                     # F 266618 / R 256160, reached, stuck=false, 0 fall
node scripts/audit-g2-corners.mjs --check           # S5 golden 21/21 PASS
node scripts/update-route-stations.mjs --check      # 14/14 hard PASS
node scripts/validate-b1-gate.mjs --report evidence/b1-station-reroute-gate-report.json
```

详见 `docs/plans/B1-route-cleanup.md` 末节（task-27）与 `evidence/b1-station-reroute.json`。
