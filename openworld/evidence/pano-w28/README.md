# W28 evidence — 25-site ground/shell rebake + model y shift + jingshiyu arrival view (task-145)

Final hashes: full-profile e73bd7d488dae4cc (unchanged) · contentHash ce981b251e6ba171 (unchanged by W28) · attractionsHash 33740da972f85b4d · world.v3 sha16 cab85948f85003e2 · world.v2 sha16 6139c33577c0fdd8

| file | bytes | sha16 |
|---|---|---|
| ground-rebake.log | 3426 | dee6c004a1899c00 |
| ground-report-w28.json | 46705 | 27bdf28a053739be |
| ground-staleness-after-ground.json | 3556 | bc811dae770a41dd |
| ground-staleness-before.json | 3578 | 4a1b1bccc4f96d6c |
| pano-w28-ground-align-e2e.json | 24612 | 99894793833985d8 |
| shell-rebake-final.log | 2721 | 3e9f450be1bb7d0d |
| shell-rebake.log | 2721 | de2aa96da677e024 |
| shell-report-w28-final.json | 15989 | 2a790db703c2a561 |
| shell-report-w28.json | 15972 | b342f3dbee64e6c9 |
| w28-26-align-audit.json | 8541 | 6a1f7133ff23970e |
| w28-ground-align-audit.json | 5471 | abf8cd8d068b3c47 |
| w28-jingshiyu-view-fix.json | 541 | 839e3d1fcc7b0a6f |
| w28-model-y-shift.json | 1828 | 5c266609ea54b86e |
| w28-views-terrain-audit.json | 44885 | 912603bd183b6e88 |

Summary:
- ground-staleness-before.json: BEFORE rebake — 9,655 rows |ground−route|>1 m, worst −47.07 m @wangrensong s7196.7.
- ground-staleness-after-ground.json: AFTER ground rebake — worst −2.90 m, max 0.00 m.
- w28-ground-align-audit.json: PASS (groundAboveRoute=false, belowClampBound=false, emptyGround=[]).
- w28-26-align-audit.json: PASS — 26/26 stationAnchor inside model bounds; zeroShell 0; zeroGround 0 (shell 136,510 tris 25 sites after shift + daimiao 131,916).
- w28-model-y-shift.json: wangrensong Δ+48.20281 (anchor 920→968.20, bounds 957.36–987.47), wuyueduzun Δ+21.6954 (1511→1532.70, bounds 1501.34–1540.72), lod0/1/hlod new sha.
- w28-jingshiyu-view-fix.json: arrival y 466→484 (+18); terrain 478.3 → clearance 5.7 m; sightline worst −7.8 m.
- w28-views-terrain-audit.json: PASS — 50 primary views occluded 0; legacyViews occluded 5 (warning, pre-existing), 4 primary lookAt points below terrain (warning).
- pano-w28-ground-align-e2e.json: 108/108 PASS — 26 stations teleportAtS→ensureCoverage→grounded→30 tick forward (moved ~0.97 m, fall 0), collision loaded per W24 lazy streaming.
- shell-report-w28-final.json: full 25-site shell report (136,510 tris / 516 trees / 33.2 MB).
- ground-report-w28.json: 20 clusters / 25 stations ground report.
- ground-rebake.log / shell-rebake.log / shell-rebake-final.log: generator output.

See docs/plans/PANORAMA-W28-REBASE-GROUND.md for the full write-up.

## Post-W28 hash update (W23 courtyard-cut follow-up)
World contentHash ce981b25 -> 2012082d530306d1; world.v2 sha16 d87b73c182da996c; world.v3 sha16 544f88cb75d8efe6; nav 2a2dd164ab0c0dc1; route-stations dffa7be938b97f7b; pwa f58fad92c1a9086a; attractionsHash unchanged 33740da972f85b4d. Re-validated 09:13Z: validate-world v2/v3 PASS, gate 33/33 PASS, pwa OK, 26-align PASS.
