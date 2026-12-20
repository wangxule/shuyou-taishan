# public/v4/textures/granite_face — M20 seam-free granite faces (from mainline granite_paving)

3 tileable 2048² seam-free granite surface tiles: granite_face_a ← granite_paving a, granite_face_b ← granite_paving b, granite_face_c ← granite_paving c.

- Files: `granite_face_{a,b,c}_{albedo,normal,roughness,orm}.png` (albedo sRGB; normal OpenGL +Y; roughness linear L; orm R255/G=rough/B=0).
- repeatMeters [4.0, 4.0], tilingAxes uv — seamless U+V; no baked joints (dark<95: 0.1–0.2%). Same UV as granite_paving: u=lat/4, v=local tread depth/4 (any v band OK; texture is uniform).
- Derived from granite_paving face interiors only: stone mask >100 lum, eroded 22px from joints/bevel; 160px patches; toroidal quilt 2048; contrast/normal strength restored to source-face stats.
- Stats: mean a 133,132,123 / b 133,128,117 / c 131,128,120; span 28/26/27; p95 tilt 34.2/32.5/33.4; mean nz 0.941–0.944; roughness 0.61–0.62; seam max 1.284.
- Manifest: textures-manifest.json; preview-grid.jpg; source-compare.jpg; docs/v2/M20_GRANITE_FACE.md; verify with scripts/v4/textures/validate_granite_face.py.
