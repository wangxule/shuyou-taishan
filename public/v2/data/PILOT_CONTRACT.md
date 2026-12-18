# v2 M1 pilot deliverables — shared contract

All lengths are **metres**, 1 unit = 1 m. Local axes: **+X east, +Y up, +Z south, north = −Z**. Do not add any vertical exaggeration or building-scale multiplier. Keep the pilot's local origin at its site centre; ground = y 0. Models should look right at real scale (e.g. 岱庙: 城垣本体 405.7 m N–S × 236.7 m E–W, 遥参亭/岱庙坊 is south OUTSIDE the walled enclosure → whole-axis bbox ≈510 m; do NOT compress the walled interior. 红门宫 actual courtyard complex; 十八盘 <1 km, control-point rise ≈270 m from 开山 1146 to 南天门 1416; quoted bold '400 m' is a source tension to record).

Write to your **own scope only**:
- plugin project under `models/v2/projects/<id>/` with `project.json`, `plan.json`, `build.py`, `scene.blend`, `renders/` (EEVEE previews), and at least a reference/review record.
- final GLB: `public/v2/models/pilots/<id>.glb` (self-contained; ≤ ~35 MB; report exact triangles/bytes).
- layout: `public/v2/layout/<id>.json` with this shape:

```json
{
  "id": "daimiao",
  "name": "岱庙 · M1 1:1 样板",
  "glb": "v2/models/pilots/daimiao.glb",
  "units": "m",
  "dimensionsM": { "x": 236.7, "y": 25, "z": 405.7 },
  "bbox": { "min": [x,y,z], "max": [x,y,z] },
  "originNote": "local origin = ...",
  "cameras": [
    { "id": "hero", "name": "中轴全景", "position": [x,y,z], "target": [x,y,z], "fov": 42 },
    { "id": "detail", "name": "天贶殿", "position": [x,y,z], "target": [x,y,z], "fov": 38 }
  ],
  "defaultCamera": "hero",
  "orbit": { "target": [x,y,z], "minDistance": 15, "maxDistance": 900 },
  "interior": { "enter": [x,y,z], "eyeHeightM": 1.65, "note": "..." },
  "references": [ { "file": "media/images/daimiao-8.jpg", "caption": "宋天贶殿" } ],
  "stats": { "triangles": 0, "vertices": 0, "objects": 0, "materials": 0, "bytes": 0 },
  "sourceProject": "models/v2/projects/daimiao",
  "notes": ["...precision/limits..."]
}
```

Also write `research/v2/<id>-model.md` (dimensions sources, build approach, reference use, what is measured vs estimated, iteration notes, limitations). Keep any temp files inside your project/scratch scopes. Do NOT touch `src/` (the v2-web agent does).

Reference images are in `media/images/` (e.g. daimiao-1..8, hongmengong-1/2, shibapan-1) and official pages; scale/dimension facts should be sourced. Use `dsh-blender-anything` v0.7.0 scripts in `D:\project\opensource\dsh-blender-anything` (read its README/SKILL/tool-reference). At minimum: ingest/evidence, plan, build via `scripts/ba_blender.py -- build`, EEVEE preview render, export. Use the plugin's EEVEE/lighting lookdev. Do not run the 25-stop batch; this is the M1 pilot gate.
