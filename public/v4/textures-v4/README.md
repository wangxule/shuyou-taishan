# public/v4/textures-v4 — M15 real-photo-pixel granite pack

New M15 pack (2026-12-19 16:39) built from hi-res real photos in docs/v2/references-m15 (29/39/61/70.jpg). **Albedo = direct photo pixels** (crop / rectified crop / patch-quilt), **normal + roughness derived from photo luminance detail**. M14 pack in ../textures is left untouched as the procedural/high-pass version.

| id | px | repeat (u×v) | tiling | source |
|---|---|---|---|---|
| stair_tread_photo_a | 2048² | 1.6×1.6 m | uv | 29.jpg sunlit block tops |
| stair_tread_photo_b | 2048² | 1.6×1.6 m | uv | 39.jpg wet winter stone |
| stair_riser_photo | 1024² | 1.6×0.4 m | uv | 29/39 dark riser faces |
| parapet_cap_photo | 2048×512 | 2.4×0.6 m | none (photo panel) | 70.jpg QUAD-rectified cap slab |
| parapet_rubble_photo | 2048×1024 | 2.4×1.2 m | u | 61/70 rubble masonry |
| paving_photo | 2048×1024 | 2.4×1.2 m | none (photo panel) | 61.jpg foreground paving |

Files: `<id>/<id>_{albedo,normal,roughness,orm}.png`. Conventions same as M14: albedo sRGB; normal OpenGL +Y (normalTexture.scale=1.0); roughness linear L; orm R255/G=rough/B=0 (metallicRoughnessTexture + metallicFactor 1 + roughnessFactor 1).

UV: world metres / repeatMeters. stair_tread a/b: per-block UV with hash offset (u=(lat+off)/1.6, v=(s+off)/1.6). riser: u=along width, v across riser height. rubble: u=s/2.4, v=(y-base)/1.2. cap/paving: non-seamless photo panels — map as strips with offsets.

Previews/evidence: preview-grid.jpg, source-crops-m15.jpg, reference-crops/, textures-manifest.json (photoDerivation/sources incl. index URLs), docs/v2/M15_TEXTURES.md. Validator: scripts/v4/textures/validate_textures_v4.py → PASS (6 sets, 24 files, max seam 1.235).

Licensing: third-party web media (Sohu/Baidu Baike/Qunar etc, see manifest fromurl/objurl); non-commercial research/demo only, all rights to original authors.

## In-world (world-builder, 16:40–16:41, FINAL 16:39:21 pack)
- Wired: stair_tread_photo_a (continuous UV, no per-block offsets; per-block tint ±1.5%, block feel from 4cm joints + dy/tilt/chip), parapet_rubble_photo, parapet_cap_photo. paving_photo = spec only. NOT used yet: stair_tread_photo_b, stair_riser_photo.
- Shots: docs/v2/screenshots/m15-{hero,eye,eye2,nose,close,bal}.png, m15-lookdev-before-after.jpg. Only 60.4m hero; man18/allpaving still M14.
- Docs: docs/v2/M15_TEXTURES.md §4–5; docs/v2/M15_REALISM_REDO.md.

## M16 calibration (2026-12-20 10:20)
- Only `stair_tread_photo_a` and `stair_tread_photo_b` rebuilt in place from new user refs docs/v2/references-m16 (coarse grey granite granule, no wood grain): a = ref-01+ref-03, b = ref-02. Same ids/paths/UV/repeat 1.6×1.6 uv; other 4 sets untouched. Validator PASS (max seam 1.425).
- Stats a: mean 132,130,125 span 47 rough 0.665 tilt 34 strength 0.507 seam V 1.425. b: 117,115,110 span 40 rough 0.748 tilt 34 strength 0.528 seam V 1.327.
- Docs: docs/v2/M16_TEXTURES.md; manifest.m16Calibration. M15 in-world shots predate this calibration; world-builder to re-shoot M16 60m.
