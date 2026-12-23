# 全景游泰山 2.0 · 后续优化完善方案（proposal）

> 2026-12-20 · lead · 基于当前 openworld 的真实数据与 D:/project/ai/grandma-gta 的只读对标。
> 本文是方向与验收口径，不把已 waiver 的 A–F gate 当成“全景游”已完成。

## 0. 一句话结论

A–F 解决的是 **“一条能被证明可行走的御道走廊”**；用户要的是 **“26 个可进入、可停留、可环视、可拍照、可讲故事的景点，与一条真正贯通的山路”**。
下一步不是再修 gate，而是把 full-visual/paving-* 的 corridor 验证物升级为 landmark world：**一条主脊 + 26 个景点场域 + 每景可游览的镜头与模型。**

### 现在的硬事实（必须承认）

- canonical world：contentHash 7dc11b8179f2715b，80 cells、26 stations，s 从 daimiao=0 到 riguanfeng=9869.63。
- full 的 66 个 visual GLB 全部是 generated/full-visual/paving-*.glb（约 10.8 MB 的走廊铺装带）；**没有景点模型层**。
- public/data 里没有按 26 个景点命名的 visual 层；路由里有碰撞/导航/交互层，但不等于全景景点的视觉与镜头资产。
- 旧站仍保有：public/v2/models 26 个景点 GLB（约 310.3 MB，daimiao…riguanfeng）；public/v2/world 有 LOD 文件（lod0/lod1 共 48 个 GLB）；public/models/panorama-layout.json 有 26 个 hotspot；public/models/taishan-panorama.glb 是总览底图候选。
  **旧站只读；资产要复制到 openworld 的 world-src 再清点、重建，不能运行时直接引用旧路径。**
- 旧站 hotspot 的 26 个 id 与 route-stations.json 的 26 个 station id **逐字相同**（daimiao … riguanfeng）。这是接管的天然主键。

### “25 处还是 26 处”的口径

我查到的两份权威清单都是 **26**：route-stations.json 26 站；旧站 panorama-layout.json 26 个 hotspot；旧站景点模型也是 26 个。
**建议以 26 个可到达景点为 canonical list**（岱庙也算一个可游览景点，日观峰·拱北石也算）；若宣传口径必须叫“25 处”，先做内容提案明确合并/不计数哪一项，再改 UI 数字。不要为了凑数悄悄漏接一个已有模型。

## 1. 从 grandma-gta 借什么，不借什么

- **模块化 world kit + 程序化填充 + hero 资产**：26 景点用旧模型/重制模型作 hero；步道、栏杆、石灯、碑刻等重复物用 kit 实例化；不要全 procedural，也不要全是超大模型。
- **独立 actor/动画层与 gameplay 分离**（actor.js 的动画层 + IK 思路）：animationState.ts 已有；下一步接 GLB 骨架，动作层独立于具体角色，脚底贴合/坡阶状态从物理与动画状态机来。
- **一个“活着”的连贯地方，不堆 demo 交互**：一条“一日朝山”主线串 26 景；NPC 沿途反复出现（挑山工、茶棚、拓印师、守松人、气象员），不是 26 个孤立 checkbox。
- **高密度低门槛的“动词”**：每站至少 1 个可做动词：盖印/拓片/奉茶/问路/观云/听钟/拍照；复用 Gameplay core，不每站重写系统。
- **调试 API + 可脚本化真实浏览器验收**（window.__ama / Playwright）：扩展 window.__openworld.tour()：list/enterStation/goTo/setView/startTour/snapshot；tests/panorama-e2e.mjs 以真实输入驱动 26 站。
- **逐帧录制 + 资源优化工具链**（rec/decimate/glb-shrink）：固定时间步截图 baseline；GLB 减面、KTX2 纹理压缩、每站资产预算单。
- **真实文化细节、可读的日常与一点幽默**：泰山用“朝山”的庄重与温度：香火、石阶、松、云海、日出；不要 GTA 式黑色幽默/暴力，也不要虚构到失真。
- **不借**：不换 Three.js、不放弃 Babylon/Havok、不把验收 gate 推倒重来；不为“像 GTA”加与朝山无关的破坏系统。

grandma-gta 最值钱的不是某个 shader，而是 **一个人也能持续产出：小模块、明确调试 API、真实可玩路径、自动脚测试、资产可批量减面**。这套方法正是当前 openworld 需要从“合同正确”转向“内容可游”的加速器。

## 2. 目标世界模型：一条主脊 + 26 个场域

### 2.1 一条 spine，不做三套互不相干路线

- canonical s 取 route-stations.json 的 station s（0–9869.63）；street/stairs 是主脊的连续子段，不再各自定义一套独立世界叙事。
- 世界端点：daimiao（s=0）→ 红门 → 中天门 → 十八盘 → 南天门 → 天街 → 碧霞祠 → 玉皇顶 → riguanfeng（9869.63）。允许地图传送，但“全山路贯通”的验收必须靠步行连续走完 0→sMax→0，不靠 teleport。
- 若旧站 v2/world 的 placement、原 GLB 与当前 arc-s 有偏差：以本站 station s + 当前 full-profile/碰撞/导航为约束，旧 placement 当 prior，不直接照搬旧 x/z。

### 2.2 world.v3 additive 结构（先提案再实现）

attractions 数组新增，不改 v2 语义：

- stationId（与 route-stations 同 id）、s、area（四段）
- anchor（x/y/z/yaw/elevationM）、bounds
- lods（lod0/lod1/hlod url、triangles、bytes）
- views（arrival、hero 等机位 position/lookAt）
- audioZoneId、gameplay（stamp/stop/story）、source/license

绑定规则：每个 station 必须恰好 1 个 attraction；每个 attraction 的 visual/collision/nav/gameplay/audio 引用同一个 stationId；validator 强制。

### 2.3 一站“四件套”+ 镜头

每站交付不是一个模型，而是：
1. **看**：landmark hero model + 1 个 arrival view + 1 个 hero view（可环视/拍照）；
2. **走**：从主路到景点的进入路径/门洞，与碰撞/导航相接；相机不穿模；
3. **做**：一个可做的互动（盖印/拓印/听钟/奉茶/问路/拍照）；接 GameplayController；
4. **记**：一个故事/题刻/图鉴/声音；可被主线“一日朝山”引用；
5. 可选：夜景/雨天/雪后/云海/日出中的一个第二状态。

### 2.4 TourDirector：四种“实景控制浏览”必须是同一个世界

| 模式 | 作用 |
|---|---|
| 步行 | 现有 Havok 胶囊 + B5 五档 + 相机 rig；默认模式；WASD/鼠标/碰撞 |
| 站内导览 | 到达站后，镜头沿预设 1–3 个 hero 机位过渡；可随时按走或自由环视打断；只改相机，不改世界状态 |
| 环视/拍照 | 站点 anchor 有边界轨道，允许看建筑四周、背山、门洞；复用 PhotoController/cameraRig；加 landmark anchor 限制 |
| 总览/地图 | 26 个 hotspot 全景入口；点一个用接近路径或允许瞬移；显示进度/印章/天气；瞬移需显式允许 |

**感觉目标**：落点不是 teleport；从主路走到门洞，看见景，镜头读得出“到了”，按键可停可取景可听；和红门街一样的“能走、能看、有人、有事”，而不是一张 3D 图。

## 3. 资产管线：把旧站 26 个模型变成可用的 openworld 资产

### 3.1 只读清点（先做，别先改）
1. 建 world-src/panorama/landmark-inventory.json：stationId ↔ 旧 hotspot ↔ 旧模型文件 ↔ lod0/lod1/HLOD ↔ placement/layout.source。
2. 只读审计每个 GLB：bbox、三角形、节点数、材质/贴图尺寸、缺失贴图、单位/轴向/原点、是否包含 terrain shell、是否可落地。
3. 权属/来源：逐项登记并核对旧站 docs/CREDITS、模型 source 与许可；未确认的资产不得进入发布候选，用“重建/替换/待定”标注。
4. 结果分三类：ready（可 remaster） / fix（需重定位/裁面/补材质） / rebuild（hero 重制）。

### 3.2 目标目录与 bake

world-src/landmarks/stationId/source.glb（只读拷贝的旧模型/重制源）
world-src/landmarks/stationId/manifest.json（id/anchor/bounds/lods/views/license/origin）
world-src/landmarks/stationId/reference/*.jpg
public/data/landmarks/stationId/lod0.glb
public/data/landmarks/stationId/lod1.glb
public/data/landmarks/stationId/hlod.glb 或 imposter
public/data/landmarks/stationId/collision.json

Bake 工具（新）scripts/landmark-import.mjs / landmark-bake.mjs：校验→归一化原点/尺度/朝向→节点拆除→decimate→LOD/HLOD→贴图压缩（KTX2/Basis，1–2K）→碰撞代理→生成 attraction 记录→validator。

### 3.3 LOD 与预算（建议门槛，真机后锁参）
- LOD0 只在 20–35m 内：hero 目标 ≤200k 三角；LOD1 ≤30k；HLOD/Imposter ≤2k；贴图 ≤2K。
- 同屏可见 ≤600k 三角、draw calls、GPU bytes 设门；一景首屏压缩后预算另锁（先 5–10 MB 数量级，最终按中端实测）。
- 每个 station 必须有 lod0/lod1/hlod/collision 的完整表；缺失 = attractionGate fail。
- 先以 full-visual 走廊铺装当 fallback，landmark 就绪后按 station 覆写；不在运行时拼凑。

### 3.4 资产优先级（全景第一版）
按“登山的体验弧”分四段（与 D 四章对齐）：
- **山麓/入门 5 景**：daimiao、daizongfang、guandimiao、yitianmen、hongmengong（s 0–1874）。先做“岱庙→红门宫”招牌段，验证管线。
- **红门幽境 6 景**：wanxianlou、doumugong、jingshiyu、hutian、huimaling、zhongtianmen。
- **中天云梯 9 景**：kuaihuosanli、yunbuqiao、wudafusong、wangrensong、chaoyangdong、duisongshan、shibapan、shengxianfang、nantianmen。
- **岱顶天街 6 景**：tianjie、bixiaci、tangmoya、wuyueduzun、yuhuangding、riguanfeng。

先做第一段 + nantianmen–riguanfeng 的“山顶名片”双 hero 验证美术极限；再按段铺满，不要先平均分发 26 个大模型。

## 4. 世界观与叙事：不是 26 个打卡点，是一次朝山

- **核心命题**：从岱庙香火到日观峰日出，一日走完泰山。山的四种时间：山麓晨钟、林间午后、十八盘喘息、岱顶日出。
- **主线四章**：山麓 / 红门幽境 / 中天云梯 / 岱顶天街（D-mainline 已有 26 stage）。
- **反复出场的人**：守门人、挑山工、茶棚老板娘、拓印师、守松人、气象员等 5 个以上 named NPC 贯穿沿途，不只 26 个一次性 station。他们会按日程出现，第二次见到会认出来。
- **可做的小动作**：盖印（已有 26 stamps）、拓片、询问、听钟、奉茶、观景/拍照、收集石刻与古树（已有 85 codex）。不要加与朝山无关的暴力/抢车系统。
- **天气/时段**：雨天石阶反光、雪后岱顶、雨后云海、日出、晨钟暮鼓；同一站值得回访。
- **视觉风格**：写实 + 克制的文化庄重；旧站模型若风格不齐，用 reference 照片校色。

## 5. 工程结构与 QA

新增模块建议：
- src/attractions/attractionRegistry.ts
- src/attractions/landmarkRuntime.ts（装载/LOD/碰撞代理/错误隔离）
- src/attractions/tourDirector.ts（walk↔guided↔orbit↔photo）
- src/ui/tourOverlay.ts
- scripts/validate-panorama-gate.mjs、tests/panorama-e2e.mjs
- window.__openworld.tour：list/enter/leave/startTour/setView/snapshot

**Panorama 门（建议新增，独立于既有 waiver）**：
1. 26/26 station 有 attraction 记录；无重复 id；alias 对上；
2. 26/26 有 LOD0+LOD1+HLOD+collision；无 missing 贴图/空模型；anchored；
3. 0→sMax→0 连续走测；每站可从主路走到；所有站位至少到达一次；
4. 每站 enterStation→view→interact→photo→exit 在真实 app 通过；0 console/page error；
5. 每站至少 1 张定机位 baseline，共 26 张；
6. TourDirector 4 模式往返不破坏位置/存档；
7. 每站资产 hash/bytes/tris 账本；中端机实测后锁参。

## 6. 分阶段路线图

| 阶段 | 目标 | 退出证据 |
|---|---|---|
| P0 · 清单冻结 | 26 vs 25 口径；stationId↔旧hotspot↔模型↔placement 全表；license/source 清点；world.v3 attraction 合同草稿 | landmark-inventory.json 26/26；0 unknown；schema 通过 |
| P1 · 首段样板（5景） | daimiao→hongmengong 5 个 landmark 接入，landmark gate + tour 4模式 + 26-shot 机制；用旧模型 remaster 验证预算 | 5/5 enter/view/interact；真实 app e2e；视频/截图；预算数字 |
| P2 · 山顶名片（6景） | tianjie→riguanfeng 6 景；与第一段共同定义 hero 质量；云海/日出/夜色 | 6/6；日出 view；相机与天气组合 e2e |
| P3 · 中段全铺（15景） | 红门幽境6 + 中天云梯9；全山 26/26 models；贯通 0→sMax→0 + 各站可入 | 26/26 attraction；panorama gate；全程往返视频 |
| P4 · 活泰山 | 有名字的 NPC 日程与相遇；每站一个动词/声音/故事；重要天气/节庆；室内3–5 | E 的 waiver 项转实际；内容密度；声音/字幕 |
| P5 · 性能与发布 | LOD/HLOD 上线；资源压缩；中端机实测 1080p60；PWA 离线；发布候选与回滚；玩测 | 预算/真机/试玩/缺陷台账清零；可复现发布 |

## 7. 立即开始的第一批任务（无需等外部资源）
1. 建 world-src/panorama/landmark-inventory.json（26 行，stationId/旧 hotspot/model/bbox/bytes/tri/provenance/state）。
2. 把 world.v3 的 attractions 合同写进 worldContract.ts + validator（先 schema only；无模型时标记 visual=missing）。
3. 做 attractionRegistry + landmarkLoader 的 stub：stub 模型加载 + station anchor 即可跑通 enterStation→setView→photo→exit e2e。
4. 建 tourDirector 第一版 + window.__openworld.tour API；接 daimiao 一处，验证不破坏现有 C/D e2e 与存档。
5. 选 daimiao 作第一个旧模型试验：只读导入→bbox/原点检查→LOD 试验→arrival/hero view→一条 e2e；成功后再批量。
6. 把 world-src/route-stations.json 与 panorama-layout.json join，报告 26/25 差异，给明确 UI 口径。

## 8. 风险与不承诺

- 旧站 GLB 质量未审计，不能声称“已有 26 个成品模型可直接用”；它们只是最优先的候选源。
- 旧站模型/贴图许可需逐项核对，不把旧站路径直接暴露给运行时。
- 目前只有 full 走廊 paving 与局部 v4 资产；全景观感、真实景点模型是新的工作，不在 A–F waiver 的已交付范围。
- 中端设备性能、20 分钟新人试玩、全 20 portal 等旧 carry-forward debt 仍在。
- 本提案只写 plan，不冒充已实现。
