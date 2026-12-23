# evidence/pano-w23 — W23 山路全线阶梯化 (task-141)

WORLD FROZEN · contentHash 2012082d530306d1 · world.v2 d87b73c182da996c · world.v3 544f88cb75d8efe6 · full-profile e73bd7d488dae4cc · route-stations dffa7be938b97f7b

- `w23-stair-profile.json` — 12 新窗设计参数 (windowS / steps / meanRise / run / rest%) + anchorYDiffs
- `w23-stairs-audit.json` — 静态审计 13/13 PASS
- `w23-stairs-route-e2e.json` — runtime visual e2e 57/57 PASS + 12 samples
- `w23-full-route-probe.json` — full route forward+reverse walk probe (0 stuck/fall)
- `w23-final-hashes.json` — final file hashes
- `screens/w23-s{1920,2360,4000,5800,6600,7100,7400,7800,8140,8550,9200,9400}.png` · `w23-stairs-montage.png`
- `docs/plans/PANORAMA-W23-STAIR-ROUTE.md` — main doc
- scripts: build-w23-stair-profile / build-w23-man18-arc / w23-stairs-visual / w23-rebake-world / w23-sync-anchors / w23-sync-panorama / w23-raise-budgets / audit-w23-stairs; test: tests/pano-w23-stairs-route-e2e.mjs

Known follow-ups: W22 zhongtianmen wp12 waypoint rebase (terrace 837.60→836.51 vs route 838.4); W9 terrain/W11 pines/W18 roadside not re-baked; gates not rebound; route-stations snapshot patched manually.

## Single-model follow-up (2026-12-21)
- `w23-single-model-audit.json` — 11/11 PASS (no old W16/man18arc/paving refs; terrain aligned; coplanar)
- `w23-single-model-runtime.json` — 15/15 PASS (6 scene samples: oldNamedMeshes=0; no old requests)
- `single-model/single-model-s*.png` — 6 seam samples; `w23-stairs-montage.png` refreshed after riser fix
- `docs/plans/PANORAMA-W23-SINGLE-MODEL-AUDIT.md`; full-profile unchanged e73bd7d4; contentHash 2012082d530306d1; attractionsHash 33740da972f85b4d (included site25 anchor fix)

**Courtyard-cut fix (final)**: w23-paving-full-001 starts s=284.302 (row 258; old W16 284.302); contentHash 2012082d530306d1; world.v2 d87b73c182da996c; world.v3 544f88cb75d8efe6; attractionsHash 33740da972f85b4d; nav full 2a2dd164ab0c0dc1; w23 visual manifest d8c2c367ab5053c1; pwa f58fad92c1a9086a; audits 13/13 + 11/11 + runtime 15/15 + e2e 57/57 + probe PASS.
