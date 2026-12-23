# W36 · content-route-life — 内容密度 ≥3/100m、支线 2→10、门洞 20/20、桥、沿线内容

> task-153 · owner **content-route-life** · 2026-12-21 · 状态：**PASS（设计级内容 + audit + W42-03 runtime wiring，见 §11）**；world 层由 W39 重绑
> 证据：`evidence/pano-w36/` · 输入/产物：`world-src/gameplay/w36-route-life.*`、`world-src/content/w36-*`、`world-src/route-audit/{portal-clearance,route-bridges}.json`
> world contentHash：**b96bf9bae2acf55e**（W39 W42 rebuild 后；W36 期间为 b377130bda375cf6）· app.ts sha256 **cb72b09b…**（含 W36 wiring）· 见 §11 冻结快照

## 0. 结论一览

| 指标 | W36 前（baseline） | W36 后（final） | 判定 |
|---|---|---|---|
| 内容密度 · 可感知点账本（see/hear/do/keep） | 415 点 · 均值 4.20/100m · **282/393 个 100m 滑窗 <3** · min 0 | **769 点 · 7.78/100m · 0/393 窗 <3 · min 3** | **PASS** |
| 内容密度 · conformance 旧口径（interactions only） | **67 / 98.87 百m = 0.68**（复算一致） | **364 / 98.87 = 3.68** · 0/393 窗 <3 · min 3 | **PASS** |
| 支线 | 2（`cslice.side.tea`、`cslice.side.market`） | **10**（+8 新：松石铭记 / 等一场日出 / 听泉辨水 / 寻诗摩崖 / 五松认名 / 晨钟暮鼓 / 红门街市·灯笼帖 / 岱顶留影）· **可玩 11 distinct（§11）** | **PASS** |
| 门洞 portal | 4/20 audited | **20/20** 行数据集 + static union 碰撞 probe 全 pass（4 street-audited + 16 union-static-probe；**非 20/20 走测**，见 §4） | **PASS（数据+静态探针）** |
| 桥 route bridge feature | 0 数据 | **2/2**：云步桥桥面、经石峪漱玉桥（示意）—— deck 连续/不挡/净宽 probe pass；**rail 未建模** | **PASS（静态探针）** |
| 街景/古松/碑刻/POI | interactions 67；古松 15；碑刻 35 codex 无 s | 新 POI 259（see 197 / hear 50 / do 2 / keep 10）；碑刻 35 得 s 锚；古松/街市/泉瀑/观景补齐 | **PASS（设计级）** |
| 80 cell 账本覆盖 | 38 full cells 无点 | **full 66/66 · street 3/3 · stairs 11/11**（s 数值区间覆盖；W39 按几何投影） | **PASS** |
| 校验 | — | `validateGameplayContent(w36)=0 errors`；`tests/unit/w36Content.test.mjs` **6/6 PASS** | **PASS** |

**诚实边界（必须一起读）**：全部新文案与新 s 锚是 **设计级（designLevel:true）**，非测绘、非遗物/史实校核；
新 POI 都是 `inspect/use` 交互 + codex；**W42-03 已接入 app runtime（§11）：`app.ts` 把 W36 content merge 进 mainline `GameplayController`，真实浏览器 e2e 75/75 通过**（8 条新支线经 prompt 全部可接取/追踪；3 条完整完成；可玩支线 11 distinct）；portal/bridge 是 **静态 union-collision 探针**，
不是新的人工走测；world contentHash 现已由 W39 rebuild 为 b96bf9bae2acf55e。

## 1. 口径（先写 audit 量口径）

工具：`scripts/audit-content-density.mjs`（Node，无浏览器）。
产物：`world-src/content/w36-density-ledger.json`（逐点账本）+ `evidence/pano-w36/content-density-{baseline,final}[-proxy].json`。

### 1.1 可感知点（perceptible point）

> 一条落在 **full 路线 arc-s 轴**（s ∈ [0, sMax=9887.0186]）上的“内容原子”：有稳定 id、一个**主感知类**、来源文件、证据等级。

| 类 | 中文 | 计入口径（来源） |
|---|---|---|
| `see` 可看 | 地标/站点、古松、碑刻、门洞、桥、街市开间、观景点 | route-stations 26 · trees placements 15 · roadside-life bays 220 · portal-clearance 20 · route-bridges 2 · 35 碑刻 codex 设计级锚 · W36 see POI 197 |
| `hear` 可听 | 语音解说 POI、站点解说、钟/泉/松涛/鸟鸣 | audio POIs 28 · 26 站 narration 26 · W36 hear POI 50 |
| `do` 可做 | 交互/驻足/盖印/对话/小挑战/支线 | d-mainline interactions 59 · c-street-slice 6 · c-slice-extend 2 · W36 interactions 297（259 POI + 38 支线互动） |
| `keep` 可留 | 诗咏、诗签、拓片、明信片、图鉴 | 33 首诗咏（audio guide poems，按 stationId 锚 s）· W36 keep POI 10 |

**去重**：按唯一 id（一实体一行）。同一 s 的不同实体**不合并**（左右街市开间、同站 stop+seal 是不同可感知点）；
**不计**派生 UI 资产（stamps/codex/regions）——它们随 interaction/station 计入，避免重复。
（曾试过“同类且 |Δs|≤1.5m 合并”，会误并左右开间与投影到 s=0 的岱庙 audio POI，已撤掉。）

**证据等级**（账本 `evidence` 字段）：`design`（设计级文案/锚）732 · `derived`（由既有实体派生 s/位置：古松 15 + portal 20 + bridge 2 = 37）。
没有 `measured` 声明。

### 1.2 s 的来源

- interaction / station / tree / bay：自带 s（原数据）。
- audio POI：最近 full-profile 行（x/z → s 投影，derived）。
- 碑刻 35：新增 `world-src/content/w36-inscription-anchors.json` 设计级锚映射（codex id → 站 s）。
- portal：`layoutWorldXZ` 最近 full-profile 行（derived）。
- bridge：station anchor s（design-level；云步桥桥面按源注 12.2m 展开 ±6.1m）。
- W36 POI：gap-fill 设计级锚（见 §3）。

### 1.3 窗口硬指标

- **滑窗**：100m 窗，步进 25m；加 1 个以 sMax 结尾的兜底窗 → **393 窗**。要求每窗 **≥3 点**（`threshold=3`）。
- 另给**非重叠 100m bin**（99 个）供阅读。
- PASS = `below3Windows === 0`（同时报 `minWindowCount`、`byCategory`、`byEvidence`）。

### 1.4 旧口径复算（conformance proxy）

`--proxy` 只取 interaction 来源（`entity === 'interaction'`，不分感知类）：baseline = **67 / 98.87 = 0.68** ✅ 与
`PLAN-CONFORMANCE-2026-12-21.md` §1.3.6 的数字逐位一致。final = 364 / 98.87 = **3.68**，滑窗同样 0/393 <3。
（旧文只算总数均值；本工具顺手也把旧口径做了窗口测试。）

### 1.5 基线口径说明

- `--no-w36` 排除全部 W36 新增源（w36 content / 35 碑刻锚 / portal-clearance / route-bridges），得 **415 点, 4.20/100m,
  282/393 窗 <3**（`content-density-baseline.json`）。它比 conformance 的 0.68 高，是因为账本除了 67 interactions，
  也计了**既有**的 station 26、audio narration 26 + POI 28、poems 33、pines 15、bays 220 —— 这些是“可看/可听/可留”，
  conformance 之前没有账本，只拿 interactions 当代理。
- 所以对比表两条都列：**旧代理 0.68 → 3.68**、**新账本 282 空窗 → 0 空窗**。

## 2. baseline 审计（W36 前）

- 账本：**415 点**（see 261 / hear 54 / do 67 / keep 33），均值 4.20/100m，**min 窗 0，282/393 窗 <3**。
- 空窗集中：700–1600（岱宗坊→关帝庙坡道）、2000–3000（万仙楼→斗母宫）、3800–5400（经石峪→壶天阁）、
  6200–7000（快活三里）、7300–8000（朝阳洞→对松山）等 —— 站点间长路段基本无点。
- 旧代理：67 interactions = 0.68/100m（复算一致）。
- 基线文件：`evidence/pano-w36/content-density-baseline.json`、`...-baseline-proxy.json`。

## 3. W36 内容

### 3.1 内容包（新文件，未改既有 gameplay 文件）

| 文件 | 内容 |
|---|---|
| `world-src/gameplay/w36-route-life.content.json` | GameplayContent 形状：**8 quests / 297 interactions / 267 codex / 8 items / 2 regions**（designLevel:true，id 前缀 w36.*/int.w36.*/codex.w36.*/item.w36.*/region.w36.*） |
| `world-src/gameplay/w36-route-life.pois.json` | 259 个新可感知点明细：id / interactionId / s / area / category / kind / label / description |
| `world-src/gameplay/w36-route-life.nodes.json` | W39 用的扁平节点：{id,nodeKind,gameplay,label,s,cellId,category,kind,contentId?,questId?}（297 条） |
| `world-src/gameplay/w36-route-life.manifest.json` | 计数、支线 10 条清单、文件 sha256、gap-fill 锚列表 |
| `world-src/content/w36-inscription-anchors.json` | 35 条既有 inscription codex → 站 s 的**设计级**锚映射 |

**没有修改** `d-mainline.content.json` / `c-street-slice.content.json` / `c-slice-extend.json` / `app.ts` / world 文件。
（d-mainline 的 450 项 e2e 与其单测因此保持原样；W36 内容暂经 world 层/后续接线进入，不经 app 直接 import。）

### 3.2 8 条新支线（+2 既有 = **10**）

每条：`int.w36.side.<key>.take`（inspect，条件 quest=notStarted，effect startQuest）→ stage1 步骤（interact 或 reach）→
`...turnin`（quest active stage 2）→ onComplete 给 item + codex + flag + counter。步骤交互受 quest stage 条件门控。

| id | 题 | 锚 s | 步骤（design-level） | 奖励 |
|---|---|---|---|---|
| w36.side.songshi | 松石铭记 | 3739 → 7077 | 《金刚经》摩崖 · 「高山流水」题刻 · 五大夫松碑 | 松石拓片 / codex |
| w36.side.sunrise | 等一场日出 | 9800 → 9875 | reach 日观峰观日台(9840) · 日观峰题刻 · 拱北石 | 日出明信片 / codex |
| w36.side.spring | 听泉辨水 | 7038 → 7038 | 云步桥瀑布 · 快活三里溪 · 中天门山泉 | 听泉笺 / codex |
| w36.side.poem | 寻诗摩崖 | 9368 → 9530 | 《纪泰山铭》 · 「天下大观」 · 「五岳独尊」 | 摩崖诗签 / codex |
| w36.side.pine | 五松认名 | 7077 → 7722 | 五大夫松 · 望人松 · 对松山 | 松针书签 / codex |
| w36.side.bell | 晨钟暮鼓 | 0 → 1677 | 岱庙晨钟 · reach 关帝庙(1677) · 关帝庙暮鼓 | 钟鼓帖 / codex |
| w36.side.street | 红门街市 · 灯笼帖 | 1897 | 香铺(1740) · 茶肆(1790) · 灯笼铺(1830) → 一天门交帖 | 红门灯笼签 / codex |
| w36.side.photo | 岱顶留影 | 9530 → 9887 | 五岳独尊 · 玉皇顶 · 日观峰 | 岱顶明信片 / codex |

- 既有 2 条：`cslice.side.tea`（一壶女儿茶，c-street-slice）、`cslice.side.market`（街市问价，c-slice-extend）→ **2+8=10**。
- 单测 `tests/unit/w36Content.test.mjs`：8 条每条都用 `GameplayController` 走完 take→steps→turn-in（含 2 个 reach 目标），
  验证奖励/flag/codex，以及“未接支线时步骤被条件挡住”。**6/6 PASS**。
- 单测不依赖 app：`new GameplayController({content: clone(W36), initialS: 0})`（同 dMainline 单测方法）。

### 3.3 沿线 POI + gap-fill（目标：每个 100m 滑窗 ≥3）

- **seed**：`scripts/w36-route-life.seed.mjs` —— 按 26 站区间组织的 326 条设计级主题池（[label, kind, category, description]），
  例：经石峪《金刚经》摩崖/晒经石/听经台、壶天阁、十八盘铁链/喘息台、唐摩崖/无字碑/拱北石、红门宫卧龙槐…
- **builder**：`scripts/build-w36-content.mjs`（确定性）：
  1. baseline 账本 + 支线 38 个 interact 锚 → 起点；
  2. **set-cover gap-fill**：对 100m/25m 滑窗的缺口做贪心覆盖（候选 s 步长 10m，避开已有 ±2m）→ 223 个锚；
  3. **interaction-only top-up**：给旧代理口径也补 30 个点，使 interactions-only 滑窗同样 0/393 <3；
  4. **full-cell top-up**：4 个空 full cell（full-043/047/051/055）各补 1 个中点点 → full 66/66；
  5. **stairs 数值重叠 top-up**：stairs-08@8764.3、stairs-10@8872.3 各补 1 个（W39 之后按几何投影；见 §6）。
  → 新 POI **259**（see 197 / hear 50 / do 2 / keep 10）。
- 每个 POI = interaction（`percept` 字段标 see/hear/do/keep，`perceptKind` 为子类）+ codex 条目（unlockCodex effect）。
  `see → inspect「细看」`；`hear → inspect「侧耳」`；`do → use「尝试」`；`keep → inspect「收下」`。全部 `once:true`、radius 2.6m、s 在 full arc-s 轴。
- 结果：见 §0 表；`content-density-final.json` 有 393 窗全量 counts。

### 3.4 街景/古松/碑刻/POI 覆盖

- 街景：既有 220 街市开间（city-street 162 + street-c-mainline 58）全部入账；POI 新增 红门街市香铺/茶肆/灯笼铺、天街灯笼/茶肆/商铺等。
- 古松：既有 15 placements（see）入账；新 POI 有五大夫松/望人松/对松山/汉柏/古槐等；14 条 tree codex 仍在 d-mainline（未重复计）。
- 碑刻：既有 35 inscription codex 经设计级锚映射入账（35 个新 see 点，score 站点）；新 POI 含唐摩崖/五岳独尊/无字碑等。
- POI：28 audio POI（hear）+ 26 站 narration（hear）+ 33 首诗咏（keep）入账；新 POI 259。
- 账本文件：`world-src/content/w36-density-ledger.json`（769 点，逐点 id/s/category/kind/label/source/evidence/designLevel）。

## 4. 门洞 portal：4/20 → 20/20（数据集 + 静态 union probe）

工具：`scripts/audit-portal-clearance.mjs` → `world-src/route-audit/portal-clearance.json` + `evidence/pano-w36/portal-clearance.json`。

**20 条对象**来自 `portals-coverage.json`：4 个已审 street portal（原样保留 `priorStreetAudit`）+ 16 个 source-defined
（红门宫 3、岱庙 12、南天门 1）。每条补齐：

- `s`：**full arc-s** 规范化 = `layoutWorldXZ` 最近 full-profile 行（derived，`sNearestDistanceM` 记录）；旧 street-domain s 存 `legacyS`。
- `dims`：widthM/heightM + `basis` + `confidence` + `webResearch` 原始（clearWidth/Height、bayWidthProxy、layoutWidth/Height、sDerived）。
  - basis 分布：audited-street 4 · explicit-clear-opening 4（遥参亭 2.3×2.9、正阳门 4.03×4.97、厚载门 4.6×4.35、南天门 3.7×3.25）·
    layout-dimension 3（红门宫 3 门）· bay-width-proxy 4（配天门/仁安门/天贶殿/汉柏院：面阔上界，**非净宽**）· none 5（岱庙坊/后寝宫/东华门/西华门/东御座）。
- `clearanceS`：street 4 条沿用原审计；其余 null（没有旧口径 clearanceS）。
- **新 static union 碰撞 probe**（20/20 都跑）：
  - 地面：union `GroundSampler`（无 ground hit 的 2 个用 full-profile 行 y fallback 并标 `groundFallback:true`：一天门坊、南天门城台券门）
  - 网格：lateral × height，0.1m 步长（侧向半宽 ≥1.5m；高 0.15→2.6m），union `SolidSampler.blocked` 采样；
  - `clearWidthM` = 中心两侧连续“人体带 0.4–1.7m 全空”列宽；`clearHeightM` = 中心从 0.15m 起的连续空高；
  - `depthClear` = 沿 outward 轴 −1.5..+1.5m 的 0.9m/0.35m 中线采样全空；`pass = centreFree && clearW>=0.8 && clearH>=2.0 && depthClear`。
  - street 4 条在 `centerlineWorld` 点探（旧 layout XZ 在 re-loft 后的拱墙上，会误判 blocked；`probeXZSource` 记录）；
    其余在 `layoutWorldXZ` 探。
- **结果：20/20 `probe.pass=true`**（0 fail / 0 incomplete）。
  - 注意：多数岱庙门位在 union 碰撞中**无任何 solid**（blocked=0/825，clearW 3.3m 达采样上限）——
    probe 证明的是“当前 union 碰撞在门位没有阻挡、有 ≥3.3m×2.5m 的空档”，**不能证明“门框已被建模”**。
  - 4 street：HongmenArch probe clearW 1.9m < 声明 2.95m（street 审计按 street-domain clearanceS 通过；full union 的探针是补充，二者世界坐标不同，不要混读）；
    Kongzi/Tianjie/Yitianmen 匹配声明尺寸。其余 explicit dims 均满足。
  - `nearestOnRoute`（sNearestDistanceM≤3m）仅 3 个：EastCourtGate(2.85m)、后寝宫(0.20m)、厚载门(0.20m)；后两者在 W31 走过的中心线上。
  - 其余 13 个离路线 16–314m（遥参亭/岱庙坊/正阳门等位于岱庙前部或侧院），**W36 未做步行可达性 e2e**。
- **判定口径**：**20/20 = 20 条 portal 数据集完整 + 20/20 静态 union 净空 probe pass**。
  **不是**“20/20 走测通过”；走测证据仍是 W27 的 10 站 × 双向 20/20 门廊 + 4 street 原审计（W41 若要 literal 20/20 walk 需补）。
- 数据/脚本：`world-src/route-audit/portal-clearance.json`（rows 20，含每行 probe 细样）、`evidence/pano-w36/portal-clearance.json`（摘要 20 行）。

## 5. 桥：0 → 2/2 route bridge feature

工具：`scripts/audit-route-bridges.mjs` → `world-src/route-audit/route-bridges.json` + `evidence/pano-w36/route-bridges.json`。

- **feature 全集** = `portals-coverage.json` 的 `textCandidates[kind === 'bridge-deck']` = **2** 条（这是全 route 的桥面 feature 清单）：
  1. `yunbuqiao-bridge` 云步桥桥面 — 源注「桥长 12.2 m、宽 4.35 m、单孔跨度 11.8 m」；s=7038.379，sRange 7032.279–7044.479（±6.1m）。
  2. `jingshiyu-shuyu-bridge` 经石峪漱玉桥（**示意**）— 源注「示意性复原；未考订精准桥位/坊位」；s=3738.664（station anchor，design-level），sRange 3732.664–3744.664（默认 12m）。
- **deck probe**（union）：沿 sRange 每 0.5m 取 full-profile 中心线：ground 连续（void 0/25）、blocked 0/25（0.35m 与 0.9m 胶囊中线）、
  |ground−route| max：云步桥 0.164m / 漱玉桥 0.128m（≤0.35）；中 s 横向 free width 6.1m（采样上限 ±3m 全空）。
  → **2/2 pass**。
- **caveats（写入数据）**：union 无专门 bridge-deck semantic（桥面就是普通 route/landmark ground）；**rail 代理 0**（`railProxiesInChunk=0`）→ 桥栏未建模、不宣称；
  漱玉桥位置是示意（design-level）；云步桥 s 锚=站锚、span 由源注长度展开（design-level）。

## 6. cell 覆盖 & 与 W39 交接

- 账本点按 s 覆盖：**full 66/66 · street 3/3 · stairs 11/11**（`w36-density-ledger.json`；stairs 是数值 s 区间重叠，W39 按 guide 几何投影）。
- W39 接口（已确认）：ledger points 字段稳定 `id,s,category,kind,label,source,evidence,designLevel`；另给
  `world-src/gameplay/w36-route-life.nodes.json`（297 条，`nodeKind: look/listen/collect/interaction/side`，`gameplay` bool，`cellId` 已按 full cell 预分桶，
  含 `questId`/`contentId`）。W39 将把 ledger + nodes 折进 80 cell gameplay 层；audio/hlod 层与最终 world contentHash 重绑由 W39 做。
- **W36 未写 public/data/world*.json、未写 world-src/spatial/**；W36 期间 world contentHash 为 **b377130bda375cf6**，W39 正在做最终重绑（13:31 观察到 4b4daf39ae2ba9f6，以 W39 evidence 为准）。**
- 提醒 W39：W36 content 文件 sha256（见 `summary.json`）需进 cell gameplay doc 的 contentSources；重绑后同步 route-stations/pwa/terrain-collision/attractions 等 derived（同 W31 §8）。

## 7. 主要文件 sha256（short）

以 `evidence/pano-w36/summary.json` 的 `files[]` 为准（20 个文件全 sha256+bytes）。关键：
- `world-src/gameplay/w36-route-life.content.json` → sha256 `1f25337c260460645677a9545896e5f110ca9bd51190be1cc2c21727b496e3d2` · 212,608 B
- `world-src/gameplay/w36-route-life.pois.json` → `e2201d841b6c665c5a9bdcc1b96905c25a66e563bac5764fd10d1eab24adf477` · 90,230 B
- `world-src/gameplay/w36-route-life.nodes.json` → `a604ae62ee7e29adad225ee1f7dba92c4e66738777a30efe675fd045d976010c` · 111,787 B
- `world-src/content/w36-density-ledger.json` / `portal-clearance.json` / `route-bridges.json` → 见 summary.json

## 8. 复现

~~~powershell
cd D:\project\opensource\shuyou-taishan\openworld
node scripts/build-w36-content.mjs                   # 生成 w36 content/pois/nodes/manifest（确定性）
node scripts/audit-content-density.mjs --label baseline --no-w36
node scripts/audit-content-density.mjs --label baseline --proxy --no-w36
node scripts/audit-content-density.mjs --label final
node scripts/audit-content-density.mjs --label final --proxy
node scripts/audit-portal-clearance.mjs
node scripts/audit-route-bridges.mjs
node --experimental-strip-types --test tests/unit/w36Content.test.mjs
~~~

## 9. 局限 / 未做（诚实）

1. **都是设计级**：新 8 支线 / 259 POI 的文案、s 锚、年代与典故未做文化顾问校核；35 碑刻锚映射也是设计级（只用于密度账本定位）。
2. ~~未接 app runtime~~ → **已接（§11）**：`app.ts` import + `mergeGameplayContent(D_MAINLINE_W37_CONTENT, W36_ROUTE_LIFE_CONTENT)` → mainline `GameplayController`；真实 e2e 75/75（8 条支线全部 prompt 接取、3 条完成、可玩支线 11）。`d-mainline` 文件未改；C-slice street 模式不 merge W36（full arc-s 内容）。
3. **portal 20/20 是数据集+静态 probe**，不是 20/20 走测；13 个 portal 离路线 16–314m 未验可达；5 个 portal 仍无净宽/净高（basis none），4 个只有面阔上界。
4. **桥 rail 无数据**；漱玉桥位置示意；`bridge-deck` 无独立碰撞语义。
5. **密度账本口径**：把街市开间（220）与站点/解说/诗咏计入“可感知点”是 W36 的口径选择；若只按旧 interactions 代理，final 3.68/100m 亦 ≥3（且滑窗 0/393<3）。
6. **world contentHash 由 W39 重绑**：W36 没写 world；W39 W42 rebuild 后 world contentHash = **b96bf9bae2acf55e**（requiredLayers triad、1116 gameplay nodes）。W36 的 density/portal/bridge evidence 快照是 W36 时点（b377130b），内容文件 hash 未变。
7. W36 未重跑旧 gate（B6/C/D/E/F 等）——W41 重绑；本次只跑 W36 单测 + 三个 audit。

## 10. 文件清单

- 新脚本：`scripts/audit-content-density.mjs`、`scripts/w36-route-life.seed.mjs`、`scripts/build-w36-content.mjs`、`scripts/audit-portal-clearance.mjs`、`scripts/audit-route-bridges.mjs`
- 新测试：`tests/unit/w36Content.test.mjs`、`tests/pano-w36-route-life-e2e.mjs`（§11）
- 新内容：`world-src/gameplay/w36-route-life.{content,pois,nodes,manifest}.json`、`world-src/content/w36-inscription-anchors.json`、`world-src/content/w36-density-ledger.json`
- 新审计数据：`world-src/route-audit/portal-clearance.json`、`world-src/route-audit/route-bridges.json`
- 证据：`evidence/pano-w36/{README.md,summary.json,content-density-*,portal-clearance.json,route-bridges.json,unit-w36Content.log,pano-w36-route-life-e2e.json,shots/,w37-regression-e2e.log}`
- 文档：本文件


## 11. W42-03 runtime wiring — 8 条支线进 GameplayController（2026-12-21 14:45）

**W42 review 发现**：W36 的 8 支线 / 297 交互只在数据层（src 0 引用），可玩支线仍 3（c-slice 2 + w37 1）。本节记录接线。

### 11.1 改动（只动 app.ts + 新 e2e / scripts / docs；未改 w36 content / world）

- **src/game/app.ts**
  - import `world-src/gameplay/w36-route-life.content.json`；`W36_ROUTE_LIFE_CONTENT`；`D_MAINLINE_W37_W36_CONTENT = mergeGameplayContent(D_MAINLINE_W37_CONTENT, W36_ROUTE_LIFE_CONTENT)` → mainline GameplayController 的 content 改用它。（`d-mainline` 文件未改；C-slice street 模式不 merge W36。）
  - `interiorPromptVisible`：**inside interior 时只显示 `int.w37.*`**（此前非 w37 prompt 也会显示 —— W36 merge 后 `int.w36.see.tianjie.04` 会在 tianjie-inn 以同距离 + id 序压过 `int.w37.tianjie.lantern`，W37 e2e 会挂）；outside 时照旧隐藏 w37。
  - 新增 `mainlinePromptVisible`（mainline promptFilter）：`int.d.daimiao.talk` 在 ch1 stage≥1 且 `w36.side.bell` 未完成时隐藏 —— 这条 repeatable talk（minStage:0, 非 once）在 s=0 与 W36 岱庙支线锚同距且 id 序在前，会永久压住 `int.w36.side.bell.take`；ch1 stage 0 时 talk 仍可见（主线流程不变），bell 完成后再出现。
  - 其余 7 条 w36 take 在各自 s 上天然是最近 available prompt（已验证 7/7）。
- **package.json**：`pano:w36:unit`、`pano:w36:e2e`；`test:unit` 收编 `tests/unit/w36Content.test.mjs`（修 W42 指出的「不在标准 test:unit 总账」）。
- 新 `tests/pano-w36-route-life-e2e.mjs`；evidence `evidence/pano-w36/pano-w36-route-life-e2e.json` + `shots/w36-*.png`。
- **未改** `world-src/gameplay/w36-route-life.*` / `w36-density-ledger.json`（sha 不变 → W39 cell gameplay contentSources 仍有效）；**未改 world**。

### 11.2 真实浏览器 e2e 结果（world b96bf9bae2acf55e 上）

`OPENWORLD_URL=http://127.0.0.1:4180 node tests/pano-w36-route-life-e2e.mjs` → **75/75 PASS**（app.ts sha cb72b09b…, world b96bf9ba…, w36 content sha16 1f25337c…）：

- boot：`journal.quests = 13`（4 主线 + `w37.side.inners` + 8 `w36.side.*`，全 notStarted）；mainline side quest 9 条；`nearby` 含 `int.w36.side.bell.take`。
- 岱庙主线 stage 0 的 seal→stop→talk 流程未变（dialogue 键盘 Enter/Digit 走完）→ ch1 stage 1 后 `#gp-prompt` 变为 `int.w36.side.bell.take`（新 prompt 规则）→ **晨钟暮鼓** take→morning→reach 关帝庙→drum→turn-in **completed** + `item.w36.bell_card` + `codex.w36.side.bell` + flag。
- 其余 7 条 `w36.side.*`：逐条 `teleportAtS(take.s)` → 真实 `#gp-prompt` 显示 available take → 键盘 G → quest active stage 1。（7/7）
- `#gp-quest` tracker：7 条 active w36 + bell completed；标题文字含 7 条 active。
- J 开 journal：13 quest 全列，含 8 条 w36 标题 + w37 标题。
- 完成：**岱顶留影**（wuyue→yuhuang→riguan→turnin）与 **等一场日出**（riguan→gongbei→reach 9840→turnin）经 prompt 全通 → 3 completed + 5 active；3 reward items + 3 codex。
- W36 look POI：`teleportAtS(100)` → prompt `int.w36.see.daimiao.01` → G → `codex.w36.see.daimiao.01` 解锁（证明 297 交互的 POI 也在 controller 里活）。
- save→reload：w36 8 条状态恢复（3 completed / 5 active）；`journal.w36 = 8`；tracker shows 5 active w36 + completed。
- `?zone=street`：journal 仍有 `cslice.side.tea` + `cslice.side.market`（+ w37.side.inners）；**mainline+street 合并去重 side quests = 11**：8 w36 + w37.side.inners + 2 c-slice → **可玩支线 ≥10 达成**（W36 前 3）。
- `errors.console = 0`, `errors.page = 0`。

**回归**：W37 interior e2e 复跑（同一 app/world）→ **180/180 PASS**（log 存 `evidence/pano-w36/w37-regression-e2e.log`；原 `evidence/pano-w37/pano-w37-interiors-e2e.json` 已由该次复跑刷新为 180/180）。`npx tsc --noEmit` 0；w36Content 6/6。

### 11.3 冻结快照

| 对象 | 值 |
|---|---|
| app.ts | 338,518 B · sha256 `cb72b09b38c97bdd98851b3c9d119577fe2ae440a6d384252c1d9c8736cc8d1c`（含 W39 additive；W36 wiring 后未再改） |
| world contentHash | `b96bf9bae2acf55e`（W39 W42 rebuild；v4 sha16 2d4a1df05fad5f01，v2 bcbad992b5ba2047，v3 7a2a9c2aa26b650e） |
| w36 content | sha256 `1f25337c260460645677a9545896e5f110ca9bd51190be1cc2c21727b496e3d2`（未变） |
| 可玩支线 | **11 distinct**（8 w36 + 1 w37 + 2 c-slice），mainline journal side = 9 |
| e2e | 75/75 PASS；W37 reg 180/180 PASS |

### 11.4 仍存边界

- portal 20/20 / 桥 2/2 仍是静态 union 探针（不变）；W41 若 literal 走测需另补。
- W36 内容仍是设计级；`app.ts` 的 prompt 可见性规则是 W36 专属小补丁（daimiao talk / inside interior），未动 GameplayController 通用排序。
- C-slice street 模式没有 merge W36（W36 是 full arc-s 轴内容），mainline 才 merge。

---


**post-FINAL#3 sync（18:49）**：contentHash **4c379caa9a1961fb 不变**；world.v3 sha16 → **bc01687e642b78be**、attractions → **41e6cac48ca26e56**、landmark-inventory → **22665e731f415c24**、route-stations → **085f24d49d2b4130**（上面 §14 的 v3 8afb39dc… / attr c7eecebe 是 18:45 时点值，现已过时）；v2（6f4e59fe）/ v4（3bc18dec）/ union（58aed72b）/ graph（25ab59c4）不变。
**W36 evidence 只绑定 contentHash + w4sha16（二者未变）**：e2e report world 块只有 contentHash/w4sha16；portal/bridge recheck 只记 worldContentHash；summary.world 只记 contentHash/worldV4Sha16 → **无需重写 e2e/recheck evidence**；summary 新增 postSync 记录。

## 15. W47 步骤1 · LOD0 visual carve 后重绑（2026-12-21 20:01）

world-unify W47 步骤1：按 W8 shell 判据裁 20 个 landmark LOD0 共 13,745 tris；**contentHash 仍 4c379caa9a1961fb 不变**；新 sha 链：attractions.json **6f108af7c72d66f8** · attractionsHash **3fa3cd7a9b0cb2f1** · v3 **50351566c02bc9f9** · v4 **7d5a3eb95cc974d0** · v2 6f4e59fe 不变 · inventory 22665e73 / route-stations 085f24d4 不变 · lod1/hlod 未改。

- W36 e2e 重跑 → **75/75 PASS**（report world=4c379caa… / w4sha16 **7d5a3eb95cc974d0**，app cb72b09b 未改）→ `evidence/pano-w36/pano-w36-route-life-e2e.json`。
- portal recheck 20/20 pass；bridge recheck 2/2 pass；unit 6/6。W36 world-bound 数据文件 sha 未变。
- summary 更新 world.worldV4Sha16 → 7d5a3eb9… + 新增 w47Step1 块（§14 的 v4 3bc18dec / v3 8afb39dc 为 18:45 时点值，已过时）。



## 16. W47 FINAL 重验 — 797d387c5b8c8114（2026-12-21 20:20，当前最终）

W47 FINAL（LOD0 carve + 19 landmark lod1/hlod carve 38 文件 + terrain cap 3656 + hlod record/sha 链）已冻结：**contentHash 797d387c5b8c8114**；v2 c8f479e9d193eb41 · v3 f5a7a735ba0b19ce · v4 **52f5e3b2b56c836e** · union 58aed72b（未变）· graph 25ab59c4（未变）· attractions 14b43e27bb07f958 / attrHash 4c1fafefb2bf40aa · route-stations da8ed2918a92bf00 · profile 2ad6f730（未变）。

- **app.ts 20:18 有更新**（W46/W41 加了 layerPromptVisible 的 gameplay-layer prompt gating；W36 wiring 仍在）→ 新 app sha256 **89e68938…**（341,151 B）。带 gating 重跑 W36 e2e → **75/75 PASS**（report world=797d… / w4sha16 52f5e3b2…）→ `evidence/pano-w36/pano-w36-route-life-e2e.json`。
- portal recheck 20/20 pass；bridge recheck 2/2 pass；unit 6/6。W36 world-bound 数据文件 sha 未变（1f25337c/deae0dad/be53e05f/bb6628a8/de924ab0）。
- summary 更新 world→797d…、新增 w47Final 块（含 app 新 sha + e2e w4sha16 52f5e3b2）。§15 的 4c379caa / 7d5a3eb9 为 20:01 时点值，已过时。



## 17. W49 P1b WIP 重验（暂停）— d4d2645805275576（2026-12-22 09:46）

> **⚠️ 状态：WIP，不是 final（lead 09:47 通知）**。d4d26458 只是 contentHash 不变；09:40:55 后 w2/v3/v4 sha（6d7c11b4/9b098490/30349971）是 P1b WIP，不是 final。暂停重绑，等 w49-finisher 的 P1b FINAL 广播后再跑。以下为 WIP 时点重验记录。

W49 P1 FINAL（P0 4 站 site-first + P1 hutian shift 等；contentHash **d4d2645805275576**）。lead 09:36 公告 sha 链：v2 6ba8e85f / v3 65d3d15a / v4 0a0adece / attr ee80ee86 / attrHash f0ac20ac / union b4e80809 / manifest 67889850 / shoulder 603196d5 / route-stations 57cf1a27 / merged preview 06ffb8cc。
**注意**：09:40:55 其它 owner 的 W37/W40 等 rebind 刷新了 world 文件 → 现盘 v2 **6d7c11b4** / v3 **9b098490** / v4 **30349971**（contentHash 仍 d4d26458 不变；attr ee80ee86 / attrHash f0ac20ac / route-stations 57cf1a27 / union b4e80809 / graph 25ab59c4）；app sha **b1f8af93…**（342,888 B, 07:57:30；W36 wiring + layerPromptVisible 在）。

- W36 e2e → **75/75 PASS**，report world=**d4d2645805275576** / w4sha16 **303499710f5e9718**，generatedAt 01:42:02Z → `evidence/pano-w36/pano-w36-route-life-e2e.json`。
- portal recheck 20/20 pass；bridge recheck 2/2 pass；unit 6/6。W36 world-bound 数据文件 sha 未变。
- 过程注记：首次 d4d2 运行（09:37–09:40）在 71/71 处 fatal（street 页开后的 main-page journalQuests: window.__openworld undefined）——因 09:40:12–55 其它 owner 正在写 w37-interiors.content.json + world 文件 → Vite HMR 整页重载；**非 W36 回归**。等写入平息后重跑 → 75/75 PASS（本次 report）。
- 之前 e9953c3a（W49 P1 hutian WIP）已按 lead 指示不绑定（那次 e995 e2e 已 kill、未写 evidence）。



## 18. W49 P1c FINAL 重验 — 4997064cd74b8e0d（2026-12-22 18:51，当前最终）

W49 P1c FINAL（shengxianfang shell carve 535 tris + b6 camera collision fix，全链重烘）：**contentHash 4997064cd74b8e0d**；v2 **e3bb50e0** · v3 **bba552e5** · v4 **01b2e7c3** · attractions **c98e5c6a** / attrHash **ad9e1925** · union 0a86a610 (manifest ee401c17) · shoulder 98875979 · routeStations aa92bee9 · merged 31c134cb · interiors 2d000395 · profile 2ad6f730。app sha **b1f8af93…**（342,888 B 未改）。

- W36 e2e → **75/75 PASS**，report world=**4997064cd74b8e0d** / w4sha16 **01b2e7c389b3f044**，generatedAt 10:46:15Z → `evidence/pano-w36/pano-w36-route-life-e2e.json`。
- portal recheck 20/20 pass；bridge recheck 2/2 pass；unit 6/6。W36 world-bound 数据文件 sha 未变。
- 历史：d4d26458（P1b WIP，§17 已标 WIP/暂停）、2933e1e9（P1b FINAL，被 P1c 取代）；**4997064c 为当前 FINAL**。


`《完》`


## 12. W43/W44 最终 world 重验（d38126de356a2a8b，2026-12-21 17:40）

world-unify 的 W43（portal alignment + 关帝庙左移 10.5m）/W44（union route-ground 3→13 列 ±6.5m、65 chunk road-shoulder）后最终 world：
**contentHash d38126de356a2a8b**（v4 48293cf9a3f9cfcf / v2 e6b97688d1736ecd / v3 b9ce232115a856e8 / union ff9096d9165c127a / profile 2ad6f730da7c47ac）。

- **W36 e2e 重跑**：`tests/pano-w36-route-life-e2e.mjs` → **75/75 PASS**，report world=**d38126de356a2a8b** (w4sha16 48293cf9a3f9cfcf)、app sha 仍 **cb72b09b…** (338,518 B，未改) → `evidence/pano-w36/pano-w36-route-life-e2e.json`。8 支线接取/3 条完成/reload/POI/street 口径全同 §11。
- **W36 数据文件未重写**（W39 cell gameplay contentSources 绑定其 sha，写了会破坏 d381 world）：
  w36 content `1f25337c…` · ledger `deae0dad…` · portal-clearance `be53e05f…` · route-bridges `bb6628a8…` · inscription-anchors `de924ab0…` 全部未变。
- **portal-clearance 语义更新（evidence-only recheck）**：W43 把 4 个 street portal 重定位到 full arc s
  （一天门坊 1847.631 / 孔子登临处坊 1864.617 / 天阶坊 1881.604 / 红门拱洞 1903.686），W36 时点的 `portal-clearance.json` 里这 4 条的 s
  是 W36 从旧 layoutWorldXZ 推导的（1850.628 / 1861.621 / 1873.605 / 1905.158）→ **已过时，以 W43 `world-src/spatial/portal-alignment.json` 为准**。
  在 d381 world 上用 W43 alignment 重放 static probe → **20/20 pass**，证据 `evidence/pano-w36/w43-recheck-portal-clearance.json`：
  - street 4：oldS→newS 见上；HongmenArch clearW 1.9→3.9（W43 mask cut 后），Kongzi 4.1 / Tianjie 3.5 / Yitianmen 3.7 不变；4/4 pass。
  - 其它 16：d381 上仍全 pass；正阳门 3.3→5.1、厚载门 3.3→5.1（blocked 4/1275 仍 depthClear）、东御座 2.1；onRoute 3→7（4 street 现均在中心线上）。
  - `scripts/audit-portal-clearance.mjs --recheck` 只写 evidence，不写 world-bound `portal-clearance.json`。
- **bridges recheck**：`scripts/audit-route-bridges.mjs --recheck` → still **2/2 pass**（samples 25, void 0, blocked 0, maxDiff 0.164/0.128, freeW 6.1, rails 0）→ `evidence/pano-w36/w43-recheck-route-bridges.json`。
- **unit**：`tests/unit/w36Content.test.mjs` 6/6 PASS on d381（含 full 66/66 cell 覆盖、393 窗全 ≥3）。
- 结论：**W43/W44 未对 W36 内容/密度/支线 runtime 引入回归**。W41 需按 d38126de… 重冻（app 仍 cb72b09b…）。

`《完》`


## 13. FINAL FREEZE 重验 — f6e2015b946a7019（2026-12-21 18:08，以此为准）

world-unify 在 7f3e49703f64a675（W37 interior ramp 回退 / W26 boundary / nav 2.3）后按 lead 裁决再修订为 **f6e2015b946a7019**
（去掉 6 条 stale shoulder record；v2 b497cd84… / v3 272fc286… / v4 **01bb61fd…**；union a574dcb5 / graph 5e4bf06b 不变；profile 2ad6f730）。
**W36 重验全部在 f6e 上**：

- W36 e2e → **75/75 PASS**，report world=**f6e2015b946a7019** (w4sha16 01bb61fdc1c42264)，app sha **cb72b09b…** 未改 → `evidence/pano-w36/pano-w36-route-life-e2e.json`。
- portal recheck（W43 relocation）→ **20/20 pass**；streetPortalCompare 同 §12 → `evidence/pano-w36/w43-recheck-portal-clearance.json`。
- bridge recheck → 2/2 pass → `evidence/pano-w36/w43-recheck-route-bridges.json`。
- `tests/unit/w36Content.test.mjs` → 6/6 PASS。
- W36 world-bound 数据文件 sha 未变（1f25337c / deae0dad / be53e05f / bb6628a8 / de924ab0）→ W39 contentSources 仍有效。
- 注：在临时 7f3e 上曾起跑一次 e2e，但运行中途 world 被改成 f6e（world 文件切换）→ 该次作废（prompt gating 读层失配，大量 hidden prompt）；
  **不计入**；f6e 上重跑为 75/75 PASS。W43/W44/W37 修复未给 W36 引入回归。
- 最终冻结：**world contentHash f6e2015b946a7019 · app.ts cb72b09b…（338,518 B）· w36 content 1f25337c…**

`《完》`


## 14. FINAL #3 重验 — 4c379caa9a1961fb（2026-12-21 18:45，当前最终）

world-unify 的 FINAL #3：**W44 switchback guard** —— full-061 整 chunk 回退 pre-W44 3 列 ramp（±2.3）+ 无 shoulder（protected 7 chunks：6 W37 interior + full-061；wide 58 + 3-col 7 + noRamp 1）。修 W41 after-bypass 4 flagged/1 zone → **flagged 0 zones 0**。
最终 hash：**contentHash 4c379caa9a1961fb**；v2 6f4e59fe… · v3 8afb39dc… · v4 **3bc18dec62abe2dd** · union 58aed72b… (manifest c6870a33…) · spatial-graph 25ab59c4… · shoulder 58 chunks 82e1825a… · attr c7eecebe / profile 2ad6f730。

- W36 e2e → **75/75 PASS**，report world=**4c379caa9a1961fb** (w4sha16 3bc18dec62abe2dd)，app sha **cb72b09b…** 未改 → `evidence/pano-w36/pano-w36-route-life-e2e.json`。
- portal recheck → **20/20 pass**；bridge recheck → **2/2 pass**；`tests/unit/w36Content.test.mjs` → 6/6 PASS。
- W36 world-bound 数据文件 sha 未变（1f25337c / deae0dad / be53e05f / bb6628a8 / de924ab0）；**未改 world**。
- 历史：d38126de → 7f3e4970（中途作废）→ f6e2015b（FINAL #2）→ **4c379caa（FINAL #3，以此为准）**。W44 switchback guard 未给 W36 引入回归。

`《完》`