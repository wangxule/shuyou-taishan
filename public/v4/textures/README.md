# public/v4/textures — M12 r2 photo-grounded PBR stone pack (realism pass)

r2 (2026-12-19 14:49): much lower albedo contrast (neutral grey-warm granite; no sepia clouds or moss blotches), softer normals (p95 30-40 deg; keep `normalTexture.scale = 1.0`), thinner darker joints, smoother roughness, larger repeats to hide the old 2 m repeat, plus glTF-ready ORM maps and a calibrated eye-level preview.

| set | px | repeat (u x v) | files |
|---|---|---|---|
| granite_paving | 2048 | **4.0 x 4.0 m** | albedo, normal, roughness, orm |
| stair_tread | 2048 | **4.0 x 2.0 m (4 tread rows)** | albedo, normal, roughness, orm |
| stone_balustrade | 1024 | 1.42 x 0.90 m (U tiles only) | albedo, normal, roughness, orm |
| cliff_rock | 2048 | 4.0 x 4.0 m | albedo, normal, roughness, orm |
| moss_dirt | 1024 | 1.5 x 1.5 m | albedo, normal, roughness, mask |

## UV mapping (r2 — changed for paving + stair)

- `granite_paving`: `u = lat / 4`, `v = s / 4`  (was /2)
- `stair_tread`: `u = (lat + 2.62) / 4.0` (world-builder adds +0.30*hash(step) + mirror), `v = 0.25*(step%4) + 0.25*(sB - s)/RUN`. Row start (v = 0, .25, .5, .75) is the worn nosing band -> faces the front edge (s = sB).
- `stone_balustrade`: unchanged `u = s/1.42`, `v = 1 - (y - ground)/0.90`; V is the full panel height (not a repeat axis).
- `cliff_rock`: UV = metres / 4. `moss_dirt`: metres / 1.5; `moss_dirt_mask.png` = coverage (255 = moss).

## Maps / conventions

- albedo: sRGB RGB PNG. normal: tangent-space **OpenGL (+Y green up)**, flat = #8080FF. roughness: linear single-channel grayscale PNG.
- **orm.png**: R=255 (neutral AO), G=roughness, B=0 (metallic). Use as metallicRoughnessTexture with metallicFactor=1, roughnessFactor=1.0. Do NOT feed grayscale roughness directly as metallicRoughnessTexture (B would become metalness).
- All wrap seamlessly in U and V except stone_balustrade (U only). Seam ratios in manifest; validator PASS (max 1.182).

## Previews / docs

- `preview-grid.jpg` — albedo 2x2 / normal / roughness / lit grid.
- `calibrated-vs-photo.jpg` — calibrated eye-level daylight render vs official photo crops (stairs / balustrade / paving / cliff).
- `preview-eye-level.png`, `preview/eye-level-{steps,balustrade}.png`, `preview/eye-level.html` — 1.62 m eye / 50 deg / sun 2.35 + sky 1.55 + fill 0.65 / ACES 1.0 / native repeats, no grading.
- `reference-crops.jpg` + `reference-crops/` — 15 cited source-photo crops (measurements in manifest).
- Generator `scripts/v4/textures/build_textures.py`; validator `validate_textures.py`; eye-level capture `eye_level_preview.mjs`; compare composer `compose_compare.py`; full notes `docs/v2/M12_TEXTURES.md`.
- Manifest: `textures-manifest.json` — paths, sha256, repeatMeters, normalStats, stats (contrast span/std), seam ratios, source photos + measured palettes, eyeLevelCalibration, license.

Photos: official Taishan scenic-area site images, all rights reserved; non-commercial research/demo use only, no sublicense. Texture pixels are procedurally synthesized, not photo copies.
