# batch-mid-a — 回马岭 / 中天门 / 快活三里 (M2)

任务 task-21。三件 1:1 米制地标：`huimaling`（回马岭石坊+古石关盘道）、`zhongtianmen`（中天门石坊+广场建筑群+慈恩亭+索道站 context，重点）、`kuaihuosanli`（快活三里缓坡盘道+泉石题刻）。

## 交付物

- `public/v2/models/landmarks/{huimaling,zhongtianmen,kuaihuosanli}.glb` — 内嵌 PBR（baseColor + normal + alpha MASK 松针），无外链；+X 东 / +Y 上 / +Z 南，1 unit = 1 m。
- `public/v2/layout/{huimaling,zhongtianmen,kuaihuosanli}.json` — 5 机位/站（hero + detail + 特色），`defaultCamera`、`orbit`、`inscriptions`、`stats`、`notes`。
- `research/v2/batch-mid-a.md` — 来源、measured/estimated、题刻逐字与存异、统计、局限。
- 本项目：`build_*.py`、`midlib.py`、`build_kit.py`（沿用 R2 十八盘的工具，本簇副本）、`textures/`、`references/`、`renders/`、`deliverables/`、`scene_*.blend`。

## 统计（GLB 实测）

| id | tris | verts | bytes | materials | images | textures | bc | normal | cams |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| huimaling | 89,870 | 134,944 | 9,390,096 | 30 | 18 | 49 | 26 | 23 | 5 |
| zhongtianmen | 133,580 | 202,897 | 12,710,672 | 48 | 19 | 64 | 34 | 30 | 5 |
| kuaihuosanli | 82,250 | 119,108 | 8,777,136 | 30 | 16 | 43 | 23 | 20 | 5 |

## 复跑

```powershell
# 需要 Blender 5.2 (D:\tool\Blender 5.2\blender.exe)
$b = 'D:\tool\Blender 5.2\blender.exe'
& $b -b --factory-startup -P models\v2\projects\batch-mid-a\build_zhongtianmen.py
& $b -b --factory-startup -P models\v2\projects\batch-mid-a\build_huimaling.py
& $b -b --factory-startup -P models\v2\projects\batch-mid-a\build_kuaihuosanli.py
# 复制 GLB 到 public + 依 GLB 实测重写 3 份 layout
node models\v2\projects\batch-mid-a\publish_layouts.mjs
# 自检 + 批量验收
node models\v2\projects\batch-mid-a\_selfcheck_layouts.mjs
node scripts\v2\validate-batch.mjs
node models\v2\projects\batch-mid-a\glb_stats.mjs public\v2\models\landmarks\zhongtianmen.glb
```

每个 build 脚本：清空场景 → `midlib.init_materials()` → 构图 → 存 `scene_<id>.blend` → 导出 `deliverables/<id>.glb`（`export_yup=True`）→ 渲染 `renders/<id>_<cam>.png`（1280×720 EEVEE）。

## 约定

- 坐标：`+X 东 / +Y 上 / +Z 南`；`y=0` 场地地面；原点见 layout `originNote`。
- 机位：全部 `position.y >= target.y`（viewer 动态 maxPolarAngle）；2–5 个；`defaultCamera = hero`。
- 题刻：按 `research/v2/inscriptions-batch.md` §4；中天门额「門天中」右起（t180 帧）；回马岭额「嶺馬回」右起（通例）+ 乾隆诗刻；快活三里无地名碑，有玉液泉/斩云剑/蛟龙石/东崖四刻/五嶽之尊/如。
- 无实拍站：huimaling、kuaihuosanli 的 `references: []`（无 media/images 文件），证据见 research。zhongtianmen refs = `media/images/zhongtianmen-1.jpg`；视频帧列在 `evidenceFrames`。

## 备注

- `build_kit.py` 与 `textures/` 的 granite/inscr/cliff/redwall/roofgrey/roofgold/bark/metal/needle/autumn 来自 R2 十八盘样例（复制，不改原件）；`midlib.py` 为本簇新增的共享 PBR/几何 helper。
- 最终 `validate-batch.mjs`：26/26 layout，472 checks，0 failures；本簇三角面数 89870 / 133580 / 82250 与 layout `stats` 一致。
- 未改 data/、src/、pilot 文件；未 git commit。
