# batch-mid-b — M2 中段景观（云步桥 / 五大夫松 / 望人松 / 朝阳洞）

项目源目录（Blender 5.2）。产出 4 个自包含 GLB 与 4 个 layout，详见 `../../../research/v2/batch-mid-b.md`。

## 文件
- `build.py` — 分发器；`-- <id>` 构建单件，`-- all` 构建全部（写 `<id>/scene.blend`、`<id>/<id>.glb`、`<id>/build_meta.json`、`<id>/cameras.json`，并复制 GLB 到 `public/v2/models/landmarks/<id>.glb`）。
- `build_yunbuqiao.py` / `build_wudafusong.py` / `build_wangrensong.py` / `build_chaoyangdong.py` — 每站场景构建（地形、水/崖、建筑、树、题刻、机位）。
- `kit.py` — 公共程序化网格工具（MB、quad_h/tri_h、tube、rock/blob、文字 mesh、alpha 针叶/叶簇卡、地形噪声）；`materials.py` — 材质调色板（PBR baseColor+normal、alpha MASK/BLEND、顶点色地形）。
- `make_textures.py` — 生成本簇专用贴图（waterfall/water_base/foam/leaf_green/leaf_dark/deity_line）。textures/ 内其余 R2 贴图复制自 shibapan 项目。
- `make_layout.mjs` — 读取 build_meta 并写出 `public/v2/layout/<id>.json`（含 curated refs/notes）。
- `render_views.py` — 按 cameras.json 渲染 EEVEE QA 机位到 `renders/<id>/<cam>.png`。
- `<id>/` — scene.blend、<id>.glb、build_meta.json、cameras.json；`renders/<id>/` 为 QA 渲染；`scratch/` 为照片裁切核对图。

## 复跑
```
# from D:/project/opensource/shuyou-taishan
python models/v2/projects/batch-mid-b/make_textures.py
"D:/tool/Blender 5.2/blender.exe" -b --factory-startup -P models/v2/projects/batch-mid-b/build.py -- <id|all>
node models/v2/projects/batch-mid-b/make_layout.mjs
"D:/tool/Blender 5.2/blender.exe" -b models/v2/projects/batch-mid-b/<id>/scene.blend -P models/v2/projects/batch-mid-b/render_views.py -- <id> --size 1280x720 --samples 24
```

## 约定
- 1 unit = 1 m；局部 +X 东、+Y 上、+Z 南；y=0 = 场地地面（各 id 的 originNote）。GLB 导出 export_yup=True。
- 每件 5 机位（hero + 3 特色/细节 + 1 俯瞰/远机位）；无外链贴图；无 git commit。

## 自检
- 4/4 layout + GLB 通过（见 research/v2/batch-mid-b.md §0 §7）：tri 30,368–99,648；bytes 6.8–11.7 MB；材质 12–23；baseColor 12–18；normal 7–11；alpha MASK 5 / BLEND 0–2；refs 1–3；cams 5。
