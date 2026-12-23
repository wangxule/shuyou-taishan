# P0 全景资产只读审计 · 证据索引

> task-89 · pano-p0-inventory · 2026-12-20 · 全部为新建文件；旧站只读；未 git。

## 文件

| 文件 | bytes | sha256 | 内容 |
|---|---:|---|---|
| `audit.json` | 255535 | `2774c1c65130042628137717cfd1fc814253189bfd06a718a8ca881abfe9b09e` | 完整机器证据：109 条 inputs sha256、39 条 checks、72 个 GLB 的逐文件实测（tri/bbox/material/texture/image 尺寸）、reconciliation 引用、classification |
| `audit-summary.md` | 9346 | `b814002411c133da0ae91362384100be725d5514fbda7baa24d7e6837e359f6e` | 自动生成的读数摘要（counts / totals / states / flags / 26 站表 / 39 checks） |
| `check.log` | 567 | `ee34fbc2d805cde17b359fca4024e0a284ae6dd85c10ec9609e35096c3225e17` | `node scripts/panorama-inventory.mjs --check` 原始 stdout；exitCode=0 |
| `README.md` | — | — | 本索引 |

配套交付（不在本目录）：

| 文件 | bytes | sha256 | 内容 |
|---|---:|---|---|
| `openworld/world-src/panorama/landmark-inventory.json` | 213799 | `887032dc1622b34cc88516a476ec23e5c82de77de00b7809cb8d2c39f031c997` | 26 站主清单（stationId → hotspot → source/LOD → bytes/tris → provenance/state） |
| `openworld/scripts/panorama-inventory.mjs` | 59433 | `c695d08dca9075ec417cda99615c564accd00ded3e01643226b671b874882b05` | 可重跑的实测脚本（GLB 二进制 → tri/bbox/material/image；不读 layout.stats 当实测） |
| `openworld/docs/plans/PANORAMA-P0-INVENTORY.md` | — | — | 人读报告（26 vs 25、方法、总表、state、provenance、差异校正） |

`sha256` 是落盘当次的记录；重跑默认模式会更新 `generatedAt`，因此 inventory/audit/summary 的 sha 会变，但 `--check` 会证明除 generatedAt 外的内容一致。

## 复现

```sh
cd openworld
node scripts/panorama-inventory.mjs --check    # 只读复测 + 对比已落盘 inventory，不写文件
node scripts/panorama-inventory.mjs            # 重新实测并重写 inventory + evidence
```

当前状态：`39/39 checks PASS`、`CHECK PASS: measured inventory == world-src/panorama/landmark-inventory.json`、exit 0（见 check.log）。
`inputsDigest = 7b0efded0ca9042c0c549a5eef8cd2992fae1114ad102a5cab81f68bf461febe`（109 个输入文件 sha256 的聚合）。

## 关键读数（实测，全部由脚本从 GLB 二进制算）

- joins: 26 stations = 26 hotspots = 26 source GLB (23 landmarks + 3 pilots) = 26 layouts = 26 seed；world manifest 26 stops = 23 self-geometry + 3 alias。
- source GLB 26: **2,759,043 tris** / **325,324,432 B** (310.25 MiB)；1,128 images / 158,928,718 image bytes；824 materials。
- world LOD0 23: **2,185,440 tris** / 276,038,136 B；LOD1 23: **158,382 tris** / 12,776,708 B；共 46 个文件 288,814,844 B。
- alias（无自己 LOD0/LOD1）: yitianmen→hongmengong、shengxianfang→shibapan、nantianmen→shibapan（3）；三者各有独立 source GLB。
- state (desk): ready 12 / fix 12 / rebuild 2 / unknown 0。
- 跨表一致: measured tri/bytes == layout.stats / manifest.lod0,lod1 / manifest.stats（0 mismatch）；LOD0 bbox vs manifest.bounds max delta 0.0005 m；source bbox size vs layout.dimensionsM max delta 0.091 m。
- 贴图: external URIs 0；missing texture refs 0；image dim decode failures 0；>2048px 的 4 站：daimiao（4096×256 1 张）、jingshiyu（3328×4096 1 张）、tangmoya（1024×2552 1 张）、wuyueduzun（720×2304 2 张）。
- terrain shell: 20/26 source 内含 placement drop/clip 地形/背景壳（LOD0 已剔除）；LOD0 相对 source 少 456,194 tris（23 self 站）；其中 shibapan override 另剔 133,462 tris。
- 46/46 reference 文件存在（19 站有参考；7 站无：daizongfang, wanxianlou, huimaling, kuaihuosanli, duisongshan, tianjie, wuyueduzun）。
- 72 个资产 sha256 互不重复（hash ledger 72 条）。

## 证据不证明什么

- 不是视觉/游戏内验收：没有渲染、盲评、playtest、碰撞/导航检查。
- 未解码贴图像素内容（只解析 PNG/JPEG/WebP 尺寸）；未查法线/UV/孔洞。
- `licence` 为旧站文档自述，未做法律审查（`licenseStatus=claimed-not-legally-reviewed`）。
- `grounding.*` 只作 desk proxy（`verifiedInField=false`）；`是否可落地` 未实地验证。
- 旧站的全部工程事实在本目录之外（只读引用）；本任务没有复制任何旧站模型。

