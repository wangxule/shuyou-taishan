# evidence/pano-lod — task-101 岱庙 LOD/HLOD

**Verdict: PASS** — LOD0 467,081→198,135 tris, hlod 1,837 tris, A/B SSIM 0.8837–0.9854, foreground IoU≥0.9919, noise floor 0.

## 文件

- `report.json` — 汇总（verdict、budget、备份 sha、artifact sha、geometry、A/B、state、decisions、limitations）
- `build-report.json` — `scripts/pano-lod-hlod.mjs` 的机器报告（perNode/perMaterial 完整表、parameters、checks）
- `ab/before/*.png` — 基线（原 lod0 467,081 tris；改前拍摄）
- `ab/after/*.png` — 安装后（public lod0 = 198,135 tris；无拦截）
- `ab/before-repeat/*.png` — 安装后经 Playwright 请求拦截送回备份原 lod0（噪声地板对照：与 before 逐像素相同）
- `ab/{before,after,before-repeat}/summary.json` — 每张图的 sha256/相机/loadedTriangles/override 信息
- `ab/metrics.json` — 每机位 SSIM/MAE/RMSE/PSNR/%>16/%>32/foreground IoU + noiseFloor
- `ab/contact-sheet-before-after.png` — 4 个关键机位 before|after|diff 拼图
- `hlod-preview/arrival-hlod-as-lod0.png`, `tiankuang-hlod-as-lod0.png`, `summary.json` — 把 hlod.glb 当 lod0 载入的 massing 预览（interception；只表示远景 massing，不用于近景）
- `panorama-gate-after.json` — merge+restage 后 `validate-panorama-gate.mjs` 报告（PASS 33/33）
- `merge-dry-run.json` — `merge-landmark-manifest.mjs daimiao --dry-run`（0 errors）

## 关键 sha256

| 文件 | bytes | sha256 |
|---|---|---|
| world-src/landmarks/daimiao/backup/lod0.original.glb | 31,321,916 | a8bd698a5d8846c7e7b6db31aaec0347dc87517982eb0e3d721630e3ce6671c7 |
| public/data/landmarks/daimiao/lod0.glb | 17,650,296 | 2f684815ac2da58c1fefbaa33b46db2e9f1a60622551e6cba42f2a80c7b603f1 |
| public/data/landmarks/daimiao/hlod.glb | 96,840 | da0289486234b75ad5dbc8f1fd5e788d6b9ec38d73c95663ad282bdf74c2e029 |
| public/data/landmarks/daimiao/lod1.glb（未改） | 310,012 | 7c432e2f5dc899d07f97e3c18958e8fc60ef04b51c3fefb8413a4d84cbfb0124 |
| public/data/landmarks/daimiao/collision.json（未改） | 242,225 | a6c6769cd5559746ffd0c4bf88562306f863221d9c1751c77a2f0faf3bb0b410 |
| world-src/landmarks/daimiao/source.glb（未改） | 31,171,452 | e9a866926053ba398bd15d0484df7f3e6dcb6aa8f34e11297f8f187195b95e51 |
| world-src/landmarks/daimiao/manifest.json | 19,990 | 12313d9863df0d040a081dc6f7b6933046c4e368145098dc25aa03c6737f3b84 |
| public/data/world.v3.json (after batch1 merge) | 651,717 | 35eac4cef0d42ba3ba6197947a01df2cb2311cdf9c37ea51597c0a00228a08da |

## A/B 摘要（before vs after）

| view | SSIM | MAE | fg IoU |
|---|---|---|---|
| arrival | 0.9541 | 1.49 | 0.9919 |
| arrival_orbit_l | 0.9615 | 1.19 | 0.9978 |
| arrival_orbit_r | 0.9866 | 0.45 | 0.9956 |
| arrival_orbit_back | 0.9854 | 0.49 | 0.9978 |
| tiankuang | 0.9199 | 2.32 | 0.9950 |
| tiankuang_3q | 0.8837 | 4.24 | 0.9970 |
| zhengyangmen (LOD1) | 1.0 | 0 | 1.0 |
| hero (LOD1) | 1.0 | 0 | 1.0 |
| noise floor (before vs before-repeat) | 1.0 | 0 | 1.0 |

## 结论

- LOD0 198,135 tris ≤ 200,000；bytes 17,650,296（−43.65 %）；bbox 与原 LOD0 完全一致（delta 0）；20 nodes / 68 materials / 112 textures 保留。
- HLOD 1,837 tris ≤ 2,000（vertex-cluster massing，7.3 m cell，单材质 vertex colors，96,840 B）；collision 未改（ready，collider-proxy-v1）。
- 主景（天贶殿屋顶/匾额/窗格/彩画/门洞/殿内神像）保留；差异集中在屋顶瓦纹微纹理与前景树叶。
- 遗留：texture 4096×256 > 2048 仍违例；HLOD 未接 runtime；HLOD bbox 缩水（见 docs）。

详见 `docs/plans/PANORAMA-LOD-HLOD.md`。
