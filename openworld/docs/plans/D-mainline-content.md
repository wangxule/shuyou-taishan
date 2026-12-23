# D 主线内容 · 四章「一日登顶」· 26 站（设计级）

> task-75 · 阶段 D「全御道内容：26 站、四章主线」· 2026-12-20 · owner d-story-content
> 交付（全部**新文件**）：world-src/gameplay/d-mainline.content.json、tests/unit/dMainline.test.mjs、本文件 docs/plans/D-mainline-content.md。
> 状态：**设计级四章主线数据 + 核心校验 + 单测 + 文档**。未改 app / world / 既有文件；未改 package.json；未执行 git 操作。
> 这是 **design-level** 数据：不是测绘实测，不是 D 门放行证据；D 门的 26 站走测、世界接线、六 hero 区视觉等仍由 D 的其它任务 / 门禁判定。

## 1. 结论（TL;DR）

- **4 章主线**（dmain.ch1.shanlu → dmain.ch2.hongmen → dmain.ch3.yunti → dmain.ch4.daiding），每章与 route-stations.json 的一个 chapter 分组 1:1 对应：山麓 / 红门幽境 / 中天云梯 / 岱顶天街；无交叉、26 站按 order 全部覆盖。
- **26 站 · 26 stage · 26 印章 · 26 reach region · 26 个必到 stop**：每站 1 个 stage，必做目标为 stop（驻足短对话）+ seal（盖站印）；除起点岱庙外还有 reach（进入站区）；5 个关键站另有 talk（命名 NPC）。
- 计数：quests 4 · stages 26 · objectives 82 (reach 25 / interact 52 / talk 5) · stamps 26 · regions 26 · interactions 59 (stamp 26 / inspect 26 / talk 5 / chat 2) · dialogues 33 (83 nodes / 20 choices) · codex 85 (station 26 / inscription 35 / tree 14 / culture 6 / chapter 4) · items 7。
- validateGameplayContent(content) → []（0 error；直接调用 src/gameplay/validate.ts，无 schema 改动）。
- node --experimental-strip-types --test tests/unit/dMainline.test.mjs → **14 tests / 14 pass / 0 fail**（约 0.31 s，Node v24.15.0，Windows）。
- 用真实 GameplayController（非 fake）跑完整条 golden path：4 章全 completed、26 stage 全过、26/26 stamps、85/85 codex、5 个 required NPC 对话全 talked，2 个可选 chat 补齐最后 2 条 codex。另有「越级走 → 被条件挡下 → 回头仍可通关」、3 个切点读档续玩、重复交互幂等 3 组测试。
- **设计级标注**：$comment 置顶声明 + 每个顶层实体 designLevel: true + 全部 codex / stamp 名称含「（设计级）」+ 4 个 quest 的 chapter 含「设计级」；$comment 明写「不是测绘实测锚点 / 不是 sNearestCurrent / 未按 offsetAtSM 校正」。全表不含 measured / confidence 字段。

## 2. 输入与口径

### 2.1 读过的输入

| 输入 | 用途 |
|---|---|
| docs/development-plan.md §1.3 / §3 阶段 D（L150–158）、D 门退出（L158） | 4 章主线、26 站印章、每站 1 停点、≥36 石刻/题刻/古树名木、每 100 m 密度等要求 |
| world-src/route-stations.json（route-stations-2，26 站，2026-12-19T16:21Z snapshot） | 站 id / order / name / chapter / s / altitudeM；四章分组；s 锚点 |
| src/gameplay/validate.ts（GameplayContent）、conditions.ts、quests.ts、dialogue.ts、interaction.ts、inventory.ts | 实际 core schema、条件/效果 DSL、objective kind、dialogue/quest 状态机 |
| world-src/gameplay/c-street-slice.content.json | 设计与命名习惯（$comment、名称后缀「（设计级）」、chapter 标注） |
| tests/unit/gameplaySlice.test.mjs | GameplayController 的用法与断言风格 |
| docs/plans/B1-stations.md §3.2 / §3.7 | s 与 sNearestCurrent 的区别与用途限制 |

### 2.2 s 锚点口径（重要）

本表的 s = route-stations.json → stations[].s（**nominal arc s**，m），四舍五入到 0.001 m；全表范围 0 → 9869.633，与 sDefinition.range / sMax 对齐（源 sMax 9869.632718558894）。

**不是**：

- 不是实测锚点（未测量、未 GIS 复核、未现场核点）；
- 不是 sNearestCurrent（「站 x,z 在当前 guide 上的最近点」读法）——多个站二者差很大：jingshiyu s=3710.841 vs sNearestCurrent=3651.1；yuhuangding 9583.069 vs 9503.3；wuyueduzun 9511.147 vs 9455.8；chaoyangdong 7254.767 vs 7285.7；nantianmen 8502.566 vs 8485.0；
- 未按 offsetAtSM / offsetCurrentM 做几何偏移校正；route-stations 当前 confidence 仍为 high 16 / medium 10 / low 0，原文件为准。

**接线注意**：真正在「当前 candidate guide 上放触发点」时，需按 docs/plans/B1-stations.md §3.2 复确认用 s 还是 sNearestCurrent，并做一次位置复核；本表只负责设计级内容与 s 的**名义锚**。不要把名义 s 当成「已验证的触发点坐标」。

另外：c-street-slice.content.json 的 s 是 street 域（1652.6–1897.5，source-s 口径），与本表 full arc s **不是同一把尺**；**不要**把两个 content 直接按 s 合并。本表独立成档，id 全部 dmain.* / *.d.*，与 C slice 零 id 冲突（test：240 个 id 全局唯一，且与 C slice 全部 id 的交集为空）。

## 3. 数据总览

```text
d-mainline.content.json  (top-level keys = validator 允许的 7 个数组 + $comment)
  $comment
  items              7   permit / rubbing / spring / sachet / postcard / ribbon / tea
  codex             85   station 26 · inscription 35 · tree 14 · culture 6 · chapter 4
  stamps            26   stamp.d.<stationId>；stationId = route-stations id；s = 站锚；codexId = codex.d.station.<id>
  regions           26   region.d.<stationId>；s = 站锚；radiusM 6.0（yitianmen/hongmengong 为 2.7，防重叠）
  quests             4   dmain.ch1.shanlu / ch2.hongmen / ch3.yunti / ch4.daiding；stages 4+6+10+6=26
  dialogues         33   26 stop（无 npc） + 5 talk（必做 NPC） + 2 chat（可选 NPC）；83 nodes / 20 choices
  interactions      59   stamp 26（.seal） + inspect 26（.stop） + talk 5（.talk） + talk 2（.chat）
```

- **objectives 82**：reach 25（除岱庙）、interact 52（26 stop + 26 seal）、talk 5。全部为**必做**（未用 optional）。
- 顶层**没有**新增字段：只用了 GameplayContent 允许的 items/stamps/codex/regions/quests/dialogues/interactions + $comment。designLevel: true 是加在每条实体上的附加标记（validate.ts 不拒绝条目上的未知字段），**不是新 schema 字段**；若以后上严格 JSON Schema，请把它列入允许项或改回文件级标注。
- 用到的 effect：giveItem 7 · unlockCodex 85 · setFlag 11 · addCounter 5 · startQuest 3 · addStamp 26；用到的 condition：item、quest（无 time / weather / flag / stamp 条件）。
- 没有 photo / time / collect objective：当前 app 没有对应 notify 证据，故不写无法由现有事件推进的目标；留给 D/E 接摄影 / 时间天气后再加。

## 4. 四章结构

| 章 | quest id | route-stations chapter | 站数 | 站点（stage 顺序） |
|---|---|---|---|---|
| 第一章 · 山麓晨钟 | `dmain.ch1.shanlu` | 山麓 | 4 | `daimiao` → `daizongfang` → `guandimiao` → `yitianmen` |
| 第二章 · 红门松石 | `dmain.ch2.hongmen` | 红门幽境 | 6 | `hongmengong` → `wanxianlou` → `doumugong` → `jingshiyu` → `hutian` → `huimaling` |
| 第三章 · 云梯天险 | `dmain.ch3.yunti` | 中天云梯 | 10 | `zhongtianmen` → `kuaihuosanli` → `yunbuqiao` → `wudafusong` → `wangrensong` → `chaoyangdong` → `duisongshan` → `shibapan` → `shengxianfang` → `nantianmen` |
| 第四章 · 岱顶日出 | `dmain.ch4.daiding` | 岱顶天街 | 6 | `tianjie` → `bixiaci` → `tangmoya` → `wuyueduzun` → `yuhuangding` → `riguanfeng` |

- **章 ↔ route chapter 1:1**：由 test 对 STATIONS.filter(chapter==...) 与 quest.stages 的站序做 deepEqual；无交叉、无遗漏（26/26）。
- **链路门控**：仅 ch1 autoStart: true；ch1→ch2→ch3→ch4 由上一章 onComplete 的 startQuest 拉起；ch4 onComplete 收尾：setFlag dmain.complete、dmain.sunrise、addCounter dmain.mainline.completions、unlockCodex codex.d.chapter.4、giveItem item.d.ribbon。
- 每章 onComplete 共有：setFlag dmain.chN.done、addCounter dmain.chapters、unlockCodex codex.d.chapter.N、startQuest（ch1–3）。
- 时辰叙事（只写在描述里，**不作 time 条件**，不卡主线）：第一章 卯时山麓晨钟 → 第二章 上午红门松石 → 第三章 午后云梯天险 → 第四章 黄昏至次日破晓岱顶日出。
- chapter 字段例：一日登顶 · 第一章 · 山麓晨钟（设计级）；title 例：第一章 · 山麓晨钟。四章 description 均为设计级中文文案。

### 4.1 六类 hero 区落点（对应开发计划阶段 D）

| hero 区 | 本表主要落点（站） |
|---|---|
| ① 岱庙序章（岱宗坊 / 关帝庙晨钟） | daimiao → daizongfang → guandimiao → yitianmen（ch1） |
| ② 红门街市 | guandimiao → yitianmen → hongmengong（C 阶段街段，跨 ch1–ch2） |
| ③ 松石溪桥 | hongmengong → wanxianlou → doumugong → jingshiyu → hutian → huimaling（ch2；含经石峪、云步桥/瀑布方向、五大夫松） |
| ④ 云梯天险 | zhongtianmen → kuaihuosanli → yunbuqiao → wudafusong → wangrensong → chaoyangdong → duisongshan → shibapan → shengxianfang → nantianmen（ch3） |
| ⑤ 天门天街 | nantianmen → tianjie（ch3 末–ch4 首） |
| ⑥ 碧霞祠—唐摩崖—五岳独尊—玉皇顶—日观峰 | bixiaci → tangmoya → wuyueduzun → yuhuangding → riguanfeng（ch4） |

> 六类 zone 名同时写入 4 个 quest 的 description 与 $comment（关键词可检索）。这些只是**内容落点**：六 hero 区的视觉/碰撞/预算完成度不在本文件范围（见 §8）。

## 5. 26 站覆盖表

列说明：stop 列是 int.d.<id>.stop 的 label（kind inspect，prompt 驻足，once:true，对话 dlg.d.<id>.stop 2 节点）；所有站还都有 int.d.<id>.seal（kind stamp，once:true，prompt 盖印）与 region.d.<id>。talk 列非「—」的站另有 int.d.<id>.talk（kind talk，必做 talk 目标，可重复对话）。I:=inscription，T:=tree，C:=culture（codex.d.inscription.* 等；站图鉴另有 codex.d.station.<id>，由 .seal 解锁）。

| # | 站（id · 名） | s (m) | stop 停点（驻足） | talk NPC | 该站 feature codex |
|---|---|---|---|---|---|
| 1 | `daimiao` · 岱庙 | 0.0 | 岱庙 · 晨钟 | 岱庙守钟人 | I:qinkeshi T:yinxing T:hanbai T:tanghuai |
| 2 | `daizongfang` · 岱宗坊 | 665.1 | 岱宗坊 · 石坊 | — | I:daizongfang_e |
| 3 | `guandimiao` · 关帝庙 | 1649.2 | 关帝庙 · 钟前 | — | T:guandi_gubai |
| 4 | `yitianmen` · 一天门·孔子登临处 | 1868.8 | 一天门 · 三坊 | — | I:yitianmen_e I:kongzi_e I:tianjiefang_e |
| 5 | `hongmengong` · 红门宫 | 1874.4 | 红门宫 · 宫门 | — | I:hongmen_e I:denggaobizi T:wolonghuai |
| 6 | `wanxianlou` · 万仙楼 | 2271.1 | 万仙楼 · 楼洞 | — | I:wanxianlou_e |
| 7 | `doumugong` · 斗母宫 | 3147.1 | 斗母宫 · 古槐 | — | I:doumugong_e T:doumu_guhuai |
| 8 | `jingshiyu` · 经石峪 | 3710.8 | 经石峪 · 石经 | 经石峪护碑人 | I:jingangjing I:gaoshanliushui |
| 9 | `hutian` · 壶天阁 | 5420.3 | 壶天阁 · 门联 | — | I:hutian_e T:hutian_gubai |
| 10 | `huimaling` · 回马岭 | 5566.9 | 回马岭 · 坊前 | — | I:huimaling_e |
| 11 | `zhongtianmen` · 中天门 | 5991.9 | 中天门 · 回望 | 中天门挑山工 | I:zhongtianmen_e C:porter |
| 12 | `kuaihuosanli` · 快活三里 | 6550.7 | 快活三里 · 松风 | — | I:kuaihuo_e |
| 13 | `yunbuqiao` · 云步桥 | 7017.1 | 云步桥 · 桥头 | — | I:yunbuqiao_e I:zhanyunjian |
| 14 | `wudafusong` · 五大夫松 | 7056.2 | 五大夫松 · 松下 | — | I:wudafusong_e T:wudafusong |
| 15 | `wangrensong` · 望人松 | 7176.4 | 望人松 · 崖边 | — | I:wangrensong_e T:wangrensong |
| 16 | `chaoyangdong` · 朝阳洞 | 7254.8 | 朝阳洞 · 洞口 | — | I:chaoyangdong_e T:chaoyang_gusong |
| 17 | `duisongshan` · 对松山 | 7700.7 | 对松山 · 松涛 | — | I:duisongshan_e T:duisongshan_songlin |
| 18 | `shibapan` · 十八盘 | 8069.4 | 十八盘 · 起步 | — | I:shibapan_e |
| 19 | `shengxianfang` · 升仙坊 | 8354.2 | 升仙坊 · 坊前 | — | I:shengxianfang_e |
| 20 | `nantianmen` · 南天门 | 8502.6 | 南天门 · 回望 | — | I:nantianmen_e |
| 21 | `tianjie` · 天街 | 8792.8 | 天街 · 灯火 | — | I:tianjie_e |
| 22 | `bixiaci` · 碧霞祠 | 9149.2 | 碧霞祠 · 檐铃 | 碧霞祠知客 | I:bixiaci_e T:bixia_gubai C:bixia |
| 23 | `tangmoya` · 唐摩崖 | 9349.0 | 唐摩崖 · 铭文 | — | I:jitaishanming I:tianxiadaguan |
| 24 | `wuyueduzun` · 五岳独尊 | 9511.1 | 五岳独尊 · 石前 | — | I:wuyueduzun_e I:angtoutianwai |
| 25 | `yuhuangding` · 玉皇顶 | 9583.1 | 玉皇顶 · 无字碑 | — | I:wuzibei I:kongzixiaotianxia I:yuhuangding_e T:yuhuang_gubai |
| 26 | `riguanfeng` · 日观峰·拱北石 | 9869.6 | 日观峰 · 等日出 | 日观峰观日人 | I:riguanfeng_e I:gongbeishi T:riguan_gubai C:sunrise |

- **每站必到 stop**：26/26 stage 的**必做** objectives 里都有 o.<id>.stop → int.d.<id>.stop（test：每站 required stop 断言 + golden path 实际走完 26 个 stop 对话）。
- **26 印章**：stamp.d.<id> 与 route-stations 26 个 stationId 一一对应；s 镜像 stations[].s（±1.5 mm 的四舍五入容差）；codexId 指向 codex.d.station.<id>；stamp.name 含站名与「（设计级）」。
- **25 reach**：除 daimiao 外每站一个 reach 目标 → region.d.<id>。**岱庙不设 reach**：initialS=0 构造时已在 region.d.daimiao（radius 6）内，GameplayController 会把 inside 预置而**不发** reach 通知——若设 reach 将永远无法完成。这是有意设计而非漏项（test 断言 daimiao 无 reach、其余 25 站有）。
- **半径（设计级数值）**：默认 radiusM=6.0（region）、3.0（seal/stop/talk）；yitianmen（1868.782）与 hongmengong（1874.419）站距仅 5.637 m，两者用 2.7（region 与交互都用 2.7）避免重叠。test 断言相邻 region 区间不重叠（s+r ≤ next.s−next.r）。
- **2 个可选 chat**：int.d.kuaihuosanli.chat @ 6552.21（= s+1.5，radius 2.4，once，NPC 茶棚老板）、int.d.tianjie.chat @ 8794.319（= s+1.5，radius 2.4，once，NPC 天街灯笼铺老板）；不在 stage 必做目标内，onEnd 解锁 codex.d.culture.tea / codex.d.culture.tianjie，且都在 golden path 测试里实际触发。
- **不在 26 站主停点统计内**：2 个 chat 是加料（s+1.5 m），不改变站锚与 26 站口径。
- 四章站点合计 4+6+10+6 = 26，与 route-stations.json 的顺序（order 1→26）完全一致（test deepEqual 全 26 站序列）。

## 6. 机制与防软锁

### 6.1 单站 stage 的目标

```text
非岱庙站：reach(region.d.<id>) → stop(int.d.<id>.stop) → seal(int.d.<id>.seal) → [talk(npc.d.<id>.*) 仅 5 站]
岱庙站：  stop(int.d.daimiao.stop) → seal(int.d.daimiao.seal) → talk(npc.d.daimiao.keeper)
```

- 目标无强制顺序（QuestService 对当前 stage 的匹配目标计数，任何顺序都行）；**实际 G 键操作顺序**由 GameplayController.promptsAt(s) 的「距离 → id」排序决定：同 s 下 id 次序 …seal < …stop < …talk，所以是「盖印 → 驻足 → 交谈」，正好是 golden path 的循环。
- stage 在**所有必做目标**达成后自动推进；reach 由 GameplayController.setS(s) 的 region enter 通知，interact 由 useInteraction 成功时 notify，talk 由对话自然结束（DialogueDef.npc → markTalked + talk notify）触发。
- 所有 5 个 talk 对话都是「首选项 = 主线推进，ask_* 循环回 root，leave 直接结束」；test 的自动播放器选第一个 available choice、无 choice 则 advance，因此验证的是真实对话状态机的自然结束路径。

### 6.2 防软锁（关键设计）

因为交互是 once:true（interaction.used.<id> 持久 flag），如果玩家在 stage 未激活时提前用掉 seal，之后 interact 目标的通知就永远收不到——会软锁。本表用条件门避免：

| 交互 | conditions | 说明 |
|---|---|---|
| int.d.<id>.seal | item.d.permit ≥1 + quest <本章> status=active stage=<站内序号> | 盖印只在「本章、本站 stage」激活时可用 |
| int.d.<id>.stop | quest <本章> status=active stage=<站内序号> | 驻足同理；stage 过后已 used，不再出现 |
| int.d.<id>.talk | quest <本章> minStage=<站内序号>（**无** status） | 可重复对话，不设 once（取消对话也不软锁）；章节通关后仍可回来再谈 |
| int.d.<id>.chat | 无 condition，once:true | 可选闲谈，任何时刻可搭话 |

- **越级测试**：newController(0) → setS(daizongfang.s) → snapshot().prompt 是 int.d.daizongfang.seal、available:false、reason:conditions；interact() → ok:false、hint 含「第 2 站」；stamps=0、stage 仍 0。走回 s=0 后仍可完整通关（test 实跑）。
- **可重复 talk 的幂等**：通关后在 riguanfeng 再 talk 一次，stamps 仍 26 个且 unique（test）。
- **读档**：saveState() → JSON → 新 controller loadState() 在 cut=4（ch2 开头）/11（ch3 中段）/20（ch4 开头）三处续跑都能完成全 4 章、26 stamps（test）。
- 已解锁过 codex 的 unlockCodex 是幂等的（InventoryService），重复对话不会重复发 reward。

### 6.3 奖励与解锁（全套 85 codex 可达）

| 来源 | 物品 / codex |
|---|---|
| ch1 onStart | item.d.permit、codex.d.culture.permit、flags dmain.started / dmain.ch1.started |
| 26 × .seal | addStamp stamp.d.<id> + unlockCodex codex.d.station.<id>（station 26） |
| 26 × .stop 对话 | 该站 feature codex（inscription 35 / tree 14，共 49） |
| daimiao .talk | codex tree.hanbai tree.tanghuai |
| jingshiyu .talk | codex inscription.gaoshanliushui、item.d.rubbing |
| zhongtianmen .talk | codex culture.porter、item.d.spring |
| bixiaci .talk | codex culture.bixia、item.d.sachet |
| riguanfeng .talk | codex culture.sunrise、item.d.postcard |
| kuaihuosanli .chat | 选项 tea → item.d.tea；onEnd → codex.d.culture.tea |
| tianjie .chat | onEnd → codex.d.culture.tianjie |
| chN onComplete | codex.d.chapter.N、dmain.chN.done、dmain.chapters；ch1–3 起下一章；ch4 item.d.ribbon + dmain.complete / dmain.sunrise |

- 走完主线 26 stage 后：**恰好**只剩 codex.d.culture.tea / codex.d.culture.tianjie 未解锁（test 用 missing deepEqual 断言的精确列表）；两个 chat 后 85/85 全解锁。
- 5 个 required NPC：npc.d.daimiao.keeper、npc.d.jingshiyu.keeper、npc.d.zhongtianmen.porter、npc.d.bixiaci.attendant、npc.d.riguanfeng.watcher；2 个可选：npc.d.kuaihuosanli.teavendor、npc.d.tianjie.lanternkeeper。**这些只是内容 ID，目前无 NPC 实体绑定**（见 §8）。
- 收集到 item.d.permit 1、rubbing 1、spring 1、sachet 1、postcard 1、ribbon 1、tea 1（chat 后）。

## 7. 验证与证据

### 7.1 实际命令与结果（2026-12-20，本机）

```text
cd openworld

node --experimental-strip-types --test tests/unit/dMainline.test.mjs
  → tests 14 / pass 14 / fail 0 / duration_ms ≈ 310  (Node v24.15.0, Windows)

node --experimental-strip-types --input-type=module -e "… validateGameplayContent(JSON.parse(...)) …"
  → errors 0

npm run typecheck
  → exit 0 (tsc --noEmit)

node --experimental-strip-types --test tests/unit/gameplayCore.test.mjs tests/unit/gameplaySlice.test.mjs
  → tests 74 / pass 74 / fail 0

npm run test:unit
  → tests 641 / pass 641 / fail 0  (既有全套；不含 dMainline —— package.json 未改)
```

**未改 package.json**（任务 scope 只许新文件）：npm run test:unit 的显式文件列表里**还没有** tests/unit/dMainline.test.mjs，需要 D 接线时把它加进去（见 §9.6）。上面的 14/14 是用显式路径直接跑的。

### 7.2 测试清单（tests/unit/dMainline.test.mjs，14 条）

1. validateGameplayContent → 0 errors；GameplayController 构造成功，ch1 active stage 0，permit=1
2. 顶层 shape + 240 id 全局唯一 + 与 C slice id 无交集、无 cslice 引用
3. 所有实体 designLevel:true、名称/章节含「设计级」、$comment 有「非实测」、无 measured / confidence
4. 锚点镜像 26 站 stations[].s（±0.0015）且不是 sNearestCurrent（差 >1 m 的站逐站断言）
5. 26 stamps / 26 regions / 26 seal / 26 stop；每站各一；seal 的 addStamp、once、stage 条件；stop 的 2 节点对话
6. 26 stage 每站都有**必做** o.<id>.stop 与 o.<id>.seal；除 daimiao 外 reach；目标计数 25/52/5=82
7. 所有目标 target 可解析（region / interaction / npc），talk 目标 ↔ dialogue.npc ↔ talk interaction 闭合
8. 4 章 ↔ route-stations chapter 1:1（山麓→ch1 4、红门幽境→ch2 6、中天云梯→ch3 10、岱顶天街→ch4 6），站序 = route order
9. 章节链门控：仅 ch1 autoStart；ch1–3 onComplete 含 startQuest 下一章；ch4 收尾 flags/ribbon；ch1 onStart 发 permit
10. codex 分类计数 = station 26 / inscription 35 / tree 14 / culture 6 / chapter 4，inscription+tree=49 ≥ 36
11. **golden path**：真实 GameplayController → 4 章 completed、26 stage、26 stamps、83/85 codex（只剩 2 个 chat）、5 talked、6 件奖励；两个 chat 后 85/85 codex、7 talked、tea=1
12. **越级门控**：提前走到 daizongfang → prompt blocked(conditions) + hint「第 2 站」→ 状态不变 → 走回起点仍能通关
13. **读档续玩**：cut=4 / 11 / 20 三处 saveState → JSON → loadState 续跑完成全 4 章 26 stamps
14. **重复交互幂等**：通关后再 talk，stamps 仍 26 且 unique

### 7.3 golden path 的硬数字

- 4 quests 全 completed；dmain.chapters=4；dmain.mainline.completions=1；dmain.complete=true、dmain.sunrise=true
- state.stamps.length=26（unique 26，逐站 stamp.d.<id> 检查通过）
- state.codex.length：主线后 83 → 两 chat 后 **85 = content.codex.length**（逐 id 断言）
- state.talked.length：主线后 5 → chat 后 7
- inventory：permit 1 / rubbing 1 / spring 1 / sachet 1 / postcard 1 / ribbon 1 / tea（chat 后 1）
- 读档 cut=4/11/20 三次续跑全部 stamps=26、4 章 completed、codex=83（chat 前）
- 越级门控无状态损坏（stamps 0、stage 0），回头仍能 26/26

### 7.4 文件哈希 / 大小（本机实测）

| 文件 | bytes | sha256 |
|---|---|---|
| world-src/gameplay/d-mainline.content.json | 137668 | 5965f66cc08ef1c9c7fe31c3bb18979b5fb0046dd1857ac04c5a0920ec617633 |
| tests/unit/dMainline.test.mjs | 24894 | 037f8b99c6e7b88f3048fbb817419256b6105735cb3ae55baec34a7f186b7d78 |
| world-src/route-stations.json（输入，未改） | 90029 | 0f1245d1218864703810cade8322211ee00666a269d1a3897139a21f114429ec |

route-stations 快照（输入，未改）：generatedAt 2026-12-19T16:21:27.425Z，fullProfile sha256 f3e1fc83b92845dafc95ae1890eba3ed6653f28f9a4a190a7c91e58f197349ee，worldV2 contentHash 7dc11b8179f2715b，sMax 9869.632718558894，confidence high16 / medium10 / low0。

### 7.5 未改其它文件

只在 3 个路径写文件（均为**新文件**）：world-src/gameplay/d-mainline.content.json、tests/unit/dMainline.test.mjs、docs/plans/D-mainline-content.md。未编辑 src/**、public/**、package.json 或任何既有文档/测试；未 git 操作。

## 8. 边界 / 未宣称

- **未接 app / UI**：src/game/app.ts 仍只 import C slice 的 content；D 主线**尚未在游戏内加载**，目前只能通过 GameplayController / GameplayRuntime 在单测里完整驱动。本文件不是「可玩已交付」的声明。
- **未建场景实体**：26 个印章装置、26 个 stop 触发物、7 个 NPC 实体、音频、碰撞、视觉、区段切分都未做；s 是名义锚，未按 guide 复核。D 门这些仍需其它任务。
- **未宣称 D 门通过**：D 门还要求机器人双向走测、六 hero 区视觉/碰撞、全部 portal、每 cell 预算、天气/时段、LOD、QA 等，本文件只覆盖「四章主线 / 26 站 / 26 印章 / 每站 1 stop / 85 codex」这一块内容数据。
- **未宣称「每 100 m ≥3 可感知点」密度达标**：本表只保证 26 站 × ≥1 必到 stop（加上 seal 共 52 个必做交互；另有 5 talk + 2 chat = 59 个 interaction）。按 9869.6 m 平均约 0.6 个 interaction / 100 m；密度缺口需 D 其它内容（沿路视点、广播、环境等）补。
- **文案全部设计级**：碑文、年代、题刻位置、树龄、古树名木名称、习俗、宗教表述都是设计级草稿，未做文物/史实校核；「（设计级）」即「待文化顾问复核的占位」，不是事实主张。涉及宗教场所的文案按「不娱乐化、仅导览」处理（codex.d.culture.bixia 明写不涉宗教仪轨）。
- **未做 sources 引用清单**：只镜像 route-stations.json 的站点身份字段（其来源/许可/confidence 见原文件）；没有新增外部来源。
- **未用** photo / time / collect objective、无 time/weather 条件、无 optional 目标、无 shop/wallet/audio/timeWeather 数据。
- designLevel:true 是 validator 容忍的附加字段，不是 core 类型里的声明；若将来生成严格 JSON Schema 需允许它或换文件级标注。
- package.json 未改：npm run test:unit 未含新测试（见 §7.1 / §9.6）。

## 9. D 下一步接线建议

1. **加载方式**：把 d-mainline.content.json 当独立 GameplayContent：new GameplayController({ content, initialS })（或直接 GameplayRuntime）。**不要**把它与 c-street-slice.content.json 直接拼表：两者 s 轴不同（street source-s 域 1652.6–1897.5 vs full arc 0–9869.63），且 C slice 的 station.cslice.* region 与本表的 region.d.* 在街段数值上重叠。要合并必须先统一 s 或按 zone 切 content。
2. **起跑与推进**：initialS = 0（岱庙）；initialS=0 在 region.d.daimiao 内，不会补发 reach —— 这是本表按 GameplayController 语义设计的（岱庙 stage 无 reach）。玩家 s 由 route runtime 的 full arc s 提供；setS(s) 即触发 reach。
3. **落点复核**：按 stamp.s / interaction.s 放 26 个印章装置与 stop 点；对 offset 较大的站（jingshiyu、yuhuangding、wuyueduzun、chaoyangdong、nantianmen 等）按 B1-stations 的 offsetAtSM / sNearestCurrent 说明复核后再最终定位。2 个 chat 在 s+1.5 m。
4. **NPC 注册**：5 个 npc.d.* 必做 NPC + 2 个可选 NPC 目前只是内容 ID，D/E 的 NPC 系统需绑定实体与交互；“talk” 的 talk objective 依赖 DialogueDef.npc 自然结束通知（core 已有）。
5. **任务 UI**：GameplayController.journal() 可直接读 quests/stage/objectives（都有中文 description）；chapter 含章节名与设计级标记；26 个 stage title 可作进度标题。
6. **接入 npm run test:unit**：在 package.json 的 test:unit 文件列表中加入 tests/unit/dMainline.test.mjs（本次按“只新文件 / 不改 package.json”约束没做，属 lead/集成待办）。
7. **文化审校**：49 条石刻/题刻/古树名木 + 6 条 culture 待文化顾问复核（碑文、年代、位置、树龄）；确认定稿后再去掉「（设计级）」。
8. **可选增强**：接摄影/时间天气后，可加 photo/time optional 目标（云步桥、唐摩崖、日观峰等）；本表故意不设时间条件，避免把主线卡在特定时刻。

## 10. 文件清单

| 文件 | 角色 |
|---|---|
| world-src/gameplay/d-mainline.content.json | 设计级四章主线内容表（137668 B，sha256 5965f66cc08ef1c9…） |
| tests/unit/dMainline.test.mjs | 14 条 node:test：校验 / 覆盖 / 设计级标注 / golden path / 门控 / 读档 / 幂等（24894 B） |
| docs/plans/D-mainline-content.md | 本文件 |

相关参考：docs/development-plan.md §3 阶段 D、docs/plans/B1-stations.md、docs/plans/C-gameplay-core.md、docs/plans/C-slice-integration.md、docs/gates/C-status.md（C→D waiver 放行）。
