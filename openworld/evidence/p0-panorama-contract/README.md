# P0 panorama contract evidence — task-90

world.v3 attraction contract (PANORAMA-MASTERPLAN §2.2). Canonical world.v2 untouched; runtime cutover not done.
Contract doc: [docs/plans/PANORAMA-P0-CONTRACT.md](../../docs/plans/PANORAMA-P0-CONTRACT.md)

## Final state (2026-12-20)

| artifact | bytes | sha256 |
|---|---|---|
| public/data/world.v2.json (canonical, untouched) | 459131 | fc28790c7c7573de90b5b729831849bebe4f266263a181c0d785154e8fff376a |
| public/data/world.v3.json (staged) | 585711 | 487cd430b69b2cc0a07dce8c76c04afca26027fb1ec08187e35f56a9b9ec71c1 |
| world-src/panorama/attractions.json | 129171 | 73896ad3471f1bc6b8d334d99da39ba6c08e5930a534b10c405913210eadae6d |
| world-src/panorama/landmark-inventory.json (task-89) | 213799 | 887032dc1622b34cc88516a476ec23e5c82de77de00b7809cb8d2c39f031c997 |
| world-src/panorama/attraction-anchor-prior.json | 38869 | adb8df5bc70522fc14faabdd3595f5de71ca79f9d04b880b2474f33c72dd41f0 |

- contentHash `deb17775e7544583` (unchanged from world.v2) · attractionsHash `2af90c28ece181ec`
- 26/26 attractions `contract-only`; lods/collision missing; bounds null; views [].
- P0 gate: **PASS 33/33 checks, 0 errors, 1 warning** (license claim not legally reviewed).
- inventory: 26/26; states ready 12 / fix 12 / rebuild 2 / **unknown 0**; anchor/state/license match; bound to world sha.

## Files

- `panorama-gate-report.json` — full P0 gate (world + Ajv schema + contract + additive + inventory): PASS 33/33.
- `world-v3-stage.json` — staging report: canonical sha → staged sha, attached panorama bindings, contract-gate summary.
- `world-v3-validation.json` — validate-world on world.v3: 0 errors / 240 warnings (same explicit-null-layer warnings as v2).
- `panorama-gate-contract-only.json` — stage-time gate (--skip-inventory) PASS.
- `p1-daimiao-merge-dry-run.json` — merge-landmark-manifest dry run: validateAttractions 0 errors; contract-only→partial; hash b60b33aab8487092.
- `p1-daimiao-merge-gate-report.json` — real merge simulation (daimiao manifest → attractions → stage → gate): PASS 33/33; {partial:1, contract-only:25}; lod0 ready 1. P0 baseline restored afterwards.
- `p1-daimiao-merge-stage.json` — staging evidence for that merged wave (staged sha 5102791e…, 601450 B).
- `regression-check.log` — full `npm run check` output.
- `regression.json` — machine-readable regression summary (see caveat below).

## Regenerate

```bash
cd openworld
npm run panorama:build    # world-src/panorama/attractions.json (26 contract-only)
npm run panorama:stage    # public/data/world.v3.json + validate-world + contract gate
npm run panorama:gate     # full P0 gate incl. inventory
npm run panorama:test     # 14 unit tests
```

P1 manifest merge: `node scripts/merge-landmark-manifest.mjs daimiao` → `npm run panorama:stage` → `npm run panorama:gate`.
(Re-running `panorama:build` resets attractions.json to the contract-only baseline.)

## Regression caveat (truthful)

`npm run check` currently stops at `check:b1`: **19 PASS / 10 FAIL** (B1 legacy gate).
This is **pre-existing**: world.v2 was rebuilt at 11:45:30 +08 (sha fc28790c…, contentHash deb17775…) after
evidence/b1-arc-reparam.json (03:16:03Z), so its snapshotChain already mismatched worldV2/validation/fullVisualManifest
(the pre-task test-results/b1-gate-report.json at 03:18:48Z was an 18/18 PASS copy).
This task edit of scripts/build-world.mjs + scripts/validate-world.mjs changes 2 more hash-chain entries
(buildWorldSha256, validateWorldSha256) by definition → 13/18. Re-freezing B1 is an owner/lead decision (not done here).
`npm run check` overwrote evidence/b1-gate-report.json with the current FAIL state; the old PASS copy is at test-results/b1-gate-report.json.

Everything else passes: typecheck, world:validate (v2 report byte-identical D625ECDD…), test:unit 813/813 (incl. 14 new), b6:camera separately PASS.
