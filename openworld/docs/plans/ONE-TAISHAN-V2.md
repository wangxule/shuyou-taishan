# 《数游泰山》ONE TAISHAN — 高质量重构与全量收口计划（v2）

## 0. 基线（2026-12-21 只读核验）

- 当前快照：app 06bc3ff6d5c383b8…、world 2012082d530306d1、full-profile e73bd7d4…（22,246 行 / 6,249 阶 / 15 段 stairs）；B1 29/29，C/D/E/F/B6 waiver-aware PASS，unit 1053（1051 pass / 2 skip）。
- **计划符合性：literal NOT PASS**。10/10 功能域 PARTIAL，0 项量化门完全达标；15 条 C–F exit NOT_DONE 全 waived。用户列出的密度 0.68/100m、支线 2/10、内景 0、foot IK 无、门洞 4/20、桥 0、gameplay/audio/hlod 80/80 null 均属实。
- 岱宗坊→关帝庙：s≈694.13→1677.31，983.1m，y 164.76→229.44（+64.71m，均坡 6.58%，100m 抽样 5.9–8.2%）；**数据已经是上坡**，缺的是连续、可读的斜上坡石道视觉；不得改回平路、不插 stair。
- 日观峰·拱北石：riguanfeng LOD0 有 RGF_Gongbei_Rock（9,452v / 13,284i；bbox x −1711.37…−1671.46，y 1530.32…1538.40，z −6840.04…−6804.65）；当前 riguanfeng collision 57 = ground 1 + shell 5 + boundary 35 + tree 16，**没有可登上石面的 collider**。
- #/hike：旧站（只读）src/pages/HikePage.tsx 默认 HikePhysicsShell；openworld src/main.ts 无 hash 路由。融合只在 openworld 做，旧站文件不动。
- 过去最大问题不是单点 bug，而是 world 重烘→依赖未跟→再重烘 的连锁和修补式叠加。本轮改为 **先定质量/架构，再一次性重构、冻结、验收**。

## 1. 本轮方针改变（回应你的反馈）

1. **Quality-first，废弃旧内存/体积预算作为设计前置门槛**：不再用「标准档≤1.5–2GB」「首包≤20MB」「cell≤10MB」压内容、压画质。保留性能/内存/加载时间的**实测记录**，浏览器 OOM 才算硬故障；用流式、分页、LOD 解决不是减配。
2. **不留历史包袱**：不再维护 W16 旧楼梯、旧 HikePage、old paving 残留、旧 zone 入口、旧 visual-audit 为“必须兼容”。旧数据只作素材/对照；新 world v4 schema 与新的验收可以推翻旧 hash 链。旧 gates 证据仅作历史。
3. **双轨体验并重**：游 = 全景飞览、听山、诗咏、摄影、宿云海/日出；玩 = 可走可跳、登拱北石、盖印、寻找、店市、NPC、收集。两者共用同一世界，不做“只能看不能动”的展示页。
4. **泰山特色优先于通用开放世界**：轴线、红墙、灰瓦、石坊、古松、摩崖、十八盘、南天门、云海、日出、钟声是核心母题；不照搬西式市集/幻想要素。
5. **先验证成熟参照再定技术；不盲目换引擎**：保留已验证的 Babylon.js 9 + Havok（输入/固定 tick/物理已有基础），借鉴成熟大世界架构重构数据与流式，不在无证据时切换到 Cesium/UE。

## 2. 参考标杆与架构决定

外部核验（详细链接记 docs/plans/ONE-TAISHAN-REFERENCES.md）：
- Unreal World Partition（Epic 官方 5.6 文档）：单一持久 world 分 grid cells + 距离流式 + Data Layers + HLOD。采纳“一份世界、多语义层、按距离流式”的思想。
- Babylon.js 9 geospatial 官方博客与 Babylon MeshLoD 文档：巨大静态网格用 cluster / 分级页、逐级加载；作为地形/长阶/大型庙宇的 LOD 调研 spike。
- Cesium 3D Tileset 文档：地理数据的层级 tiling / streaming；借鉴 tile tree + bounding volume + refinement 的数据组织，不引入 Cesium 运行时。
- Digital Dunhuang（中国网）：高清全景的“缓慢细看”是数字遗产旅游的另一半；对位我们的“游”。
- 参考链接：https://dev.epicgames.com/documentation/unreal-engine/world-partition-in-unreal-engine?application_version=5.6 ；https://blogs.windows.com/windowsdeveloper/2026/03/30/part-2-babylon-js-9-0-tooling-updates-and-new-geospatial-features/ ；https://doc.babylonjs.com/lite/architecture/mesh-lod.md ；https://cesium.com/learn/cesiumjs/ref-doc/Cesium3DTileset.html ；http://www.china.org.cn/english/china_key_words/2025-08/11/content_118020347.html

**决定：不把视觉 GLB 硬并成一张模型（会牺牲 LOD/材质/流式）；把“世界”并成一份数据和一个物理世界。**
1. 新建 world v4：以 spatial graph 为根 — 路线中心线（s）、surface（石道/台阶/平台/桥）、placements（26景/店铺/树/栏/其它物件）、portals、views、ambient、gameplay nodes。每项有 source/license/confidence。
2. 一棵空间索引（grid/region）生成：视觉 chunk（含 LOD/HLOD）、**每 chunk 一份 combined walkable collider**（地面/台阶坡面/墙柱/栏/门洞/树/店）；同一 placement 同时驱动视觉与碰撞；portal 一次定义同时切两者。
3. 验证闸 spatialAssembly：anchor in bounds、ground≈route、terrain 低于路面、门洞双向贯通、店铺/景点 0 重叠、无 void/夹缝；任何改源→整链重烘（geometry→collision→terrain→nav→anchors→views→world hash）→冻结→通知所有依赖。
4. 保留 W23 的 6,249 阶作为初始输入之一，但允许重定位/改形，不再为旧 hash 妥协。
5. 运行层：默认 physicalRoam（无左右隐形围栏），真实碰撞决定可走；TravelGuard 仅极坠 fallback。可走坡度由控制器限；超界/陡崖不靠 invisible wall。
6. **世界连通优先于“统一大网格”**：门洞、庙院、台阶、桥、店铺正面出入口在 world v4 都是第一等连接件，不允许“到了景点再补碰撞”。

## 3. 泰山创意方向（验收也看这个）

**六个 Hero 场域、一条上升叙事**：
1. **山麓晨钟**（岱庙—岱宗坊）：中轴门殿、红墙、古柏、晨钟；开场只在岱庙完整加载后起。
2. **红门街市**（关帝庙/一天门—红门宫）：香铺、茶肆、灯笼、幌子、叫卖、蒸汽；店面有可进内景、店主与集章；不把名牌铺到庙坊里面。
3. **松石溪桥**（万仙楼—中天门）：古松、溪瀑、桥、摩崖；路径与水声随海拔变化。
4. **云梯天险**（十八盘）：仰视南天门，连续石阶 + 栏杆 + 喘息感；回头看云海，**壮观**而非普通坡道。
5. **天门天街**：南天门门洞、天街铺面、观景栏；风大、天色变。
6. **岱顶**（碧霞祠—唐摩崖—五岳独尊—玉皇顶—日观峰）：庙宇、摩崖、拱北石；最终在日观峰等待日出，云海金边 + 古钟 + 诗咏。

**表达规则**：红墙灰瓦、碧霞祠/岱顶的金色瓦当、斗拱、柱础、匾额、香炉、松石、碑刻要有近看细节；hero 资产用 4K、PBR、法线/粗糙度/贴图；不硬设 2K 上限。环境和玩法必须“有泰山味”：重檐/牌坊/石碑/古松/石阶/云海，不用通用商城素材直贴。每 100m 至少 3 个可看、可听/做、可留的点（碑刻、松、泉、牌坊、诗、钟、观景点、小挑战）。
**玩法层**：26 印章/图鉴/诗咏听山/摄影明信片/10 条支线/5–8 内景/店主与 shop/风物收集 + 登石/登顶等轻量动作挑战；“游”和“玩”切换不改世界。
**质量验收**：由独立 critic 对照参考图，要求“第一眼认出泰山/红门/十八盘/南天门/岱顶日出”，并同时检查画面完成度（材质、光照、层次、地标感）；视觉票不过不得进入下一波。

## 4. 波次、子智能体与写窗口（并行≤3 实现 + 1 QA）

### Wave 0 — 冻结基线 + 参考/资产盘点（lead + reviewer，只读）
- 写 docs/plans/ONE-TAISHAN-REFERENCES.md、ONE-TAISHAN-BACKLOG.md（旧 audit 每项→新包）、资产/来源盘点。无代码改动。

### Wave 1 — 世界重构与自由行动（阻断）
| ID | owner（建议复用前轮上下文） | 写范围 | 验收 |
|---|---|---|---|
| **W31** | world-unify（唯一 world writer） | world-src/spatial、world v4、build-walkable-union、spatialAssembly validator、全链重烘 | 80/80 可走；一个 combined collider/块；0 void、0 fall/stuck、0 夹缝；默认 free-roam；无旧边界阻挡 |
| **W32** | gongbei-climb（数据交 W31 集成） | RGF_Gongbei_Rock 可登顶 collider、踏面/落脚点；e2e | 从日观峰平台走/跳到石顶，站 120 tick grounded，不可穿石 |
| **W33** | slope-daizong-guandi | s694.1–1677.3 斜上坡数据+视觉，不新增 stair | 4–9%/100m、总 +64.7m、无断档平段；视觉可见斜上坡 + 截图 |
| **W34** | overview-cine | 新 mountainOverviewCine.ts 南→北、低→高、26 站 | 26/26 站覆盖、从资源 ready 后启动、跳过/暂停/结束不锁输入；pano-overview-e2e |
| **W35** | hike-merge | openworld #/hike hash router、旧 HikePhysicsShell 功能并入；dev:4174 | 同世界/同存档/同设置；pano-hike-merge-e2e；旧站不改 |

- W31→冻结→W32/W33 的 patch 由 W31 唯一写回并重烘；W34/W35 可先写新模块，app.ts 只能单一集成窗口（W34 的 wiring 先合，W35 后合或用 integrator）。
- World 任一修改：重算 route-stations/nav/pwa/anchors → 通知 W9/W11/W18 → 再开下一项。不得一边跑 gate 一边重烘。

### Wave 2 — 内容、建筑与游玩（世界冻结）
| ID | owner | 范围 | 验收 |
|---|---|---|---|
| **W36** | content-route-life | 密度审计器 + 每 100m≥3 点、支线 2→10、门洞 20/20、桥、街道/古松/碑刻/POI | 有 source/design 标签的 audit + 内容 proof |
| **W37** | content-interiors | 5–8 个可进 hero 内景（门洞/独立 cell/collision/audio/content） | 可进可出、不穿墙、纳入密度 |
| **W38** | foot-ik | 双腿 IK/脚踩地、坡阶适配、和 W23 台阶/W32 拱北石兼容 | IK e2e；不滑脚、不穿阶、可回退 |
| **W39** | layer-completion | 80 cell 的 gameplay/audio/hlod 非 null（真实 url/hash/bytes）、真实 content | validate-world 全层 PASS |
| **W40** | living-taishan | 街市/庙宇气氛：晨钟暮鼓、开收市、香火、灯笼、旗幡、人声、雾/云海/日出、天气联动；NPC 密度/日程 | 6 类 hero 场景截图 + 动态 audit；不降低交互帧率 |

- 并行上限：路线内容、内景、foot IK、layers 各一个 owner；不得同时写 world 数据，确需 world 则排入 W31 单一窗口。每包先写量化 audit 再填内容，缺来源标设计级。
- 内容数量是硬指标：密度≥3/100m，支线≥10，内景 5–8，门洞 20/20，桥覆盖全部 route bridge feature，脚部 IK 可用；不能以 waiver 收尾。若本轮做不完，留为下一轮 NOT_DONE，不写成已通过。

### Wave 3 — 独立验收与最终重绑
| ID | owner | 工作 |
|---|---|---|
| **W41** | qa-gate-rebind | 以新 world/app 重建 ledger、B1、C/D/E/F/B6，全量 unit/e2e/extras；报告真实 FAIL |
| **W42** | independent-review | 对照本计划与 reference、复跑证据、检查阈值/stale/测试空转；重写 PLAN-CONFORMANCE |

- 每波 exit gate 不过不进入下一波；旧断言只能 retire 并附等价新断言；阈值不能偷偷改。最后才可把 PARTIAL 改 PASS；仍未达标的继续标 NOT_DONE。未得到最终批准不 commit。

## 5. 关键验收命令/证据（新增）

- pano-w31-spatial-assembly-e2e：80 cells、anchor/ground/terrain/portal/overlap、随机 lateral 0–2m、双向 roundtrip、corner stress、0 落/卡；
- pano-gongbei-climb-e2e、pano-slope-daizong-guandi-e2e、pano-overview-cine-e2e、pano-hike-merge-e2e；
- contentDensityAudit、interiors、foot IK、layer validation；
- 回归：stairs 57/57、w24 74/74、w25 272/272、w26 68/68、w28 108/108、guard 56/56、site25 209/209、panorama 523/523、unit/check 全绿；
- 视觉：6 个 hero 机位（山麓/街市/松石溪桥/十八盘仰视/南天门/岱顶日出）× 参考对比；独立 critic 盲审；截图存 evidence/。
- 性能仍实测（p50/p95/p99、内存、加载、长任务），但**不再是压质量的前置上限**；目标中端 60fps，未测不宣称达标。

## 6. 明确决定 / 假设（请确认）

1. **首页飞览**：资源 ready 后自动播一次（每 session 一次、可跳过、reduced-motion 不自动），同时永远有「泰山全景飞览」按钮；不会在模型未加载完前播。
2. **#/hike**：不修改旧站。openworld 提供 #/hike 和 dev:4174；用户停掉旧 4174 dev server 后用同一 URL 进入新的融合世界。旧 Hike 键盘/触屏/全屏/HUD/深链功能纳入。
3. **岱宗坊→关帝庙保持斜上坡路**（不插 stair）；其余上坡保留 W23 6,249 阶。
4. **不再以旧 memory budget 作为验收前置**；内存/性能仍记录并优化。旧 gates 仅作历史，新 v4 全套重验收。
5. 旧 known limitation（zhongtianmen 仰视 bench 岩板）进入 W31 重做后的待验证清单；未修前保持 NOT_DONE，不写已解决。
6. 外链仅作架构/体验参考，不直接下载/复用未授权素材；所有资产保持 source/license/confidence 记录。

此计划阶段不修改任何文件；无 git commit/push/tag。