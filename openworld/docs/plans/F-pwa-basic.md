# F · PWA 基础：manifest + Service Worker + 注册 / 缓存版本 / 离线提示 / 更新通知 / 可离线章节

> **任务**：task-85 · f-pwa-basic · 2026-12-20
> **性质**：F 阶段 PWA 基础实现 + 单测 + 真实浏览器 e2e + 文档；本文件不是 F gate signoff。
> **新文件**：public/manifest.webmanifest · public/sw.js · public/pwa-chapters.json · public/icons/*（5 个图标 + 2 个 svg 源）· src/pwa/{pwaCore.ts,register.ts,pwa.css} · scripts/{pwa-chapters.mjs,pwa-build.mjs,pwa-icons.mjs} · tests/unit/pwa.test.mjs · tests/pwa-e2e.mjs · docs/plans/F-pwa-basic.md · evidence/f-pwa-*
> **改既有（最小）**：index.html（+5 行 head 元信息）· src/main.ts（+1 import、+1 调用）· vite.config.ts（+2 行）· package.json（+6 个 pwa:* 脚本，在 e-gate-closure 的 e:gate 追加之后）
> **未改**：src/game/app.ts（sha256 `b96b2f34cd478e99df5396af07a3af6ef682fcea4672149cd4fa8979d781ad86`，116,676 B）· world/geometry 数据 · 既有 e2e 文件/evidence · **未执行任何 git 操作**。
> **机器可读汇总**：`evidence/f-pwa-summary.json` · e2e：`evidence/f-pwa-e2e.json` · 截图：`evidence/f-pwa-*.png`

## 0. 结论

| 需求 | 交付 | 验证 |
|---|---|---|
| manifest | `public/manifest.webmanifest`（name/short_name/standalone/start_url/scope/theme/background/icons/shortcuts；本文件内零 http(s) 资源地址）+ 192/512/maskable PNG、SVG、apple-touch-icon；`index.html` 加 manifest/theme-color/apple-touch-icon | 单测 manifest / icons；e2e `ui.manifestLink` |
| Service Worker + 注册 | `public/sw.js` 模板 → 构建期注入为 `dist/sw.js`；`src/pwa/register.ts` 以 scope `./`、`updateViaCache:'none'` 注册 | e2e `sw.controller` / `sw.shellCache` |
| 缓存版本 | shell：`shuyou-taishan:shell:<buildId>`（buildId 为预缓存内容哈希，`b-XXXXXXXXXXXX`）；章节：`shuyou-taishan:chapter:<worldContentHash>:<chapterId>`。activate 删旧 shell 与旧 world-hash 章节，保留同 world-hash 章节 | 单测 `staleCacheNames`；e2e `update.*`（新 shell 生效、旧 shell 删除、章节缓存保留） |
| 离线提示 | 顶部胶囊 banner，随 `online/offline` 与“当前章节是否已缓存”变化；标题页/游戏内分别定位 | e2e `offline.bannerShown` / `offline.bannerAfterReload` / `offline.stairsBanner` |
| 更新通知 | waiting SW 不自动 skipWaiting；底部 toast「发现新版本」→「立即更新」→ SKIP_WAITING → controllerchange → 自动重载；「稍后」只收起提示 | e2e `update.toastShown` / `update.waitingWorker` / `update.pageReloaded` / `update.toastGoneAfterReload` |
| 可离线章节 | 面板 3 章：红门街·山麓 / 十八盘·云梯天险 / 一日登顶·全线；下载=按 world manifest 推导的 URL 闭包；进度、删除、清空、用量；断网可重载并从该章起点游玩 | e2e：street 12/12、stairs 56/56 缓存命中；离线重载并进入游戏；`offline.stairsBoots`；单测 closure |
| 测试 / build / docs | 12 条 PWA 单测、42 条真实 Chrome e2e、`npm run build` 注入校验、既有单测 769/769 回归、e2e 构建门控检查 | 见 `4 |

**验证快照（2026-12-20 11:02 +08:00 最终轮）**：`npx tsc --noEmit` exit 0 · PWA 单测 **12/12** · PWA e2e **42/42 PASS** · 既有全量单测 **769/769 pass** · `npm run build` exit 0（buildId `b-08c994619547`，worldHash `7dc11b8179f2715b`，precache 241 urls）· e2e 构建门控检查 PASS（无 PWA DOM、无 SW 注册、`__openworld` 仍在、无 console error）。

## 1. 范围、门控与不变式

1. **PWA 只在真实生产构建启用**：`shouldEnablePwaUi({ prod, e2e })` 要求 `import.meta.env.PROD === true` 且 `VITE_E2E !== '1'`。`npm run dev`（`PROD=false`）与 `npm run build:e2e`（`.env.e2e` 的 `VITE_E2E=1`）都**不会**产生 PWA DOM、**不会**注册 Service Worker（`initPwa()` 立刻 return）。这是“不破坏现有 e2e”的关键门控。
2. **e2e 构建实测门控**（`evidence/f-pwa-e2e-gating.json`）：把 `vite build --mode e2e` 产到临时 outDir 后用真实 Chrome 打开：`pwaRoot=false, pwaStartBtn=false, pwaOpenBtn=false, swRegistration=false, cacheKeys=[], apiPresent=true, ready=true, errors=[]`。临时 outDir 已删除，`dist/` 保持生产构建。
3. **app.ts 未改**：sha256 与 e-gate-closure 绑定的 `b96b2f34…` 一致。index.html 只改 `<head>`；main.ts 只加 PWA import 与调用；vite.config.ts 只加插件。
4. **零外部资源 / 零新依赖**：图标本地生成并提交；SW 与 UI 手写（无 Workbox、无 CDN、无字体请求）；`package.json` 未加依赖。
5. **不动 world/geometry**：章节目录由 `scripts/pwa-chapters.mjs` 只读派生；`--check` 可校验其相对 `public/data/world.v2.json` 是否过期。

## 2. 文件清单

| 文件 | 作用 |
|---|---|
| `public/manifest.webmanifest` | W3C manifest：id `./`、start_url `./?source=pwa`、scope `./`、display standalone、zh-CN、theme/background `#0a161c`、3 个 shortcuts、5 个 icons（192 any / 512 any / 512 maskable / svg any） |
| `public/icons/{icon.svg,icon-maskable.svg,icon-192.png,icon-512.png,icon-512-maskable.png,apple-touch-icon.png}` | 本地图标；PNG 由 `scripts/pwa-icons.mjs` 用本地 Chrome 从 SVG 栅格化（可重跑） |
| `public/sw.js` | **SW 模板**：3 个占位符（`__PWA_BUILD_ID__` `__PWA_WORLD_HASH__` `__PWA_PRECACHE__`）；构建后写入 `dist/sw.js`（20952 B） |
| `public/pwa-chapters.json` | 生成的可离线章节目录（`pwa-chapters-v1`）：worldHash、每章 urls/files/bytes/cells/s 范围 |
| `src/pwa/pwaCore.ts` | 纯函数：cache 命名/解析/清理计划、catalog 校验、zone、`formatBytes`、离线文案、消息常量（无 DOM，可单测） |
| `src/pwa/register.ts` | 页面控制器：注册 SW、离线 banner、更新 toast、章节下载/删除/清空、用量、安装提示、标题/HUD/暂停三入口 |
| `src/pwa/pwa.css` | `pwa-` 前缀样式；不动既有样式文件 |
| `scripts/pwa-chapters.mjs` | 从 world.v2.json + GLB JSON chunk 推导章节闭包，生成 `pwa-chapters.json`；`--check` 校验新鲜度 |
| `scripts/pwa-build.mjs` | Vite 插件：校验目录新鲜 → 计算 content-addressed buildId → 计算 241 条 precache → 注入 sw 模板 → 写 `dist/sw.js` + `dist/pwa-build.json` |
| `scripts/pwa-icons.mjs` | 图标栅格化（Playwright + 本地 Chrome；仅维护用，不参与 build） |
| `tests/unit/pwa.test.mjs` | 12 条单测（manifest/icons/catalog closure/core/SW 模板/构建注入） |
| `tests/pwa-e2e.mjs` | 自包含 e2e：临时端口静态服务 `dist/`（含 Range），真实 Chrome + 真实 SW；42 条检查；输出 evidence |
| `docs/plans/F-pwa-basic.md` | 本文件 |
| `evidence/f-pwa-*` | e2e JSON/log、6 张截图、typecheck/unit/build/chapters 日志、gating JSON、summary JSON |

**改既有**：`index.html:6-9`（theme-color / description / manifest / apple-touch-icon）· `src/main.ts:3`（import）与 `:88`（`void initPwa()`）· `vite.config.ts:2,9`（插件）· `package.json:43-48`（`pwa:chapters`、`pwa:chapters:check`、`pwa:icons`、`test:pwa`、`pwa:e2e`、`pwa:verify`）。

## 3. 设计

### 3.1 缓存版本与构建注入

- **buildId** = 对预缓存集合（路径 + 字节）做 sha256 取前 12 hex，前缀 `b-`。同内容同 id，任何预缓存文件变化即变 id。最终生产构建：`b-08c994619547`。
- **worldHash** = `public/data/world.v2.json` 的 `contentHash`（当前 `7dc11b8179f2715b`）；插件在 build 时校验 `pwa-chapters.json.worldContentHash` 与之一致，否则构建失败并提示重跑 `node scripts/pwa-chapters.mjs`。
- **precache（241 条，约 7.21 MB）**：`./`、`./index.html`、`./assets/**`（含 Havok wasm）、`./icons/**`、`manifest.webmanifest`、`favicon.svg`、`pwa-chapters.json`、`data/world.v2.json`。**不**包含其余 `data/`（约 226 MB，走章节按需缓存），也排除 `sw.js` / `pwa-build.json`。
- 插件 `closeBundle` 阶段读 `dist/` 计算 precache/buildId，填 `public/sw.js` 的三个占位符并写 `dist/sw.js` 与 `dist/pwa-build.json`（`schemaVersion:'pwa-build-v1'`）。dev 模式不跑插件，也不注册 SW（模板留占位符）。
- **缓存命名**：shell = `shuyou-taishan:shell:<buildId>`；章节 = `shuyou-taishan:chapter:<worldHash>:<chapterId>`。**app 更新（buildId 变）清旧 shell 但保留同 worldHash 的章节**；world 数据变（worldHash 变）才清旧章节。`staleCacheNames()`（TS 单测）是 SW activate 清理逻辑的镜像。

### 3.2 Service Worker 请求策略（`dist/sw.js`）

| 请求 | 策略 |
|---|---|
| navigation（带任意 `?zone=…` 查询） | 命中 shell cache 的 `index.html` 直接返回（cache-first，**不混版本**）；未命中才走网络；离线且无缓存 → 503 内置「离线」HTML |
| `assets/**`、icons、manifest、catalog、favicon | shell cache-first；未命中 → 网络并补写 shell cache |
| `data/world.v2.json` | shell cache-first（随构建版本，保证与页面 JS 同版本） |
| 其它 `data/**` | 只在 `shuyou-taishan:chapter:<当前worldHash>:*` 章节缓存中查找（`ignoreSearch`）；命中即返回，**未命中只走网络、绝不自动缓存**（避免 226 MB 数据被无意写满配额） |
| `sw.js` 自身、非 GET、跨域、带 `Range` 的请求 | 不拦截（Range 直接放行 → 章节缓存里存的是完整响应；e2e 实测离线加载无 Range 依赖） |
| 安装 | `cache.addAll(precache)` 全量预缓存；任一失败 install 失败（不发布半套 shell） |
| 激活 | 删除 namespace 下过期 shell / 过期 worldHash 章节；`clients.claim()` |
| 更新 | install 不 skipWaiting；页面收到 waiting → toast → 用户点「立即更新」→ `PWA_SKIP_WAITING` → 激活 → controllerchange → `location.reload()` |

### 3.3 可离线章节（闭包推导）

`scripts/pwa-chapters.mjs` 对三条 route 从 world manifest 推导并去重：

- `./data/world.v2.json`
- `route.guide.url`（street: `generated/street.normalized.json`；stairs: `corridor/profile.json`；full: `generated/full-profile.json`）
- `route.navigation.manifest.url` + 其 `cells[].block`（= nav layer record）
- 每个 cell 的全部 layer records（visual/collision/navigation）
- 递归解析 GLB JSON chunk 的 `images[].uri` / `buffers[].uri`（`../textures/...` 等，stairs/full 共享贴图 33 MB），逐项要求存在

| id | 标题 | zone | 段 | 文件 | 字节 | 说明 |
|---|---|---|---:|---:|---:|---|
| street | 红门街 · 山麓 | street | 3 | 12 | 14.2 MB（14,909,844 B） | 3 glb 自包含，无外链贴图 |
| stairs | 十八盘 · 云梯天险 | stairs | 11 | 56 | 48.1 MB（50,407,697 B） | 11 段 glb + 8 张共享贴图 + guide/nav/collision |
| full | 一日登顶 · 全线 | full | 66 | 210 | 66.3 MB（69,506,017 B） | 全路线闭包 |
| 合计 | | | | | 128.6 MB | 三章有重叠；分章缓存各自持有一份 |

**粒度声明**：离线章节 = 现有三个可进入 route（`?zone=street|stairs|full`），**不是** D 主线叙事四章（设计级章节的站 s 区间与 route cell 不对齐，会用 s 切出不完整 cell）。这是 F 基础的明确取舍。

**下载协议**（`event.source.postMessage`）：

- 页面 → SW：`PWA_GET_VERSION {requestId}` → `PWA_VERSION {buildId, worldHash, shellCache, chapterPrefix}`；`PWA_CACHE_CHAPTER {requestId, chapterId, urls[]}` → 先 `PWA_CHAPTER_PROGRESS`（每 4 个文件）→ `PWA_CHAPTER_DONE {ok, cached, total, bytes, failed[]}`；`PWA_SKIP_WAITING`。
- SW 校验：chapterId 正则、URL 同源且在 scope 内、去重；最多 4 并发；`fetch(cache:'no-store')`；读 arrayBuffer 后重建 Response（去掉 content-encoding/length）；任一项失败 → **删掉半成品缓存**、`ok:false`（页面显示「下载失败 / 重试」）。
- 页面：下载中状态 + 进度（`data-pwa-state=downloading`），成功后 `cached`；「重新下载」「删除」「清空离线章节」；`navigator.storage.estimate()` 显示已用/配额；5 分钟超时（晚到的成功消息仍会刷新为已缓存）。
- 章节状态核对：打开面板或下载完成后读 `caches.keys()` 与 `cache.keys()` 数量；不足 `files` 视为不完整并删掉重下。

### 3.4 更新通知流程

1. 页面注册后监听 `updatefound` / `registration.waiting`；`visibilitychange`、`online`（60 s 节流）与 15 分钟定时器调用 `registration.update()`。
2. 新 SW 安装完成（旧 SW 仍在控制页面）→ waiting → 页面 `#pwa-update-toast` 显示「发现新版本 · 当前页面仍使用旧缓存」+「立即更新」/「稍后」。
3. 「立即更新」→ waiting.postMessage(`PWA_SKIP_WAITING`) → 新 SW activate（清理旧 shell、保留同 worldHash 章节）→ `clients.claim()` → 页面 `controllerchange` → `location.reload()`（4 s 定时器兜底）。
4. 「稍后」只隐藏 toast；SW 保持 waiting，刷新页面仍会提示。
5. e2e 用「同一服务器把 `dist/sw.js` 的 BUILD_ID 换新」模拟一次部署（不跑第二次 vite build）：`waiting=true, state=installed` → toast → 点击 → 页面 reload（`performance.timeOrigin` 改变）→ 新 shell 生效、旧 shell 消失、street/stairs 章节缓存仍在、meta 显示新 buildId。

### 3.5 页面 UI 与入口

- **标题页**：`#quality-switch` 后插入「离线章节 · 下载 / 已缓存 n/3」按钮（`#pwa-start-btn`，quiet-link 样式）。
- **游戏内**：`.top-actions` 末尾追加 `#pwa-open-btn`（`hud-btn` 样式，文案「离线章节」/「离线 n/3」）。
- **暂停菜单**：`#pause-layer .ps-actions` 出现后（MutationObserver）追加 `#pwa-pause-btn`「离线章节」。原因：游戏内鼠标锁定（Pointer Lock），按 Esc 释放后进入暂停且 `body.is-paused #hud-root {display:none}`，HUD 入口此时不可见，暂停入口保证可达（e2e 实测走这条路径）。
- **面板** `#pwa-panel-layer/#pwa-panel` z-index 70：`role=dialog aria-modal`，Esc / 关闭按钮 / 点遮罩关闭；键盘事件 capture 阶段 `stopPropagation`，避免同时触发游戏 Esc。
- **离线 banner** `#pwa-offline-banner`：`role=status`；在线隐藏；离线文案二选一：已缓存「离线模式 · 本章「…」已缓存，可继续游玩」/ 未缓存「离线模式 · 本章尚未缓存，请联网后打开「离线章节」下载」。标题页 top 12px；`body.is-playing:not(.is-paused)` 时 top 94px（避开罗盘）。
- **更新 toast** `#pwa-update-toast`：`role=alert`，底部居中。
- **安装**：监听 `beforeinstallprompt`（preventDefault 存事件）→ 面板出现「安装到桌面」按钮；`appinstalled` 隐藏。无 prompt 事件时按钮保持隐藏。
- 所有 ID/类以 `pwa-` 开头；e2e 依赖：`#pwa-start-btn`、`#pwa-open-btn`、`#pwa-pause-btn`、`#pwa-panel-layer`、`#pwa-chapters [data-pwa-chapter]` + `data-pwa-state` / `data-pwa-action`、`#pwa-chapters-summary`、`#pwa-panel-meta`、`#pwa-offline-banner`、`#pwa-update-toast`。

## 4. 验证与证据

| 验证 | 结果 | 产物 |
|---|---|---|
| `npx tsc --noEmit` | exit 0 | evidence/f-pwa-typecheck.log（空） |
| `node --experimental-strip-types --test tests/unit/pwa.test.mjs` | **12/12 pass**（~0.26 s） | evidence/f-pwa-unit.log |
| `node scripts/pwa-chapters.mjs --check` | OK：worldHash `7dc11b8179f2715b`；12f/14.2MB, 56f/48.1MB, 210f/66.3MB | evidence/f-pwa-chapters-check.log |
| `npm run build` | exit 0；dist/sw.js 注入无占位符；buildId `b-08c994619547`；precache `241`；`pwa-build.json` | evidence/f-pwa-build.log、dist/pwa-build.json |
| `node tests/pwa-e2e.mjs`（对 production dist） | **42/42 PASS**，0 console error / 0 pageerror / 0 failed request | evidence/f-pwa-e2e.json、evidence/f-pwa-e2e.log、6 张截图 |
| `npm run test:unit`（既有全量回归） | **769 / 769 pass，0 fail** | evidence/f-pwa-regression-unit.log |
| e2e 构建门控（`vite build --mode e2e` 到临时目录 + Chrome） | PWA 0 DOM、SW 未注册、`__openworld` 可用、无 error | evidence/f-pwa-e2e-gating.json、evidence/f-pwa-build-e2e.log |
| 文件哈希/摘要 | — | evidence/f-pwa-summary.json |

**PWA e2e（`tests/pwa-e2e.mjs`，真实 Chrome headless + 真实 production dist + 自建临时端口静态服务，含 Range；不依赖 dev server，无外部资源）关键数字：**

- boot 到标题 565 ms；SW active+controller，无 waiting/installing；shell cache 241 项，含 index.html / world.v2.json / Havok wasm / pwa-chapters.json。
- 面板 meta：「网络：在线 · 缓存版本 b-08c994619547 · 数据版本 7dc11b8179f2715b · 离线缓存已就绪」；3 行章节均 idle，summary「未下载离线章节（0/3）」。
- street 下载 231 ms → cache 12/12（计数与逐 URL hit 均为 12）；summary「已缓存 1/3 章 · 14.2 MB」。
- 断网：banner 出现（「离线模式 · 本章「红门街 · 山麓」已缓存，可继续游玩」）；`navigator.onLine=false`；**离线 reload 237 ms 到标题**（受 SW 控制、无 fatal），点开始 → playing，HUD s=1654.6 m / 1897.5 m；这一段 0 console error、0 failed request。
- stairs 下载 425 ms → 56/56；**离线 goto ?zone=stairs → 216 ms 到标题**，banner 显示「十八盘 · 云梯天险」已缓存。
- 更新：waiting installed → toast → 立即更新 → reload（timeOrigin 变化）；新 shell `b-e2e-…` 生效、旧 shell 删除、2 个章节缓存保留、toast 消失；meta 显示新 buildId。
- 删除 street → 只剩 stairs 章节缓存；清空 → 无章节缓存、summary 回 0/3。
- 证据：`evidence/f-pwa-e2e.json`（`checks[]` 42 条、`samples`、`ok:true`）；截图 `f-pwa-panel.png`（空态）、`f-pwa-panel-cached.png`、`f-pwa-offline-banner.png`（标题页断网）、`f-pwa-offline-play.png`（断网游玩 HUD）、`f-pwa-offline-stairs.png`、`f-pwa-update-toast.png`。

**单测覆盖**（`tests/unit/pwa.test.mjs`）：manifest installable 形状与零外链、PNG 头尺寸与声明一致、index/main/vite 接线；catalog 的 worldHash/route/s范围/cells/全部 layer records/guide/nav manifest/GLB 传递贴图闭包/字节数/无重复；catalog 与生成器一致；cache 命名/解析/清理计划；catalog 校验负例；zone/bytes/进度/状态/离线文案/downloadSummary/gating；SW 模板占位符/消息名/事件/不自动 skipWaiting/Range 放行；`applySwTemplate` 注入与残留检测；用临时目录验证 precache 选择、buildId 内容寻址稳定性。

## 5. 没做 / 边界（不要把这些当已交付）

- **full 章未在 e2e 里真实下载/断网启动**：其 210 文件闭包由单测逐项验证（存在、字节、GLB 引用、guide/nav）；e2e 真实离线下载+启动覆盖 street 与 stairs。三章全量下载 128.6 MB 未在 e2e 里跑。
- **离线粒度是 route 级**（street/stairs/full），不是 D 主线四章。
- **更新**：只在页面打开时检查/提示；无后台更新、无 Service Worker 后台推送；点「稍后」后只有刷新页面才再提示；e2e 的“新版本”是替换 sw.js 的 BUILD_ID 模拟，不是完整双构建部署。
- **下载**：无断点续传、无取消；失败/超时后重试整章；无持久化配额申请（`navigator.storage.persist()` 未调用）、无主动配额预警/淘汰策略（`storage.estimate()` 仅展示；QuotaExceeded 显示为下载失败）。
- **安装**：manifest 满足可安装形状，但 headless e2e 没有触发 `beforeinstallprompt`，安装按钮/桌面安装未被自动化验证；也未做 Lighthouse/Chrome 安装性审计。
- **浏览器**：仅 Chrome(桌面 headless)实测；Firefox/Safari/iOS 未测。Service Worker 需 HTTPS 或 localhost（`window.isSecureContext` 检查；不满足时面板显示不可用）。
- **dev / e2e 模式禁用 SW**（刻意的门控）；所以不能 `npm run dev` 验证离线。
- **world.v2.json 走 shell 缓存**：世界数据更新必须随新构建（新 buildId）；不会在旧 shell 下混用新数据。
- **下载的是完整响应**；带 Range 的请求不命中 SW 缓存（e2e 证明当前 Babylon 加载路径在离线时不发 Range；若未来改成 Range 拉取需要扩展 206 支持）。
- **未做扩展**：无 manifest screenshots、file_handlers、share_target 等；无推送通知。
- **测试污染**：e2e 写 evidence/f-pwa-* 与截图；不改 evidence 里既有文件。未执行 git。

## 6. 复现

~~~powershell
# 仅重生成章节目录（world 数据变化后）
node scripts/pwa-chapters.mjs
node scripts/pwa-chapters.mjs --check

# 单测（约 0.3 s）
npm run test:pwa

# 生产构建 → 注入 dist/sw.js（约数秒）
npm run build

# 真实浏览器 PWA e2e（约 20 s；对 dist 生效；自建临时端口静态服务）
npm run pwa:e2e

# 一条龙（build + chapters check + pwa unit + pwa e2e）
npm run pwa:verify

# 其他已加脚本：npm run pwa:icons（重栅格化图标）；npm run pwa:chapters
~~~

注意：`npm run build` 会重建 `dist/`（e2e 构建另有 `npm run build:e2e`，会写 dist 并关闭 PWA 门控）；e2e 的 `dist/` 必须来自最近一次 `npm run build`。`npm run pwa:verify` 已包含 build。

## 7. 交接备注

- 与 e-gate-closure 的协调：等其 e:gate 编辑完成后再 append 的 package.json 6 行，未改动其 e:gate 两行/其他脚本；e-gate 证据绑定的 app.ts sha 未变。
- index.html 改了 `<head>`（5 行）与 main.ts 加了 PWA 调用：如其他证据绑定这两个文件的旧 sha，需知悉；`src/game/app.ts` 未动。
- 后续可接：把 F gate 自动化（`scripts/validate-f-gate.mjs`）接 `pwa:verify`；把 D 主线章节粒度的离线包、配额持久化/清理提示、真实的双构建更新验证、以及 full 章离线 e2e 留给 F 后续。
- 关键文件：`src/pwa/register.ts`（页面状态机/UI）、`public/sw.js`（缓存策略）、`scripts/pwa-build.mjs`（构建注入）、`scripts/pwa-chapters.mjs`（闭包）。