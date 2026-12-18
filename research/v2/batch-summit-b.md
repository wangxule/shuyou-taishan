# batch-summit-b：五岳独尊 · 玉皇顶/玉皇庙 · 日观峰·拱北石

> M2 岱顶 B 簇交付说明。1:1 米制（1 unit = 1 m，+X 东 / +Y 上 / +Z 南，y=0 为场地地面）。全部模型由 Blender 5.2.1 headless 从空场景程序化生成并导出 GLB；贴图内嵌，无外部 URI。
> 题刻以 `research/v2/inscriptions-batch.md` §8 的独立审计为准；尺寸以《泰安市志·岱顶名胜》《泰安市情》2016 与泰山景区官网为准。无据者不造字，不确定者标“推定 / 无法确认”。

## 0. 交付物与统计

| id | 名称 | GLB | 三角面 | 字节 | 贴图（图数） | 机位 | research |
| --- | --- | --- | ---: | ---: | --- | --- | --- |
| `wuyueduzun` | 五岳独尊 | `public/v2/models/landmarks/wuyueduzun.glb` | 37,616 | 7,736,780 B（7.4 MiB） | 22 图 · 16 材质有 baseColor / 11 有 normal | 5 | 本文 §1 |
| `yuhuangding` | 玉皇顶·玉皇庙 | `public/v2/models/landmarks/yuhuangding.glb` | 68,556 | 10,834,488 B（10.3 MiB） | 42 图 · 27 材质有 baseColor / 22 有 normal | 5 | 本文 §2 |
| `riguanfeng` | 日观峰·拱北石 | `public/v2/models/landmarks/riguanfeng.glb` | 62,604 | 9,113,732 B（8.7 MiB） | 32 图 · 22 材质有 baseColor / 17 有 normal | 5 | 本文 §3 |

- 布局：`public/v2/layout/{wuyueduzun,yuhuangding,riguanfeng}.json`（5 机位、defaultCamera、orbit、references、stats、inscriptions 表）。
- 工程：`models/v2/projects/batch-summit-b/` — `build.py`（三站，可复跑）、`kit.py`、`build_common.py`、`make_textures.py`、`make_textures_rgf.py`、`glb_stats.py`、`make_layout.py`、`render_views.py`、`scene_*.blend`、`metrics_*.json`、`textures/`、`renders/<id>/*.png`、`references/`（官方参考图）。
- 每站 5 机位：通用 `hero` + 细节 + 特色机位 + 远机位；全部满足 camera.y ≥ target.y。
- 参考核对：`research/v2/video-frames/t208s-wuyueduzun.jpg`、`t306s-xiongzhitiandong.jpg`、`t312s-yuhuangding.jpg`、`media/images/riguanfeng-1.jpg`、`riguanfeng-2.jpg`。
- 另存官方参考图（仅研究核对，不随站发布）：`models/v2/projects/batch-summit-b/references/wuyueduzun-official.jpg`（官网石刻页）、`yuhuangmiao-official-1.png`、`yuhuangmiao-official-2.png`（官网《玉皇庙》航拍）。

---

## 1. wuyueduzun 五岳独尊

### 1.1 依据（measured）

| 项 | 数值 / 文字 | 来源 | 说明 |
| --- | --- | --- | --- |
| 主刻 | **五嶽獨尊**，正楷，4 字 **竖排单列**，阴刻平底，字径约 55×42 cm | 泰山景区官网《清光绪宗室玉构题“五岳独尊”刻石》（2023-04-13）；百度百科“五岳独尊石”；video frame t208（竖列实拍） | 用繁体「嶽、獨」；不是「五岳之尊」（快活三里 1921 王普另刻） |
| 摩崖尺寸 | 高 210 cm × 宽 65 cm；石高约 3.19 m | 百度百科“五岳独尊石”（引 3.19 m）；大众网/海报新闻：摩崖高 210 cm、宽 65 cm、大字径 55×42 cm | 模型刻面 0.68×2.18 m（略大于 0.65×2.10，取可读性），主岩通高约 3.3 m（≈3.19 m） |
| 年代 / 题者 | 清光绪丁未（1907）孟夏，泰安府宗室 **玉构** 题 | 官网石刻页原文：「五岳独尊 光绪丁未孟夏，泰安府、宗室玉构题。」 | 上款「光緒丁未孟夏」，下款「泰安府宗室玉構題」 |
| 右邻刻 | **昂頭天外**，4 字竖列，位于主刻**右侧**相邻岩面 | video frame t208（画面右侧清楚可见）；百度百科“昂头天外”：光绪戊申（1908）五月顺德辛跃文（一作耀文）书，95×30 cm | 有“在左侧”异说：本模以 t208 为准置右侧。字依繁体「頭」 |
| 周边岩刻 | **登高壯觀天地寬**、**絕頂**、**仰觀俯察** | t208 画面；齐鲁晚报 2026 周边刻石名录（转引自审计 §8.1） | 模型刻于右侧大岩与左侧岩面；位置按 t208 推定 |
| 位置 / 海拔 | 玉皇顶东南、去玉皇顶必经路旁；seed 海拔 1511 m（旧说 1545 m） | `data/v2/landmarks.seed.json`；官网 | 模型高程不为绝对海拔，只有局部 y=0；`elevationM` 记 seed 值 1511 |

### 1.2 模型构成（estimated）

- 核心岩群：主刻岩（约 2.15×1.55×3.32 m）、右邻「昂頭天外」岩、左侧「仰觀俯察」岩、右侧「登高壯觀天地寬 + 絕頂」大岩、右远岩及 8 块背景岩体（boulder_slab / natural_rock 叠置），前方乱石与 2 级石阶、约 21×16 m 石铺平台（带勾缝、路缘、矮石台）。
- 铺地：花岗岩板 + 深色勾缝线；平台三边矮石缘；岩台基座石。
- 植被：12 株主视角松（针叶 alpha 卡片，trunk 为枝干）、1 株岩台小松、24 株远坡松、28 丛灌木、3 株秋色树。
- 氛围：远山脊线（terrain 生成，45 m 外）+ 2 层云海面片（y≈−17.5 / −24 m）+ 5 片薄雾 + 2 层天空。**云海、远山均为氛围背景，非实测**。
- 题刻：6 面独立题刻贴图（720×2304 五嶽獨尊；512×1536 昂頭天外；640×1664 登高壯觀天地寬；512×1024 仰觀俯察；512×640 絕頂；另有 normal）。`五嶽獨尊` 主面纹理含上下款（位置推定）。
- 相机：`hero`（正面人视，4.2, 2.0, 8.6 → 0.1, 2.0, −2.6，fov 50）、`detail`（题刻近景 fov 32）、`group`（东南侧石群）、`clouds`（东南远眺云海）、`aerial`（俯瞰）。

### 1.3 不确定 / 局限

- 款识「光緒丁未孟夏 / 泰安府宗室玉構題」的位置为推定（官网只有录文；t208 分辨率不足以判断款位）；模型置为主刻面右上/左下小字。
- 「仰觀俯察」「登高壯觀天地寬」「絕頂」位置按 t208 与名录推定；其余周边摩崖（仰止、登雲霄、奇觀、登峰造極、萬法唯識等）未逐条核，未刻。
- 岩体形态、台阶、平台、树、云海为艺术化复原（estimated），非测绘；地形网格 ±220 m 为 fbm 合成。
- 主刻采用“石面嵌板 + 微凸 2.5 cm”的方式承载 2.1 m 高阴刻字，非在岩体上真实凿槽；板边与岩面接缝可见（近看有浅色矩形）。贴图为程序化生成（PIL）：石面取 granite+条纹/裂纹，字用楷体（simkai）生成，字径/行列按文献。
- 无 `media/images` 站专属实拍图：`data/media.json` 无 wuyueduzun 条目，故 layout `references: []`（notes 已交代）；核对依据为官网图与 t208。

---

## 2. yuhuangding 玉皇顶 / 玉皇庙

### 2.1 依据（measured）

| 项 | 数值 / 文字 | 来源 |
| --- | --- | --- |
| 院落 | 南北 23.5 m × 东西 28.5 m，约 669.75 m²；由山门、玉皇殿、迎旭亭、望河亭、东西禅房组成 | 《泰安市志·岱顶名胜》；《泰安市情》2016《玉皇庙》 |
| 山门 | 面阔 3.57 m、进深 2.5 m、通高 4.45 m；券石拱形门洞高 2.35 m、宽 1.5 m；卷棚筒瓦歇山顶；外额「敕修玉皇頂」，内额「泰山極頂」 | 同上；官网《玉皇庙》2026-03-23 |
| 玉皇殿 | 面阔 3 间 10 m、进深 8 m、通高 6.1 m；五脊硬山；铁铸瓦/脊兽；内供玉皇大帝铜像（明铸）+ 二侍童；龛匾「柴望遺風」 | 同上；官网 |
| 迎旭亭（东）/ 望河亭（西） | 各面阔 3 间 8.27 m、进深 6.8 m、通高 5.8 m；悬山卷棚 | 同上 |
| 东禅房 / 西禅房 | 3 间 10.2×4.1×3.7 m；2 间 6.8×4.1×3.7 m | 同上 |
| 极顶石 | 院中央，高出地面约 0.5 m，围以石栏（1921 增修石栏，王钧题「極頂」） | 《泰山志》；《泰安市志》 |
| 无字碑 | 山门前（约 8 m）方台石表，通体无字，高 4.95 m（顶盖石 + 顶柱石 + 石柱） | 《泰山志》《泰安市志》；中国网 2019；旅游资料 |
| 碑刻 | 清顺治八年《惟天在上碑》、清乾隆三十五年（1770）《古登封台碑》 | 官网《玉皇庙》 |
| 天东石牌 | 「雄峙天東」「孔子小天下處」「果然似我」 | video frame t306；《泰山志》平顶峰康熙二十三年（1684）乾坤亭「孔子小天下处」 |
| 丈人峰 | 玉皇顶西北，巨石上刻「丈人峰」「天下第一山」「中天独立」 | 学习平台 2022；《泰山志》等 |
| 海拔 | 1532.7 m（seed）；旧标 1545 m（碑刻历史） | `landmarks.seed.json`；中国网 2019 |

### 2.2 模型构成（estimated）

- **平面**：院 28.5 m（E–W）×23.5 m（N–S）红墙围合（墙高 2.85 m，石基 0.55 m，瓦顶压顶），中轴山门 → 院 → 玉皇殿；迎旭亭（东）/望河亭（西）各按 30° 内倾面向院心（从官网航拍推定）；后部东禅房 9.0 m（文献 10.2 m，因院宽 28.5 m 只能容 9.2–9.25 m，收至 9.0 m 并在 `buildingsM` 注明）与西禅房 6.8 m；前部月台、弧形挡墙、中央 19 级台阶下至下院（y=−3.4 m），再 10 级下至 y=−5.3 m。
- **山门**：3.57×2.5×4.45 m；券拱门洞 1.48×2.38 m（文献 1.5×2.35）；券石拱圈、券洞内壁、门槛、木门扇；额枋、5 攒斗栱块；歇山（四坡）灰瓦顶 + 瓦垄/瓦当/脊吻/戗脊走兽；外石匾「敕修玉皇頂」右起、内石匾「泰山極頂」右起（背向南视角反向映射）。
- **玉皇殿**：台基 0.55 m、3 间 10×8 m、通高 6.1 m；前廊 4 柱（柱础 + 柱 + 额枋）、明间真实开门（可望殿内）、次间格扇窗、木格扇；硬山瓦顶、瓦垄、瓦当、正脊、吻兽；「柴望遺風」深色木匾金字（右起）。殿内：简化的玉皇大帝铜坐像（发光铜材质）+ 2 侍童 + 香案/神台 + 暖色背光晕（alpha 面片）；石阶 3 级。
- **院中**：极顶石（模型高约 0.9 m，文献“约半米”，为可读性略加高）+ 石栏（低栏、无封板、南向留口）+ 正面「極頂」刻字；西侧「泰山極頂 / 海拔1545米」立碑；东侧「古登封臺」立碑；铜香炉（三足、双耳）。
- **下院**：无字碑（4.95 m，方台、柱身、顶柱、顶盖石、馒头状顶，**通体不刻字**）；东侧「雄峙天東」石牌、「孔子小天下處」带瓦顶石牌、天然岩面「果然似我」；数块山石。
- **丈人峰**：西北约 25 m 处岩峰（4 块大石 + 斜岩），正面刻「天下第一山」（0.62×1.86 m）侧小字「丈人峰」。
- **地形/氛围**：天柱峰顶台地（约 x −30…25 m、z −20…43 m 平台；外围陡落 + 峰林），2 层云海（y −17 / −23.5 m）、5 片薄雾；远山脊线。
- **植被**：11 株主视角松 + 34 株远坡松 + 36 丛灌木 + 台角灌木。
- **相机**：`hero`（东南高处全景，23.5, 14.5, 32.0 → 0, 2.6, 0）、`approach`（下院仰望山门）、`gate`（山门石匾近景）、`courtyard`（院内：极顶石 + 玉皇殿）、`panorama`（西南远景）。

### 2.3 题刻表（逐字，依审计 §8.2）

| 题刻 | 位置 / 版式 | 依据 | 备注 |
| --- | --- | --- | --- |
| 敕修玉皇頂 | 山门外额，横匾 **右起** | 官网《玉皇庙》2026-03-23；中国网 2019 图注 | 官文作「敕修玉皇顶」，繁体；右起为通例推定 |
| 泰山極頂 | 山门内额，横匾右起 | 官网 | — |
| 柴望遺風 | 玉皇殿明间门额，深青底金字横匾 **右起** | 官网 | 底色/金饰为推测 |
| 極頂 | 极顶石正面 | 《泰山志》：1921 王钧题“极顶” | — |
| 泰山極頂 / 海拔1545米 | 极顶石西侧立碑（双行） | 中国网 2019《泰山——玉皇顶》 | 1545 为旧标，不作海拔文案；现行 1532.7 m |
| 古登封臺 | 极顶石东侧立碑，竖排 | 官网；《泰山志》 | — |
| 雄峙天東 / 孔子小天下處 / 果然似我 | 下院东侧（前两者竖牌，后为岩面横刻） | video frame t306 | 「果然似我」字位/行款推定 |
| 天下第一山（+ 丈人峰） | 西北丈人峰巨石，竖排 | 学习平台 2022；《泰山志》 | 位置/行款推定，未见于 t306 |
| （不刻） | 无字碑通体无字；「玉皇頂」无古刻录文 → 不造匾；「惟天在上」「东天一柱」「天左一柱」等未录文不刻 | 审计 §8.2 | — |

### 2.4 不确定 / 局限

- 平面/立面为按方志尺寸 + 官网航拍（`references/yuhuangmiao-official-2.png`）的复原；官方航拍中迎旭亭、望河亭的具体平面角度、开间分隔、屋顶细部未逐一测绘，30° 内倾为目测估计。
- 东禅房文献面阔 10.2 m 与院宽 28.5 m（玉皇殿 10 m + 两厢）不相容，模型取 9.0 m 并记录差异。
- 玉皇殿内塑像、侍童、神台为简化几何（发光铜），非写实塑像级；“柴望遗风”匾额底色为深青木匾金字（推测）。
- 极顶石按文献约 0.5 m 高，模型加高到约 0.9 m 以便从院内机位可读；极顶石造型、栏杆样式为推定。
- 无字碑位置（山门前西侧）与碑座样式为推定；高 4.95 m 取文献。
- `media/images/yuhuangding-1.jpg` 实为唐摩崖大观峰崖壁（非玉皇庙建筑），references 已加注明；庙建筑核对用下载的官网航拍（仅存于项目 references/，未篡改 media）。
- 泥塑/木构彩画、斗栱细部、瓦当纹样未逐件校核；屋顶为几何瓦垄 + 程序化贴图，非实物扫描。
- 站点 `elevationM` 1532.7 m 为 seed 值；模型内 y=0 为院落地面，不代表绝对海拔。

---

## 3. riguanfeng 日观峰 · 拱北石

### 3.1 依据（measured）

| 项 | 数值 / 文字 | 来源 |
| --- | --- | --- |
| 拱北石 | 又名探海石；长 **6.5 m**，**北偏西约 8°**，与地面夹角 **30°** | 《泰山志·日观峰》；泰山景区官网《地质遗产·拱北石》；ctrip/马蜂窝同载 |
| 观日长廊 | 峰东侧依崖而筑，全长 **30 m**，亭廊衔接；1983–84 年建六角亭及长廊 | 《泰山志·日观峰》；百度百科“日观峰”；马蜂窝 |
| 石上旧刻 | 「絕妙」「船石岩」「醉石」及明人题名 | 《泰山志·日观峰》 |
| 旁石 | riguanfeng-2 左下岩上「雄峙天東」竖排 | riguanfeng-2 裁切；t306 |
| 气象站 | 峰巅旧有迎旭亭，民国建泰山气象站 | 《泰山志·日观峰》 |
| 海拔 | seed 1534 m | `landmarks.seed.json` |

### 3.2 模型构成（estimated）

- **拱北石**：按 6.5 m 长、横宽约 3.1 m、厚约 1.7 m 的 superellipse 变截面 loft 生成；长轴 a=(−sin8°, 0, −cos8°)，仰角 30°，根在 (0.45, 0.92, −1.30)，石尖约 (−0.33, 4.17, −6.87) 探出北崖；根部 12 块乱石支撑（压低至 0.4–0.8 m，避免遮住斜石轮廓）；石面加 3 处小刻（絕妙 / 船石岩 / 醉石，贴于上表面；位置推定）。
- **观日平台**：约 20.4×12.3 m 石铺平台（花岗岩板 + 勾缝 + 路缘），南侧 14 级台阶下至 y=−2.8 m 下院，旁侧石栏/石柱；东崖边 5 根石柱 + 铁栏；铁艺围栏沿石前（两段，中间留口；柱头球、横档、竖栅、菱形团花 + 拱形花饰，仿 riguanfeng-1）。
- **观日长廊**：30.6 m 长、4.3 m 宽，沿东崖 x≈15.6–20.3 m、z −4.6–26.1；9 间（10 柱位 × 2），红柱 + 柱础、额枋、挂落、东侧美人靠、灰瓦硬山（山墙红）。
- **六角亭**：长廊北端 (17.9, −7.9)，六角台基 R≈2.85 m、6 柱、攒尖六角瓦顶 R≈3.35 m、宝顶。
- **气象站**：西侧 (−24, −4.5) 小房 + 23 m 细塔架 + 3 层横臂 + 球形天线罩（远景 context）。
- **题刻**：西侧大岩「雄峙天東」；入口处现代标识石「拱北石 / 探海石」（现代景名，非古刻）；拱北石上表面「絕妙」「船石岩」「醉石」。
- **地形/氛围**：台地 + 东/北陡崖（−30 m），东侧远山脊线被压低以露出云海；云海 2 层（y −16.5 / −23 m）、5 片雾；东侧 120 m 处发光日轮（emissive）+ 3 层柔光晕（alpha）。
- **植被**：14 株主视角松 + 30 株远坡松 + 36 丛灌木 + 平台边灌木。
- **相机**：`hero`（东侧看斜石，8.8, 2.9, 1.7 → −0.2, 2.3, −2.8）、`detail`（斜石近观）、`sunrise`（东崖外看日出云海 20.9, 2.5, 5.0 → 45, 1.7, 2.5）、`corridor`（长廊与六角亭）、`overview`（东南高空俯瞰，28, 22, 30）。

### 3.3 不确定 / 局限

- 拱北石轮廓为根据文献尺寸（6.5 m / 30° / 8°）与 riguanfeng-1 照片的 parameter 化再现；表面起伏为合成噪声，非扫描。
- 观日长廊柱网、六角亭位置与形制为按“30 m、峰东侧、亭廊衔接、1983–84 建”的推定；长廊/六角亭屋面与柱列未逐件测绘。
- 铁艺围栏纹样按 riguanfeng-1 概括（菱形团花 + 拱饰），非逐件复刻。
- 「絕妙」「船石岩」「醉石」仅据《泰山志》录文，原刻位置未核，模型置于石上表面为推定；明人题名未录文不刻。
- 「拱北石」三字未见古刻录文 → 模型只作**现代标识石**（`stele_gongbei` 含「探海石」小字）；不造「日觀峰」刻石（无法确认）。
- riguanfeng-2 前景「雄峙天東」与玉皇顶条目同属一处；两站皆出现，按审计“不重复计数”说明。
- 日轮/光晕/云海为氛围布置；`elevationM` 1534 m 为 seed 值，模型内 y=0 为平台地面。

---

## 4. 制作方法与复跑

```powershell
cd models/v2/projects/batch-summit-b
python make_textures.py      # 五岳独尊 / 匾额 / 碑刻 / 云海等贴图
python make_textures_rgf.py  # 拱北石三小刻
& 'D:\tool\Blender 5.2\blender.exe' -b --factory-startup -P build.py -- wuyueduzun --no-render
& 'D:\tool\Blender 5.2\blender.exe' -b --factory-startup -P build.py -- yuhuangding --no-render
& 'D:\tool\Blender 5.2\blender.exe' -b --factory-startup -P build.py -- riguanfeng --no-render
& 'D:\tool\Blender 5.2\blender.exe' -b scene_yuhuangding.blend -P render_views.py -- yuhuangding hero approach gate courtyard panorama
python make_layout.py
```

- 网格：`kit.py`（MB 累积器 + box/beam/bar/UV panel/斗拱/石栏/松）、`build_common.py`（材质、fbm 地形、`gable_roof` / `hip_roof` / `hex_roof`、松树 alpha 卡片、云海/日晕、`finish` 导出 + 渲染 + metrics）。
- 贴图：复用 R2 样板的 granite/granite_dark/cliff/roofgrey/redwall/bark/needle/mist/metal 等；新生成 26 张题刻/匾额/碑/木纹/云海/日晕（PIL，楷体 simkai / 行楷 STXINGKA / 宋体 simsun）。
- 导出：`bpy.ops.export_scene.gltf(export_format='GLB', export_apply=True, export_yup=True, export_cameras=False, export_lights=False)`；Blender 坐标 x 东、y 北、z 上 → glTF 合同坐标 x 东、y 上、z 南，1 unit=1 m。
- 统计：`glb_stats.py` 直接解析 GLB 的 accessor 最小/最大与 indices 计数；`metrics_<id>.json` 由本次 build 写入；`make_layout.py` 写入 layout。
- 校验：`python - <<` 遍历 3 GLB 检查：非空、无外部 URI、triangles>25k、baseColor+normal 贴图、C 位、相机与 target 高度关系；layout 的 id/glb 路径/相机/bbox。

## 5. 来源

- 泰山景区官网《古建筑·玉皇庙》(2026-03-23)：https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320978.html
- 泰山景区官网《清光绪宗室玉构题“五岳独尊”刻石》(2023-04-13)：https://tsgw.taian.gov.cn/art/2023/4/13/art_322517_1472.html
- 泰山景区官网《地质遗产·拱北石》(2026-01-21)：https://tsgw.taian.gov.cn/art/2026/1/21/art_363473_10320288.html
- 泰山景区官网《地质遗产·玉皇顶岩体》(2026-01-21)：https://tsgw.taian.gov.cn/art/2026/1/21/art_363473_10320291.html
- 《泰安市志·岱顶名胜》：https://shandong-chorography.org/database/b9/section/3/article/877/
- 《泰安市情》2016《玉皇庙》：https://shandong-chorography.org/database/b9/section/13-newsite-3510/article/358/
- 《泰山志·玉皇庙》：https://shandong-chorography.org/database/b9/section/1/article/175/
- 《泰山志·日观峰》：https://shandong-chorography.org/database/b9/section/1/article/178/
- 中国网 2019《泰山——玉皇顶》：http://guoqing.china.com.cn/2019-10/10/content_75287692_0.htm
- 学习平台 2022《每日名胜·山东·泰山》（丈人峰“天下第一山”）：https://article.xuexi.cn/articles/index.html?art_id=10504865121241877220
- 百度百科「五岳独尊石」「昂头天外」（款识、1908 辛跃文、3.19 m、95×30 cm）
- 大众网·海报新闻 2019《泰山五岳独尊》：https://w.dzwww.com/p/3429069.html
- 本仓审计 `research/v2/inscriptions-batch.md` §8；视频帧 `research/v2/video-frames/{t208s-wuyueduzun,t306s-xiongzhitiandong,t312s-yuhuangding}.jpg`；`media/images/riguanfeng-1.jpg`, `riguanfeng-2.jpg`。

## 6. 未做 / 已知缺口

- 无实拍站专属图 `wuyueduzun` 的 references 留空；官方参考图仅存项目 `references/` 供核对。
- 未做 4K 级法线细节、未做 LOD/动画；贴图均 JPEG/PNG 内嵌，GLB 体积见 §0。
- 未把 `zhangrenfeng` 单独成站；“天下第一山”仅作为玉皇顶场景 NW 背景岩刻。
- 未复刻 t306 之外的零散题刻（如“惟天在上碑”“东天一柱”“天左一柱”等），因未核到逐字影印；不确定项不做。
- 未跑 dsh-blender-anything 的 review/ledger/critic 全流程；以本文件 + renders + metrics 为评审证据。


## 7. 交付校验记录（最终）

- `node scripts/v2/validate-batch.mjs` → 26/26 layouts, 472 checks, 0 failures（lead 修复 validator 的 POSITION accessor 0 falsy 统计 bug 后，wuyueduzun=37,616 tris）。
- 自查（本次）：3/3 GLB 存在、无 `images[].uri` 外部图片、triangles ≥ 25k、baseColorTexture + normalTexture 均 > 0、材质 ≥4、每站 5 机位且 camera.y ≥ target.y、defaultCamera 存在、references 文件存在、layout.stats 与 GLB 实测一致、layout.cameras 与最新 metrics 一致。
- 最终版替换：`wuyueduzun.glb`（21:53 重建，37,616 tris / 7,736,780 B）；`yuhuangding.glb`（22:01 重建，68,556 tris / 10,834,488 B）；`riguanfeng.glb`（21:53 重建，62,604 tris / 9,113,732 B）。layout 已用 `make_layout.py` 同步最新 stats/cameras。
- 复核提醒：`validate-batch.mjs` 的 `!pr.attributes?.POSITION` 会把 accessor index 0 当缺失（本簇三站 Terrain 均触发）；已由 web-v2 指出、lead 修复为 `POSITION === undefined`。
