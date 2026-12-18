# 视频证据（v2 / M0 增补）

> 审计更正（inscription-audit，2026-12-18）：`t206` 石坊是**天街坊**（「街 天」），不是升仙坊；原文件名/标签已改为 `t206s-tianjiefang.jpg`，`frames-index.json` 与下表同步。

> task-13 · 负责人 media-collector · 检索/抽帧日期：2026-12-18（Asia/Shanghai）
> 写作用域：`research/v2/video-evidence.md`、`research/v2/video-frames/**`（未改 routes/models/src/docs；无 git commit）
> 输入：`data/media.json`（7 条 video 条目）、`research/video/reference-bv1vx1gycepf.mp4`（本地参考视频）

## 0. 结论（先看这里）

1. **本地参考视频可以读出 岱庙 / 红门宫 / 十八盘**（可辨认，非猜测）：
   - **岱庙**：`t=198s` 岱庙坊 → `t=200s` 正阳门（城楼匾“岱庙”、石门额“正阳门”）→ `t=202s` 宋天贶殿（竖匾“宋天贶殿”）。
   - **红门宫**：`t=142s` 画面有全国重点文物保护单位碑，明刻“红门宫”；`t=144s` 红门宫一带上山盘道与红墙。
   - **十八盘**：`t=192s` 航拍：笔直盘道自下而上通到南天门城楼，门后是天街建筑群；`t=204s` 密集石阶（`t=206s` 经碑刻审计更正为**天街坊**，不是升仙坊）。`t=158s` 的林间盘道航拍**不能确认**是十八盘（仅列 candidate）。
2. 另外可辨认：斗母宫(168)、壶天阁(174)、中天门(180)、天街坊(206，审计更正)、五岳独尊(208)、天街(216/318)、碧霞祠(228/324)、唐摩崖(246)、南天门(288)、玉皇顶(312)、玉皇顶一带刻石(306)。
3. 现有 7 条 video 条目**没有任何一条**覆盖 v2 新增线路（桃花峪、东御道、天烛峰/后石坞）或三条索道（中天门/桃花源/后石坞）；对岱庙也仅 `bili-bv1crwwe6emr` 的简介提及，无逐镜头/本地证据。
4. 本轮 fresh search 找到并（元数据）核实 **17 条 B 站视频** 覆盖 7 个 v2 主题；另有搜索仅见的 B 站条目、商业素材站（光厂/视觉中国）、微信/抖音/小红书等作为 candidate。**没有下载任何新视频**（版权原因，B 站简介多为“未经作者授权，禁止转载”）。
5. 官方渠道只找到泛主题的《泰山影像》6 条与新华社 231s 片，**未找到**针对 桃花峪 / 东御道 / 天烛峰 / 后石坞 / 索道 的官方专题视频页。

**产出文件**：`research/v2/video-frames/contact-sheet-01.jpg`、`contact-sheet-02.jpg`（0–354s，每 6s 一格，共 60 格，带时间戳标签，1920×1476）；21 张带语义文件名的代表帧（1280×720）；`frames-index.json`（时间戳、识别、置信度、证据、sha256）；本文件。

---

## 1. 本地参考视频（`research/video/reference-bv1vx1gycepf.mp4`）

| 项 | 值 |
|---|---|
| 来源 | B 站 `BV1Vx1GYCEpF`《走进大美泰山》· UP：LZM李泽民 · cid 26496729640（见 `data/media.json` 的 `bili-bv1vx1gycepf`） |
| 大小 / sha256 | 85,125,637 B · `9a4d62f488d3c8f986a30f77c1bbb2e2787e56ecfc39477fd5f22fc5d1d68406` |
| 视频规格 | 1280×720，25 fps，8961 帧，**358.44 s**（`frames/fps`；`data/media.json` 的 `durationSec: 359` 来自接口/容器取整，差 0.56s） |
| 用途/许可 | 仅研究参考与学习；**不纳入应用主推、不再分发**；本文件只做时间戳索引与静态研究帧。 |

抽帧方法：OpenCV `VideoCapture`，`CAP_PROP_POS_FRAMES = round(t × 25)`；识别基于 `read_image` 观察画面文字与地标形制。时间戳为 **帧号换算时间**，与真实 PTS 误差约 ≤0.04s。

### 1.1 已有 7 条 video 条目（`data/media.json` → `videos[]`）的 v2 适用性

| id | 标题 / 作者 | URL | 时长 | 本地文件 | 对 v2 的用途 | 局限 |
|---|---|---|---|---|---|---|
| `xinhua-world-heritage` | 新华社：世界遗产在中国｜一览众山小：泰山 / 新华社·CNC | https://tsgw.taian.gov.cn/art/2022/7/21/art_198376_10297721.html | 231s | `media/video/tsgw-xinhua-world-heritage.mp4`（29.4MB） | 世界遗产总述、开篇/价值叙事；官方权威背书 | 泛主题，无 桃花峪/东御道/天烛峰/索道 镜头；无路线顺序 |
| `bili-bv1vx1gycepf` | 走进大美泰山 / LZM李泽民 | https://www.bilibili.com/video/BV1Vx1GYCEpF | 359s | `research/video/reference-bv1vx1gycepf.mp4`（85.1MB，研究用） | **本轮抽帧对象**；含红门宫、十八盘、岱庙、唐摩崖等；可作 M2 样板镜头的“可引用证据” | 无 v2 新线路/索道；B 站版权，不主推、不再分发 |
| `bili-bv1uxks6kekp` | 登泰山而小天下｜1545m的独尊之行，主包带你云吸氧 / 弈恒决东 | https://www.bilibili.com/video/BV1uXKS6kEKP | 279s | — | 红门→玉皇顶 vlog 画面（红门晨曦、石刻、山顶云海） | 无 v2 新线路；仅链接，未下载 |
| `bili-bv1toyrzwefu` | 2025.08.09东岳泰山玉皇顶登顶记录 / 春秋只轉載要事L | https://www.bilibili.com/video/BV1ToYrzwEfU | 14032s（3:53:52） | — | 完整红门徒步（斗母宫→壶天阁→中天门→十八盘→南天门→天街→玉皇顶）；可按时间点查到细部 | 超长、未下载；无新线路 |
| `bili-bv1dh28ypett` | [4K航拍]泰山之巅｜五岳独尊｜王者荣耀原声 / 信标工坊 | https://www.bilibili.com/video/BV1dH28YPEtt | 72s | — | 岱顶航拍氛围、五岳独尊 | 配乐版权另属原权利人；无 v2 线路 |
| `bili-bv1opckzze5z` | 泰山之巅下雪了❄️瑞雪兆丰年，转发这份美好！ / 人民网 | https://www.bilibili.com/video/BV1opCkzzE5Z | 17s | — | 官方媒体雪景短视频，冬季氛围 | 太短、无地点细节 |
| `bili-bv1crwwe6emr` | 泰山，天下第一名山！ / 自然哥_ | https://www.bilibili.com/video/BV1Crwwe6EMr | 305s | — | 文化总述（简介提到岱庙、大观峰、孔子庙、碧霞祠、斗母宫） | 仅简介提及“岱庙”；未逐帧/本地确认；无 v2 新线路 |

**gap 结论**：7 条现有条目 = 泛主题/红门主线/岱顶；**0 条**覆盖 桃花峪、东御道、天烛峰、后石坞、中天门索道、桃花源索道、后石坞索道；岱庙 无本地可复现帧（本轮已补，见 §2）。

### 1.2 v2 主题 × 现有视频覆盖矩阵

| v2 主题 | 现有 7 条有无覆盖 | 本轮找补（见 §3） |
|---|---|---|
| 桃花峪 | ❌ | ✅ verified B站 1 条 + candidate |
| 东御道 | ❌ | ✅ verified B站 1 条 + candidate |
| 天烛峰 / 后石坞 | ❌ | ✅ verified B站 2 条（+1 related） |
| 中天门索道 | ❌ | ✅ verified B站 3 条 |
| 桃花源索道 | ❌ | ✅ verified B站 4 条 |
| 后石坞索道 | ❌ | ✅ verified B站 3 条 |
| 岱庙 | ⚠️ 仅视频简介提及；本轮从本地参考视频已确认 198/200/202s | ✅ verified B站 2 条 + candidate |

---

## 2. 参考视频抽帧：contact sheet 与代表帧

### 2.1 Contact sheets（全片扫描）

| 文件 | 覆盖 | 格数/步长 | 尺寸 | 说明 |
|---|---|---|---|---|
| `video-frames/contact-sheet-01.jpg` | 0–174s | 30 格 @ 6s（0,6,12,…,174） | 1920×1476 | 每格下方黄字 `t=<秒>s (<分:秒>)`；5 列 × 6 行 |
| `video-frames/contact-sheet-02.jpg` | 180–354s | 30 格 @ 6s（180,186,…,354） | 1920×1476 | 同上 |

全片 358.44s 用 6s 步长覆盖 60 个取样点（末端到 354s）。Contact sheet 用于快速定位镜头；精确识别以下列代表帧（`read_image` 看 1280×720 原帧判读）为准。

### 2.2 代表帧（`research/v2/video-frames/<file>`，全部 1280×720，来自本地参考视频）

`recognition`: **recognized** = 画面中有可读匾额/碑名/刻字，或地标形制与官方图明确一致；**candidate** = 无法确认（低置信）。`confidence` 为人工判读置信度，不是自动化分数。

| t (s) | 文件 | 识别对象 | stopIds | recognition | conf | 判读依据 |
|---|---|---|---|---|---|---|
| 142 | `t142s-hongmengong.jpg` | 红门宫（全国重点文物保护单位碑） | hongmengong | recognized | high | 画面左侧黑色文保碑明刻“红门宫”；字幕“经红门进山是泰山人文历史最集中的线路”。 |
| 144 | `t144s-hongmengong-steps.jpg` | 红门宫—红门进山盘道 | hongmengong | recognized | medium | 红墙、古柏与上山石阶；字幕“经红门进山…”。与 t=142 相邻，判定为红门宫一带盘道。 |
| 158 | `t158s-pandao-aerial.jpg` | 林间盘道航拍（疑似十八盘段，未确认） | shibapan | candidate | low | 字幕“天梯”，俯拍直线石阶；画面无门额/刻字，不能确认是十八盘，仅作候选。 |
| 168 | `t168s-doumugong.jpg` | 斗母宫 | doumugong | recognized | high | 画面左侧文保碑“斗母宫”，门额“斗母宫”，大香炉；与官方图 p2-5 前同一场景。 |
| 174 | `t174s-hutian.jpg` | 壶天阁 | hutian | recognized | high | 石拱门额“壶天阁”，左侧蓝底标牌；与官方图（壶天阁山门）同景。 |
| 180 | `t180s-zhongtianmen.jpg` | 中天门 | zhongtianmen | recognized | high | 石坊门额自右向左“門天中”（中天门），字幕提到“中天门”。 |
| 192 | `t192s-shibapan-nantianmen-aerial.jpg` | 十八盘—南天门（航拍） | shibapan, nantianmen | recognized | high | 自下而上笔直盘道通向南天门城楼，门后为天街建筑群；与官方十八盘/南天门图一致。 |
| 198 | `t198s-daimiaofang.jpg` | 岱庙坊 | daimiao | recognized | high | 石坊通体浮雕，字幕“以东岳神府岱庙作为宏大开端”；紧接正阳门/天贶殿镜头。 |
| 200 | `t200s-daimiao-zhengyangmen.jpg` | 岱庙正阳门 | daimiao | recognized | high | 城楼蓝匾“岱庙”，城门石额“正阳门”。 |
| 202 | `t202s-daimiao-tiankuangdian.jpg` | 岱庙宋天贶殿 | daimiao | recognized | high | 黄琉璃瓦重檐殿顶，竖匾“宋天贶殿”。 |
| 204 | `t204s-shibapan-steps.jpg` | 十八盘石阶 | shibapan | recognized | medium | 连续密集石阶，字幕“升阶纳陛”；t=206 经碑刻审计为天街坊。 |
| 206 | `t206s-tianjiefang.jpg` | 天街坊（审计更正） | tianjie | recognized | high | 石坊横额左→右「街 天」= 天街；inscription-audit 更正：原记录误作升仙坊。 |
| 208 | `t208s-wuyueduzun.jpg` | 五岳独尊刻石 | wuyueduzun | recognized | high | 石上竖排红字“五岳独尊”，旁有“昂头天外”等刻字；字幕“昂头天外”。 |
| 216 | `t216s-tianjie-aerial.jpg` | 天街（航拍） | tianjie | recognized | medium | 山脊上的街市、牌坊与人群，远处为泰山山峦；字幕“四条线路最终在岱顶汇合”。 |
| 228 | `t228s-bixiaci-aerial.jpg` | 碧霞祠（航拍） | bixiaci | recognized | high | 字幕“碧霞祠金顶巍峨”；祠院、山门与重檐可辨。 |
| 246 | `t246s-tangmoya.jpg` | 唐摩崖《纪泰山铭》 | tangmoya | recognized | high | 崖壁金色隶书大字“纪泰山铭”，字幕“大观峰题刻”。 |
| 288 | `t288s-nantianmen.jpg` | 南天门（由下仰视） | nantianmen | recognized | medium | 山脊上城楼式门楼，石阶连续抬升，形制与南天门一致。 |
| 306 | `t306s-xiongzhitiandong.jpg` | “雄峙天东”“孔子小天下处”刻石 | yuhuangding | recognized | medium | 石上红字“雄峙天东”“孔子小天下处”，位于玉皇顶一带（字幕接“孔子庙”段）。 |
| 312 | `t312s-yuhuangding.jpg` | 玉皇顶日落（航拍） | yuhuangding | recognized | high | 岱顶最高处的玉皇庙与信号塔，日落；字幕“颂岱的华章一经吟出”。 |
| 318 | `t318s-tianjie.jpg` | 天街牌坊与山街 | tianjie | recognized | high | 牌坊、商铺与人群，字幕“仁人志士来了”；与 t=222 天街坊同组。 |
| 324 | `t324s-bixiaci.jpg` | 碧霞祠山门 | bixiaci | recognized | medium | 红墙灰瓦山门与香客，字幕“香客百姓来了”；与 t=228 航拍为同一组建筑。 |

机器可读索引：`video-frames/frames-index.json`（含每帧 `timestampSec`、`timecode`、`label`、`stopIds`、`recognition`、`confidence`、`evidence`、`bytes`、`sha256`）。

### 2.3 任务明确问的三处（岱庙 / 红门宫 / 十八盘）

- **岱庙 — 能认出（high）**：198s 岱庙坊 → 200s 正阳门（蓝匾“岱庙”，门额“正阳门”）→ 202s 宋天贶殿（竖匾“宋天贶殿”）。这三帧是本轮新增的岱庙视频证据。
- **红门宫 — 能认出（high）**：142s 文保碑明刻“红门宫”（全国重点文物保护单位·泰山古建筑群）；144s 为红门宫一带上山石阶/红墙（medium，与 142 相邻）。
- **十八盘 — 能认出（high）**：192s 俯拍：直线盘道收束到南天门城楼，门后为天街；204s 密集石阶（medium；t206 经审计更正为天街坊，不用于升仙坊证据）。158s 的林间盘道无文字可辨，**不能确认**（candidate, low）。
- **未在参考视频中确认**：桃花峪、东御道、天烛峰/后石坞、三条索道、岱宗坊、万仙楼、回马岭、快活三里、云步桥、朝阳洞、对松山。36–60s 的瀑布/溪流镜头未读到题名，**未计为云步桥确认**。

---

## 3. Fresh web search（v2 新线路/索道/岱庙视频候选）

检索日：2026-12-18（Asia/Shanghai）。方法：`web_search`（多组中文关键词）+ B 站搜索 API（`/x/web-interface/search/type`，有风控：连续查询会返回 HTML，仅少数次出 JSON）+ B 站 `view` API 核实被选条目。**未下载任何新视频**。

**状态定义**（本文件）：
- **verified**：B 站 `view` API 返回 `code=0`，且返回的标题/简介/分P与目标主题明确对应（**元数据层验证，未逐帧观看内容**）；或官方页面有 `<video>` 直链。
- **candidate**：仅搜索结果摘要、商业素材站条目、或未做 API 复核的链接；需要人工再看/授权评估。

### 3.1 verified（B 站 view API 已核实）— 17 条

| 主题 | 标题 | 来源（UP 主） | 时长 | URL | 备注（标题/简介） |
|---|---|---|---|---|---|
| 桃花峪 | 泰山桃花峪路线更美，强力推荐！！! | 哔哩哔哩 · 爱生活的翟先森 | 273s | https://www.bilibili.com/video/BV1pV4y167SZ | 简介：路线风景美、游客少 |
| 东御道 | 「4.7」P1第一视角爬泰山，东御道上桃花峪下 | 哔哩哔哩 · 鸢紫小公举 | 1017s | https://www.bilibili.com/video/BV1McQuBNEXD | 多 P 第一视角 Vlog；P1 东御道→桃花峪大巴点 |
| 天烛峰/后石坞 | 泰山最美的下山路线，后石坞天烛峰路线。 | 哔哩哔哩 · 泉城出击 | 52s | https://www.bilibili.com/video/BV1cmuqzEEX8 | 后半段天烛峰—后石坞路线 |
| 天烛峰/后石坞 | 4倍速游览泰山(下)：后石坞-天烛峰-封禅大典路线！ | 哔哩哔哩 · 会飞的拉师傅 | 2193s | https://www.bilibili.com/video/BV13sNgzyE2K | 简介警示：路线当时未开放、后山积雪湿滑，勿尝试 |
| 天烛峰/后石坞 | 20241123-泰山天烛峰冬泳 | 哔哩哔哩 · HoldRushJiang | 371s | https://www.bilibili.com/video/BV1tqB2YUE9r | related：天烛峰小水库冬泳，不是线路实景证据 |
| 中天门索道 | 【缆车VLOG】一览众山小！泰山中天门索道下山方向乘坐体验VLOG | 哔哩哔哩 · 京广小扫把 | 167s | https://www.bilibili.com/video/BV1zrLp6qEXS | 2025-07-05 拍摄，下山方向乘坐体验 |
| 中天门索道 | 【原速POV】泰山南天门-中天门索道下山方向前方展望 | 哔哩哔哩 · _Kompasu_ | 364s | https://www.bilibili.com/video/BV1mv4y1L7ty | 原速 POV |
| 中天门索道 | 泰安·泰山索道 中天门→南天门→桃花源 全程第一视角POV | 哔哩哔哩 · CatherineWorks | 326s | https://www.bilibili.com/video/BV1pcrzBnEoW | 三段索道/南天门全程 POV |
| 桃花源索道 | 泰山桃花源索道登顶有哪些景点？泰山景色的另一面，独有别样美 | 哔哩哔哩 · 老靳行色 | 160s | https://www.bilibili.com/video/BV12N4y1b7fT | 桃花源索道沿线景点 |
| 桃花源索道 | 2025.08.09泰山风景区桃花源索道下行 | 哔哩哔哩 · 春秋只轉載要事L | 718s | https://www.bilibili.com/video/BV1PWYrz9E74 | 桃花源索道下行；简介含长度/建成时间 |
| 桃花源索道 | 泰山桃花源索道全程11分钟 | 哔哩哔哩 · 奔跑的老吴 | 660s | https://www.bilibili.com/video/BV1pm4y1n7zb | 全程 11 分钟 |
| 桃花源索道 | 【泰山索道】桃花源索道下行方向前方展望POV | 哔哩哔哩 · 谭崇博 | 401s | https://www.bilibili.com/video/BV1ggjs6hECX | 下行前方展望 POV |
| 后石坞索道 | 泰山后石坞索道 | 哔哩哔哩 · 向山尔行 | 173s | https://www.bilibili.com/video/BV1wmJy6mEWL | 索道上可看大小天烛、大马头 |
| 后石坞索道 | 【4k 60fps】泰山后石坞索道风景 | 哔哩哔哩 · Toukakaka | 183s | https://www.bilibili.com/video/BV1aA411q7eN | 20 元索道；下行后要走 4km 山路 |
| 后石坞索道 | 泰山有一条票价是二十元的后石坞索道，通往元君庙，吊椅式车厢尽览泰山奥区风采！#泰山#泰山索道 | 哔哩哔哩 · 泰山妍子 | 18s | https://www.bilibili.com/video/BV1LWjEzqE6B | 短视频；吊椅式车厢 |
| 岱庙 | 爬泰山之前，我先来了岱庙。我是杨霞客，我到泰安了。 | 哔哩哔哩 · 杨霞客的慢旅行 | 322s | https://www.bilibili.com/video/BV12udSBREWC | 岱庙是泰山脚下第一站；古柏、祭祀 |
| 岱庙 | 泰安：雨夜泰山·阴雨岱庙（4K） | 哔哩哔哩 · 水行之 | 2026s | https://www.bilibili.com/video/BV1oF7ZzJEry | 夜爬后游岱庙；雨雾 |

> 说明：以上 “verified” 仅指 view API 可访问、元数据与主题相符；**没有逐条播放/逐帧确认画面**。若用于对外页面引用，请再做一次播放确认并遵守下方版权提醒。

### 3.2 candidate（仅搜索/栏目出现，未核实或为商业素材）

| 主题 | 标题 / 来源 | URL | 状态与备注 |
|---|---|---|---|
| 桃花峪 | 《【泰山之美】航拍泰山之桃花峪》01:37，视频：泰山景区客运有限公司（微信文章） | https://mp.weixin.qq.com/s?__biz=MzI5OTYwNjg3Nw==&idx=4&mid=2247559618&sn=ee3133459bc286c1e79c6701f09e9c28 | candidate：搜索摘要；链接含临时 token 可能过期；如可用请走景区授权 |
| 桃花峪 | 光厂 VJshi《泰山彩石溪》 | https://www.vjshi.com/watch/31463746.html | candidate：商业素材站（付费授权），未下载 |
| 东御道 | 光厂 VJshi《航拍泰山东御道公路》4K | https://www.vjshi.com/watch/38553294.html | candidate：商业素材站，未下载 |
| 东御道 | 光厂 VJshi《航拍泰山东御道景区未央湖》4K | https://www.vjshi.com/watch/39686178.html | candidate：商业素材站，未下载 |
| 东御道 | 抖音《在泰山东麓，藏着属于泰山的绿野仙踪…东御道登山路线！》 | https://www.douyin.com/shipin/7635127767486744614 | candidate：搜索摘要（2025-05-20） |
| 天烛峰/后石坞 | 光厂 VJshi《6月泰山天烛峰路线》 | https://www.vjshi.com/watch/37661739.html | candidate：商业素材站，未下载 |
| 天烛峰/后石坞 | 视觉中国 VCG《4K延时摄影山东泰安泰山天烛峰后石坞尧观顶云海》 | https://www.vcg.com/creative-video/20106893 | candidate：商业素材站，未下载 |
| 中天门索道 | B站 BV1eefVBCEPd《泰山中天门索道上行全程（中天门-南天门）2026年2月》（dengaiwen，7:52） | https://www.bilibili.com/video/BV1eefVBCEPd | candidate：仅搜索摘要，未做 view API 复核 |
| 中天门索道 | B站 BV1124y147gZ《泰山索道 中天门索道 6分钟100块钱》（我和我们的家乡，6:05） | https://www.bilibili.com/video/BV1124y147gZ | candidate：仅搜索摘要 |
| 中天门索道 | B站 BV1Yb7VzQEKB《【八分钟纯享版】100元泰山索道-南天门-中天门》（海蚌Hebe，7:52） | https://www.bilibili.com/video/BV1Yb7VzQEKB | candidate：仅搜索摘要 |
| 中天门索道 | 光厂 VJshi《泰山南天门索道十八盘4K》 | https://www.vjshi.com/watch/37738597.html | candidate：商业素材站 |
| 索道（媒体） | B站 中新视频《泰山上最硬的“索道”是他们的脊梁！》（0:20） | https://www.bilibili.com/video/BV19ckHzgEUu | candidate：官方媒体账号，内容为索道维护/挑山，不是乘坐攻略 |
| 后石坞索道 | 小红书《一条二十元索道带您探秘泰山后石坞》 | https://www.xiaohongshu.com/discovery/item/69c8a020000000001a02bad6 | candidate：搜索摘要明确提到“后石坞索道” |
| 岱庙 | 《天下泰安》系列映像：岱庙·宋天贶殿（泰安新闻网专题） | http://zhuanti.my0538.com/2021/1230/2313.shtml | candidate：搜索摘要（2021-12-30）；未验证是否含可播放视频 |

### 3.3 官方渠道（已核对栏目，未找到单点/单线的视频页）

- 泰山景区官网《泰山影像》栏目（https://tsgw.taian.gov.cn/col/col198496/index.html）列 6 条**泛主题**视频：`方寸之间`(2026-04-17)、`中华泰山 国泰民安（英文）`(2026-04-15)、`中华泰山 国泰民安`(2026-03-13)、`保护泰山遗产 传承中华文明`(2023-07-04)、`让文明之花在泰山绽放`(2021-05-20)、`走进泰山`(2021-05-06)。其中 `中华泰山 国泰民安`、`走进泰山`、`方寸之间` 三页此前抓取确认含 `<video src="/media/0/....mp4">`；均非 v2 线路专题。
- 新华社官方片（`xinhua-world-heritage`，231s）是现有视频里唯一权威机构成片；亦为总述，无新线路镜头。
- 在官网用 web_search 搜 `site:tsgw.taian.gov.cn` + 桃花峪/东御道/天烛峰/索道/岱庙/视频，未发现对应专题视频页（只有线路文字页、地质公园图文页、规划 PDF 等）。

### 3.4 本轮搜索词（可复现）

- `web_search`：`泰山 桃花峪 视频 航拍`、`泰山 东御道 视频`、`泰山 天烛峰 后石坞 视频`、`泰山 中天门索道 视频`、`泰山 桃花源索道 视频`、`泰山 后石坞索道 视频`、`泰山 岱庙 视频 介绍`；补充：`bilibili 泰山 东御道 视频`、`bilibili 泰山 天烛峰 视频`、`bilibili 泰山 岱庙 视频`、`泰山 中天门索道 乘坐 视频 体验`、`泰山 东御道 徒步 视频 2025`、`泰山 岱庙 讲解 视频`、`site:tsgw.taian.gov.cn … 视频` 系列。
- B 站搜索 API：`keyword` = 泰山 桃花峪 / 泰山 桃花源索道 / 泰山 后石坞索道 / 泰山 中天门索道 / 泰山 东御道 / 泰山 天烛峰 / 泰山 后石坞 / 泰山 岱庙（连续请求触发风控，只成功 3 次；缺的用 `web_search` 补）。
- B 站 `view` API 逐条核实的 BVID：见 §3.1（17 条）。

---

## 4. 版权与使用提醒（不要越线）

- 本轮**没有下载、转存或镜像**任何新视频、封面、字幕；§3 都是链接与元数据。
- B 站视频版权归 UP 主（部分为媒体账号）所有；简介多处写“未经作者授权，禁止转载”。只能作为**外链/研究参考**；上网站/再分发须逐条获得授权。
- 光厂 VJshi、视觉中国 VCG 是商业付费素材，**不可**当作免费素材使用；仅列为 candidate 供采购评估。
- 本轮静态帧来自 `research/video/reference-bv1vx1gycepf.mp4`，与既有 `docs/CREDITS.md` 的 B 站研究参考条款一致：仅研究/学习，不随应用发布。

## 5. 建议（给 v2 的下一步）

1. 若 v2 每个新线路只求 1 条“看得见”的视频外链：桃花峪 `BV1pV4y167SZ` → 东御道 `BV1McQuBNEXD` → 天烛峰/后石坞 `BV1cmuqzEEX8`（短）或 `BV13sNgzyE2K`（注意已警示未开放）→ 中天门索道 `BV1mv4y1L7ty` → 桃花源索道 `BV12N4y1b7fT` → 后石坞索道 `BV1wmJy6mEWL` → 岱庙 `BV12udSBREWC`。这些都是 B 站外链，**不要下载嵌入**。
2. `BV13sNgzyE2K` 的简介明确说该路线当时未开放；`routes-research.md` 亦记载天烛峰/后石坞长期不开放。若上页面，务必带“以景区最新公告为准”的提示。
3. 岱庙应有本地/授权影像：本轮已从参考视频抽出 198–202s 三帧；如需高清官方素材，建议向景区管委会申请。
4. 下一轮如要更细的镜头索引：可对 `t=142–148`（红门宫）、`t=192–210`（十八盘—岱顶）、`t=244–252`（唐摩崖）、`t=282–326`（天街/碧霞祠/玉皇顶）做 1s 级抽帧。

## 6. 本轮文件清单与 QA

- `research/v2/video-evidence.md`（本文件）
- `research/v2/video-frames/contact-sheet-01.jpg`（1920×1476，0–174s），`contact-sheet-02.jpg`（1920×1476，180–354s）
- `research/v2/video-frames/` 21 张代表帧（`t*.jpg`，1280×720）+ `frames-index.json`
- 临时脚本与 `_cand/` 候选帧已删除（不在交付中）

QA：
- 视频用 OpenCV 打开成功：8961 帧 / 25 fps / 1280×720；`research/video/reference-bv1vx1gycepf.mp4` 85,125,637 B，sha256 `9a4d62f4…d1d68406`。
- 两个 contact sheet 共 60 格；21 张代表帧已逐张 `read_image` 查看（识别表见 §2.2），并计算 sha256 记入 `frames-index.json`。
- 识别诚实性：`t158s` 标 candidate/low；`t144s`/`t204s`/`t216s`/`t288s`/`t306s`/`t324s` 为 medium（依据相邻镜头、字幕与形制）；其余 high（匾额/碑刻直接可读）。
