# M11-C1 关帝庙 → 红门宫 244.9 m 双侧古风商铺街（task-54）

> 状态：**完成**（timebox 交付）。独立 v3 资产 + 本地 three.js 查看页 + 截图 + 碰撞 + 文档；**未接入运行时**，未改 v2 / M10 任何资产。
> 快速入口：[`public/v3/street/index.html`](../public/v3/street/index.html)（Vite 4174 → `/v3/street/index.html`）·
> 主截图 [m11-street-1440.png](screenshots/m11-street-1440.png)（1440×900）·
> manifest [street-manifest.json](../public/v3/street/street-manifest.json) ·
> 复现 `node scripts/v3/build-street.mjs`（< 2 s）。

## 0. TL;DR

| 项 | 结果 |
|---|---|
| 走廊 | 关帝庙 s=1652.6 → 红门宫 s=1897.5，**244.9 m**；沿用 `data/v2/geo/hongmen-centerline.json`，s=累计米，世界 x=east / y=高程 / z=south |
| 缺环 | **1682–1801 = 119 m 双侧 100% 连续街面**：28 开间/侧 × 4.25 m = **56 个铺面**，无空档 |
| 全段 | **104 个开间**（52/侧；2 层 38 + 1 层 66），7 段 run；4 处门户留洞 |
| 断面 | 步行街 **5.4 m**（|lat|≤2.7）；前檐退线 **2.8 m**（立面 |lat|=5.5）；街宽 11.0 m；铺深 6.5–9.95 m；檐口 3.2 / 5.55 m，屋脊约 4.8 / 7.2 m |
| 连续街面 | **缺环 100%（双侧）**；全段 244.9 m：**双侧 86.2%**、至少一侧 **93.12%**；可建街面（244.9 − 门户 16.85 − 回弯左侧留空 16.94 = 211.11 m）**100%** |
| 几何 | `street-full.glb` **13.89 MB / 252,216 verts / 125,164 tris**；`street-gap-1682-1801.glb` **8.06 MB / 134,544 verts / 67,048 tris**；9 材质（5 张程序纹理 + 16 格汉字招牌 atlas + 纯顶点色）|
| 碰撞 | `street-colliders.json` **457** 个有向盒（bay 104 / step 208 / post 86 / stall 47 / bollard 12）；gap 版 258 个；4 处门户 `openings` 全开 |
| 通道 QA | 沿 s 每 0.5 m × 5 横向 × 3 高度采样：**0 次命中**；最近碰撞体距步行道边缘 **0.311 m**（step-R-35） |
| 截图 | 5 张 1440×900：街景 / 俯瞰 / 商铺近景 / 一天门坊开口 / 碰撞体线框（见 §6）；r5b 另加 m11r5b-* 9 张（§10） |
| 改动 | 仅 `scripts/v3/street*`、`public/v3/street/*`、`docs/v2/M11_STREET.md`、`docs/v2/screenshots/m11-street-1440*.png`；v2/M10 只读，未动 |

## 1. 交付文件

| 文件 | 说明 |
|---|---|
| `public/v3/street/street-full.glb` | 全段 244.9 m，双侧 104 开间（缺环 56 + 其余 48）；world 坐标烘焙；1 mesh / 9 primitive / 9 材质，全部纹理内嵌 |
| `public/v3/street/street-gap-1682-1801.glb` | **仅缺环 119 m**，双侧 56 个铺面（可直接接入）；含铺地/灯串/背景树 |
| `public/v3/street/street-layout.json` | 全 104 开间（s0/s1、sCenter、center、yawRad、depthM、typeId、storeys、inGap、awning/stall）、runs、portals、coverage、exclusions、views、kit/material 元数据 |
| `public/v3/street/street-colliders.json` | 全段碰撞：`colliders[]`（OBB + aabb）、`lane` 折线（1 m）、`openings[]` 门户、`validation`、`counts` |
| `public/v3/street/street-colliders-gap.json` | 缺环版碰撞（258 盒，`bay` 56 / `step` 112 / `post` 60 / `stall` 30） |
| `public/v3/street/street-manifest.json` | 总清单：计数、文件字节、validation、views、截图、checks |
| `public/v3/street/index.html` + `three.module.js`/`three.core.js` | 本地 three.js 查看页（手写 GLB 解析，无 CDN）；5 机位 + 碰撞线框开关 + 拖拽/滚轮 |
| `public/v3/street/textures/` | `paving / wood / plaster / rooftile / window .png`（纯 Node 程序生成）+ `signs-atlas.png`（4×4，8 横匾 + 8 招幌） |
| `scripts/v3/build-street.mjs` | 可复现 builder：读中心线 → layout → 几何 → GLB → 碰撞 → 校验 → manifest |
| `scripts/v3/street-kit.mjs` | **可复用 kit**：`StreetBuilder`（quad/box/有向碰撞）、8 个店型 `SHOP_TYPES`、`addBay`、`addPaving`、`addGroundSkirt`、`addLanternString`、`addTree`、`addBollard` |
| `scripts/v3/street-textures.mjs` | 零依赖 PNG 编码 + 程序纹理 |
| `scripts/v3/street-sign-atlas.mjs` | 招牌/招幌 atlas 生成（dev-time Playwright，已 checkout PNG，主构建不依赖） |
| `scripts/v3/street-shot.mjs` | 1440×900 Playwright 截图脚本（要 4174 的 Vite，与其它 M11 截图一致） |

## 2. 坐标与断面

- 世界坐标：`x=east, y=elevation(m asl), z=south`；s = `hongmen-centerline.json.cumulativeM` 线性插值；高程直接取中心线 y。
  段首 s=1652.6 y≈229.00、段尾 s=1897.5 y≈243.00，+14.0 m，均坡 5.7%。逐开间取 `centerAt(sCenter).y` 作为 `groundY`，铺地沿中心线连续坡降，铺面做 0.10 / 0.22 m 两级石阶与 0.22 m 台基。
- 开间本地系（`bayLocal`）：+X 沿该开间弦线（上坡方向）、+Y 上、+Z 行走方向右手侧；`yawRad = atan2(-tz, tx)` = three.js `rotation.y`。
- 断面（米）：|lat| ≤ 2.7 步行道（5.4 m，微拱 0.045）；2.7–5.5 前场+石阶/摊棚/遮阳篷（退线 2.8 m）；立面 |lat| = 5.5；铺深 6.5–9.95 → 外沿 |lat| 12–15.5；总街宽 11.0 m。
- 1 层：檐口 3.20、脊 4.75–4.97；2 层：腰檐 3.26→3.80、上檐 5.55、脊 7.17–7.37。悬山/硬山双坡瓦顶：檐角起翘 0.36 m、抬升瓦垄、脊梁+吻兽、山墙抹灰。

## 3. 开间 / 连续街面 / 门户

| run | s 区间 | 长度 | 开间/侧 | 备注 |
|---|---|---|---|---|
| r0 | 1652.6–1682.0 | 29.4 | 7 @4.20 | 关帝庙前段；与 v2 guandimiao 重叠（新前檐，可替换） |
| **r1** | **1682.0–1801.0** | **119.0** | **28 @4.25** | **缺环**：双侧 56 面，100% 连续；这是本次核心 |
| r2 | 1801.0–1825.075 | 24.075 | 6 @4.0125 | 缺环尾→一天门坊前；中心线折点，斜开间关闭摊棚（见 §5） |
| r3 | 1828.925–1841.85 | 12.925 | 3 @4.308 | 一天门坊 ↔ 孔子登临处坊 之间 |
| r4 | 1846.15–1859.15 | 13.0 | 3 @4.333 | 孔子登临处坊 ↔ 天阶坊 之间 |
| r5 | 1862.85–1892.5 | 29.65 | 右 7 / 左 3 | 天阶坊→红门拱洞前；**红门宫回弯段**左 4 开间留空（见 §5） |

门户净空（中心线 s，来自 M11_CORRIDOR_PLAN §5；清除范围 = 坊宽/2 + 0.6 m，或红门拱洞 11 m 深）：

| 门户 | s | 坊宽×高 | 清除 s 区间 | 宽 | 校验 |
|---|---|---|---|---|---|
| 一天门坊 | 1827 | 2.65×2.8 | 1825.075–1828.925 | 3.85 | 无开间、无 lane 碰撞 → open |
| 孔子登临处坊 | 1844 | 3.1×3.1 | 1841.85–1846.15 | 4.30 | open |
| 天阶坊 | 1861 | 2.5×2.8 | 1859.15–1862.85 | 3.70 | open |
| 红门拱洞 | 1898 | 2.95×2.6（深 11 m） | 1892.5–1897.5 | 5.00 | 街面在 1892.5 提前收口 → open |

门户留洞两端（除红门拱洞外）放 0.44×1.2 m 石墩（`bollard`，|lat|=5.0，属碰撞），共 12 个，洞口处街面铺地与 5.4 m 步行道连续、无任何 collider。

**覆盖口径（都在 manifest.coverage 里，可复核）：**
- gap [1682,1801]：**双侧 100%**（28+28 开间，56 面，无缺口）。
- 全段 244.9 m：双侧 86.20%（211.11 m）；至少一侧 93.12%（228.05 m）；未覆盖段 = 4 个门户净空 16.85 m + 回弯左留空 16.94 m。
- 可建街面 = 244.9 − 16.85 − 16.94 = **211.11 m → 100%（≥90%）**。`continuousFrontageOver90Pct: true`。

## 4. 古风街 kit（8 店型，可复用）

`SHOP_TYPES`（`street-kit.mjs`）：
茶肆（1F，匾「泰山女儿茶」/幌「女儿茶」，遮阳篷+摊）、客栈（2F，红门客栈）、煎饼铺（1F，煎饼卷大葱）、山货铺（1F）、香客驿站（2F）、酸梅汤（1F）、鲁味小馆（2F，鲁味小馆）、老面馆（1F，泰山老字号）。

每个开间（`addBay`）默认包含：
- **立面**：木裙板 + 灰泥墙 + 两扇木格窗（发光窗纸 + 木框/竖棂）+ 双扇格扇门 + 门框/门槛 + 匾额（4×4 atlas 横匾：黑漆金字金边）+ 立柱（朱红）+ 柱础 + 青绿额枋 + 金色线脚 + 5 组斗拱式托木 + 檐下封板 + 垂招幌（布幌，带木杆/流苏）；
- **檐下**：每开间 2 只朱红灯笼（椭球 8×4 段 + 金帽 + 穗，emissive）；9 串过街灯笼绳（16 段悬链、每串 5 只，最低净高约 2.7 m、不设碰撞）；
- **屋顶**：双坡瓦顶（檐角起翘 0.36 m、11+ 瓦垄、檐口封檐板、脊梁、吻兽、山墙）；
- **2 层**：腰檐 + 上层灰泥墙 + 3 扇格窗 + 木栏杆 + 上檐 + 更高屋脊；
- **前场**：两级石阶、台基、路缘石；部分店型有彩条布遮阳篷（9 条 + 垂帘 + 2 立柱）与摊桌（1.72×0.62、6 件货物、4 柱小布棚）；
- **后景**：每 13–16 m 一对松柏（3 层锥树，共 32 棵）、26 m 宽土坡裙边（`addGroundSkirt`）。

组成计数（manifest.summary.composition）：匾 104 / 招幌 104 / 灯笼 208 + 灯串 9×5 / 遮阳篷 43 / 摊 47（另有 7 个斜开间 & 回弯段 4 处不放摊）/ 树 32 / 石墩 12。
材质 9 种：paving、wood、plaster、roof、sign(atlas)、window(emissive)、flat、cloth、warm(emissive) — 全部双面 + 顶点色；贴图内嵌 GLB（5 程序 PNG + 招牌 atlas）。
**复用**：换中心线 s 区间只需重设 `S_START/S_END/portal` 与 runs；`addBay(builder, bayLayout)` 可单开间调用；`street-gap-1682-1801.glb` 即同一 kit 的 119 m 子集。

## 5. 两个必须知道的几何例外（诚实披露）

1. **红门宫前回弯段 / switchback**：OSM 中心线在 s 1877–1904 打了一个发卡弯（s 1871–1895 两段中心线最近仅 ~4.8 m，< 5.4 m = 2×2.7 步行道宽），**内侧（左）不可能再排双侧铺面**——否则建筑必压对向步行道。
   处理：**左列 L-49…L-52（1871.32–1888.26，16.94 m）留空**，右列 7 开间照常（外侧，lane 采样 0 命中），左列 L-47/48/53 保留；该段不放摊/遮阳。
   指标因此诚实写成：缺环 100% 双侧；全段双侧 86.2%、至少一侧 93.1%、可建街面 100%。**如果只看「双侧 ≥90%」一个数会不达标**——这是中心线几何本身造成的，不能靠假街区硬填；`layout.exclusions` 与 `coverage.uncoveredBoth` 有区间与原因。
2. **斜开间**（中心线折点，弦线偏差 >0.5 m：L/R-35、36、37 与 50、53 等）：本地弦框架下摊棚/遮阳立柱可能探入步行道，已对这些开间**关掉摊/遮阳**（`chordDeviationM` 写入 layout）；建筑本体/台阶仍安全（见 §7）。这影响 7 摊、约 5 篷，不影响街面连续。

**与 v2 模型的关系**：本资产独立，不与 v2/LOD0 合批；v2 的 hongmengong 模型 portal 世界坐标投影到中心线时横向偏离 20–30 m（回弯导致），因此门户留洞按任务/计划的 **中心线 s（1827/1844/1861/1898）** 开；红线真实石坊/拱洞模型不在此 GLB 内。1652–1682 与 1801–1897.5 与 v2 覆盖范围重叠（这是「全段」要求），将来接入时要按 run 选择新街/旧模型。

## 6. 查看与截图（1440×900）

- 启动：仓库已有 4174 的 Vite（`public/` 可直接访问）→ `http://127.0.0.1:4174/v3/street/index.html`。
  或 `node scripts/v3/street-shot.mjs` 重新截 5 张图（Playwright + 本机 chromium，路径同其它 M11 截图脚本）。
- 页面：手写 GLB loader + ACES + 2048 阴影 + 渐变天穹；5 机位（`?view=street|aerial|shop|portal-yitianmen|portal-hongmen`）；
  `?debug=1` 或右上勾选显示 457 个碰撞 OBB 与 4 个门户绿色线框；拖拽环视、滚轮沿街前进。
- 截图：
  - `docs/v2/screenshots/m11-street-1440.png` — 主图：站在缺环 s≈1685.5 车行道中，向 1742 上坡看（双侧 56 面、石阶、招牌、灯笼、遮阳篷、摊、松柏、远山）
  - `m11-street-1440-aerial.png` — 全段 244.9 m 俯瞰（双侧屋脊线/缺环连续/回弯留空可见）
  - `m11-street-1440-shop.png` — 商铺近景（匾额「鲁味小馆」、格窗、招幌、石阶、摊）
  - `m11-street-1440-portal.png` — 一天门坊开口 s=1827 留洞
  - `m11-street-1440-colliders.png` — 碰撞盒 + 门户线框图（debug）

![m11-street-1440](screenshots/m11-street-1440.png)
![m11-street-1440-aerial](screenshots/m11-street-1440-aerial.png)

## 7. 碰撞 / 物理 JSON 与 QA

结构（`street-colliders.json`，schema `m11-c1-street-colliders-1.0`）：
```jsonc
{ "frame": {...}, "lane": { "halfWidthM": 2.7, "points": [[s,x,y,z,tx,tz], ...] },
  "openings": [{ id, name, sCenter, clearanceS, portalWidthM, portalHeightM, clearWidthM, clearHeightM,
                 lateralClearM: [-2.7, 2.7], worldCenter, yawRad, passable: true }],
  "colliders": [{ id, kind: "bay|step|stall|post|bollard", bayId, side, center:[x,y,z],
                  halfExtents:[hx,hy,hz], yawRad, aabb:{min,max}, ... }],
  "counts": { total: 457, byKind: { bay:104, step:208, post:86, stall:47, bollard:12 } },
  "validation": {...} }
```
- Rapier：`ColliderDesc.cuboid(hx,hy,hz).setTranslation(cx,cy,cz).setRotation(quatFromY(yawRad))`（yaw = three.js rotation.y；box 本地 +X 沿开间弦线、+Z 右手侧）。
- 每开间：`bay`（全深体块，檐高 3.2 / 5.55，104 个）+ 2 个 `step`（0.72/0.40 m 进深、0.10/0.22 m 高，208 个）；`stall` 47；遮阳篷立柱 `post` 86；门户石墩 `bollard` 12。
- **openings 不做实体盒**；`lane` 提供 1 m 步道中心线（x,y,z,tx,tz，|lat|≤2.7 可行走，路缘/石阶/摊全在外）。
- QA（`build-street.mjs` 每次构建自动跑并写 manifest.validation）：
  - 步行道采样：s 步 0.5 m × lat `-2.7,-1.5,0,1.5,2.7` × h `0.15,0.9,1.6` = 7,350 点 → **0 命中**（全段 & gap）；
  - 步行道边缘到最近 collider：**0.311 m**（`step-R-35-step-lo`；stall 内沿 3.49+，立柱 ≥4.4，bollard 4.78，石阶 4.78）；
  - 4 个门户 clear 区间内：0 个开间重叠 + 0 lane 命中 = **全部 open**；
  - GLB 回读三角形数与构建数一致（125,164 full / 67,048 gap）；
  - 坐标全 finite（构建时断言，防 NaN 出 GLB）。
- 限制：只有地面以上步行碰撞；屋顶/灯笼/灯串/招幌不做碰撞（灯串最低 ~2.7 m，仅在步道上方）；没有 navmesh / 台阶 slope 特殊处理（0.10/0.22 两级普通盒，可由角色 step height 覆盖）。

## 8. 复现

```powershell
cd D:\project\opensource\shuyou-taishan
node scripts/v3/street-sign-atlas.mjs   # 仅当要重画招牌 atlas（Playwright，已提交 PNG）
node scripts/v3/build-street.mjs        # 约 1–2 s：GLB + layout + colliders + manifest + textures
node scripts/v3/street-shot.mjs         # 需 4174 Vite（同其它 M11 截图）
```

`build-street.mjs` 输入只读：`data/v2/geo/hongmen-centerline.json`；常量 `S_START/S_END/GAP0/GAP1/PORTALS/RUN_LABELS` 均在文件头部。
重新生成会覆盖 `public/v3/street/*` 与 `street-manifest.json`（`generatedAt` 变）。`README.md` 也在输出里。

## 9. 局限 / 后续

- **设计级 procedural，不是测绘**：店铺数/立面/招牌/招幌/店名/树/摊为古风街市设计语言；无 244.9 m 实测建筑清单、无真实店名考证（招牌文本为风物文案，非文物匾文）。
- 与 v2 的 portal 世界坐标偏移与自交回弯见 §5；v2 hongmengong 模型内已有石坊/拱洞，本 GLB 不含这些；接入时要决定新旧替换 & 隐藏哪些 v2 节点。
- 街面 elevation 跟中心线 5.7% 连续坡；开间地坪为水平台基（每开间用中点高程）→ 相邻铺面台基差 ~0.24 m；台阶/台基是设计处理，未做逐铺无障碍坡道。
- 没有碰撞与可走性以外的美术资产落盘图集（贴图小、程序化）；夜间灯光不是独立模式（emissive 窗纸 + 灯笼在 ACES 下泛暖）。
- 未做 LOD / 未做动画 / 未接 runtime（按任务）；`street-layout.json` 的 `views` 可用于将来到 `#/hike`/新游戏相机。
- 本次已用真实 lane 采样修掉：摊/篷在斜开间探入步道（删 7 摊 5 篷）、回弯左列 4 开间压步道（删 4 开间）、红门拱洞石墩落回弯道（取消该洞石墩）、NaN 宽深别名 bug。

## 10. M11 r5b 统一走廊遮挡修复（task-64，2026-12-19）

统一 corridor streaming 中，沿中心线视线在 s1652 / 1760 / 1800 / 1880 四处被挡（s1700 干净）。逐项 A/B（Playwright 路由拦截 / 隐藏图层 / 几何 raycast 归属）后确认是**三类不同来源**，street 修复与剩余 runtime 项如下；完整数据见 [street-r5b-qa.json](../public/v3/street/street-r5b-qa.json) 与 docs/v2/screenshots/m11r5b-*。

| s | 来源 | 修复 | 证据 |
|---|---|---|---|
| 1652 | **非 street**：unified station layer（guandimiao/hongmengong LOD1/LOD0） | grand-world r5b site-layer fix（已落地）；street 无需改 | m11r5b-runtime-1652.png（已干净） |
| 1760 | **v2/world/trail.glb**（unified trail 网格）三角楔形；+ street 低灯笼串 s1758（dy 1.93–2.81） | street：**1F-1F 灯笼串跳过**（1758、1836；9→7 串）；trail 需在 streetStreamOn 时隐藏（同 corridor chunk 生命周期，**不在 street 文件**） | with-trail vs notrail 对比 |
| 1800 | street 高弦偏差开间：L/R-35（dev 1.338）、L/R-36（1.315）、L-37、R-34、R-37 弦框把立面/屋顶带进 lane；+ unified trail 顶梁 | street：11 个开间按世界 xz 平移到 lane 净空（RELOC，写回 center；104 开间/457 OBB/s 区间不变）；trail 仍需隐藏 | with-trail vs notrail |
| 1880 | street 回弯段：R-50..R-53 / L-53 弦框错位；**ground skirt 高位支腿**在低支路上方 3 m 形成黑色“屋顶”；1 棵树（lat 20+）落到另一支路 | street：同一 RELOC 平移；**s>1862.85 不再生成 ground skirt**；skirt 四边形距任一段中线<3.4 m 即丢弃；树距任一段中线<6.5 m 即丢弃（32→30） | m11r5b-runtime-1880.png / streetonly-1880.png |

**street 改动（scripts/v3/build-street.mjs、street-kit.mjs；构建时间 ~2 s）**
- RELOC 表（米，世界 xz）：L-35 [-0.9,0.4]，L-36 [-0.9,0.4]，L-37 [-1.8,0.8]，R-34 [2,0]，R-35 [2,0]，R-36 [1,0]，R-49 [0.9,0.4]，R-50 [1,0]，R-51 [1.4,-1.4]，R-52 [4.9,-4.9]，R-53 [5.7,-5.7]；写回 bay.center → 碰撞 OBB 自动跟随（并写进 layout.relocatedM）。
- 灯笼串：`max(eaveL, eaveR) < 4.5` 时跳过 → 去掉 1758/1836；剩余 7 串（1873/1886 原本因左侧无 bay 已跳过）。
- ground skirt：`addGroundSkirt` 只建到 s≤1862.85（回弯段不建）；其余四边形按 17×5 双向采样，若距任意中线 <3.4 m 就丢弃（`kept/dropped` 统计）。
- 树：放置前 `centerlineDist(x,z,s,40) < 6.5` 丢弃 → 32→30。
- **QA 保持**：104 开间（52/侧；gap 56 面）、coverage 不变（gap 100% 双侧；全段双侧 86.2% / 至少一侧 93.12% / 可建街面 100%）、碰撞 **457**（step 208 / bay 104 / post 86 / stall 47 / bollard 12）、4 门户 open、lane 采样 0 命中；min lane-edge→collider 0.723 m（stall-R-02）。
- 新 GLB：street-full **13,763,184 B / 248,574 verts / 123,868 tris**；gap **8,016,552 B / 66,574 tris**。layout 增加 `relocatedM`、`chordDeviationM` 字段。

**仍待 grand-world/runtime（不在 street 写权限内）**
- 统一 corridor 下 `v2/world/trail.glb`（UnifiedTrail）没有随 street 流隐藏：它正是 1760 的巨型黑楔与 1800 的顶梁。A/B：仅阻断 trail.glb（保留站点图层）后，1760/1800 完全干净（m11r5b-runtime-1760-notrail.png / -1800-notrail.png）。建议 `syncWorldStreams`/`streamStreetSet` 在 streetStreamOn 时把 trailRoot.visible=false（离开恢复），与 corridor chunk 一致。
- s1880 现在视野打开（天空/山脊可见；右侧白色山墙为 R-49 山墙，属街面建筑边角）；回弯段为单侧街，可接受。
**r5c 收尾验证（2026-12-19）**：grand-world 已落地 trail 隐藏（`HikePhysicsPage.tsx` ~431–434：`stage.scene.getObjectByName("UnifiedTrail").visible = !streetStreamOn`）。两方修复合并后重跑 unified corridor s=1652/1700/1760/1800/1880：**5 处全部干净**（final: `m11r5b-runtime-1652/1700/1760/1800/1880.png`；s1880 右侧白墙为 R-49 山墙，属街面建筑边角）。task-64 关闭。
