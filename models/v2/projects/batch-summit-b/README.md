# batch-summit-b — 五岳独尊 / 玉皇顶·玉皇庙 / 日观峰·拱北石

M2 岱顶 B 簇程序化 Blender 工程（Blender 5.2.1 LTS，headless，1:1 米制：+X 东 / +Y 上 / +Z 南）。
完整来源、尺寸和题刻核对见 [research/v2/batch-summit-b.md](../../../../research/v2/batch-summit-b.md)。

## 产物

| id | GLB | layout | tris | bytes |
| --- | --- | --- | ---: | ---: |
| wuyueduzun | `public/v2/models/landmarks/wuyueduzun.glb` | `public/v2/layout/wuyueduzun.json` | 37,616 | 7,736,780 |
| yuhuangding | `public/v2/models/landmarks/yuhuangding.glb` | `public/v2/layout/yuhuangding.json` | 68,556 | 10,834,488 |
| riguanfeng | `public/v2/models/landmarks/riguanfeng.glb` | `public/v2/layout/riguanfeng.json` | 62,604 | 9,113,732 |

每站 5 机位；GLB 自包含（内嵌 baseColor + normal 贴图，无外部 URI）；`layout.stats` 与 GLB 实测一致。

## 文件

- `build.py` — 三站 build 入口（`-- <site> [--no-render]`）。
- `kit.py` — MB 网格累积器、box/beam/bar/UV panel、石栏、松等基础件。
- `build_common.py` — 材质（PBR + alpha）、fbm 地形、gable/hip/hex 屋顶、松针卡片、云海/日晕、导出/渲染/metrics。
- `make_textures.py` / `make_textures_rgf.py` — PIL 生成 26 张题刻/匾额/碑/木纹/云海/日晕贴图。
- `textures/` — 贴图（含从 R2 样板复用的 granite/cliff/roof/redwall/bark/needle/mist）。
- `scene_*.blend` — 三站场景（含 world/sun/cameras）。
- `metrics_<id>.json` — build 写出的统计与机位（layout 的来源）。
- `glb_stats.py` / `make_layout.py` / `render_views.py` — 统计、写 layout、按机位出图。
- `renders/<id>/{hero,detail,...}.png` — 1152×648 EEVEE QA 渲染（每个 layout 机位一张）。
- `references/` — 官方参考图（仅研究核对，未放入 media）：五岳独尊官方图、玉皇庙航拍 2 张。
- `validation.json` — 本簇自检结果。
- `runs_*.log` — 最近 build/render 日志（`run_*.log`, `render_*.log`）。

## 复跑

```powershell
cd models/v2/projects/batch-summit-b
python make_textures.py
python make_textures_rgf.py
& 'D:\tool\Blender 5.2\blender.exe' -b --factory-startup -P build.py -- wuyueduzun --no-render
& 'D:\tool\Blender 5.2\blender.exe' -b --factory-startup -P build.py -- yuhuangding --no-render
& 'D:\tool\Blender 5.2\blender.exe' -b --factory-startup -P build.py -- riguanfeng --no-render
& 'D:\tool\Blender 5.2\blender.exe' -b scene_wuyueduzun.blend -P render_views.py -- wuyueduzun hero detail group clouds aerial
python make_layout.py
```

## 校验

- `node scripts/v2/validate-batch.mjs` → 26/26 layouts，472 checks，0 failures（lead 修复 validator 的 POSITION accessor 0 falsy 计数 bug 后）。
- 本簇 `validation.json`：96 项自检（3 GLB + 3 layout），0 failures。
