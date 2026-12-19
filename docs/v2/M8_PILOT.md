# M8-4 · #/pilot/<id> 统一世界内取景（home-restore）

状态：**已交付**（2026-12-19，branch v2，task-43）。`#/pilot/<id>` 不再挂载 `PilotPanel` / `PilotViewer`，三维区改为首页同一套 `GrandWorld`（unified manifest + 26 站 LOD / trail），以 `selectedId=<id>` 聚焦该站；故事 / 到访小贴士 / 实景照片 / 上一处下一处保留。

关联：[`M8_PLAN.md`](M8_PLAN.md) · [`M8_RUNTIME.md`](M8_RUNTIME.md) · [`M8_WORLD_ASSETS.md`](M8_WORLD_ASSETS.md) · [`M8_PLACEMENT.md`](M8_PLACEMENT.md) · [`M8_TOUR.md`](M8_TOUR.md)

## 写入范围

仅改 2 个源文件 + 本文 + 截图：

| 文件 | 变化 |
| --- | --- |
| `src/pages/PilotPage.tsx` | 重写：统一世界 hero（GrandWorld focused）+ 故事 / 贴士 / 照片 / pager / CTA |
| `src/styles/pilot-page.css` | 重写：`pl-world*` hero、`pl-story*`、`pl-visit*`、`pl-photos*`、pager / CTA 响应式（1440 / 390） |
| `docs/v2/screenshots/m8-pilot-*.png` | 12 张（8 张 1440 + 4 张 390，见下表） |
| `docs/v2/M8_PILOT.md` | 本文 |

未改 `App.tsx` / `hash.ts` / `src/v2/grand/**` / `src/v2/unified/**` / `src/v2/tour/**` / README。`PilotPage` 仍由 `App` 以 `<PilotPage pilotId={route.pilotId ?? 'daimiao'} />` 挂载（同一个实例随 pilotId prop 变化），既有 `#/pilot/<id>` 深链与 `document.title` 逻辑不变。

## 页面结构

1. **同一世界 hero（`.pl-world`，88svh）**
   - `<GrandWorld world terrain terrainCorners landmarks routeLine selectedId={pilotId} view={null} mood={mood} onSelect={handleSelect} attribution={false} />`，占满全屏，`pl-world__stage` 为同一 canvas。
   - 覆盖层：面包屑（泰山全景 / 景点志 / 本站）、右上「同一座泰山 · 三维实景」胶囊 + 晨岚 / 晴昼 / 夕照 mood 切换（受控 `mood`）、`红门御道 · 章 · 第 n / 26 站`、`h1 站名` + 英文名 + 一句简介 + 海拔 / 类型 / 建议停留。
   - 行动：`读这一站的故事`（平滑滚到 `#pl-story`）、`展开全山`（`#/` 全山视角）。
   - 右下：`上一处` / `下一处` step 卡（显示相邻站序与名）；小字「拖动旋转 · 滚轮缩放 · 点击山间标记继续前行」。
   - `view={null}`：不设预设视角，因此首屏聚焦不会误触发 `onViewChange`；用户可自由旋转 / 缩放 / 平移。
2. **胜迹故事（`.pl-story`，纸色）** — `parsePilotProse` 的标题 + 段落（首字下沉）+ 引文 + 看点（`pl-facts` 两列）+ 来源链接；右侧 `VISIT · 到访小贴士` 深色卡（海拔 / 顺位 / 章节 / 所在 + 参观提示 + 艺术化呈现说明）。
   - 内容来源：`data.pilotContent[pilotId]`（daimiao / hongmengong / shibapan）；其余 23 站以 `data/stops.json` 的 description / history / highlights / tips / quote / sources 构造 `PilotContentRecord` 兜底（M4 版仅显示一句 blurb，本轮补回完整景点志文案）。
3. **实景照片（`.pl-photos`，暗色）** — 大图 + 3 列缩略图切换、序号、说明、来源链接；优先 `public/v2/layout/<id>.json` 的 `references`，加载中/缺失回退到 `stops.json` 的实景图。无照片的站（7 个：daizongfang / wanxianlou / huimaling / kuaihuosanli / duisongshan / tianjie / wuyueduzun）整段不渲染。
4. **pager + CTA** — 底部上一处 / 下一处（同 `#/pilot/<id>` 路由）；CTA「在红门朝圣中停靠」→ `#/tour?stop=<id>`、「返回全山」→ `#/`、「景点志」→ `#/atlas?stop=<id>`。

## 与 GrandWorld 的配合

- **首屏聚焦**：首次挂载直接传 `selectedId={pilotId}`；GrandWorld 在 unified 资产就绪、stage 建好后执行 `runtime.focusStation(selectedRef.current, true)`（即时 pose，无 fly）。实测 `data-grand-detail=<id>`、`data-grand-detail-state=ready`、`data-grand-lod0` 含 owner。
- **上一处 / 下一处 = 同一 world 内飞过去**：只改 `pilotId` prop → `selectedId` 变化 → `GrandWorld` 的 `[selected]` effect `focusStation(newId)`（1.6 s 相机 tween），不 rebuild stage、不重新下载 23 个 LOD1。PilotPage 不 key GrandWorld。实测 `window.__grandWorld` 引用与 canvas 均不变；相机逐步移动（见验证）。
- **`onSelect`**：`handleSelect(id)` — 若 `id && id !== pilotId` → `navigate('/pilot/' + id)`；`null`（再点已选中标记）no-op，保持当前站聚焦。
- **alias 站**（shengxianfang / nantianmen → shibapan，yitianmen → hongmengong）：`selectedId` 仍是 alias id，GrandWorld 的 manifest focus 会把相机带到 alias 的 layout 机位，`data-grand-detail=<alias>`，`data-grand-lod0` 为 owner 几何。
- `attribution={false}`：同首页，版权署名在全局页脚（Esri / Maxar / Earthstar Geographics · SRTM / AWS Terrain Tiles）。
- 数据加载前显示 `.pl-world__placeholder`；`data.loading` 时显示「正在展开同一座泰山…」；`data.error` 时显示重试卡（`data.reload`）。

## 验证（2026-12-19，最终 manifest / shibapan LOD0 8:32 之后）

- `npx tsc --noEmit` → 0；`npm run build` → 通过（`index-8M4weMGg.css` / `index-C7VvOuEm.js`）；`node scripts/v2/world-assets/validate.mjs` → 28,281 checks / 0 fail。
- 生产 preview（4175）`#/pilot/shibapan`：`data-grand-unified=1`、`trail=ready`、`lod1=23/23`、`lod0=shibapan,duisongshan`、`detail=shibapan`、`detail-state=ready`；h1 十八盘；canvas 1；thumbs 6；console error 0；点 `下一处` → `#/pilot/shengxianfang` / h1 升仙坊。
- **26/26 全站 sweep**（同一页面顺次 `#/pilot/<id>`，等待 `detail=id` + `detail-state=ready` + `lod0` 含 owner）：26/26 通过，全部 `h1` 与站名一致，每站 2 段故事，console error 0；无照片的 7 站恰为 validate 报告缺图的 7 站；alias 站 lod0 映射正确（yitianmen→hongmengong，shengxianfang/nantianmen→shibapan）。
- **首屏初始聚焦**（不是点标记触发）：直接打开 `#/pilot/shibapan` 即 `data-grand-detail=shibapan`、state ready、`lod0` 含 shibapan（`#/pilot/daimiao` 同理 `lod0=daimiao`）。
- **同一实例 flight**：`#/pilot/shibapan` → 下一处 `#/pilot/shengxianfang`：`window.__gwRef === window.__grandWorld` 为 true，同一 canvas；相机 `[-1779,1535,-5980]` → 350ms `[-1796,1528,-5986]` → 850ms `[-2084,1421,-6358]` → 1750ms `[-2308,1344,-6641]`（1.6s 缓动，非瞬切）。
- **marker onSelect**：`#/pilot/shibapan` 视图中点 `.gw-marker[data-anchor-id=tianjie]` → `#/pilot/tianjie`，h1 天街，`detail-state=ready`（`data-grand-lod0` 含 tianjie）。
- **没有本地独立 viewer**：pilot 页面 DOM 中 `.v2-pview` / `.v2-pilot` / `.v2-pilothead` 计数 0，`.gw-root canvas` = 1 —— 独立的 `PilotViewer` 画面已不存在。
- **禁词扫描**（`模型档案|建模|精雕|三角面|tris|layout|机位|数据卡|DATA CARD|1:1|尺度与数据|M1|v2|v1|preview`）：`#/pilot/shibapan` 正文命中 0。
- **390×844**：`scrollWidth === innerWidth === 390`；hero、story、photos、daimiao 截图通过；console error 0。

## 截图（`docs/v2/screenshots/`）

| 文件 | 内容 |
| --- | --- |
| `m8-pilot-1440-shibapan.png` | 十八盘 · 统一世界聚焦 hero |
| `m8-pilot-1440-daimiao.png` | 岱庙 · 统一世界聚焦 hero |
| `m8-pilot-1440-bixiaci.png` | 碧霞祠 · 统一世界聚焦 hero |
| `m8-pilot-1440-shengxianfang.png` | 点「下一处」飞行后的升仙坊（alias → shibapan LOD0） |
| `m8-pilot-1440-story.png` | 十八盘 · STORY（纸色） |
| `m8-pilot-1440-daimiao-story.png` | 岱庙 · STORY |
| `m8-pilot-1440-photos.png` | 十八盘 · PHOTOS |
| `m8-pilot-1440-shibapan-full.png` | 十八盘整页（hero → story → photos → pager → CTA → footer） |
| `m8-pilot-390-shibapan.png` | 390 · 十八盘 hero |
| `m8-pilot-390-daimiao.png` | 390 · 岱庙 hero |
| `m8-pilot-390-story.png` | 390 · 十八盘 STORY |
| `m8-pilot-390-photos.png` | 390 · 十八盘 PHOTOS |

## 已知边界 / 交接

- `PilotPanel.tsx` / `PilotViewer.tsx` / `PilotPending.tsx` 在本轮之后已无任何页面引用（仅相互引用）。按 task-43 写范围未删除；建议收尾清理时由 lead 删除（含 `WALK/TOUR` 已经删掉的 StopStage 一并清）。
- alias 站（升仙坊 / 南天门 / 一山门）聚焦到 owner（十八盘 / 红门宫）清理后 LOD0 的 alias 机位；world-builder 在 8:32 收窄 shibapan LOD0 后 `m8-pilot-1440-shengxianfang.png` 干净、无悬浮碎石；如后续更换 LOD0 需复拍此站。
- 7 站无实景照片（数据本身缺图）：`daizongfang` / `wanxianlou` / `huimaling` / `kuaihuosanli` / `duisongshan` / `tianjie` / `wuyueduzun`；照片段自动省略，不影响其它内容。
- 该站世界聚焦（`layout hero` 世界机位）不是全山视角；要回全山：视角按钮在首页，本页「展开全山」→ `#/`。页内 `view={null}` 无预设切换，可拖动旋转 / 滚轮缩放；点标记飞行是「同一座山」里的自由探索。
- `#/pilot/<id>` 的 `document.title` 仍是 `<站名> · 数游泰山`；story / photos 文案来自既有内容数据，本轮未改数据文件。