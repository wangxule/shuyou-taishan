# M2 中段 batch-mid-a：回马岭 · 中天门 · 快活三里

> 任务：task-21（batch-mid-a）。负责 id：`huimaling`、`zhongtianmen`（重点）、`kuaihuosanli`。
> 写作用域：`models/v2/projects/batch-mid-a/**`、`public/v2/models/landmarks/{huimaling,zhongtianmen,kuaihuosanli}.glb`、`public/v2/layout/{huimaling,zhongtianmen,kuaihuosanli}.json`、本文件。未改既有 pilot / src / data；未 git commit。
> 检索与建模日期：2026-12-18（Asia/Shanghai）。

## 0. 交付一览

| id | 名称 | GLB 三角面 | 顶点 | GLB 字节 | 材质 / 图 / 纹理 | 机位 | refs |
|---|---|---:|---:|---:|---|---:|---:|
| huimaling | 回马岭 · 石坊与古石关盘道 | 89,870 | 134,944 | 9,390,096 (9.0 MB) | 30 / 18 / 49 | 5 | 0 |
| zhongtianmen | 中天门 · 石坊、广场与索道站 | 133,580 | 202,897 | 12,710,672 (12.1 MB) | 48 / 19 / 64 | 5 | 1 |
| kuaihuosanli | 快活三里 · 缓坡盘道与泉石题刻 | 82,250 | 119,108 | 8,777,136 (8.4 MB) | 30 / 16 / 43 | 5 | 0 |

- 坐标契约：1 unit = 1 m；`+X 东 / +Y 上 / +Z 南`（北 = −Z）；`y=0` 为场地地面；原点说明见各 layout 的 `originNote`。
- 全部 GLB 由 Blender 5.2.1 LTS 导出（`blender -b --factory-startup -P build_<id>.py`，`export_yup=True`，无 scale 根节点）。贴图内嵌，无外部 URI（`images[].uri` 为空）；`validate-batch.mjs` 通过。
- 每站 5 个机位；所有机位满足 `position.y >= target.y`（viewer 动态 maxPolarAngle 约束）；`defaultCamera = hero`。
- 贴图：内嵌 baseColorTexture + normalTexture（石材 granite / 刻石 inscr / 崖体 cliff / 红墙 redwall / 灰瓦 roofgrey / 木纹 bark / 金属 metal；3 个 alpha MASK 松针材质）。无外部图片依赖。
- 可复跑：`models/v2/projects/batch-mid-a/build_{huimaling,zhongtianmen,kuaihuosanli}.py` → 生成 `scene_<id>.blend`、`deliverables/<id>.glb`、`renders/<id>_*.png`；`publish_layouts.mjs` 复制 GLB 并写三份 layout（统计/bbox 从 GLB 读取）；`glb_stats.mjs` 为 GLB 审计小工具。

### 0.1 文件结构

```
models/v2/projects/batch-mid-a/
  build_huimaling.py / build_zhongtianmen.py / build_kuaihuosanli.py
  midlib.py        共享 PBR 材质、屋顶/台阶/栏杆/松树/刻字 helper
  build_kit.py     沿用 R2 十八盘样例的 MB / 文字 / 岩石等网格工具（复制到本簇，不改原文件）
  textures/        沿用 R2 十八盘的 granite/inscr/cliff/redwall/roofgrey/roofgold/bark/metal/needle/autumn 贴图 22 张
  references/      视频帧截取（t178.2 中天门石坊 + 天下奇观碑；t180s 已有帧）与 175–191 s 联系表
  renders/         hero + detail + 特色机位渲染（EEVEE，1280×720）
  deliverables/    <id>.glb；scene_<id>.blend 位于项目根
  publish_layouts.mjs / glb_stats.mjs / _selfcheck_layouts.mjs
public/v2/models/landmarks/{huimaling,zhongtianmen,kuaihuosanli}.glb
public/v2/layout/{huimaling,zhongtianmen,kuaihuosanli}.json
research/v2/batch-mid-a.md（本文件）
```

---

## 1. 证据与口径

### 1.1 题刻审计（最高优先级）

题刻按 `research/v2/inscriptions-batch.md` §4（mid-a）执行：

- **中天门**：石坊额 **中天門**，右起，照片左→右「門 天 中」（t180 实拍帧确认）；三字集经石峪大字（齐鲁网 2017）。**无可靠柱联 → 不造**。
- **回马岭**：石坊额 **回馬嶺**，3 字横额；无 A 级照片/官方录文 → 按通例右起（左→右「嶺 馬 回」）；「回/迴」两写，照实物写法无法确认，本模型作「回馬嶺」（方志录文用字）。**无可靠楹联 → 不造**。乾隆诗刻按 tsgw 2023 录文。
- **快活三里**：「快活三里」是地名，**无核心匾额/碑刻 → 不自造「快活三里」碑**。本站的「有字之石」用有据的：玉液泉、斩云剑、蛟龙石、云路先声、山辉川媚、人间天上、天下名山第一、五嶽之尊、如。

### 1.2 本地影像证据

| 证据 | 内容 | 用途 |
|---|---|---|
| `media/images/zhongtianmen-1.jpg` | 中天门建筑群远望：红墙蓝窗二层楼、灰瓦屋面、白挡墙 | zhongtianmen references（唯一 `media/images` 实拍）；红墙蓝窗楼设计意向 |
| `research/v2/video-frames/t180s-zhongtianmen.jpg` | 石坊近景：额右起「門 天 中」红字、五斗、石雕五脊四坡顶、右侧「天下奇觀」立碑 | zhongtianmen 石坊形制/额文/碑 |
| `models/v2/projects/batch-mid-a/references/ztm_frame_178.2.jpg` | 同段更早帧：石坊正立面 + 「天下奇觀」碑全貌 + 右上小字「庚午仲春吉旦」 | 天下奇观碑版式、石坊比例 |
| `models/v2/projects/batch-mid-a/references/video-175-191/sheet.jpg` + `ztm_frame_181.2.jpg` | t175–191 逐秒联系表（t175–177 壶天阁、t178–180 中天门、t181 起南天门航拍） | 确认视频里**没有**回马岭/快活三里可辨镜头（不把它们当影像证据） |

**缺口**：`media/images` 无 huimaling / kuaihuosanli 实拍（7 个无实拍站之一）；本地参考视频逐秒查 175–191 s 也没有这两站可辨认画面。两站 `references: []`，证据取方志/官方石刻录文（文字级），形制/环境按地形与描述推定。

### 1.3 来源清单（访问 2026-12-18）

| 编号 | 来源 | 用到的内容 |
|---|---|---|
| S1 | 《泰安历史文化遗迹志》回马岭坊（山东地情档案）<https://shandong-chorography.org/database/b9/section/13/article/465/> | 坊额「回马岭」、1937 重建、全石二柱单门、宽 2.9 m、通高 5 m、两层条石基、抱鼓石、额枋额板、七斗、五脊四注顶、翼角、海拔 669 m、经纬度 |
| S2 | 《泰山志》回马岭坊 <https://shandong-chorography.org/database/b9/section/1/article/371/> | 同上（互证） |
| S3 | tsgw《清乾隆题“迴馬岭”诗刻之一》<http://tsgw.taian.gov.cn/art/2023/4/13/art_322517_2198.html> | 诗刻录文「昔人回马地，进马跋岩扃。天子有明训，功毋一篑停。丁丑清和度回马岭作」 |
| S4 | 《泰山志》中天门坊 <https://shandong-chorography.org/database/b9/section/1/article/372/> | 中天门坊全石双柱单门、滚墩石、额枋额板、过梁、方斗、五脊筒瓦顶；额「中天门」三字集经石峪大字 |
| S5 | 《泰山志》快活三里 <https://shandong-chorography.org/database/b9/section/1/article/139/> | 玉液泉（武中奇题）、斩云剑、蛟龙石（龙纹石）、小龙峪/小龙口、东崖题刻四种、李和谦「如」、拦住山/弄月岩、月牙亭故址、旅社饭店商店 |
| S6 | 微信《泰山上唯一东南向的牌坊——中天门坊》（赵波平） | 通高 5.20 m、满外阔 3.65 m、门净宽 2.45 m、进深 1.6 m、垫石 0.7×1.6 m、方柱高 3 m 边长 0.48 m；五斗托五脊四坡顶，5 块瓦垄式石板、单块宽 0.65 m、进深 1.44 m、正脊石 3 块通长 2.46 m 高 0.38 m；**唯一东南向牌坊** |
| S7 | 齐鲁网 2017《泰山上的那些石牌坊》<http://news.iqilu.com/shandong/shandonggedi/20170627/3599953.shtml> | 中天门「集经石峪大字」；回马岭坊条 |
| S8 | 大众网 2017《见证｜泰山上的那些石牌坊（二）》<https://www.dzwww.com/shandong/sdnews/201706/t20170627_16092482.htm> | 回马岭 通高 5 m 宽 2.9 m、坊柱脚前后滚礅石、坊置七斗 |
| S9 | tsgw 红门游览线（2021-05-26）<https://tsgw.taian.gov.cn/art/2021/5/26/art_363479_10320188.html> | 中天门：两柱单门式石坊、东中溪山/西凤凰岭、财神庙（赵公元帅）、慈恩亭（1989 陈英杰捐资、澎湖石）、索道站；中天门 847 m 异说 |
| S10 | 齐鲁网 2017《泰山中天门游人中心整改扩建》<https://taian.iqilu.com/taianyaowen/2017/0321/3457986.shtml> | 广场北侧红色仿古建筑（90 年代后）2017 重建为游人服务中心（2980 ㎡）——红墙楼背景参考 |
| S11 | 百度百科 中天门 <https://baike.baidu.com/item/中天门/8882874> | 清建两柱单门式石坊、坊北黑虎神庙→财神赵公元帅、东临中溪山/西接凤凰岭、中天门索道站 |
| S12 | 百度百科 快活三里 <https://baike.baidu.com/item/快活三里/8883129> | 「蛟龙石」又名龙纹石、东崖题刻四组 |
| S13 | tsgw 石刻库「民国王普『五岳之尊』题刻」 | 位置 中天门快活三里北段，民国十年（1921），字面 172×73 cm，立碑人「富波王普题」 |
| S14 | 泰安日报 2021-09-29（人民号）<https://www.peopleapp.com/rmharticle/30024421265> | 中天门索道下站位于「中天门景区游客服务中心西南方向约 300 m」 |
| S15 | `research/v2/inscriptions-batch.md` §4 | 文字审计口径（不造联、不自造地名碑、五岳之尊≠五岳独尊等） |
| S16 | `research/v2/geo.md` / `data/v2/landmarks.seed.json` | 控制点海拔：中天门 843、快活三里 840、回马岭 669；中天门 843 vs 官方 847 异说 |
| S17 | `research/v2/video-evidence.md` §2 + `video-frames/frames-index.json` | t180 中天门 recognized high；回马岭/快活三里未确认 |

---

## 2. 回马岭 huimaling（关隘 / 石坊）

### 2.1 身份与尺度

- seed：lat 36.235361, lon 117.107722, elevationM 669, chapter 红门幽境, type 关隘。
- 由《泰安历史文化遗迹志》回马岭坊条：海拔 669 m（东经117°06′27.8″，北纬36°14′07.3″）。
- **实测/记载尺寸（measured by 方志）**：石坊宽 **2.9 m**、通高 **5.0 m**；全石二柱单门式；方柱立于两层条石基上；前后抱鼓石；额枋、额板、过梁；梁上 **七斗**；斗上 **五脊四注顶**；四翼角飞翘；**1937 年重建**。
- 模型：原点 = 石坊中心、y=0 = 坊下盘道平台。南阶 30 级从 z=+16 的 −5.1 m 上到 z=+3 的 0；坊北 30 级从 z=−3 的 0 上到 z=−15 的 +5.1 m（单级 ~0.17 m，tread ~0.43 m）。方向：石坊正立面向南（+Z），上山盘道沿 −Z。

### 2.2 模型内容（estimated 与 measured 的区分）

| 部件 | 依据 | 判定 |
|---|---|---|
| 石坊：两柱单门、2.9×5.0 m、两层条石基、抱鼓石、额枋/额板/过梁、七斗、五脊四注顶、翘角 | S1/S2/S8 | **measured (方志)**；细部比例按描述推定 |
| 石坊额「回馬嶺」（右起，左→右「嶺馬回」） | S1 + 游记（1937 吴绍曾题额）；inscription-audit §4.1 | 文字有据（C 级）；字序按通例右起，**无照片** |
| 乾隆《回马岭》诗刻石（4 列 × 5 字 + 落款，竖排右起）：昔人回馬地／進馬跋巖扃／天子有明訓／功毋一簣停；落款「丁丑清和度回馬嶺作」 | S3；照壁式石面置于「坊西岩石」 | 录文有据；**版式/位置为推定**（原刻在坊西岩石上） |
| 古石关岩体、两侧崖石（程序化 boulder）、松林、秋色 | 地名“古称石关”/“第一道天然关隘”；地形为设计推定 | **estimated（艺术化）** |
| 南/北石阶、东侧观景台 + 石栏 + 石凳、矮路缘 | 盘道描述 | **estimated**（30+30 级为设计） |
| 远处山脊与南侧小建筑（壶天阁方向示意） | “回望壶天阁与层叠山色” | **estimated**（只作氛围，不代表实测位置） |

### 2.3 题刻逐字与存异

- 石坊额：**回馬嶺**。规范释文作「回马岭」；《泰山志》/《泰安历史文化遗迹志》录文用「回马岭」；tsgw 诗刻标题用「迴馬岭」。本模型字面用「回馬嶺」；「回」与「迴」两写存异，照片未见，**无法确认实物写法**。
- 乾隆诗刻（tsgw 2023 录文）：**昔人回馬地，進馬跋巖扃。天子有明訓，功毋一簣停。** 落款 **丁丑清和度回馬嶺作**。异文：《御制诗集》二集卷七十二作「**夫子**有明训」；tsgw 碑刻录文作「**天子**有明训」。本模型从 tsgw 录文，并在此存异。诗碑字面：巖、訓、簣、嶺 用繁体。
- **无楹联**：未获可靠录文 → 未造（inscription-audit §4.1）。

### 2.4 模型统计 / 机位 / 局限

- 89,870 tris / 134,944 verts / 14 meshes / 30 materials / 18 images / 49 textures / 26 baseColor / 23 normal / 3 alphaMASK / 9,390,096 B。
- 机位：`hero`（南来盘道看石坊，含诗刻与石关）、`arch_front`（正立面）、`plaque`（额板细部）、`lookback`（坊北回望）、`poem`（乾隆诗刻）。
- 渲染：`renders/huimaling_{hero,arch_front,plaque,lookback,poem}.png`。
- 局限：回马岭无本地照片；石坊木/石雕细部（斗、瓦垄、脊饰）按文字描述程序化简化；石阶数、坡度、地形、树石布置为推定；石关岩体为低多边形 boulder（cliff 贴图 + normal）。

---

## 3. 中天门 zhongtianmen（重点：石坊 + 广场建筑群 + 慈恩亭 + 索道站 context）

### 3.1 身份与尺度

- seed：lat 36.238778, lon 117.108556, elevationM 843；控制点 843 m（方志/seed），2021 官方景点页作 847 m（异说，注）。
- 位于黄岘岭脊背；东西两条登山盘道交汇，登顶半程。
- **中天门石坊（measured 记载）**：全石双柱单门式；**通高 5.20 m、满外阔 3.65 m、门净宽 2.45 m、进深 1.6 m**；垫石 0.7×1.6 m；**方柱高 3.0 m、边长 0.48 m**；五斗上托石雕**五脊四坡顶**（5 块瓦垄式石板，单块宽 0.65 m、进深 1.44 m；正脊石 3 块含 2 个石雕正吻，高 0.38 m、通长 2.46 m）。**泰山上唯一东南向牌坊** → 模型偏东 25° 面向南偏东。
- 模型：原点 = 石坊中心；y=0 = 广场地面。广场铺地约 x −21…21、z −25…16；南阶 18 级下至 −3.06 m，北阶 14 级上至 +2.38 m 接快活三里方向。

### 3.2 模型组成（层次 = 重点）

| 部件 | 依据 | 判定 |
|---|---|---|
| 中天门石坊（5 斗、石雕五脊四坡顶、垫石、滚墩石、额枋/额板/过梁、柱础） | S4/S6/S7/S8 + t180 帧 | **measured 尺寸**；雕饰简化 |
| 石坊额「中天門」右起（左→右「門 天 中」）红字 | t180 帧（A）+ S4/S7 | **confirmed** |
| 「天下奇觀」立碑（竖排 4 字 + 右上小字「庚午仲春吉旦」） | t178.2 帧（A：`references/ztm_frame_178.2.jpg`） | 主字 confirmed；小字只录可辨的「庚午仲春吉旦」 |
| 广场铺地 + 南/北石阶 + 石栏 + 路灯 + 石凳 + 摊位（绿伞） | 现场常规陈设 + 视频帧（绿伞摊位） | **estimated**（布局示意） |
| 财神庙（3 间硬山，红墙灰瓦，月台，香炉） | S9/S11：坊北黑虎神庙，现祀财神赵公元帅 | 位置/名称有据；**匾文无据 → 素面匾板，不题字** |
| 仿古茶楼（2 层，歇山意向，木栏） | S11「东为仿古茶楼」 | estimated 形制 |
| 东侧红墙蓝窗二层楼 + 白栏/白挡墙 | `media/images/zhongtianmen-1.jpg`；S10 | 形制/配色按照片；用途为游客服务中心一带 |
| 东北商铺带（4 间 + 雨棚） | 景区商铺；摊位绿伞见 t180 | estimated |
| 慈恩亭（六角重檐攒尖，石栏，澎湖石） on 中溪山 | S9/S11：1989 台胞陈英杰捐资，中溪山巅，亭内澎湖石 | 位置（中溪山=东侧山）、形制有据；**碑文/「澎湖石」字未录、不题字** |
| 中天门索道站（红墙灰瓦站房 + 站名标识） | S9/S11/S14 + 2019 官方页 | context：站房位置示意（S14 称下站位于游客服务中心西南约 300 m；旧说“西北”） |
| 索道线：2 塔架（20 m / 43 m 处）、双钢缆、2 吊厢 | 中天门索道 2078 m / 6:00–18:30（research） | context 示意；非实测塔位/跨距 |
| 地形：黄岘岭脊背平台、东中溪山（慈恩亭台 +9.6 m）、西凤凰岭、南坡下、北坡上；0.85 m 网格 | 地形为设计推定 | **estimated** |
| 松林（100 近景 + 120 远景松）、秋色树 26、灌丛、山石、背景远山 | 泰山松/秋色（zhongtianmen-1 照片红黄秋叶） | estimated 艺术化 |

### 3.3 题刻 / 匾文逐字

| 文字 | 位置 | 读向 | 来源 |
|---|---|---|---|
| 中天門 | 石坊额板正面 | 右起（显示左→右「門 天 中」） | t180 帧（A）；S4/S7「集经石峪大字」 |
| 天下奇觀 | 石坊右侧立碑，竖排 | 上→下 | t178.2 帧（A）；小字「庚午仲春吉旦」同帧 |
| 中天門索道 | 索道站门额 | 左→右 | 现代功能标识（非古刻） |

- **不造**：石坊柱联（无法确认）、财神庙匾文（无法确认 → 素面匾）、慈恩亭碑文（未核原文 → 不录）、澎湖石题字（未核 → 不题）。
- 「集经石峪大字」只作来源说明，模型字面用楷书（simkai）——原字为经石峪隶书大字，**书体未复刻**（局限）。

### 3.4 模型统计 / 机位 / 局限

- 133,580 tris / 202,897 verts / 21 meshes / 48 materials / 19 images / 64 textures / 34 baseColor / 30 normal / 3 alphaMASK / 12,710,672 B。
  - 说明：重点景点上限 250k–350k 是“可至”，本模型 133.6k 位于一般预算 30k–200k 上段；0.85 m 地形网格 + 建筑群 7 组（石坊、财神庙、茶楼、红墙楼、商铺、慈恩亭、索道站）+ 索道线 + 慈恩亭石阶 + 100 松。预算先保证主视角（hero/石坊）的层次与读感。
- 机位：`hero`（广场全景，含慈恩亭）、`arch_front`（石坊正立面）、`plaque`（额板细部）、`cien`（慈恩亭）、`cableway`（索道站/塔架/吊厢）。
- 渲染：`renders/zhongtianmen_{hero,arch_front,plaque,cien,cableway}.png`。
- 局限：无测绘地形；建筑除石坊外均为按照片/常规形制推定；“唯一东南向”只把石坊偏转 25°（其余建筑仍按正南向排布）；索道塔位/站房方位为示意；营业性陈设（伞、摊、灯、凳）为氛围；室内未建；石雕瓦垄/斗拱为简化几何（无单独雕花）；背景远山 ±240 m 进入 bbox（核心 coreBBox 另列）。

---

## 4. 快活三里 kuaihuosanli（缓坡盘道 / 泉石题刻）

### 4.1 身份与尺度

- seed：lat 36.242278, lon 117.107625, elevationM 840；chapter 中天云梯，type 山道，route_km 5.765。
- 控制点：中天门 843 → 快活三里 840（−3 m，跨 579 m，见 geo.md）；模型取 **150 m 缓段**：`s=0`（南端 z=+70，近中天门）→ `s=150`（北端 z=−80，向云步桥），y 由 +1.5 m 缓降到 −1.5 m（平均 2% 缓坡）。
- 路线平面：`x = 3.2·sin(s/150·π·1.6)`（轻度 S 弯），`z = 70 − s`。盘道 3.0 m 宽石板 + 0.28 m 路缘石。
- 东侧为溪谷（路面下约 1.35 m，溪宽约 1.4 m）再上东崖；西侧为拦住山坡。
- **注意**：原“快活三里”约 1 km；模型仅 150 m 代表段，非全段。

### 4.2 模型组成（按《泰山志》快活三里条）

| 部件 | 依据 | 判定 |
|---|---|---|
| 缓坡石板盘道 150 m（3.0 m 宽 + 路缘）、S 弯 | S5 文字 + seed 高程差 | **estimated 几何** |
| 玉液泉：八角石栏泉池（外径 3.3 m）+ 立石「玉液泉」（武中奇题） + 小字「武中奇」 + 流入溪谷的小水口 | S5：「南侧有名泉，武中奇题“玉液泉”」 | 名称/题者 measured；池形/位置（s=27 路东）推定 |
| 斩云剑：路西石笋约 6.5 m 高 + 石面「斬雲劍」 | S5：「西折而北有石笋如剑，上刻“斩云剑”」 | 文字有据；石笋形/高/位置推定 |
| 蛟龙石：路东巨石 + 「蛟龍石」 | S5：「路东有巨石，风化后纹理盘旋若龙，上刻“蛟龙石”，又名龙纹石」 | 文字有据；形/位置推定 |
| 小龙口跌水（东崖石隙 + 水帘 + 潭） | S5：「东崖两石相衔，中喷清泉，名小龙口」；「石北是小龙峪，石峡飞泉」 | 位置/形推定 |
| 东崖大字题刻 4 组：雲路先聲 / 山輝川媚 / 人間天上 / 天下名山第一 | S5：「东崖有“云路先声”、“山辉川媚”、“人间天上”、“天下名山第一”等大字题刻」 | 文字有据（繁体按通例）；字位/书体/尺寸推定 |
| 五嶽之尊（+ 小字「富波王普題」） | S13：1921 王普题，快活三里北段，172×73 cm | 文字有据；版式待核（按竖排四字）；**≠ 玉皇顶「五嶽獨尊」** |
| 「如」字（李和谦字谜，形似如意） | S5 | 文字有据；位置推定 |
| 石凳 4 处（路旁）、茶舍/商店 2 间（路西）、木导览桩 1 根（无字） | S5：「沿途两侧旅社、饭店、商店鳞次栉比」；seed「路旁设有石凳」 | estimated |
| 松林（60 近 + 55 远）、秋色 10、灌丛 90、溪石/崖石、背景远山 | 拦住山多古松；溪谷 | estimated |

### 4.3 题刻逐字与存异

| 文字 | 读向/版式 | 位置 | 来源与说明 |
|---|---|---|---|
| 玉液泉 | 竖排 3 字；左下小字「武中奇」 | 泉池旁立石 | S5；《泰山药物志》列为泰山十二大名药之一 |
| 斬雲劍 | 竖排 3 字 | 路西石笋东面 | S5；繁体按通例 |
| 蛟龍石 | 竖排 3 字 | 路东巨石西面 | S5；又名龙纹石 |
| 雲路先聲 / 山輝川媚 / 人間天上 / 天下名山第一 | 竖排单列，大字 | 东崖（自南向北依次） | S5；**「天下名山第一」** 从《泰山志》；stops 简介作「天下第一名山」→ 存异。繁体按通例 |
| 五嶽之尊 | 竖排 4 字 + 小字「富波王普題」 | 北段东侧石面 | S13（1921，王普，172×73 cm）；版式待核；**不是**「五嶽獨尊」（玉皇顶 1907 玉构另刻） |
| 如 | 单字 | 东侧岩面（s=99） | S5 李和谦书字谜；位置示意 |

- **不造**：未设「快活三里」碑（地名）；「月牙亭故址」「增福庙旧址」「上下双层停车场」未建模；无字石/木导览桩不作古刻。
- 异文：`天下名山第一`（《泰山志》）vs `天下第一名山`（stops 简介）；本模型用《泰山志》并在 layout `inscriptionsNote` 记异。

### 4.4 模型统计 / 机位 / 局限

- 82,250 tris / 119,108 verts / 16 meshes / 30 materials / 16 images / 43 textures / 23 baseColor / 20 normal / 3 alphaMASK / 8,777,136 B。
- 机位：`hero`（缓坡南望北）、`zhanyunjian`（斩云剑）、`yuyequan`（玉液泉池+题刻）、`cliff`（东崖 5 组题刻）、`overview`（西南高处俯瞰）。
- 渲染：`renders/kuaihuosanli_{hero,zhanyunjian,yuyequan,cliff,overview}.png`。
- 局限：无实拍/视频可确认 → 所有形制、题刻尺寸、书体（simkai 楷书）为示意；地形（东崖/溪谷/西坡）为设计推定；题刻石板为独立 slab 嵌于程序化山体（非连续崖面）；150 m 非全段；商铺/石凳等陈设为推定。

---

## 5. 共用的技术方法与来源（可复现）

- 程序化 bpy 建模（Blender 5.2.1 LTS，`--factory-startup`），无外购资产；纹理沿用 R2 十八盘程序化 PBR 贴图（granite/inscr/cliff/redwall/roofgrey/roofgold/bark/metal/needle/autumn）并内嵌；新材质通过 `midlib.init_materials()` 统一挂 baseColor + normal；松针为 alpha MASK 交叉卡片（沿用 R2 做法）。
- 通用 helper（`midlib.py`）：`Fr` 局地坐标帧（yaw 顺时针由南向东）、`roof_gable`、`roof_hip`（庑殿五脊 + 翘角）、`roof_hex`（六角攒尖）、`stairs_run`、`stone_balustrade`、`add_pine/add_far_pine/add_autumn_tree`、`terrain_mesh`（顶色 × cliff 贴图）、`cyl`、`inscr_text`。
- 网格结构：大块域（地形、背景山脊、石阶、石坊、建筑、刻石、植被、石）合并为少量 mesh（14–21 个），每种材质一个 primitive；顶点数/三角面/贴图数见 §0 与各 layout `stats`。
- 校验（2026-12-18 最终）：`node scripts/v2/validate-batch.mjs` → 26/26 layout，`M2 checks: 472, failures: 0`；本簇 3 站均过（tris ≥ 25k、baseColor+normal、≥4 材质、无外链图片、refs 存在、2+ 机位、defaultCamera）。
- 注：`validate-batch.mjs` 的 tri 统计现与真实 GLB 一致（huimaling 89870 / zhongtianmen 133580 / kuaihuosanli 82250）；早先该脚本用 `!pr.attributes?.POSITION` 误判 accessor 0 的版本已由 lead 修正。layout `stats.triangles` 用实际 GLB primitive 统计（含 accessor 0 的 backdrop）。
- 自检：`_selfcheck_layouts.mjs`：26 站 layout 全部通过后，本簇 3 站 0 失败（camera.y ≥ target.y、refs 存在、bytes 一致、name 不含 M1/v2/样板、cameras 2–5）。
- 相机：hero 一眼可认；detail（plaque / poem / zhanyunjian / yuyequan / cliff）与特色（cien / cableway）；overview 为自然景远机位。
- 高程口径：中天门 843（seed/方志；官方 847 异说注）、快活三里 840（模型 −3 m 缓降 150 m 取 2%）、回马岭 669（方志坐标条）。
- 没有修改 `data/`、`src/`、pilot layout / pilot GLB；没有 git commit。

## 6. 已知局限与未做

1. **无实测地形/建筑测绘**：三站地形都是程序化设计（0.85 m 网格），不是 DEM/点云；中天门核心区以外（远山、背景）为低模。
2. **回马岭、快活三里无本地照片**：所有题刻版式（字序、行款、书体、尺寸）为按方志/录文推定，未按实物拍照逐字核对；中天门石坊额字序由 t180 帧确认，但书体（经石峪隶书大字）未复刻（楷书）。
3. **题刻异文**：回马岭「回/迴」；乾隆诗「天子/夫子」；「天下名山第一/天下第一名山」；「五嶽之尊」版式待核——均已在 layout + 本文件记异。
4. **中天门非石坊建筑**：财神庙、茶楼、红墙蓝窗楼、商铺、慈恩亭、索道站按照片/描述/常规形制做形，无实测尺寸；索道塔位/方向为示意（下站真实位置有西南 300 m 与西北两说）。
5. **陈设/植被/岩石**：树石数量与位置为程序化布置；松树用 R2 松针 alpha 卡片（近看是牌状叶片）；boulder 为低多边形鼓包，非精细山石雕刻。
6. **体量**：中天门 133.6k tris / 12.1 MB（在一般预算上限内、重点上限以下）；回马岭 89.9k / 9.0 MB；快活三里 82.3k / 8.4 MB。如后续需要更重的重点体量，可加密树、雕饰、地形（预算允许至 250–350k）。
7. **渲染为 EEVEE 示意**（1280×720，AgX），非 final lookdev；layout 相机与 render 相机一致（zhongtianmen 旧 overview 渲染已删，不在 layout 中）。
