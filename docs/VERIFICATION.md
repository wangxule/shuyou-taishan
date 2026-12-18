# 验证记录 · VERIFICATION

> 2026-12-18（Asia/Shanghai），Windows 11 Home 中文版 10.0.26300 · Node 24.15.0 · npm 11.12.1 · Chromium 143 / Playwright 1.61.1 · Blender 5.2.1 LTS · Python 3.12.10。

本文件只记录**实际运行并观察到**的结果，不代替读者自行复跑。

## 1. 应用命令

| 命令 | 结果 |
| --- | --- |
| `npx tsc --noEmit` | 通过，0 个错误 |
| `npm run build` | 通过；Vite 8.4.4，`index` JS 1,047.37 kB（gzip 286.46），CSS 73.92 kB（gzip 15.13），本地 WOFF2 字体 3 个（约 5.8 MB）；`dist/` 共 70.25 MB（含 `public/` 的模型与媒体） |
| `npm run validate` | **652 项检查，0 失败**：26 站字段、章节与顺序；路线资料；26 点剖面；39 图 / 7 视频 / 导览图可达；512² heightmap；两个 GLB 的 magic/版本/三角面/贴图或顶点色；两个 layout 的 26 站与相机 |
| `npm run dev` | Vite 8.4.4，<http://127.0.0.1:4173>，本轮截图与交互均针对该服务 |

数据校验偏「可证伪」的项：26 站 `description` 须 ≥150 字符；`history` ≥50；`highlights` ≥3；每站 ≥1 个 http(s) 来源；坐标落在地形 bbox 内；GLB 必须 ≥50 万字节、≥10 万三角面，且必须有内嵌图片或顶点色；全景布局须有 26 hotspot、≥5 相机；御道布局须有 26 站相机与 overviewCamera；`model-meta` 必须有 2 个模型。缺失 7 张景点照片（下方）被如实列出而非算失败。

**在线部署**：`Deploy GitHub Pages` workflow 在 `4c54907` 成功；<https://wangxule.github.io/shuyou-taishan/> 返回 HTTP 200，index 引用的 JS / CSS 与字体 asset 均 HEAD 200。本机到 github.io 的带宽下首屏资源加载较慢（等待 40 s 后 GLB 仍未载入完成），因此交互与截图仍在本地 Vite 服务上验证；线上首次打开时间取决于网络。

## 2. 浏览器与交互（Playwright 1.61.1，Chromium headless）

最终 sweep 脚本（保存在 `.tmp/final-shots.mjs`，不入库）在 1440×900 与 390×844 两个视口运行，最终为 **0 个 pageerror、0 个 console error**（含 26 站相机、39 图、模型加载与全部点击）：

- **首页**：GLB + layout 载入；9 个 hotspot 中有 **6 个可见**（岱庙、红门宫、中天门、十八盘、南天门、玉皇顶），多位置避碰与优先级生效；点击「玉皇顶」标记出现景点卡；「玉皇顶」相机预设 2.2 s 内转场完成；晨岚 / 晴昼 / 夕照三天光可切换。
- **红门御道**：GLB + layout 载入；26 个标记存在，总览时按碰撞精简到 17 个；点左侧「南天门」→ 相机转场 + 右侧文章更新；下一站、自动巡游（7.2 s）切换到下一站；「总览沙盘 / 回到当前景点」可往返；「行前须知」弹层含 8 段行程、门票、开放、交通与来源。
- **景点志**：26 张卡片、5 个章节筛选 chip；搜索「十八盘」命中 5 条；点击打开详情弹层；`Esc` 关闭；`?stop=nantianmen` 直接开详情。
- **影像志**：39 个图库 tile、6 张外链视频卡（+ 1 条本地新华社视频）；点图打开 lightbox，`Esc` 关闭；官方导览图可点开；视频源可播放（海报与元数据加载正常）。
- **模型档案**：366,331 三角面、286,647 顶点、50 对象、33 证据项、11.8 MB、43 规划部件的汇总来自 `data/model-meta.json`；两张模型卡与 review 图正常；四个插件改进卡显示；GLB 下载链接可用。
- **移动端 390×844**：首页模型与 4 个不遮挡文案的标记；菜单打开后覆盖 header（无重影）；进入红门御道后显示移动端标题与 3 个控制按钮，不遮挡标题；总览可点；文章与海拔剖面在下方滚动可见。
- 深链示例：`#/route?stop=nantianmen`、`#/atlas?stop=yuhuangding`、`#/media`、`#/making`。

截图（本机 1440×900 / 390×844，JPEG q86）：`docs/screenshots/` 下 13 张，`01-home.jpg` 等；README 引用首页图。

**未验证**：Firefox/Safari、真实 iOS/Android 设备、低端 GPU 帧率、Safari 的 WebGL 行为；Playwright 使用本机已安装的 Chromium，不依赖网络 CDN。

## 3. 模型与数据

`npm run validate` 重新解析了两个 GLB：

| 模型 | 大小 | 三角面 | 节点 | 材质 | 贴图 / 顶点色 | 顶点 | SHA-256 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `taishan-panorama.glb` | 5.94 MiB | 184,882 | 17 | 7 | 2 张内嵌 JPEG/PNG | 94,370 | `d1d1fe13…bf96c912` |
| `hongmen-route.glb` | 5.87 MiB | 181,449 | 33 | 33 | 0 贴图，山体 `COLOR_0` 顶点色 | 192,277 | `90b7bc38…3b3350de` |

- 全景：300×300 DEM 顶点、1536² 卫星图；layout 26 hotspots / 6 相机 / 默认 overview；方向由最高顶点 UV 反算 lon 117.10588 / lat 36.25594 验证；`verify_layout` issues=[]（模型侧记录）。
- 御道：26 站相机逐一以 720×405 EEVEE 渲染，对照表 `models/projects/hongmen-route/renders/cam-check/contact-sheet.jpg`；26 站锚点/相机齐全；`route-layout.json` 的 `overviewCamera` 与 `defaultStopId` 已接入。
- 模型制作过程：全景 7 次 build / 11 证据 / 11 parts / 5 refs / 6 对 review compare；御道 4 轮构建（2 次插件 build 记录 + 2 次 EEVEE 调整）/ 22 证据 / 32 parts / 19 refs。两项目均走 ingest → plan → build → review → export 并保留 `deliverables/`、`renders/`、`reviews/`、`plan.*`。
- 模型侧验证（由 modelers 记录于 `research/panorama-model.md`、`research/route-model.md`）：全景 184,882 = 178,802 地形 + 裙边 2,392 + 台座/金边 584 + 御道管 2,384 + 金珠 720；御道 181,449 = 山体 70,030 + 其余 111,419；33 种材质；无相机/灯/动画导出。

## 4. dsh-blender-anything 0.2.0 / 0.2.1

| 检查 | 结果 |
| --- | --- |
| `npm run test:js` | 22 pass / 0 fail |
| `npm test` | Node 22 passed；Python 35 tests，`Ran 35 tests in 48.195s`，OK（14 项真实 Blender） |
| `npm run validate` | 128 passed, 0 failed |
| `npm run test:e2e` | PASS in 88.7 s；含 `max_video_frames: 3`、显式 `engine: 'eevee'`、配置默认 EEVEE |
| **0.2.1** ffmpeg-first | Node **25** / Python **44** tests（50.968 s）pass；E2E PASS；CI at `b3ee6dd` success on Ubuntu + Windows；Release [v0.2.1](https://github.com/wangxule/dsh-blender-anything/releases/tag/v0.2.1) · tarball 9,365,819 B · SHA-256 `1032322b…c7d7e` |
| GitHub Actions CI | latest main `0d7f456` success；v0.2.0 `a77b105`、v0.2.1 `b3ee6dd` 均 success（Ubuntu + Windows；CI 安装 ffmpeg，Blender 测试在无 Blender runner 上跳过） |
| Release | [v0.2.0](https://github.com/wangxule/dsh-blender-anything/releases/tag/v0.2.0) · 9,319,396 B；[v0.2.1](https://github.com/wangxule/dsh-blender-anything/releases/tag/v0.2.1) · 9,365,819 B |
| 市场投稿 | PR [#24208](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/24208) 分支 entry 已更新至 **v0.2.1**（head `5784b88`）；仍 open / mergeable / unstable；仓库年龄 gate 未过，**未合并、未上架** |

已知限制：本轮 DSH Desktop 会话的 tool schema 在 0.2.0 修改前已加载，`blender_anything_run` 不会转发 `engine: 'eevee'`；模型组改用**同一插件的 `scripts/ba_blender.py --engine eevee`** 直接出 EEVEE 图，完整的 EEVEE 工具路径由 e2e 覆盖。刷新插件后才会在当前会话看到新参数。详见插件仓库 `docs/verification.md` 与 `docs/case-study-shuyou-taishan.md`。

## 5. 已知缺口

- **7 站没有实景照**（`daizongfang`, `wanxianlou`, `huimaling`, `kuaihuosanli`, `duisongshan`, `tianjie`, `wuyueduzun`）：官网未找到可确认对应的图片，界面使用章节字纹占位，不以错图冒充。
- 媒体源图多数为 303–605 px，经 Lanczos 放大到 1200 px（`data/media.json` 保留 `sourceWidth`），不是真高清；部分官方原图位于受版权保护的官网。
- 御道的是**艺术化数字长卷**：局部锚点松弛、建筑放大、台阶/树/云的概括；不是测绘图。全景 DEM 峰值 1521 m vs 官方 1532.7 m，保留差异不抬升。
- 参考 B 站视频（85 MB）只在本地 `research/video/`（已 gitignore）用于研究；仓库里只保留其外链与海报。B 站链接未来可能失效。
- 自动化只覆盖数据校验 + 本地 Playwright 交互 sweep；UI 截图/回归脚本不在 CI 中（不下载 Chromium）。
- 未做真实手机测试、跨浏览器测试、音频/语音讲解、离线 PWA 或账户功能。