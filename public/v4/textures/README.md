# public/v4/textures — M14 photo-derived natural granite (textures-v3)

M14 (2026-12-19 15:43-15:45) **replaces r2 in place** after user rejection ("still too stiff / European / no stone grain"). Same set paths, same UV/repeat as r2: granite_paving 4×4 m, stair_tread 4×2 m (4 rows), stone_balustrade 1.42×0.90 m, cliff_rock 4×4 m.

## What is new
- **Photo-derived grain**: rectified photo crops → luminance high-pass (σlo 30 / σhi 2 px) → toroidal patch quilt from 192 px patches → detail layer for albedo + normal. Photo chroma used only as a low-saturation warm/cool scalar. No direct photo pixels pasted.
- **granite_paving**: irregular warped-Voronoi flagstones (not a rectangular grid), chipped edges, thin dark joints, water darkening, moss only in seams. 3 variants (a default + `_b`, `_c`).
- **stair_tread**: 4 × 0.5 m long-slab rows, worn/chipped nosing, centre wear, photo grain. 2 variants (default + `_b`).
- **stone_balustrade**: NEW plain chiselled granite — NO medallion/relief. Tiles both axes. Use for 栏板 / 望柱 / 寻杖 / 地栿.
- **cliff_rock**: photo-grain fractured granite, subtle strata, crevice moss only. 2 variants (default + `_b`).
- **moss_dirt set removed** (moss is only in seams now).

| family | px | repeat (u × v) | variants | files |
|---|---|---|---|---|
| granite_paving | 2048 | 4.0 × 4.0 m | granite_paving, _b, _c | albedo, normal, roughness, orm |
| stair_tread | 2048 | 4.0 × 2.0 m (4 rows) | stair_tread, _b | albedo, normal, roughness, orm |
| stone_balustrade | 1024 | 1.42 × 0.90 m | stone_balustrade | albedo, normal, roughness, orm |
| cliff_rock | 2048 | 4.0 × 4.0 m | cliff_rock, _b | albedo, normal, roughness, orm |

## UV (unchanged from r2)
- granite_paving: u=lat/4, v=s/4
- stair_tread: u=(lat+2.62)/4 (+ hash jitter/mirror), v=0.25*(step%4)+0.25*(sB−s)/RUN (row top = nosing -> front edge)
- stone_balustrade: u=s/1.42, v=1−(y−ground)/0.90 — now plain, tiles both axes
- cliff_rock: metres / 4

## Maps
- albedo sRGB RGB PNG; normal tangent-space OpenGL (+Y green up, flat #8080FF, keep normalTexture.scale=1.0); roughness linear L PNG; orm = R255 / G=roughness / B=0 (metallicRoughnessTexture + metallicFactor 1 + roughnessFactor 1).
- Variant files: `<family>/<variantId>_albedo.png` etc. Default primary is `<family>_albedo.png`. Suggested switching: paving by (floor(s/8)+floor(lat/4))%3, stair by (step//4)%2, cliff by position hash. Optional — primaries already wired.

## Previews / evidence / docs
- preview-grid.jpg · preview-variants.jpg · source-crops-m14.jpg · calibrated-vs-photo.jpg · preview-eye-level.png · preview/eye-level-{steps,balustrade}.png + eye-level.html
- reference-crops/<set>__<photo>__<i>.jpg + manifest sourcePhotos[] (crop boxes, measured palettes, source URLs, license)
- Manifest: textures-manifest.json (schema v3; 8 sets, families/variants, photoDerivation, stats, seamRatio, preview)
- Docs: docs/v2/M14_TEXTURES.md (full method, stats, limits); world-builder engine shots docs/v2/screenshots/m14-*.png; docs/v2/M12_TEXTURES.md is superseded history.

## Scripts
build_textures_v3.py (+ m14_photo.py) → m14_previews.py → validate_textures_v3.py; eye_level_preview.mjs; compose_compare.py. Run from repo root with workspace Python; build ~95 s.

Photos: official Taishan scenic-area site images, all rights reserved; non-commercial research/demo use only. Texture pixels are re-synthesised from photo-derived detail.
