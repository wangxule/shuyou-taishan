# B2 S4 canonical cutover — BLOCKED (contentHash mismatch)

> task-50, agent `b2-s4-cutover`, 2026-12-19 (post 22:20 +08). Machine record: `evidence/b2-s4-cutover-blocked.json`.

## Result

- Ran `B2_COLLISION_ROUTES=all node scripts/build-world.mjs` (no `B2_COLLISION_STAGE`).
- Staged QA snapshot: contentHash **9ee23d194051617a**, sha256 `0d5973f9…`, 396,418 B, generatedAt `2026-12-19T12:15:17.121Z`.
- Canonical rebuild result: contentHash **c9dd2ac580143ef5**, sha256 `9c96d59b…`, 396,418 B, generatedAt `2026-12-19T14:19:23.983Z`.
- **contentHash 不对齐 → 按 lead 指示停下，未继续 update-route-stations / probes / ledger / QA。canonical 已回滚到 S4 前状态。**

## Root cause (not a data difference)

`applyFullVisualSource()` writes `full-visual-manifest.generatedAt = worldV2.generatedAt`. The manifest sha is embedded in `world.sources` and `routes[full].visualSource.manifest.sha256`, which is part of `contentHash = sha(JSON.stringify(routes))`.

- Non-stage canonical build uses `new Date()` for `worldV2.generatedAt` (adoption-status §5.4 says so).
- `B2_COLLISION_STAGE=1` pins generatedAt to canonical's old value — that is why the staged snapshot has contentHash 9ee23.
- Diff of rebuilt canonical routes vs staged world: only manifest-sha leaves (`routes[2].visualSource.manifest.sha256`, `visualSource.manifest.sha256`, `sources[15].sha256`) + generatedAt/contentHash. Collision bytes (street 213779 / stairs 333581 / full 993268), decisions, v4, full-profile (`f3e1fc83…`) are identical.
- Proof: setting `full-visual-manifest.generatedAt` back to `2026-12-19T12:15:17.121Z` reproduces manifest sha `03babb16…` exactly.

## Rollback (verified)

- `public/data/world.v2.json` → `4a950e86…` / contentHash `bc7b79a810fce2b7`.
- `public/data/generated/full-visual-manifest.json` → `03babb16…` (generatedAt 12:15:17.121Z).
- `cells.manifest.json`, `evidence/b2-adoption-build.json`, `world-src/route-audit/after-bypass-audit.json` (87f1bfc5…), `world-src/route-stations.json` (9f73a3e4…) restored to pre-S4.
- `validate-b1-gate` after rollback: **26 PASS / 3 FAIL / 0 NOT_DONE** — same 3 blockers as pre-S4 (world.validation, evidence.snapshotChain, stations.mapping). Report: `.tmp/b2-s4-cutover/gate-after-full-rollback.json`.

## Options for lead

1. **Adopt staged QA artifact as canonical** (`cp world.v2.b2.json world.v2.json`; manifest already 03babb16): contentHash 9ee23 preserved; then run the planned S4 refreeze.
2. **Accept c9dd2ac580143ef5** and re-run `b2:qa:physics` on the canonical world; re-freeze B1 evidence + ledger; gate → 29/29.
3. Add a generatedAt pin to `build-world.mjs` (e.g. `B2_GENERATED_AT=…`) so the canonical rebuild reproduces 9ee23 / `0d5973f9…` byte-identically.

Note: a `--help` invocation moment earlier accidentally ran `update-route-stations` and `audit-after-bypass` once (they do not implement --help). Both outputs were restored exactly (gate back to 26/29); no evidence left changed.
