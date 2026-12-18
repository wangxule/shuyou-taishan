# 全山25景主页（M2）— 实现与验证记录

> 状态（2026-12-18）：主站首页 `#/` = 1:1 米制泰山世界 + **全山25景**章节索引（四章 26 站：岱庙 + 25 站红门御道）+ 逐站 1:1 精雕检视台。R2 的三件样板与 M2 的 23 件新景同页；可见文案不含 v2 / M1 / v1 / preview 字样。

## 1. 本轮范围与结果

- 首页从「3 个样板标签」扩展为 **26 站全量索引**：按 `data/v2/landmarks.seed.json` 的 26 站顺序与章节（山麓 4 / 红门幽境 6 / 中天云梯 10 / 岱顶天街 6）分组；站点名、英文名、类型、海拔、简介等取自 `data/stops.json` 与 `data/v2/landmarks.seed.json`。
- 每站读自己的 `public/v2/layout/<id>.json`，用其中的 `glb` 载入：R2 三件仍在 `v2/models/pilots/`，M2 的 23 件在 `v2/models/landmarks/<id>.glb`。检视台、机位、参考图、数据卡、室内氛围全部沿用 R2 的 `PilotViewer` / `PilotPanel`。
- **可用性自动探测**：任一 layout 尚未落盘时，索引和检视台都显示「精雕中」，并保留 `data/stops.json` 的内容与实景参考；模型落盘后 15 秒内（或点「刷新上线状态」）自动点亮。
- 26 站深链 `#/pilot/<id>`（及 `#/?pilot=<id>`）、旧 `#/v2?pilot=<id>` 重定向均对所有 26 站生效；全山世界 26 个站点标记都能直接点「查看 1:1 精雕」。
- 无新依赖；无可见版本/预览字样；未改 models / layouts / data。

## 2. 首页结构

1. **Hero** — 仍为 `按米，重写泰山。`；lede 改为「岱庙与红门御道 25 站——全山25景」；按钮 `检视 1:1 世界` / `看全山25景` / `读 26 站景点志`；提示行 `全山25景 · 25 站红门御道 + 起点岱庙 · 从山麓到岱顶`。
2. **泰山世界** — 26 个站点都可点；信息卡 kicker 为 `第 N 站 · 章节`（去掉「首批开放」），按钮「查看 1:1 精雕」对所有 26 站显示；点击后写 `#/pilot/<id>` 并滚动到 `#v2-pilot-panel`。
3. **全山25景（`#v2-pilots`）**
   - sechead：`02 · THE 25 STOPS IN 1:1` / `全山25景，从岱庙出发`。
   - gate：`全山25景` flag + `25 站红门御道，加上起点岱庙，一站不落。` + 26 站景点志 / 影像志 / 红门御道长卷链接。
   - **章节索引 `v2-index`**：头部 `已上线 X / 26`、`精雕中 Y`、`刷新上线状态`；四个 `.v2-chapter`，每章 `01 山麓 … 4 站 · N 已上线` + 该章 26 站按钮（站序、站名、`起点`标记、状态点）。选中的站 `.is-active`。`role=tablist`；按钮 `role=tab`、`aria-selected`、`aria-controls=v2-pilot-panel`、roving tabindex。键盘 ← → ↑ ↓ / Home / End 在 26 站间移动并 focus。
   - **上一景 / 下一景 `v2-stopnav`**：`第 N / 26 站 · 章`；到了首尾按钮 disabled（显示「已到起点 / 已到终点」）。
   - **检视台 `#v2-pilot-panel`**：`role=tabpanel`、`aria-labelledby=v2-tab-<id>`、`key=id`（切站重置状态）；`PilotPanel` 不变：layout → `PilotViewer` → prose → specs → references。
4. **红门御道 / 数据口径 / KEEP EXPLORING** — 文案同步为全山25景（`看完 25 景，再读完整的泰山。`）；C 卡「还在路上」改「全山 25 景 + 岱庙按 26 站顺序接入…」。

### 内容回退（data/stops.json）

- 三处 R2 站优先用 `data/v2/content/pilot-landmarks.json`（原 `pilotContent`）；其余 23 站与任何缺 content 的站回退到 `data/stops.json`：
  - `summary` ← `[description, history]`；`facts` ← `highlights`；`visitingNotes` ← `[tips]`；`sources` ← `sources`；`quote` ← `quote`（本轮 `parsePilotProse` 新增 quote）。
  - **参考图回退**：若 layout 无 references（粗筛 7 个无实拍站），用 `data/stops.json` 对应站的实景图（`src/lib/data.ts` 的 `stops[].images`，源头 `data/media.json`）；有 layout references 时以 layout 为准。
  - 待上线站点照样显示 prose / quote / 实景参考图 / 数据卡占位；不拿占位几何充数。
- 站名、章节、站序：`src/v2/pilots.ts` 直接由 `data/stops.json` 生成 `PilotDef`（26 条，11 个字段：id / index / name / en / glyph / chapter / scope / blurb / type）；`CHAPTERS` 按首次出现顺序分组；三处 R2 站的 scope/glyph 保留原手写值。
- `hash.ts` 未改：它调用的 `isPilotId` 现在来自 26 条 `PILOT_IDS`，所以 26 个 id 的深链都合法；无效 id 仍回 `#/`。

### 可用性探测 `src/v2/useStopAvailability.ts`

- 载入时并发 `fetch('v2/layout/<id>.json', {cache:'no-store'})` 26 次，校验 `cameras` 数组；Vite 的 SPA fallback 会返回 index.html → JSON.parse 失败 → 视为未上线（不报 console error）。
- 只要还有 pending，每 15 s 重试一次；全部就绪后停止轮询。`刷新上线状态` 手动重置。
- `PilotPanel` 自己 fetch 到 layout/缺失后通过 `onLayoutResolved(id, ready)` 回报，索引立即更新（无需等 15 s）。
- 状态点：金点 = 已上线；空心点 = 精雕中；顶部计数 `已上线 X / 26`（未就绪前显示「检测上线状态…」）。

## 3. 数据与代码改动

| 文件 | 改动 |
| --- | --- |
| `src/v2/pilots.ts` | 3 条手写 PilotDef → 由 `data/stops.json` 生成的 26 条 + `CHAPTERS` + `PILOT_MODEL_IDS`；`isPilotId` / `pilotDef` 覆盖全部 26 站 |
| `src/v2/useStopAvailability.ts` | **新**：layout 探测、15 s 轮询、手动刷新、面板回报 |
| `src/pages/V2Page.tsx` | 26 站状态/深链/滚动、章节索引、上一景下一景、内容回退、可用性 UI；三标签 `.v2-tabs` → 四章索引 `.v2-index` |
| `src/v2/PilotPanel.tsx` | 新 `fallbackReferences`（停在参考图回退）、`onLayoutResolved`、quote 渲染；非 pilot 站 expected GLB 指向 `v2/models/landmarks/<id>.glb`；eyebrow → `全山25景 · 站序 · 章` |
| `src/v2/data.ts` | `parsePilotProse` 新增 `quote` 字段 |
| `src/v2/types.ts` | `PilotId` 由 3 个 union → `string`（26 站 id）；`PilotProse.quote` |
| `src/v2/TerrainWorld.tsx` | 26 个世界标记都可打开检视台；去掉 kicker 的「首批开放 · 」 |
| `src/components/SiteHeader.tsx` / `SiteFooter.tsx` | 移动菜单注记、页脚文案改为全山25景 / 26 站 |
| `src/styles/v2.css` | 章节索引 `.v2-index` / `.v2-chapter` / `.v2-stop` / `.v2-stopnav` / `.v2-quote` 样式（含 980 / 760 断点） |
| `index.html` | meta description：26 站、全山25景逐站 1:1 精雕 |
| `README.md` | 全山25景、四章索引、26 站路由与模型目录、验证入口 |
| `docs/v2/PREVIEW.md` | 本文件 |

未改 `src/v2/PilotViewer.tsx`（R2 的相机感知 OrbitControls limits、室内氛围全部保留）、`src/lib/hash.ts`、GLB、layout、data。

## 4. 26 站清单（最终落盘）

| 站序 | 景点 | id | 章节 | tris | MB | 机位 | 参考 |
| ---: | --- | --- | --- | ---: | ---: | ---: | ---: |
| 1 | 岱庙 | `daimiao` | 山麓 | 467,081 | 29.7 | 17 | 8 |
| 2 | 岱宗坊 | `daizongfang` | 山麓 | 29,818 | 5.7 | 4 | 0 |
| 3 | 关帝庙 | `guandimiao` | 山麓 | 117,954 | 13.2 | 5 | 2 |
| 4 | 一天门·孔子登临处 | `yitianmen` | 山麓 | 32,356 | 6.8 | 4 | 1 |
| 5 | 红门宫 | `hongmengong` | 红门幽境 | 176,938 | 21.7 | 6 | 3 |
| 6 | 万仙楼 | `wanxianlou` | 红门幽境 | 31,756 | 7.5 | 4 | 0 |
| 7 | 斗母宫 | `doumugong` | 红门幽境 | 140,302 | 18.4 | 5 | 2 |
| 8 | 经石峪 | `jingshiyu` | 红门幽境 | 83,510 | 26.4 | 5 | 1 |
| 9 | 壶天阁 | `hutian` | 红门幽境 | 47,936 | 12.1 | 5 | 3 |
| 10 | 回马岭 | `huimaling` | 红门幽境 | 89,870 | 9.0 | 5 | 0 |
| 11 | 中天门 | `zhongtianmen` | 中天云梯 | 133,580 | 12.1 | 5 | 1 |
| 12 | 快活三里 | `kuaihuosanli` | 中天云梯 | 82,250 | 8.4 | 5 | 0 |
| 13 | 云步桥 | `yunbuqiao` | 中天云梯 | 71,742 | 10.7 | 5 | 3 |
| 14 | 五大夫松 | `wudafusong` | 中天云梯 | 86,122 | 10.9 | 5 | 2 |
| 15 | 望人松 | `wangrensong` | 中天云梯 | 30,368 | 6.5 | 5 | 1 |
| 16 | 朝阳洞 | `chaoyangdong` | 中天云梯 | 99,648 | 11.1 | 5 | 1 |
| 17 | 对松山 | `duisongshan` | 中天云梯 | 95,508 | 9.5 | 5 | 0 |
| 18 | 十八盘 | `shibapan` | 中天云梯 | 324,673 | 24.7 | 14 | 6 |
| 19 | 升仙坊 | `shengxianfang` | 中天云梯 | 39,580 | 5.8 | 5 | 1 |
| 20 | 南天门 | `nantianmen` | 中天云梯 | 45,473 | 6.6 | 5 | 4 |
| 21 | 天街 | `tianjie` | 岱顶天街 | 65,924 | 5.6 | 5 | 0 |
| 22 | 碧霞祠 | `bixiaci` | 岱顶天街 | 81,348 | 7.2 | 5 | 2 |
| 23 | 唐摩崖 | `tangmoya` | 岱顶天街 | 45,324 | 5.1 | 5 | 2 |
| 24 | 五岳独尊 | `wuyueduzun` | 岱顶天街 | 37,616 | 7.4 | 5 | 0 |
| 25 | 玉皇顶 | `yuhuangding` | 岱顶天街 | 68,556 | 10.3 | 5 | 1 |
| 26 | 日观峰·拱北石 | `riguanfeng` | 岱顶天街 | 62,604 | 8.7 | 5 | 2 |
| — | **合计** | 26/26 | 四章 | **2,587,837** | **301.0** | **149** | — |

## 5. 验证

最终验证（2026-12-18 22:10 CST）：

- `node scripts/v2/validate-batch.mjs` → **26/26 layouts，472 checks，0 failures**（检查每个站：layout、GLB、2+ cams、defaultCamera、dims、new 站 >=25k tris、baseColor+normal、>=4 材质、无外链、references 存在）。
- `npm run validate:v2` → **71 checks / 0 failures**；`node scripts/v2/validate-geo.mjs` → **PASS 68 / FAIL 0**。
- `npm run typecheck` → 0 错误；`npm run build` → 成功（JS 1,125.75 kB / CSS 114.43 kB，`dist/` 约 374 MB，含 26 站模型）。
- `npm run validate`（v1 数据）→ **652 checks / 0 failures**。
- 浏览器（Chromium headless，1440×900）：首页 hero → 1:1 世界 → 26 站索引 → 路线摘要 → 数据口径；五个新站深链（中天门/碧霞祠/南天门/五岳独尊/玉皇顶）与岱庙室内均可加载；切站、机位、室内氛围无报错；**console error / pageerror / requestfailed = 0**。
- 26 站默认机位轮换已生成拼版：[m2-1440-heroes-26.jpg](screenshots/m2-1440-heroes-26.jpg)（26 张逐站截图；全部成功）。
- 390×844：`scrollWidth=390`；索引、样板与深链可用；无横向溢出。
- 可见文本扫描：`/v2|M1|v1|PREVIEW|预览/` 命中 0（首页/三章节索引/五个新站深链/岱庙室内）；内部 `layout.notes` 已无 v2/web-v2 字样。
- 26 站最终资产：**2,587,837 tris / 301.0 MB**；其中 23 件新景 **1,619,145 tris**，3 件 R2 保留 **968,692 tris**。每站 4–5 机位（R2 三件 17/6/14 机位）。
- 证据文档：`research/v2/batch-{lower-a,lower-b,mid-a,mid-b,upper-a,summit-a,summit-b}.md`，各站题刻速查 `research/v2/inscriptions-batch.md`，各模型 layout 的 notes/stats。

## 6. 截图（`docs/v2/screenshots/`）

- 全量 26 站默认机位总览：`m2-1440-heroes-26.jpg`（26 张 `.v2-pview` 逐站截图拼版，另存 `.tmp/m2-heroes/`）。
- 1440×900：`m2-1440-hero.png`、`m2-1440-world.png`、`m2-1440-index.png`、`m2-1440-pilot-zhongtianmen.png`、`m2-1440-pilot-bixiaci.png`、`m2-1440-pilot-nantianmen.png`、`m2-1440-pilot-wuyueduzun.png`、`m2-1440-pilot-yuhuangding.png`、`m2-1440-daimiao-interior.png`、`m2-1440-route.png`、`m2-1440-data.png`。
- 390×844：`m2-390-hero.png`、`m2-390-index.png`、`m2-390-pilot-zhongtianmen.png`。
- 待上线状态证据（3/26 时）：`m2-1440-index-pending.png`、`m2-1440-pending-daizongfang.png`、`m2-1440-pending-guandimiao.png`（stops.json 回退文案 + quote + 2 张实景参考图）、`m2-390-index-pending.png`、`m2-390-pending.png`。
- R2 的 `home-*` 与上轮 `v2-*`、`m1-*` 保留未删。

## 7. 已知限制

- 26 站模型质量以各建模方（daimiao-v2 / hongmen-v2 / shibapan-v2 / landmark-*）的自检与 lead 的 gate 为准；本页只验证「接得上、加载得了、文案不穿帮、无 console error」。
- M2 新增 23 站中部分自然景观（山道、石刻、松石）以程序化地形/植被/远山概括，具体包围盒、来源与 estimated 标记见各自 `layout.notes` 与 `research/v2/*.md`；不要当成测绘级。
- 有 7 个无实拍站（见 `data/v2/landmarks.seed.json` 的说明与 layout.notes）参考图为空；页面不再显示占位提示，只显示无语义占位——待有照片再补。
- 页面首次进入会并发探 26 个 layout JSON（约几十 KB）；pending 时每 15 s 重探。真实网络下的延迟未测（本轮为本地 headless）。
- 模型文件只在选中该站时加载，切站时 dispose；`26 站 hero 轮换` 由 Playwright 逐站新开页面（每个页面只加载一个 GLB）实测，没有在同一页面一次加载 26 个 GLB。
- 章节索引的「已上线」以 `layout` 是否存在为准；若 layout 已写但 GLB 尚未到，点进去会进入 `PilotViewer` 的 error 状态（R2 已有错误兜底），等 GLB 落盘后刷新即可；本轮最终 26 站 layout + GLB 均在同一轮就绪。
- `m2-1440-heroes-26.jpg` 为默认机位（多数为 `hero`，少数默认机位可能另有命名）；机位原图在 `.tmp/m2-heroes/`。
- 前一轮 R2 的已知限制仍适用：DEM 30 m 级、控制点未全域校正、中心线 OSM 量测、艺术复原声明等（见 README「模型边界」）。

## 8. 验收对照（task-26）

- [x] 首页从 3 个样板扩展为 26 站（25 站红门御道 + 岱庙），`data/v2/landmarks.seed.json` 顺序与章节。
- [x] 四章分组索引 + 全 26 站 selector；上一景/下一景；键盘可切换。
- [x] 每站 `public/v2/layout/<id>.json` + 该 layout 的 GLB 走既有检视台；新 23 站在 `v2/models/landmarks/<id>.glb`。
- [x] 内容回退 `data/stops.json`（description/history/highlights/tips/sources/quote + 实景图），R2 三站保留 pilotContent。
- [x] 待上线 graceful：精雕中 + 自动探测 + 15 s 轮询 + 手动刷新；落盘后自动点亮；`data/stops.json` 内容照常可读。
- [x] 文案「全山25景」无 v2 / M1 / v1 / preview；全 26 站 visible text 扫描 0 命中。
- [x] typecheck / build / 1440 与 390 截图 / console 0 / 26 站 hero 轮换。
- [ ] 用户验收全山25景（不属本任务）。
