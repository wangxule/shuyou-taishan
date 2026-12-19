# public/v4/textures — M12 photo-grounded PBR stone pack

5 seamless PBR sets generated from palettes/patterns measured on real Mount Tai photos:

| set | px | repeat (u x v) | files |
|---|---|---|---|
| granite_paving | 2048 | 2.0 x 2.0 m | albedo, normal, roughness |
| stair_tread | 1024 | 2.0 x 1.0 m | albedo, normal, roughness |
| stone_balustrade | 1024 | 1.42 x 0.90 m (U tiles only) | albedo, normal, roughness |
| cliff_rock | 2048 | 4.0 x 4.0 m | albedo, normal, roughness |
| moss_dirt | 1024 | 1.5 x 1.5 m | albedo, normal, roughness, mask |

- Machine-readable manifest: [`textures-manifest.json`](textures-manifest.json) — paths, physical scale, source photo crops + measured palettes, sha256, seam validation, license notes.
- Previews: [`preview-grid.jpg`](preview-grid.jpg), [`reference-crops.jpg`](reference-crops.jpg).
- Conventions: albedo sRGB RGB PNG; normal tangent-space OpenGL (+Y green up, flat #8080FF); roughness linear grayscale PNG; all wrap in U and V except stone_balustrade (U only; V is the full panel height).
- Mapping: `UV = world metres / repeatMeters`. stair_tread: image top (v=0) of each 0.5 m row is the worn nosing band -> place toward the front edge of the tread.
- moss_dirt_mask.png: 0-255 coverage for blending moss over stone (`mix(stone, moss, mask)`).
- Generator: `scripts/v4/textures/build_textures.py`; validator: `scripts/v4/textures/validate_textures.py`; docs: `docs/v2/M12_TEXTURES.md`.
- Photos: official Taishan scenic-area site images, all rights reserved; non-commercial research/demo use only, no sublicense. Crops kept under `reference-crops/` for attribution.
