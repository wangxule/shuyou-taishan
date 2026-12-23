# 数游泰山 · Web-first 开放世界全面开发计划

> 依据：[架构方案](</D:/project/opensource/shuyou-taishan-architecture-proposal-2026-12-19.md>) 的整体设计理念，以及其 Web 修订 [交付策略](</D:/project/opensource/shuyou-taishan-delivery-strategy-2026-12-19.md>)。起点是 [P1 首轮结果](</D:/project/opensource/shuyou-taishan/openworld/P1_GATE.md>) 与 [当前 README](</D:/project/opensource/shuyou-taishan/openworld/README.md>)。
>
> **执行纪律：在所有开发完成并通过最终验收之前，不执行 `git commit`、`git push`、打 tag 或改写历史。阶段成果用验收报告、证据文件和可回滚快照保存；最后再做提交。全部新开发留在 `openworld/`，旧站与旧资产源只读。**

## 1. 目标、范围与完成口径

### 1.1 总体目标

把已证明可行的 Web 验证场，做成「**从岱庙晨钟走到日观峰日出，一条能走、能看、能问、能留下的泰山御道**」的 Web 主产品：桌面 Chrome/Edge 为主要体验，WebGL2 为标准回退，手机是独立的轻量体验；PWA/离线章节随后提供，原生客户端不属于本轮必做。

既有的架构不变量全部保留：**一个空间与数据真源、按 s/空间单元流式、视觉/碰撞/导航分层、固定 60 Hz 模拟、数据驱动玩法、可量化验收**。Web 实现采用 Babylon.js 9 + Havok；不为 Web 降低内容与体验标准，也不承诺 GTA5 级写实美术。

### 1.2 当前基线（已完成，保留并演进）

- `openworld/`：Babylon.js 9.40 + Havok，固定 60 Hz 胶囊角色，第一人称相机，真实 Pointer Lock 输入，WebGPU/WebGL2 两档；旧站未改。
- 街段 3 cells（4.83 / 6.20 / 2.79 MB；合计 457 个 OBB）；十八盘 2 cells（292 / 313 KB）；当前 cell 就绪才放行、下一 cell 预热、滞后卸载、覆盖保护，均有流式事件记录。
- 主入口 JS 约 1.22 MB 原始 / 294 KB gzip，另有共享世界模块 806 KB / 191 KB gzip；WebGPU 模块按需加载。
- 开发、生产、生产 50 Mbps/30 ms 限速三组 smoke 均 4/4；WebKit 四象限功能通过；CPU 4× 约 96.5 fps、8× 约 38.1 fps（8× 不达标）。这些是开发机、headless 与限速代理的数字，**不是目标中端机验收**。
- 当前仍是**验证内核**：只有两段世界，只有基础流式与简化碰撞，没有导航、任务、存档、音频、天气、NPC、动画、装备、手机轻量版与完整路线。下文的 A–F 阶段就是把这些全部落实。

### 1.3 全部功能收口（最终必须全部存在）

| 域 | 完成口径 |
|---|---|
| 世界与路线 | 10,412.2 m 御道全线、26 站可达可停留；岱庙、红门街市、松石溪桥、十八盘、南天门/天街、碧霞祠/玉皇顶六类 hero 区；主路及安全支线；近景 1 m 级设计与碰撞，46 m DEM 只做远山 |
| 烟火街市 | 244.9 m、104 开间全量重做/统一 PBR；三坊一门净空正确；≥10 种可辨店型/招牌内容；≥3–5 家可进入 hero 内景（最终 5–8 家）；有店主的临街店可对话/消费/盖章 |
| 角色与镜头 | 第一/第三人称、走/快走/慢跑/跑/冲刺、跳跃落地、上下坡/上下阶；动画状态机、脚部 IK、速度匹配、披风/斗笠等已有 v2 资产经审核后接入；弹簧臂不穿墙 |
| 物理与导航 | 独立碰撞代理（地面、台阶坡面、墙、柱、栏杆、门、桥、水/危险区）；全部牌坊/红门宫门洞/桥面/台阶可走；分块导航，NPC 可跨 cell 寻路；30/60/120 Hz 与掉帧下行为一致 |
| 流式与资产 | 全线 cells 分层的 visual/collision/nav/gameplay/audio/HLOD；预取、取消、重试、缓存、卸载、引用计数；LOD0/1/2/HLOD；贴图压缩、静态合批、实例化；按章节下载 |
| 玩法与内容 | 主线「一日登顶」四章；26 站印章与图鉴；≥36 处石刻/题刻与古树名木条目；≥10 条支线；图鉴/摄影/分享/发现式快速回访；经济与商店；所有文案有来源或有「设计级」标注 |
| 活的世界 | 游戏内 24 小时时间、晴/阴/雾/雨/雨后/云海/雪与四季；日月、雾、湿度和声音联动；晨钟暮鼓、开收市、节庆事件；≥18–24 套 NPC 造型、6 种职业、5 个命名 NPC、街市同时 ≥12 个可见 NPC；日程/避让/LOD |
| 音频与呈现 | Web Audio 总线（Master/Music/Ambience/SFX/Voice/UI）；随海拔/朝向/天气/时段的环境声；分材质脚步、钟声、溪水、瀑布、街市人声；最小 HUD、启动/加载/暂停、设置、对话、图鉴、地图、拍照模式 |
| 存档与包容 | IndexedDB 版本化自动存档、导出/导入、备份、迁移；画质/灵敏度/FOV/字幕/晕动/色弱/文字大小；键盘全流程；手柄与键位重映射；拍照 2K 导出与分享明信片 |
| 发行与运维 | PWA 与离线章节；内容哈希、版本化 manifest、缓存更新/回滚；隐私说明、可选遥测与崩溃信息；许可清单；Windows Tauri 壳可选后置；CI、自动数据验收、性能与截图回归 |

### 1.4 非目标与边界

- 不做射击、载具、犯罪、多人联机、账号体系或内购赌博；做「泰山主题的开放世界」，不是复制 GTA 内容。
- 10.4 km 御道及安全支线可走；24 km 周边地形只做景观，不承诺整座山任意攀爬。
- 手机只承诺轻量体验（约 100 m 街段或一个印章互动，首屏 ≤5–10 MB、约 30 fps），不把完整世界硬塞进手机。
- 不以 Godot/UE5 重写为主路线；PWA 与 Tauri 2 复用同一 Web 包，不算另一个运行时。云存档、原生增强版属于发布后评估。
- 全量内容和所有角色/音频是团队工作量，不是纯代码；时间估计见 §5。

## 2. 目标架构、数据契约与公共接口

### 2.1 运行时不变量

1. **世界真源**只存在 `world-src/` 和构建产物 manifest；运行时只读；不手工改 bake 文件，不写运行时几何补丁。
2. **同一 cell 同源派生** visual、collision、navigation、gameplay、audio、HLOD 六层；门洞、台阶、栏杆、桥等只在一个定义中写一次。
3. **渲染、碰撞、导航三张网分开**：视觉网格绝不交给物理；碰撞是简化代理。
4. **固定 60 Hz 模拟、渲染插值**；输入意图→系统→事件；UI 只发命令、读只读快照，不能直接改场景或向 window 注入事件。
5. 所有状态变更可追溯到事件、存档版本或数据定义；任何「完成」必须附测量或测试证据。

### 2.2 新运行时模块与所有权

~~~text
openworld/src/core/          GameRoot 状态机、InputContext、EventBus、Settings、SaveService、Diagnostics
openworld/src/world/         WorldDatabase、WorldStreamer、Residency、PhysicsWorld、NavWorld、LOD 管理
openworld/src/player/        PlayerController、AnimationController、CameraRig、Footsteps
openworld/src/gameplay/      Interaction、Dialogue、Quest、Inventory、Codex、Stamps、Shop、TimeWeather、NPC、Photo
openworld/src/presentation/  AudioBus、天空、雾、雨雪、粒子、光、后期与画质档
openworld/src/ui/            标题/加载/暂停/设置/对话/地图/图鉴/明信片；只读快照 + 命令
openworld/content/           quests/dialogues/interactions/items/codex/schedules/weather 等数据表
openworld/world-src/         路线、剖面、规则、cell 设计、来源/许可/置信度账本（唯一作者侧）
openworld/tools/world-bake/  归一化、规则实例、分层构建、离线导航/代理、预算、校验
openworld/tests/             unit、e2e、sim-route、perf、visual、data-validation
openworld/docs/gates/        A–F 门禁报告、ADR、预算、许可账本
~~~

- `GameRoot` 只允许显式状态：`Boot → Title → Loading → Playing ↔ Paused/Dialogue/Photo → Result`；每个状态声明输入上下文、是否推进世界时钟、是否允许流式加载、是否可存档。失焦/切换标签自动暂停；Esc 打开暂停而不是退出；Pointer Lock 失败有「点击画面继续」回退。
- `WorldDatabase` 只读 manifest。`WorldStreamer` 负责请求/取消/重试/预取/卸载/引用计数；`PhysicsWorld` 只接受已加载 collision；`NavWorld` 只接已加载 nav；`Presentation` 最后接 visual。cell 未达到 required 层绝不 step 玩家。
- 任务、对话、库存、图鉴、印章、时间天气、NPC 都由各自 system + 内容表驱动；世界节点不保存唯一状态。

### 2.3 `world.v2` 数据契约（构建输出）

~~~jsonc
{
  "schemaVersion": "world.v2", "worldId": "shuyou-taishan", "contentHash": "sha256:…",
  "route": { "id": "hongmen-yudao", "sMin": 0, "sMax": 10412.2, "sources": [ /* id、版本、置信度、许可 */ ], "sections": [] },
  "cells": [{
    "id": "route.1700_1800", "kind": "route | plaza | interior | hlod",
    "s": [1700, 1800], "bounds": {}, "deps": [],
    "layers": {
      "collision": { "url": "…", "hash": "…", "bytes": 0 },
      "navigation": { "url": "…", "hash": "…", "bytes": 0 },
      "gameplay": { "url": "…", "hash": "…", "bytes": 0 },
      "visual": { "url": "…", "hash": "…", "bytes": 0 },
      "audio": { "url": "…", "hash": "…", "bytes": 0 },
      "hlod": { "url": "…", "hash": "…", "bytes": 0 }
    },
    "prefetch": { "aheadM": 150, "keepBehindM": 75 }, "budgets": {}
  }],
  "features": [{ "id": "…", "kind": "interaction | portal | stamp | marker | npc", "cellId": "…", "pose": {}, "ref": "…", "conditions": [] }]
}
~~~

- 每个 cell 的每一层必须有 `url/bytes/hash/schemaVersion`；构建校验哈希与引用完整性。缺失层引用直接阻断发布。
- 碰撞层是 `ColliderProxy[]` 而不是渲染网格：`shape: box | cylinder | capsule | convex | ramp | trimesh`，`semantic: ground | solid | rail | door | water | trigger`，显式 collision layer/mask；台阶是视觉台阶 + 连续坡面代理；门柱与门洞净高/净宽来自同一份 feature。
- 每个来源字段带 `sourceId + confidence: measured | designed | estimated + license`；没有实测就要标「设计级」，不得写成实测。当前的发卡弯弦与 riser 删行只能作为设计级候选，需在 A 阶段由源级规则正式决定。
- 当前 `cells.manifest.json`、`streetWorld.ts`/`stairsWorld.ts` 的专属 manifest 与范围常量被 `world.v2` + 通用 `WorldDatabase` 替换；s 区间、路径、资源全部从 manifest 来，不再散落在页面/交互代码。

### 2.4 公共接口与状态流

- `GameRoot.boot()/start(session)/pause(reason)/resume()/enterPhoto()/exit()`；状态转换为唯一入口，不能由子组件绕过。
- `WorldStreamer.setAnchor(pos, dir)`、`ensureCell(id, requiredLayers)`、`acquire(id, owner)/release(id, owner)`、`tick(dt)`；事件 `cell.loaded/cell.failed/cell.evicted/stream.stalled`。`ensureCell` 只在 gameplay+collision+nav 全部就绪时 resolve；`isCovered(s)` 是固定 tick 的守卫。
- `PlayerController.step(intent, dt)` 固定 1/60；`CameraRig.solve` 用物理形状查询；`InteractionService.prompt()` / `use(id)`；`QuestService.notify(event)`；`DialogueRunner.choose(node)`；`SaveService.save(reason)` / `load()` / `migrate(old)`。
- 事件例：`interaction.used`、`quest.objective`、`time.changed`、`weather.changed`、`cell.entered`、`stamp.collected`。条件 DSL 限定为 flags/持有物/任务阶段/时间/天气/已访谈，禁止任意脚本。
- `window.__openworld` 只在专门的 e2e 构建与 `import.meta.env.MODE === "e2e"` 下注入 test adapter；生产构建无调试全局、无隐藏 teleport 捷径。
- 存档是一个版本化可序列化对象（flags、quests、objectives、inventory、stamps、codex、position、checkpoint、playtime）；设置单存；IndexedDB 本地优先，导出/导入 JSON；每站/购物/盖章/对话结束/退出自动保存并保留上次成功备份。

## 3. 执行阶段与门禁

阶段按依赖顺序推进；前一 Gate 未过不进入下一阶段。A–C 必须依次完成，D/E 可对已锁版本并行开内容线程，但任何内容进入发行前必须回到对应 Gate 复验。

### 阶段 A · 世界契约、运行时骨架与验收底座（约 3–4 周）

- **A1 基线与来源冻结**：不做任何 git 操作；写 `docs/baseline.md`，记录当前 P1 数字与未解决项；把 `openworld/` 作为唯一新内核；旧站只读。
- **A2 `world.v2` 与构建器**：在 `world-src/` 建立 source → normalize → design → bake → validate → publish 六段流水线；把现有街段/十八盘 5 个 cell 迁入；把 `scripts/build-world.mjs` 拆成可测试模块；输出哈希、来源、许可和预算；当前两个候选修法的决定与依据入 ADR。
- **A3 运行时骨架**：引入 `GameRoot`、输入上下文、EventBus、Settings/Save 骨架、通用 `WorldDatabase`；把 `app.ts` 的页面逻辑移到 core/world/player/ui；保留现有操作与两个 zone 的功能。
- **A4 质量底座**：建立 `npm run world:build`、`world:validate`、`test:unit`、`test:e2e`、`test:sim`、`test:perf`；把现有 smoke/限速/WebKit/CPU 测试迁移为 CI 可跑；建立截图基准与预算报告；生产构建移除 e2e 全局。

**A 门退出**：schema/引用/哈希验证通过；现有 5 个 cell 可一键重建；四象限回归、WebKit 与流式事件仍通过；`tsc` 与生产构建零错误；无生产调试全局；每个来源有许可与置信度；ADR 记录两个候选修法与「设计级/实测」口径。

### 阶段 B · 全御道可行走内核与 Streaming v2（约 5–7 周）

- **B1 源路线/拓扑清理**：把 0–10,412.2 m 的中心线、13,042 行 profile、66 个 corridor chunk 与 26 站统一到 s 主定义；对架构报告已指出的 738 行 topmost 异常、19 个重叠区、7 个 portal 与旧模型偏移逐项给出源级处理（分段、桥/平台、裁剪、重测或标设计级），禁止自动挖洞或运行时跳行。
- **B2 碰撞代理与通行层**：全线路面、台阶坡面、桥面、门洞、牌坊、栏杆、挡墙与危险边界以独立代理派生；确定 collision layer/mask；接缝连续。建立「地面可走、阻挡、净空、可交互」语义。
- **B3 流式 v2**：按 100–200 m 御道 cell、宽场地 2D tile、室内独立 cell、远景 HLOD 生成；加载顺序 gameplay+collision+nav → visual；前方约 150 m 预取、身后 50–100 m 保留（阈值基准后定）；最多 2–3 并发；`AbortController`、重试/退避、去重、引用计数、取消、卸载后清干净；快速传送/回退/掉线时也安全。街段与十八盘的旧专属 streamer 全部迁入通用 streamer 后删除。
- **B4 导航 v1**：优先采 Recast/可行路点图；全部 route cell 的导航块可加载，支持跨 cell 寻路；街段/宽场地可提升为 NavMesh。NPC 尚可占位，但路线必须实际可寻路。
- **B5 角色与镜头基础**：固定 60 Hz；走 1.35→快走 2.2→慢跑 3.4→跑 5.0→冲刺 6.0 m/s（可调、连续加减速）；r=0.32/h=1.72、眼高 1.62；coyote time/输入缓冲/落地；第一与第三人称，弹簧臂物理查询，不穿墙。30/60/120 Hz 同一输入轨迹与跳跃高度在容差内。
- **B6 QA 自动化**：无头确定性机器人按固定 tick 从 s=0 走到 10412.2 再返回；记录每 tick 的 s/x/y/z/grounded/速度/所在 cell；门洞净宽与净高、台阶升程、接缝、栏杆阻挡、相机穿墙都要断言；生成预算报告。

**B 门退出**：0→10412.2→0 双向往返 0 次非法 fall/respawn、0 次死卡、0 个缺 cell/缺碰撞；26 站均可到达，全部 portal/桥/台阶通过；33 帧率变化的固定 tick 测试通过；流式过程中无「可走空单元」；目标中端机至少在同一权威走测中可跑，读数为后续预算基线（未达标先修，不进入 C）。

### 阶段 C · P2 垂直切片：关帝庙→红门宫 244.9 m + 十八盘 60–150 m（约 9–12 周）

**范围只锁定这一条切片，但要把最终功能全部打通：**

- **内容**：街段 104 开间统一 PBR/材质/招牌；三坊一门与红门宫拱洞净空、旧模型不穿模；≥3–5 家可进入 hero 内景（15–40 m²，门后独立加载）；≥10 个不同店型/店招、≥5 个独立事件/交互；≥6–10 个 NPC（有职业与动作），灯笼/蒸汽/火炉/摊位动态对象；十八盘 hero 60–150 m 的真实台阶几何、栏杆、挡墙与回望视点。
- **角色**：接入旧站 v2 角色/动画前先验许可与来源；动画状态机（Idle/Walk/Jog/Run/Sprint、上下坡/上下阶、跳/落、转向、交谈/招手/使用物品）、速度匹配与迟滞；脚部 IK、脚步事件与落地音；全 UI 可切第一/第三人称且不跳变。
- **玩法系统全部上线**：交互、对话、任务（第一版「一日登顶」主线的一章/序章）、印章/图鉴样本、库存、商店、时间/天气、NPC 日程基础、音频总线、拍照、暂停/设置/存档、读档。数据表与运行时分离；无硬编码任务节点。
- **状态与 UI**：Boot/Title/Loading/Playing/Paused/Dialogue/Photo；开始屏选画质/视角/灵敏度；最小 HUD（罗盘、互动提示）；地图/图鉴/设置；加载进度；键位可改。
- **呈现与声音**：街市白天/夜晚/雨天至少可切换；地面湿/干与光影变化；环境声、脚步、牌坊/庙前声景；第一/第三人称与相机反馈；基础可访问性与晕动选项。
- **性能与 QA**：Playwright 四象限 + 限速 + WebKit + 弱算力代理；门洞/台阶/栏杆/相机穿墙/存档/对话退出自动回归；截图基准；至少 20 分钟新人试玩。

**C 门退出**：未参与开发的人可在 20 分钟试玩中认出泰山/红门街市并愿意再走；无软锁；门洞/台阶/栏杆/镜头问题 0；目标中端机 1080p 标准档 60 fps、p95 ≤16.7 ms；首包/首可操作时间/流式卡顿达标；存档继续正确；所有已完成功能均有自动化或人工验收记录。只有通过此门，才允许批量铺全线内容。

### 阶段 D · P3 全御道内容：10.4 km、26 站、四章主线（约 4–6 个月）

- **六类 hero 区**：① 岱庙序章（岱宗坊/关帝庙晨钟）；② 红门街市（C 阶段成果定版）；③ 松石溪桥（万仙楼→中天门、经石峪支线、云步桥/瀑布、五大夫松等）；④ 云梯天险（十八盘全线、朝阳洞/对松山、升仙坊、南天门）；⑤ 天门天街（南天门、天街店铺、观景栏）；⑥ 碧霞祠—唐摩崖—五岳独尊—玉皇顶—日观峰。
- **全路线内容**：每 100 m 至少 3 个可感知点（可看、可听/做、可留）；26 站各至少一个视线/故事/互动停点与印章；≥36 处石刻/题刻与古树名木；全部桥/门洞/牌坊与主线分岔；四段断面规范（街市、松石、天梯、岱顶）；四章主线「一日登顶」完整；发现式快速回访。
- **户外与天气**：四时/晴/阴/雾/雨/云海/雪初版；日月方位、晨钟暮鼓、开收市；室内烘焙光、外景方向光 + 局部灯；只在通过预算后启用 GI/高级阴影。
- **LOD/HLOD、贴图压缩、实例植被、建筑合批**依次落地；每个大区设可玩 Lock 版本与预算；新增资产须过来源/许可/性能门。
- **完整 QA**：全路线双向机器人继续；26 站、七 portal、桥/台阶；各天气时段帧时、内存；内容密度账本；视觉参考图/同机位评审；存档跨区继续。

**D 门退出**：对应架构方案 P3 的硬门槛——机器人 0→10412→0 不卡、不掉、不靠跳跃过门槛；26 站全可到；有 4 章主线与 26 站印章；每站有 1 个停点；全部 portal 通过；基准机 60 fps；每 cell 有许可/来源/预算；无「空有模型无互动」的站点。

### 阶段 E · P4 生活世界与内容（约 3–4 个月）

- NPC：≥18–24 套造型、6 类职业、≥5 个命名 NPC，街市同时 ≥12 个可见；日程（起床/摆摊/上山/用膳/收摊/休息）、对话/交易/任务条件、避让与 LOD 池化；读档不瞬移。
- 可进内景扩至 5–8 个；≥10 条支线（茶、松石铭记、等一场日出等）；四时/节庆事件/晨钟暮鼓/雨后瀑布等；图鉴/摄影/明信片/季节回访。
- 音频打磨、环境声随海拔/时段/天气；可访问性完整（字幕、语速、色弱、晕动、字号、单声道、动态压缩）；手柄与键位重映射；完整地图/任务日志/成就式体验但不做赌博式机制。
- 60–90 分钟体验测试：不靠任务箭头也能找到事情做，记录并关闭至少 3 个「让人主动提起的泰山瞬间」的体验问题；崩溃/存档回归/内存回归。

**E 门退出**：内容密度与 NPC/事件数量达标；所有对话/任务/商店/收集/Save migration 回归通过；发布候选内容锁定；无 P0/P1 缺陷。

### 阶段 F · P5 性能、离线与发行候选（约 2–3 个月）

- 性能/内存/LOD/纹理流送总清理：目标中端机 1080p 60 fps、p95 ≤16.7 ms；流式 p99 ≤50 ms 且每 10 分钟 >33 ms 卡顿为 0；内存标准档 1.5–2 GB、高画质 2.5–3 GB；GPU/内存/加载/长任务报告入库。
- PWA：manifest、Service Worker、按章节缓存与离线继续、配额/清理/更新提示；内容 hash + 长缓存 + 版本回滚；可选 Tauri 2 Windows 壳在 PWA 验收后评估，不阻塞发行。
- 存档迁移与导入/导出、损坏恢复；错误边界和离线提示；可选遥测/崩溃报告需用户同意并说明保留期限；许可证/隐私/版权清单；内容与文化顾问审阅。
- 浏览器/设备矩阵：Chrome/Edge WebGPU/WebGL2、Firefox、Safari 26+、iOS/Android 轻体验、微信内置浏览器；低端真实设备；弱网/断网/切标签/锁屏/恢复；目标硬件必须有真机记录。
- 发布候选：版本文案、升级说明、回滚、CDN/部署说明；全量自动+人工验收、无 P0/P1 缺陷。**只有 F 门通过后**，在用户允许的时点检查最终 diff、跑完整测试并提交。提交前不 commit；不 push 未获指示。

## 4. 量化门禁（目标，需目标中端机实测，不是当前成绩）

| 项 | 硬目标 |
|---|---|
| 首可操作（中端 PC、50 Mbps） | 冷启动 ≤10 s；热缓存 ≤3 s |
| 首包/首屏 | 能开始走的最小集 ≤15–20 MB（压缩传输）；初始 JS ≤2–3 MB gzip；当前 494–545 KB gzip 只是良好起点 |
| Cell | 3–10 MB；最多 2–3 并发；有取消/重试；下一 cell 提前 ≥150 m；保留身后 50–100 m；一次失败不丢玩家既有进度 |
| 性能 | 中端独显 1080p 60 fps、p95 ≤16.7 ms；标准 WebGL2 中端核显 720–1080p 30–60 fps；手机轻量约 30 fps |
| 流式卡顿 | p99 ≤50 ms；每 10 分钟 >33 ms 的流式卡顿 0；无「可走空 cell」 |
| 内存 | 标准档 ≤1.5–2 GB、高画质 ≤2.5–3 GB；移动另定；加载后不掉进持续增长 |
| 全路线可玩 | 0→10412.2→0 双向往返；26 站；全部 portal/桥/台阶；0 非法 fall/respawn；0 死卡 |
| 时间一致性 | 30/60/120 Hz 相同输入的状态误差在容差内；镜头不穿实体；门洞/栏杆通过 |
| 内容密度 | 每 100 m ≥3 个可感知点；街市/全路线指标见 §1.3；所有资产有 source/license/confidence |
| 完成质量 | 无 P0/P1 缺陷；全自动测试绿；人工试玩记录；存档可迁移；无生产 `window.__*` 依赖 |

## 5. 跨阶段测试、故障模式与执行纪律

### 5.1 测试层

1. **数据静态校验**：schema、引用、哈希、重复 ID、许可/来源、净空、台阶、门洞、无重叠穿模、预算；失败阻断 build。
2. **单元测试**：时间/任务/对话条件/商店/库存/图鉴/存档迁移/math；纯数据和系统无渲染依赖。
3. **确定性模拟**：固定 tick 的全线机器人、跳/落/转向、门洞/栏杆、路径寻路、存档后恢复；手机轻量另测。
4. **浏览器 e2e**：Playwright 四象限、限速、WebKit、CPU 限速；启动、暂停、失焦、pointer lock、存档、切内外景。
5. **性能与资源**：p50/p95/p99、掉 tick、长任务、JS heap/内存、网络字节、cell 加载时间；每阶段存报告。
6. **视觉与体验**：关键机位截图回归、同机位参考对比、20 分钟与 60–90 分钟人工试玩；结论必须记录。

### 5.2 故障与边界（必须有测试）

- cell 下载失败/超时/取消/乱序/重复请求：指数退避，只留一 request，失败显示可重试；不步进缺 collision/nav 的 cell。
- 跨边界快速回退/反复横跳/传送/回起点：不闪退、不重复 body、不遗留 mesh/material；新 cell 未就绪前暂停物理并以 HLOD/遮蔽填补视觉。
- 标签隐藏、失焦、pointer lock 失败/丢失、全屏拒绝、移动端触摸：明确暂停/继续/回退；不能靠 pointer lock 才能开始。
- 低 fps/掉帧/高刷屏：固定 tick 不受渲染帧率影响；有限追帧上限；掉落或超时的处理有日志。
- WebGL 上下文丢失/WebGPU 设备丢失：停表、显示恢复界面、清 GPU 资源，不重复 init；WebGPU 不可用回退 WebGL2。
- 存档损坏/旧版本/配额满/无痕模式/跨版本：备份读取、迁移失败回退、导出恢复提示，不静默清进度。
- 任务/交互重复触发、冷却、退出对话/拍照/暂停后状态错误：事件幂等、one-shot flag、事务式效果；存档只在稳定点写入。
- NPC 卡住/引用未释放/跨 cell 目标不存在：超时重寻路、降级为停留、离区池回收；不能把 NPC 胶囊并进静态碰撞。
- 时间/天气边界：读档/跨日/时区、脚本事件与随机天气优先级、不可用时退化成晴；关键日出/云海可脚本保证。

### 5.3 工程纪律与并行

- **不提交**：A–F 期间不 `git commit/push/tag`；阶段可回滚靠文件快照和报告；所有改动留在 `openworld/`。最终 F 门通过后才按用户约束提交。
- 目录所有权清晰：数据/烘焙负责 `world-src/`、`tools/world-bake/`；runtime 负责 `src/core|world|player`；玩法负责 `src/gameplay`；美术/音频与 QA 各自只改自己的内容表/资源/测试；共享接口先写 ADR 再改。
- 依赖：A→B→C→D 为主关键路径；C 起可并行角色/动画、音频、UI；D 按六 hero 区分波段锁版；E 的写手/美术在 D 的后半段预生产，但不进发行前验收。
- 每 Gate 交付一份 `docs/gates/<gate>.md`：改动、数字、失败项、证据、下一步；任何预算退化必须当阶段修，不带病进下一阶段。

## 6. 假设、外部输入与风险

- **团队/周期假设**：8–12 人全职、具备 3D 内容与 QA 能力；从当前 P1 基线到发布候选约 **12–16 个月**（A–C 约 4–5 个月先到垂直切片）。若人数少，顺序与门槛不变、周期等比拉长；所有周期不含测绘/审批/版权等待。
- **用户/组织输入**：中心线与高程实测或授权、建筑测绘资料、许可与授权书、文化与宗教内容审阅、目标低/中端设备和真实浏览器环境。拿不到实测就明确用「设计级」数据做艺术重建，不改口称实测。
- **已明示风险**：路线重叠/topmost 未清会卡死全线；因此 B 门是硬门，不能靠「先上内容再修」；Web 性能和移动端限制要求把 LOD/HLOD、贴图压缩、流式调度当一级工作；音频/动画/剧情/美术成本不因 Web 减少；范围爆炸用 C 门和内容预算封印。
- **合规**：全部资产来源、许可和署名入 manifest；Esri 等当前非商用数据在商业发行前替换；不歪曲历史、不把宗教场所娱乐化，所有文案有来源或设计级标注；遥测需同意。

## 7. 批准后的第一批动作（Week 0）

1. 写 `openworld/docs/development-plan.md` 与 A 阶段 ADR，建立 `docs/gates/A.md` 骨架；确认不向 Git 写入任何内容。
2. 开工 A1–A4：`world.v2` schema + validator、构建器分模块、`GameRoot`/通用 `WorldDatabase`/Streamer 接口、CI 测试入口；把现有 5 个 cell 迁入并用同一套回归。
3. 生成「10.4 km 数据问题清单」：topmost 738 行、19 区、7 portal、站坐标、候选修法；每条有 owner、证据、源级处理决定；未解决项不允许进入 B。
4. 提交 A 门报告与数字；A 门通过后才进入 B。当前不进行任何 commit。

---

_状态：已批准（2026-12-19）。执行起点：阶段 A。按约束，最终验收前不提交 Git。_


> 2026-12-19 用户授权：批准采用 design-level 路线重做并继续全任务；按 reviewer G1–G7 整改，不提前提交。
