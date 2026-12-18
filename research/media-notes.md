# 泰山媒体采集笔记（task-2）

> 采集日期：2026-12-18（Asia/Shanghai） · 负责人：media-collector
> 产物清单与逐项版权：`data/media.json`、`docs/CREDITS.md`

## 0. 产出概览

| 产物 | 数量 | 大小 | 说明 |
|---|---|---|---|
| `media/images/*.jpg` | 39 | 8,318,578 B（7.93 MB） | 长边 1200 px，JPEG q88，全部 RGB |
| `media/thumbs/*.jpg` | 39 | 1,688,921 B（1.61 MB） | 长边 480 px，JPEG q80 |
| `media/official/taishan-guide-map.jpg` | 1 | 2,187,574 B（2.09 MB） | 4559×3366 RGB，官方导览图 |
| `media/video/tsgw-xinhua-world-heritage.mp4` | 1 | 29,403,541 B（28.04 MB） | 新华社官方视频，231.28 s |
| `media/posters/*.jpg` | 7 | 2,389,194 B（2.28 MB） | 6 张 B 站封面 + 1 张新华社官方海报 |
| `research/video/reference-bv1vx1gycepf.mp4` | 1 | 85,125,637 B（81.18 MB） | B 站参考视频 qn=64（研究用，不随应用分发） |

关键文件 SHA-256（2026-12-18 校验值）：

- `media/official/taishan-guide-map.jpg`: `b94d626a19cc9fcee6dba8d21fe6574fb7f66473c78c70f3cce726c131c8c77e`
- `media/video/tsgw-xinhua-world-heritage.mp4`: `0ac5a7fefe56e4576b6c89319aba52729e05342111438e64a691761b16846da5`
- `research/video/reference-bv1vx1gycepf.mp4`: `9a4d62f488d3c8f986a30f77c1bbb2e2787e56ecfc39477fd5f22fc5d1d68406`

（`media/terrain/**` 归 terrain-geo / task-3 所有，本笔记未计入。）

## 1. 图片：来源、判定与覆盖

### 1.1 官方来源页（全部为 tsgw.taian.gov.cn 文章页）

| 页面 | URL | 采图数 |
|---|---|---|
| 岱庙（景点介绍）2021-06-13 | https://tsgw.taian.gov.cn/art/2021/6/13/art_198322_10286362.html | 8（daimiao-1..8） |
| 红门游览线（景点介绍）2021-05-26 | https://tsgw.taian.gov.cn/art/2021/5/26/art_198322_10286095.html | 9（guandimiao-1, hongmengong-1, jingshiyu-1, zhongtianmen-1, wudafusong-1, wangrensong-1, shibapan-1, shengxianfang-1, nantianmen-1） |
| 石阙、碑碣、摩崖碑 2021-06-16 | https://tsgw.taian.gov.cn/art/2021/6/16/art_162237_10286435.html | 1（tangmoya-1） |
| 泰山奇观 2022-04-02 | https://tsgw.taian.gov.cn/art/2022/4/2/art_162237_10294914.html | 1（riguanfeng-2） |
| 世界地质公园·古建筑：红门宫 | https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320987.html | 1（hongmengong-2） |
| 世界地质公园·古建筑：关帝庙 | https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320986.html | 1（guandimiao-2） |
| 世界地质公园·古建筑：斗母宫 | https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320985.html | 2（doumugong-1,2） |
| 世界地质公园·古建筑：五松亭 | https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320984.html | 1（wudafusong-2） |
| 世界地质公园·古建筑：南天门 | https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320983.html | 2（nantianmen-2,3） |
| 世界地质公园·古建筑：碧霞祠 | https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320982.html | 2（bixiaci-1,2） |
| 世界地质公园·地质遗产：玉皇顶岩体 | https://tsgw.taian.gov.cn/art/2026/1/21/art_363473_10320291.html | 1（yuhuangding-1） |
| 世界地质公园·地质遗产：拱北石 | https://tsgw.taian.gov.cn/art/2026/1/21/art_363473_10320288.html | 1（riguanfeng-1） |
| 云步桥和仙人桥 2018-05-16（增补） | https://tsgw.taian.gov.cn/art/2018/5/16/art_363469_10321322.html | 3（yunbuqiao-1..3） |
| 醉心石和壶天阁的双层谷 2018-05-05（增补） | https://tsgw.taian.gov.cn/art/2018/5/5/art_363469_10321318.html | 2（hutian-1,2） |
| 题诗、题联石刻 2021-06-16（增补） | https://tsgw.taian.gov.cn/art/2021/6/16/art_162237_10286433.html | 4（hutian-3, yitianmen-1, chaoyangdong-1, nantianmen-4） |

图片归属哪个景点，依据文章正文的 `<strong>` 标题段 + 图片顺序判定；`read_image` 逐张抽查确认画面内容与名称一致。**岱庙页的 9 张图顺序为：全景→遥参坊→岱庙坊→正阳门→汉柏→铜亭→秦泰山刻石→天贶殿→《泰山神启跸回銮图》壁画**（初看文件名容易按「下一节」错配，已按图面复核并只保留前 8 张，未用壁画）。

### 1.2 覆盖情况（按 stops-researcher 提供的 26 个 stopId）

覆盖 19/26 个 stop（39 张图，含 2026-12-18 增补 9 张）：

| stopId | 图片数 |
|---|---|
| `daimiao` | 8 |
| `guandimiao` | 2 |
| `hongmengong` | 2 |
| `jingshiyu` | 1 |
| `zhongtianmen` | 1 |
| `wudafusong` | 2 |
| `wangrensong` | 1 |
| `shibapan` | 1 |
| `shengxianfang` | 1 |
| `nantianmen` | 4 |
| `doumugong` | 2 |
| `bixiaci` | 2 |
| `yuhuangding` | 1 |
| `riguanfeng` | 2 |
| `tangmoya` | 1 |
| `yunbuqiao` | 3 |
| `hutian` | 3 |
| `yitianmen` | 1 |
| `chaoyangdong` | 1 |

**未覆盖 7 个（无官方实景图）**：`daizongfang`, `wanxianlou`, `huimaling`, `kuaihuosanli`, `duisongshan`, `tianjie`, `wuyueduzun`。

### 1.3 处理参数与分辨率说明（重要）

- 原图尺寸：303–841 px（多数 460–840 px 宽）；官网 `picture/0/` 原图本身就是网页尺寸，没有更大的公开版本。
- 按要求统一：**长边等比放大到 1200 px（Lanczos）、JPEG quality=88、optimize**；缩略图长边 480 px、quality=80。
- 原图宽高单独记在 `data/media.json` 的 `sourceWidth/sourceHeight`；最终尺寸在 `width/height`。放大不会增加真实细节，正式上线建议向泰山景区申请高清原图替换。
- 原图均保留于 `.tmp/media-work/candidates/`（临时目录，可删）；原图的 SHA 可复算。

## 2. 官方导览图

- 页面：官网《旅游指南 · 泰山导览图》https://tsgw.taian.gov.cn/art/2026/2/9/art_77180_10286714.html
- 原图：https://tsgw.taian.gov.cn/picture/0/92634d383ad0477bbb2cf0a7ead9fd07.jpg （4,317,074 B，与 `.tmp/taishan-guide-map.jpg` 字节数一致，已确认是同一张）
- 处理：Pillow 打开为 4559×3366，CMYK → RGB，JPEG q90 → `media/official/taishan-guide-map.jpg`（2,187,574 B）。`officialMap.originalFormat` 记录了 CMYK 原格式。
- `data/media.json` 的 `officialMap`：file/sourcePage/sourceUrl/credit/licenseNote/width/height/note。

## 3. 视频

### 3.1 新华社官方视频

- 页面：https://tsgw.taian.gov.cn/art/2022/7/21/art_198376_10297721.html 《新华社：世界遗产在中国｜一览众山小：泰山》
- 相对 URL `/media/0/717c3376f07f44ef9c986297c056bb67.mp4` → 完整 URL `https://tsgw.taian.gov.cn/media/0/717c3376f07f44ef9c986297c056bb67.mp4`
- 下载：29,403,541 B → `media/video/tsgw-xinhua-world-heritage.mp4`；解析 MP4 `mvhd`：timescale=1000, duration=231280 → **231.28 s**（`durationSec: 231`）。
- 海报：`media/posters/xinhua-world-heritage.jpg` 使用同一官网文章内嵌的新华社《世界遗产在中国》官方海报（1000×1499，来自 `img-xhpfm.xinhuaxmt.com`），**非视频抽帧**（本机无 ffmpeg/cv2 可用；`posterSourceUrl`/`posterNote` 已记录）。

### 3.2 B 站参考视频（研究用）

- BV：`BV1Vx1GYCEpF` 《走进大美泰山》，UP：LZM李泽民，aid=113382355113387，cid=26496729640，duration=359 s。
- info API：`https://api.bilibili.com/x/web-interface/view?bvid=BV1Vx1GYCEpF`
- playurl API：`https://api.bilibili.com/x/player/playurl?bvid=BV1Vx1GYCEpF&cid=26496729640&qn=64&fnval=0&fourk=1&platform=html5&high_quality=1` → `data.quality=64`（720P mp4 720），`durl[0].size=85,125,637`。
- 下载（带 Referer/UA）→ `research/video/reference-bv1vx1gycepf.mp4`，85,125,637 B，1920×1080，**只放 research/，不纳入应用主推，不再分发**。
- 元数据 `localFile` 相对路径、`role: research-reference`、`licenseNote` 已注明。

### 3.3 `data/media.json` 的 7 条视频条目

| id | bvid | 标题 | UP/机构 | 时长(s) | cid |
|---|---|---|---|---|---|
| `xinhua-world-heritage` | — | 新华社：世界遗产在中国｜一览众山小：泰山 | 新华社 / 中国新华新闻电视网（CNC） | 231 | — |
| `bili-bv1vx1gycepf` | BV1Vx1GYCEpF | 走进大美泰山 | LZM李泽民 | 359 | 26496729640 |
| `bili-bv1uxks6kekp` | BV1uXKS6kEKP | 登泰山而小天下｜1545m的独尊之行，主包带你云吸氧 | 弈恒决东 | 279 | 39498484388 |
| `bili-bv1toyrzwefu` | BV1ToYrzwEfU | 2025.08.09东岳泰山玉皇顶登顶记录 | 春秋只轉載要事L | 14032 | 31751015696 |
| `bili-bv1dh28ypett` | BV1dH28YPEtt | [4K航拍]泰山之巅｜五岳独尊｜王者荣耀原声 | 信标工坊 | 72 | 26260538387 |
| `bili-bv1opckzze5z` | BV1opCkzzE5Z | 泰山之巅下雪了❄️瑞雪兆丰年，转发这份美好！ | 人民网 | 17 | 44414011284 |
| `bili-bv1crwwe6emr` | BV1Crwwe6EMr | 泰山，天下第一名山！ | 自然哥_ | 305 | 27932688507 |

6 张 B 站 poster 由 `view.pic` 下载后存 `media/posters/bili-<bvid小写>.jpg`（1920×1080 等原尺寸，JPEG q86）；新华社海报见 3.1。

补充：B 站搜索 API（`/x/web-interface/search/type`）在两次查询后返回 HTML 风控页（`code` 解析失败），因此只拿到有限的候选；最终选入 3 条「其它相关」：4K 航拍（信标工坊）、人民网雪景（人民网）、泰山天下第一名山（自然哥_）。另有候选 `BV1SF5K6qE3r`（泰山宣传片剪辑，a嘎巴达，183s）未入表。未下载其它 B 站视频本体。

## 4. 版权/许可记录

- 官网媒体（图片、导览图、新华社视频、新华社海报）版权归 **泰山风景名胜区管理委员会 / 新华社·中国新华新闻电视网（CNC）** 等原权利人；官网未声明开放许可，按「保留所有权利」处理。
- B 站视频与封面版权归各自 UP 主/平台；`bili-bv1dh28ypett` 标题标注「王者荣耀原声」，配乐版权另属原权利人。
- `docs/CREDITS.md` 明确分成「本项目原创 / MIT 代码」与「第三方媒体，版权归原权利人，仅用于非商业演示与学习，不作再许可」，并逐项列出来源页与原图 URL；`data/media.json` 每条带 `credit`/`licenseNote`。
- 未使用版权不明的百度百科/携程/马蜂窝等聚合站图片；未使用 Wikimedia/Unsplash（直连不可达）。

## 5. 无法获取项与建议

未覆盖 stop：`daizongfang`, `wanxianlou`, `huimaling`, `kuaihuosanli`, `duisongshan`, `tianjie`, `wuyueduzun`（7 个）。原 `yitianmen`、`hutian`、`yunbuqiao`、`chaoyangdong` 已由 §9 增补覆盖。

已尝试的路径：
- 景区官网栏目：旅游线路（col198322）、印象泰山（col162237）、泰山影像（col198496）、旅游指南（col77180）、泰山世界地质公园 古建筑（col363608）/ 地质遗产（col363473）/ 英文古建筑（col366081）。
- 「泰山石刻」专栏（col322517）这些点位只有碑刻文字条目，无可下载实景图；`五岳独尊` 刻石条目无图。
- 360 搜索 `site:tsgw.taian.gov.cn <关键词>`、Bing site 查询：对这些点位基本无结果或仅有无关新闻；官网搜索 `/module/search/index.jsp` 需要栏目级 `i_columnid/strSelectID/field` 参数，未继续逆向。
- 未把官网导览图裁剪、其它景点图、新闻无关图硬凑为缺失点位，避免错配。

建议：
1. 向泰山景区管委会 / 泰安文旅申请官方高清图库或新闻宣传素材授权（首选，可同时解决分辨率与覆盖）；
2. 关注官网「景区动态」「泰山影像」随新闻发布的图片，按正文标注逐张确认机位后再补；
3. 待网络允许时用 Wikimedia Commons（CC BY-SA 需署名）补 `天街`、`五岳独尊`、`岱宗坊`、`云步桥` 等；
4. 如时间不够，可用官方导览图局部 + 相邻已授权图做占位，并在 UI 明确「暂无实景图」；
5. 分辨率：当前 39 张是网页尺寸放大（源 303–841 px），若可拿到高清原图，替换后重跑同一处理脚本参数（长边 1200/q88，thumb 480）。

## 6. QA 记录（read_image 抽查 + 自动校验）

- 用 38 张候选做成带标签的 contact sheet 总览（`.tmp/media-work/candidates-sheet.jpg`），逐张放大 `read_image` 复核了易混的岱庙系列：`dm_2`=遥参坊、`yaocanting.jpg`=岱庙坊、`daimiaofang.jpg`=正阳门、`zhengyangmen.jpg`=汉柏、`hanbai.jpg`=铜亭、`tongting.jpg`=秦泰山刻石、`qinkeshi.jpg`=天贶殿、`tiankuangdian.jpg`=壁画。
- 对最终文件抽样 `read_image`：`daimiao-1`（岱庙全景）、`bixiaci-2`（碧霞祠全景）、`tangmoya-1`（唐摩崖，可见「纪泰山铭」）、`riguanfeng-2`（拱北石+云海日出，左下「拱北石」刻石可读）、`shibapan-1`（十八盘）、`hongmengong-2`（红门宫）均与标题相符、无损坏。
- 自动校验（Pillow `verify()` + `load()`）：39 张 images 全为 RGB，最长边全为 1200；39 张 thumbs 全为 RGB，最长边全为 480；0 张坏图。posters 7 张正常。
- `read_image` 的观察促成一处修正：`riguanfeng-2` 原题「泰山日出（岱顶）」，放大后可见画面是拱北石（刻石可读），已改为「拱北石日出云海」并更新 `note`/CREDITS。

## 7. 复现命令（摘要）

```powershell
# 官网原图（example）
curl.exe -L -o media/images/daimiao-1.jpg https://tsgw.taian.gov.cn/picture/0/ff3c63b384834f45a0b253c609500a71.jpg
# 新华社视频
curl.exe -L -o media/video/tsgw-xinhua-world-heritage.mp4 https://tsgw.taian.gov.cn/media/0/717c3376f07f44ef9c986297c056bb67.mp4
# B站参考视频 playurl 见 3.2，下载需带 Referer: https://www.bilibili.com/ 与浏览器 UA
# 图片处理：Pillow 长边 1200 Lanczos q88；thumbs 480 q80；导览图 CMYK->RGB q90
```

## 8. 待办/留给后续

- 7 个缺失 stop 的官方实景图（见 §5）；
- 若应用需要，可把 `media/terrain/**` 的地形图与这张官方导览图叠加做图例，注意两者各自版权；
- `data/stops.json` 落盘后可跑一次脚本校验 `media.json.images[].stopId` 全部能在 stops 里找到（当前按 stops-researcher 消息中的 26 个 id 写入）。


## 9. 增补（lead 反馈后，2026-12-18）

lead 在 `.tmp/cand/` 下载了官网新找到的候选（contact sheet `.tmp/cand-contact.jpg`）。已将其中 9 张按统一规格（长边 1200 Lanczos、JPEG q88；thumb 480 q80）加入 `media/images/`、`media/thumbs/`、`data/media.json`、`docs/CREDITS.md`。候选与官网源图逐一做 SHA-256 比对一致后才收录。

| 新增 id | 标题 | 来源页 | 原图 URL |
|---|---|---|---|
| `yunbuqiao-1` | 云步桥·云桥飞瀑 | https://tsgw.taian.gov.cn/art/2018/5/16/art_363469_10321322.html | https://tsgw.taian.gov.cn/picture/0/a45c170ab384485ea6daa38bb2027206.png |
| `yunbuqiao-2` | 云步桥（石桥与盘道） | https://tsgw.taian.gov.cn/art/2018/5/16/art_363469_10321322.html | https://tsgw.taian.gov.cn/picture/0/c8e15f2c4a8a4dd39279b178d851aa12.png |
| `yunbuqiao-3` | 云桥飞瀑（近景） | https://tsgw.taian.gov.cn/art/2018/5/16/art_363469_10321322.html | https://tsgw.taian.gov.cn/picture/0/5b4479365419434ca6b989d6dcbacd20.png |
| `hutian-1` | 壶天阁（山门） | https://tsgw.taian.gov.cn/art/2018/5/5/art_363469_10321318.html | https://tsgw.taian.gov.cn/picture/0/5a8441d022e84cf5b4a879e6c4df1067.png |
| `hutian-2` | 壶天阁（盘路石阶） | https://tsgw.taian.gov.cn/art/2018/5/5/art_363469_10321318.html | https://tsgw.taian.gov.cn/picture/0/7b58716356c24e54904c08aebf30d4a1.png |
| `hutian-3` | 壶天阁（门洞） | https://tsgw.taian.gov.cn/art/2021/6/16/art_162237_10286433.html | https://tsgw.taian.gov.cn/picture/0/1abff2517771414598da5b48d770756b.jpg |
| `yitianmen-1` | 一天门·孔子登临处坊 | https://tsgw.taian.gov.cn/art/2021/6/16/art_162237_10286433.html | https://tsgw.taian.gov.cn/picture/0/5285665edd214d4f902516bb235be0bd.jpg |
| `chaoyangdong-1` | 朝阳洞御风崖“万丈碑” | https://tsgw.taian.gov.cn/art/2021/6/16/art_162237_10286433.html | https://tsgw.taian.gov.cn/picture/0/e1f68ced35f444a79bbeea1db868ae57.jpg |
| `nantianmen-4` | 南天门（全景） | https://tsgw.taian.gov.cn/art/2021/6/16/art_162237_10286433.html | https://tsgw.taian.gov.cn/picture/0/ae6e120e5aec477794b261e4fd51734c.jpg |

判定与取舍：

- 《云步桥和仙人桥》6 图：前 3 张（p1-1..3）为云步桥/云桥飞瀑 → `yunbuqiao-1..3`；后 3 张（p1-4..6）为仙人桥（非朝阳洞；仙人桥不在 26 stop 名单中），未收录。
- 《醉心石和壶天阁的双层谷》6 图：前 4 张（p2-1..4）为醉心石/桶状构造；后 2 张（p2-5、p2-6）为壶天阁 → `hutian-1,2`。
- 《题诗、题联石刻》5 图：p3-1=岱庙坊（已有 `daimiao-3`，不重复收录）；p3-2=孔子登临处坊（两侧「第一山」「登高必自」碑）→ `yitianmen-1`（stop 为一天门，图为其北侧孔子登临处，已注 note）；p3-3=壶天阁 → `hutian-3`；p3-4=朝阳洞东御风崖乾隆《朝阳洞》诗刻（俗称「万丈碑」）→ `chaoyangdong-1`（**是诗刻摩崖，不是洞窟本身**，已在 note 说明）；p3-5=南天门 → `nantianmen-4`。
- p3-2..p3-5 候选来自网页的 `s_` 小图；已改用同页官网非 `s_` 原图（同尺寸、部分字节更大），`sourceUrl` 记原图 URL。`p4-1.jpeg` 是《朝阳洞》诗刻近景，但 lead 未给出处、无法追溯来源页，**未收录**。
- 新增覆盖 4 个 stop：`yunbuqiao`、`hutian`、`yitianmen`、`chaoyangdong` → 覆盖 19/26，缺口降至 7 个。
- QA：新增 9 张经 Pillow 校验为 RGB、最长边 1200；thumb 480；`read_image` 复核 p3-2（孔子登临处）、p3-4（万丈碑）、p1-1（云步桥）、p2-5（壶天阁）等画面相符。
