# PANORAMA W14 — 体验文案 / 版式全面梳理（task-123）

> 用户反馈（截图）：页面里出现「P1 运行时」「岱庙正阳门外 48 m 入场」「全景建立镜头」「岱庙 LOD0/LOD1」「岱庙 · 全景 P1」「场景已就绪 1257 ms · 0 三角面 · 0 碰撞体」「WebGPU 高画质」等设计 / 开发词；听山解说字幕不是单行、压住左下地名与右下仪表；整体文字、按钮、介绍摆放需要重新设计。
>
> 本任务：审计全部用户可见字符串，以「数游泰山」与宏伟泰山故事为出发点重写；建立统一设计系统（字体 / 字号 / 色 / 间距 / 语气）；重排 title page、HUD、地图、设置、暂停、听山解说字幕、导览、图鉴、留影等；保留全部功能与 e2e id；更新受影响 e2e 文案断言；截图 before/after。

## 0. 范围与协作

- 主改：`src/main.ts`、`src/styles.css`、`index.html`、`src/ui/*`（entryVistaOverlay 之外）、`src/game/app.ts` 的 UI 字符串（`cc959975…` 及之后仅字符串）、`tests/*-e2e.mjs` 文案断言、`tests/pano-w14-ui-capture.mjs`、`evidence/pano-w14/`。
- **W15（task-124，pano-entry-vista）** 接手 `src/ui/entryVistaOverlay.ts` / `taishanPrologue.ts` / `entryVista*` 与 `app.ts` 的 landmark loading gate：开场等岱庙 LOD 加载完再播 establishing、loading「泰山序章」大画面、右上线路面板重设计。W14 在交棒前已给出新版文案与 CSS（望岳之门 / 启程 · 走进正阳门 / 御道鸟瞰 / 泰山御道 · 全线一览），W15 以之为底继续。`tests/entry-vista-e2e.mjs` 由 W15 更新。
- 未改：`src/core/settings.ts`（预设 hint 原含 LOD/GPU 字样；W14 在 `settingsPanel` 显示层用 `PRESET_UI_HINTS` 覆盖为叙事文案，不动数据契约）、`world*` 数据、游戏内容数据（章节 / 任务 / 对话内容保留）。
- 未 git、未 gate。

## 1. 文案审计：旧 → 新

### 1.1 标题屏（title）
| 旧（截图反馈） | 新 |
|---|---|
| SHUYOU TAISHAN · 泰山御道 · 一日登顶（全大写英文眉题） | 品牌印「数游」+ 数游泰山 ／ 泰山御道 · 一日登顶；眉题「五岳独尊 · 岱宗」 |
| 泰山，走进去。 | **岱宗夫如何？／齐鲁青未了。**（杜甫《望岳》）；右侧「山行四章」书签 + 「会当凌绝顶，一览众山小」 |
| 一日登顶 · 四章主线 · 26 站停点与印章（设计级）／从岱庙正阳门外 48 m（岱庙坊前 · 朝北）出发… 全路线 arc s 0 → 9887.0 m · G 驻足… | 「自岱庙坊前启程，向北 48 m，便是正阳门。过岱庙，经红门、中天门、十八盘、南天门，直抵玉皇顶与日观峰。26 站，一程山水，一程故事。」 |
| 一日登顶 · 岱庙 → 日观峰 · 26 站（设计级）· 岱庙正阳门外入场 · 全御道 0 → 9887.0 m | 岱庙正阳门外 · 一日登顶 · 26 站；chips: 岱庙 → 日观峰 ／ 26 站 ／ 全程 9.9 km ／ 海拔 154 → 1534 m |
| ▶ 开始行走 | **启程 · 走进正阳门** |
| WebGL2 标准画质 · DPR 1.00 ／ 质量由真实适配器检测决定 ／ GPU：intel… ／ 场景已就绪：1257 ms · 0 三角面 · 0 碰撞体 | 「标准画境」（画境随此机性能自动调配）；就绪短句「山门已启 · 静候君来」 |
| 路线图 · 26 站 | 御道全图 |
| 设置 · 全景体验 / 画质 / 镜头 / 音量 / 辅助 | 山行设置 · 画境 / 观景 / 声音 / 按键 |
| 切到 WebGL2 标准档（兼容性测试）／尝试 WebGPU 高画质档 | 改用标准画境（更省资源）／启用极致画境 |
| Esc 打开暂停菜单 · P 进入拍照模式 · 设置可在标题或暂停中打开 | 途中按 Esc 可暂歇 · 按 P 留影 · 按 U 听山 · 设置可于标题或暂歇时打开 |
| 键位行（WASD 走 · Shift 跑 · Space 跳 …） | 行走 / 疾行 / 跃起 / 环顾 / 视角 / 听山 / 地图 / 留影 / 暂歇 |
| 全景 P1 运行时 … 岱庙 LOD0/LOD1 … 全景建立镜头 …（?panorama 深链） | 岱庙正阳门外，望岳而入。红墙黄瓦，千年香火；沿御道一路向上，直抵日观峰。 |

### 1.2 HUD
| 旧 | 新 |
|---|---|
| TAISHAN YUDAO · D MAINLINE · 一日登顶 / FULL ROUTE / SHIBAPAN · 8252 → 8890 / RED GATE STREET · 1654 → 1896 | 数游泰山 · 泰山御道 · 一日登顶 / 数游泰山 · 泰山御道 / 数游泰山 · 十八盘 / 数游泰山 · 红门街 |
| 泰山御道 · 全路线 QA 探针（zone.title 透传，出现在暂停/地图） | zoneDisplayTitle(): 岱庙 · 一日登顶 / 岱庙 · 全景 / 泰山御道 · 全线 |
| 任务 · 设计级演示 | 山行手记 · 红门（主线：一日登顶 · 山行手记） |
| 通关文牒 · 印章 + 26 个印章块全部摊开（占满左栏） | 「通关文牒 · 印章 0 / 26 印」折叠摘要（`<details>`，点开见印章；e2e 仍可查 .gp-stamp / #gp-stamp-count） |
| 里程 s ／ 速度 ／ 横向偏移 ／ 着地 / 重生 | **御道里程 ／ 步速 ／ 距中轴 ／ 步履 · 扶起**（右下「山行仪表」：深墨玻璃 + 金色下边） |
| 行程 · 性能 ／ 坐标 x,y,z ／ 帧率 ／ 渲染档 ／ 流式 cell ／ 固定 tick ／ B5 速度档 ／ B5 相机（默认常驻右上） | **默认收起**（不打扰游山）；`F3` 开合「山行数据」：足下坐标 / 帧率 / 画境 / 山景段 / 时序 / 速度档 / 观景 |
| WEBGL2 / WEBGPU 徽章 | 移除（画境名在标题与设置里） |
| 全屏 F ／ 回起点 R ／ 拍照 P ／ 地图 M ／ 景点总览 ／ 全景路线 | 全屏 ／ 回起点 ／ 留影 P ／ 地图 M ／ 岱宗胜景 ／ 御道鸟瞰 ／ 设置（次级按钮降为幽灵样式，主次分组） |
| 点击画面继续行走 / 鼠标环视需要 Pointer Lock | 轻点画面，继续前行 / 鼠标带你环顾山色 |
| 点击「开始行走」进入 / WASD 走 · Shift 跑 · C 走 · 1-5 选档 … | 点击「启程」入山 / WASD 行走 · Shift 疾行 · Space 跃起 · V 视角 · U 听山 · M 地图 · Esc 暂歇（+O 岱宗胜景 · L 御道鸟瞰） |
| ♪ 听山 · 解说（与 perf-panel 重叠） | ♪ 听山（固定右上角，top-actions 让位 84px） |

### 1.3 地图 / 设置 / 暂停
| 旧 | 新 |
|---|---|
| ROUTE MAP · 御道全图 · 26 站 ／ 当前路段 s 进度 ／ 26 站 · 按里程 s（全路线弧长，m） | 数游泰山 · 御道全图 ／ **御道进度** ／ 26 站 · 依里程先后 |
| 当前路段：… · s 0.0 – 33.7 m（全路线 …） | 此刻所在：… · 里程 0.0 – 33.7 m（全路线 泰山御道 26 站） |
| 全线 s 0.0 / 9887.0 m · 0.0% | 全线已行 0.0 / 9887.0 m · 0.0% |
| 玩家 x 12.3 · y 154.1 · z 45.6 · 横向 +0.10 m · 朝向 北 352° | 你在这里 · 面向 北 352° · 距中轴 +0.10 m · 坐标 12.3, 154.1, 45.6 |
| 最近站：…（尚差 … m）· 下一站：…（s … m） | 最近：…（尚差 … m）· 下一站：…（里数 … m） |
| 点击 26 站任一名单或地图节点 → 直达该站… | 点击 26 站任一名字或图上节点，即可直达该站 —— 入景细看，或继续前行。 |
| SETTINGS · 设置 ／ 全景体验 ／ 画质 ／ 镜头 ／ 音量 ／ 辅助 ／ 存档 ／ 键位 | 数游泰山 · 山行设置 ／ **山行画境 ／ 画境档位 ／ 观景 ／ 声音 ／ 体贴 ／ 行记 ／ 按键** |
| 渲染缩放 ／ 可见距离 ／ 地标 LOD0 距离 ／ NPC 可见距离 | 画面精细度 ／ 远山视距 ／ 近景细刻距离 ／ 山客可见距离 |
| 高画质（WebGPU 优先）／标准（WebGL2）／自动（按设备探测） | 极致画境 ／ 标准画境 ／ 自动 · 量力而行 |
| 预设 hint：… 高画质后端 · 100% 渲染 · 地标 LOD0 … | 默认均衡 · 自动画境 · 100% 精细 · 视距 1400 m · 近景 60 m · 山客 120 m |
| 当前运行：WEBGL2 · standard · 视角 first · FOV 68° · 输入基准 1.00× · 预设 … · 渲染 1.00 DPR | 此刻山行：标准画境 · 观景 第一人称 · 身临其境 · 视野 68° · 灵敏度 1.00× · 画境预设 默认均衡 |
| 当前生效 · 渲染 1280×800 · DPR 1.00 · 视距 1400 m · 地标 LOD0 60 m · NPC 视距 120 m · 时间天气 HUD 开 | 此刻生效 · 画面 1280×800 · 精细 1.00× · 远山 1400 m · 近景 60 m · 山客 120 m · 节气天气 开 |
| 视场 FOV ／ HUD 显示时间 · 天气条 ／ 地标 LOD0 距离 | 视野宽窄 ／ 界面显示节气 · 天气 ／ 近景细刻距离 |
| PAUSED · 世界已暂停 ／ 暂停 ／ 「世界时钟与玩法计时冻结，输入上下文切换为 pause；回到游戏后继续。」 ／ 里程 s … | **数游泰山 · 山行暂歇 ／ 暂歇 ／ 「云停风驻，山就在那里。歇一歇，再向前。」／ 山行至此 0.0 m / 9887.0 m** |
| 继续行走 ／ 设置 ／ 保存进度 ／ 存档管理 ／ 进入暂停时会自动保存一次进度 … | 继续行走 ／ 山行设置 ／ 记下此程 ／ 行记 · 存档 ／ 暂歇时，已为你记下山行进度。 |
| 存档管理 ／ SAVE ARCHIVE · 存档 | 行记 · 存档 ／ 数游泰山 · 行记存档（功能内文、e2e 文案保持） |

### 1.4 听山 / 导览 / 图鉴 / 留影 / 其它
| 旧 | 新 |
|---|---|
| TAISHAN AUDIO GUIDE · 听山 ／ AI 导游 · 问山 ／ 附近石刻 · 建筑（走近自动播） ／ 完整解说词 ／ 问导游 ／ 设计级改写（待文化顾问复核）… | 数游泰山 · 听山 ／ 问山 · 导游与山志 ／ 沿途石刻与古建 · 走近即闻 ／ 解说全文 ／ 问山 ／ 解说词据公开史料改写，配音为合成；配乐与声景为本项目原创。 |
| PANORAMA P1 · HOTSPOT OVERVIEW ／ 全景总览 · 26 站 ／ 金色高亮 = 已备模型与机位…契约占位…P1+ … ／ GUIDED · 导览 ／ 机位 · arrival | 数游泰山 · 岱宗胜景 ／ 岱宗胜景 · 26 站 ／ 「金框所标，皆为可入之境；点选即至，入内以相机为引，移步由心。退出导览，仍归你原本驻足之处。」 ／ 引路 · 移步换景 / 环视 · 四顾山色 ／ 观景 · 山门初望 / 全景远眺 · 到达机位 / 全景机位 |
| 全景总览 summary「…可进入 26（partial … / ready …）· 契约占位 0…」 | 「26 站皆可入内 · 可进入 26 · 待续 0 · 点选金色胜景，入内细看」 |
| 设计级对话 ／ 设计级商店 · 测试内容 ／ 设计级测试内容（task-65）… ／ 设计级测试内容（task-62）… | 山中问答 ／ 山间小铺 · 红门 ／ 山间小铺，铜钱与香火券皆可用于此程。／ 山行所记，皆是脚下所见。 |
| PHOTO MODE · 拍照模式 ／ 拍照 ／ 保存 PNG ／ 重置视角 ／ 视角 … 视场 … 变焦 … 机位 … | 数游泰山 · 留影 ／ 留影 ／ 保存照片 ／ 复位取景 ／ 方向 … 视野 … 远近 … 足下 … |
| 任务手记 ／ 五档速度 / 旧两档（2.3 · 5.0） ／ 传送回当前路线起点 ／ 隐藏 HUD | 山行手记 ／ 五档步速 / 旧两档（慢走 · 快走） ／ 回到山门起点 ／ 隐去界面 |
| toast：B5 速度档：开（1-5 选档 · Shift 跑 · C 走 · Shift+C 冲刺）／legacy 2.3 / 5.0 ／ 第三人称 · 弹簧臂 | 速度档已开 · 1-5 选档，Shift 疾行，C 缓步 ／ 速度档已关 · 回到慢走 / 快走两档 ／ 第三人称 · 回望身影 |
| 载入阶段：初始化渲染器… / 初始化 Havok 物理… / 载入场景数据… / 读取标准化路线与 cell… / 加载当前街段视觉… / 装配角色与镜头… / 就绪 | 开卷 · 铺陈山色… / 立石 · 安放山基… / 展卷 · 铺开御道… / 铺展御道 · 一程一景… / 点染山色 · 风物入画… / 整装 · 拾级待发… / 山门已启（W15 的「泰山序章」在其上接管） |

> 注：游戏内容（章节名、任务标题 / 目标、对话正文、印章名、商品牌名）为数据驱动内容，保留原样（其中「第一章 · 山麓晨钟」等被 title 的「山行四章」复用）。

## 2. 设计系统（tokens / 字体 / 间距 / 语气）

集中在 `src/styles.css` 的 `:root`，各 UI 模块（自带 style 标签）直接用 var() 继承：

- 色彩：`--night #081116`、`--ink #f6eedc`、`--muted 64%`、`--faint 42%`、`--gold #e8c078`、`--gold-pale #f8e3ad`、`--gold-deep #c99a4e`、`--cinnabar #b0482f`（印）、`--line 18%`、`--panel rgba(10,19,25,.82)`。
- 字体：`--font-serif`（Noto Serif SC → Songti SC → SimSun）写「山」：大标题、地名、引文、解说字幕；`--font-sans` 写「事」：按钮、标签、说明；`--font-mono` 只给数字仪表（里程 / 时间）。
- 字号：标题 h1 clamp(44–86px)·h2 26–40px·引文 21px·lead 15–18px；正文 12–13px；眉题 10–11px letter-spacing .22–.26em。
- 间距：4 / 8 / 12 / 16 / 24 / 32；HUD 外缘 `--hud-edge 24px`、`--hud-top 18px`、`--hud-bottom 18px`。圆角收敛为 2–3px（印章 / 标签除外，chip 用 999px）。
- 结构：统一「眉题 + 标题 + 一行为引 + 主体」；面板统一「深墨渐变 + 1px 线 + 2px 金顶/金左线」；`.layer` 统一暗场。
- 语气：第二人称；动词用「启程 / 入山 / 循御道 / 留影 / 听山 / 暂歇 / 回望」；数字给游客意义（里程、海拔、站数），不出现内部代号；不用感叹号。
- 三大叙事锚点：杜甫《望岳》「岱宗夫如何？齐鲁青未了；会当凌绝顶，一览众山小」；四章「山麓晨钟 / 红门松石 / 云梯天险 / 岱顶日出」；「一日登顶 · 26 站 · 9.9 km · 154 → 1534 m」。

### 2.1 版式重排
- **Title**：单栏堆叠 → 左「社论式」主栏（眉题 / 望岳大标题 / 一句引 / 4 枚数据 chip / CTA / 链接 / 画境 / 键位）+ 右「山行四章」书签卡（四章 + 望岳引文）+ 顶部品牌条。背景不再全屏模糊，右侧仍可见正阳门实景；标题层遮住 HUD（`body:not(.is-playing) #hud-root{display:none}`）。
- **HUD**：顶部只留品牌 / 居中指南针 / 右侧工具条（听山固定最右，工具条留 84px 让位）；左下地名 + 提示；右下「山行仪表」横排四项（御道里程 / 步速 / 距中轴 / 步履·扶起），墨青玻璃 + 金底边；左上「山行手记」压到 300px 宽、印章折叠；「山行数据」默认收起（F3）。
- **字幕**：见 §3。
- **地图**：原 1120 卡片保留结构，文案更叙事；顶金线；标题 serif。
- **设置 / 暂停**：同一 `.ps-card` 语言（墨青渐变 + 金顶线 + 2px 角）；暂停卡右下加一枚「岱」朱砂印；设置分区改名 + 控件名改叙事化。
- **导览 / 图鉴 / 留影 / 听山**：统一金顶线 + serif 标题；按钮与小标签统一到同一字族 / 间距。

## 3. 听山解说字幕：单行 + 与右下仪表同缘对齐

旧：`position:fixed; left:50%; transform:translateX(-50%); bottom:74px; width:min(780px,90vw); text-align:center`，三段竖排（head / cue / meta），cue 会折成两行（33 字 → 2 行），且 box 盖住左下「岱庙 · 一日登顶」与右下仪表。

新：`#audio-guide-subtitle` 改为**一行**（head / cue / meta 三个 flex 子项）：
```css
#audio-guide-subtitle { position: fixed; right: var(--hud-edge); bottom: calc(var(--hud-bottom) + 62px);
  display:flex; align-items:center; gap:14px; max-width: calc(100vw - var(--hud-edge)*2);
  border-right: 2px solid var(--gold); }
.ag-sub-cue { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
```
- 右缘 = `.hud-readout` 右缘（同一 `--hud-edge: 24px`），悬于仪表正上方（bottom 约 80px，仪表高约 55px）；
- `head`（「自动解说 · 岱庙 · 泰山之门」）与 `meta`（「0:02 / 1:04 · U 听山」）不换行，cue 16–17px serif 单行，极端长句才 ellipsis；
- 仍保留旧 e2e 依赖：`#audio-guide-subtitle` textContent 含「自动解说」、站名、cue；`guideSubtitles` 开关仍隐藏 / 显示；
- 实测（copy-audit，1280×800）：subBox right=1256 = readoutBox right=1256（`rightEdgeDeltaPx=0`），gapAboveReadout=7.13px，`cueLineCount=1`、`cueClipped=false`。
- 字幕在 journal / shop / dialogue / settings / map / save / photo / pause 打开时自动隐藏（不遮模态、不进留影画面）。

## 4. e2e 更新

只改断言文案，不降断言强度/不删功能覆盖面：
- `tests/pano-single-route-e2e.mjs`：`D MAINLINE` → `泰山御道`+`一日登顶`；`开始行走` → `启程`+`正阳门`；panorama eyebrow `PANORAMA` → `岱庙全景`。
- `tests/d-mainline-e2e.mjs`：mainlineCopy 用新 eyebrow / lead / 山行手记。
- `tests/panorama-e2e.mjs`：overview summary `契约占位 0` → `待续 0`；`dmainCopyPreserved` 换新文案；title 阶段 `#tour-open-btn` 不再可见（HUD 在 title 隐藏）→ 改为 mounted 断言。
- `tests/pano-config-ui-e2e.mjs`：live 行 `渲染/DPR/视距/地标 LOD0/NPC 视距/时间天气 HUD` → `画面/精细/远山/近景/山客/节气天气`；`节约 GPU` → `省画境`。
- `tests/c-slice-e2e.mjs`：`设计级演示` → `山行手记`；`路线图` → `御道全图`；`暂停` → `暂歇`。
- `tests/entry-vista-e2e.mjs`：由 W15 更新（望岳之门 / 启程 / 御道鸟瞰 / gate）。

## 5. 证据 / 截图 / 验证

- 工具：`tests/pano-w14-ui-capture.mjs --phase before|after --url http://127.0.0.1:4182`（1280×800 Chromium，真实 app；e2e-mode 静态 preview，避开 dev HMR）。
- `evidence/pano-w14/before/`：01-title, 02-establishing, 03-hud, 04-map, 05-settings, 06-pause, 07-subtitle, 08-audio-guide, 09-tour-overview, 10-journal, 11-photo, 12-hud-walk + `ref-*`（来源 `SOURCES.md`）。
- `evidence/pano-w14/after/`：同名全套 12 张 + `capture.json`（字幕/仪表几何）。
- 文案扫描：`tests/pano-w14-copy-audit.mjs` → `evidence/pano-w14/copy-audit.json` — **PASS**，13 个界面 innerText、禁用词命中 0；字幕几何 `rightEdgeDeltaPx=0 / gapAboveReadout=7.13px / cueLineCount=1 / cueClipped=false`。
- 验证记录：`evidence/pano-w14/VERIFY.md` — typecheck PASS；c-slice 309/309；pano-config-ui 53/53；audio-autoguide 39/39；audio-experience 44/44；single-route 25/25；map-entry 221/221；f-save-ui 89/89；W15 entry-vista 72/72、d-mainline 450/450（panorama 513/523，10 fail 均为无关 ground-terrace）。
- after 快照：e2e build `b-e45747c7ee7e`（world `e18aeadf…`），app.ts `6daa8f5e…`（21:18:29）。之后 W17 在 21:26 改过 app.ts（`083eb154…`）；W14 字符串与 plainUiCopy 复核仍在，typecheck PASS。

## 6. 遗留 / 后续

- W15（pano-entry-vista）已完成并冻结：`entryVistaOverlay.ts` 以 W14 文案/CSS 为底重设计（望岳之门 / 启程 · 走进正阳门 / 御道鸟瞰 / 泰山御道 · 全线一览），新增 `taishanPrologue.ts` 泰山序章 loading 画面与 landmark gate，`entry-vista-e2e` 72/72；after 截图反映其最终版。
- 内容数据（`world-src/gameplay/*.json`）里仍有「（设计级）」等设计口径标记（unit 测试要求保留）；已在 `gameplayUi.plainUiCopy` 显示层清理（name/description/chapter/label/dialogue/shop/toast），不改数据、不改 id。
- `src/core/settings.ts` 的 preset hint 原文仍有 LOD/GPU 字样（非用户可见，settingsPanel 显示层用 `PRESET_UI_HINTS` 覆盖为叙事文案）；后续可考虑改源。
- 隐藏的 debug 面板（F3）仍是内部字段（速度档 / 帧率 / 坐标 …），默认不可见，开发者自用。
- 存档管理 / 键位重绑等偏工具界面只做了标题与 top 文案统一，表内功能文案（存档槽、错误提示等）保持不变以保 f-save-ui / c-slice e2e。
- W17（stationArrivalCine，21:26+）在 W14 快照之后继续改 app.ts，其新文案沿用「数游泰山 · 泰山御道」语气；本文档不覆盖其验收。


## 7. W14 v2 — 「美化这两个界面」：主线行记 + 左上任务手记（2026-12-20 21:40）

用户 1386×1199 截图里的「（设计级）」「item.cslice.stampbook ×1」是旧构建的残留；现构建已由 `plainUiCopy` 清掉，并补了未知物品 id fallback（`item.cslice.stampbook` → 红门文牒）与 journal 打开时字幕隐藏。

- **行记**：卡 880→1140、flex 固定头/尾 + 中间滚动；头部加副题 + 数据条（印章 / 图鉴 / 行囊 / 数游泰山 · 泰山御道）；四章卡片（壹贰叁肆＋章题＋状态胶囊＋站题＋目标），当前章展开叙述、其余「此章行止」折叠；印章 26 格三列徽章网格 + 进度条；图鉴默认折叠（图鉴 83 / 85 + 进度条）可展开 85 条；行囊 chip；滚动条细化。
- **任务手记**：删除重复 chapter 行；章节 pips（当前金 / 已过金褐 / 未至淡白）；step 胶囊；通关文牒进度条；行囊改 chip；保留全部 e2e 钩子（.gp-quest-item / .gp-obj / #gp-stamp-count / .gp-stamp）。
- 新截图：`evidence/pano-w14/after/13-journal-1386.png`、`14-hud-1386.png`、`detail-capture.json`；1280 的 `10-journal.png`、`03-hud.png`、`12-hud-walk.png` 已重拍。
- 回归：c-slice 309/309 PASS、d-mainline 450/450 PASS、copy-audit PASS（journal innerText 734、0 禁用词）、typecheck PASS。
- 本轮文件：`src/ui/gameplayUi.ts`（renderJournal/renderQuest/CSS v2）、`src/ui/gameplayController.ts`（inventory fallback name）、`tests/pano-w14-detail-capture.mjs`；e2e 断言未改。
