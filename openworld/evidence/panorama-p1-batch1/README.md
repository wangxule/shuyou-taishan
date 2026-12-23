# panorama P1 batch1 evidence (task-100)

- `panorama-e2e.json` — 144/144 PASS (0 console/page errors), static preview 4195, dist built with src/game/app.ts `ce30fc44…`, world.v3 sha256 `35eac4ce…`（pano-lod-hlod final 后）, attractionsHash `0e4800ec9524829f`, contentHash `a4d255d335514a7f`。
- `shots/` — 22 PNG: 01–09 (既有 daimiao 流程 10 张) + `b1-<id>-arrival|hero|extra.png` 12 张（4 站）。
- `collision-report.json` — 4 站障碍栅格统计（7 / 23 / 3 / 49 boxes; 380 proxies total with daimiao 298）。
- `regression-d-mainline-e2e.json` — d-mainline e2e 450/450 PASS。
- `regression-pano-config-ui-e2e.json` — pano-config-ui 53/53 PASS（+ `shots-config/`）。
- `regression-avatar-app-e2e.json` — avatar-app 52/52 PASS（+ `shots-avatar/`）。
- `regression-c-slice-e2e.json` — c-slice 308/308 PASS（c-*.png 写回 evidence/ 根）。
- `../panorama-p1-batch1-audit.json` — 4 站 import audit（源审计、bbox、LOD 计数、views、14 checks each）。
- `../panorama-p1-batch1-check.json` — `landmark-import-batch1.mjs --check` 47/47 PASS。

说明见 `docs/plans/PANORAMA-P1-BATCH1.md`。
