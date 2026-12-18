# 3D 技能选型与开发方案（2026-12-18）

> 范围：六个 3D 建模/网页 3D 技能在本项目的可用性、已落地的接入，以及下一步。
> 调研快照、逐仓库核验与许可证分析见本次工作区的 `../../3d-skills-research/REPORT.md`（快照目录未纳入本仓库）。

## 结论

对**数游泰山（网页三维应用）**真正值得采用的是 **open-3d-skills** 中的一小部分，而不是六个全装：

| 技能 | 决策 | 用法 |
| --- | --- | --- |
| `threejs-scene` | 已装，参考指南 | 读它的 performance / lighting / shaders / geometry 参考；**不**整包复制 r169 starter 到本应用的 three 0.187 React 工程 |
| `site-check` | 已装，可执行工具 | Chromium + WebKit、三档视口、帧时间 / draw calls / 三角形 / 空白画布 / 溢出 / reduced-motion / 联系表 |
| `frame-capture` | 已装，可执行工具 | 虚拟时钟逐帧录 60 fps 演示片；先通过 site-check 再录 |
| `exploded-view` | 暂不装 | 当前 GLB 按材质合批，没有逐站零件树；要做“建筑拆解”得先重导带层级的 GLB |
| `render-reel` / `scroll-film` | 暂不装 | 宣传短片 / 滚动叙事选题，非当前主线；需要时从调研快照取 |
| `motion-assets` / `alpha-cutout` / `cursor-rig` | 不用 | 付费生成、透明视频、角色跟随；与版权/来源约束及当前内容形态不合 |
| sculta / cc-blender-skill / MifBlender / just-add-z / cxp-character-forge | 不装到本项目 | 面向插件或游戏角色；详见总报告。sculta 只对模型维护/浏览器参数化建模有小范围潜力，受 GPL 约束 |

## 已经落地（本轮）

1. **只引入 3 个 MIT 技能**到 `.agents/skills/`：`threejs-scene`、`site-check`、`frame-capture`，并附 `LICENSE-open-3d-skills.txt`、`ORIGIN.md`、`PROVENANCE.json`，见 [THIRD_PARTY_SKILLS.md](THIRD_PARTY_SKILLS.md)。
2. **新增项目内技能** `.agents/skills/shuyou-taishan-web3d/SKILL.md`：记录本项目的场景入口、调试钩子、QA 命令和“不要整包搬 starter / 不要宣称 exploded-view 可用”等边界。
3. **给两个场景加最小可观测性**（`src/lib/sceneDiagnostics.ts`）：
   - `window.__app.renderer` = 当前 Three.js `WebGLRenderer`；
   - `window.__ready` = 当前 3D 模型成功载入后才为 `true`（卸载 / 切路由时清除）；
   - `PanoramaScene.tsx` 与 `RouteScene.tsx` 在创建、载入成功、cleanup 三处调用；不改视觉行为、不加网络请求。
4. **已做验证**：`npm run typecheck` 通过；`npm run build` 通过（Vite 8.4.4，JS 1,047.58 kB / gzip 286.55 kB）；用现有 Chromium Playwright 本地实测：
   - 首页等到 `window.__ready === true`，`window.__app.renderer` 存在；
   - `#/route?stop=nantianmen` 载入后 marker 为「20 南天门」，`window.__ready === true`；
   - 切到 `#/atlas` 后 `window.__ready === false` 且 `window.__app` 已删除，页面 0 error。
   - **P1 已执行**：上游 site-check 3D 基线 26 张、0 problem；子页发现 6 个待 triage 的 media 问题（见下）。

### P1 实际结果（2026-12-18 续作）

- 已装 Python `playwright 1.61.0` + `pillow`，并安装 WebKit（`python -m playwright install webkit`）。本机已有的 Chromium 是 `chromium-1255`；Python Playwright 1.61.0 自带的 `cached_chromium()` fallback 在 Windows 上正则只认 `/`、会抛 `AttributeError`；新增的 `scripts/web-check.mjs` 会自动找到它并设置 `CHROME_PATH`，绕过这个上游 bug。
- 新命令：`npm run build` 后 `npm run check:web -- --quick`（3D 首页 + 路线，1440 Chromium，快速冒烟）或 `npm run check:web`（完整：3D 4 个 query × 3 视口 × 2 浏览器 + atlas/media/making）。脚本自带 Range 静态服务器（默认 4177），结束时自动关闭。
- **3D 基线（最终）**：`evidence/site-check-baseline-3d-final/report.json`，26 shots / **0 problems**（0 error、0 blank、0 overflow，含 reduced-motion）。Chromium 8.2–8.3 ms/frame；家页/路线的 calls·triangles 是 58·369,812 / 134·727,812（含阴影 pass）。WebKit 在本机 29.4–98.6 ms/frame，需在真实 Safari/macOS 复核，不能把这个 Windows headless 数字当 Safari 结论。
- **修了 1 个真问题**：WebKit 的页面滚动条在 `color-scheme` 缺省时是白条（右边缘 10px）。在 `src/styles/base.css` 给 `html` 加 `color-scheme: dark` 后变暗；before/after 像素见证据目录（site-check-baseline-3d vs -final）。
- **子页基线**：atlas、making 通过；media 6/18 shots 有 error：Chromium ×3 是视频请求 `net::ERR_ABORTED`（实测 `video.readyState=4, duration=231.28, error=null`，是 site-check 把媒体范围取消也记成失败，疑似 benign）；WebKit ×3 是 `pageerror: Temporal.Duration properties must be finite and of consistent sign`，来自 WebKit 内建 modern-media-controls（用一个只有 `<video controls>` + 本地 mp4 的空白页也可复现，不是应用 JS）。**不要为了消 error 删掉视频/controls**；交开发 agent triage，必要时给 site-check 的 requestfailed 规则或 WebKit bug 做已知问题豁免。
- 证据：`../../3d-skills-research/evidence/P1-RESULTS.md`、`site-check-baseline-3d-final/sheet.jpg`、`site-check-baseline-other/report.json`。

## 为什么是 `.agents/skills`，不是 `.agent/skills`

按**当前安装的 DSH 0.3.0-rc.3** `docs/subsystems/skills.md` 的本地发现优先级：

| 优先级 | 目录 |
| ---: | --- |
| 100 | `<projectRoot>/.dsh/skills` |
| 200 | `<projectRoot>/.agents/skills` |
| 300 | `Config.customSkillDirs` |
| 400 | `<dshHome>/skills` |
| 500 | `<agentsHome>/skills` |
| 600 | bundled roots |

- **不存在 `.agent/skills`（单数）这条根**；写它 DSH 不会发现。要 DSH 优先就用 `.dsh/skills`；要同时兼容 Codex / 常见 Agent Skills 目录就用 `.agents/skills`。本项目选 `.agents/skills`。
- 项目根是最近的包含 `.git` 的祖先目录，所以要在 `shuyou-taishan/` 作为会话 cwd 时才会看到这组项目技能。
- 目录规则：`<name>/SKILL.md`（kebab-case 名）或扁平的 `<name>.md`；**不递归扫描**嵌套 `SKILL.md`。不要把随机 README.md 放进去当技能。
- **dsh-blender-anything 不在 `.agents/skills` 里装第三方技能**：它是产品，随包技能在 `skills/blender-anything/`，由 `registerBundledSkill` 注册；`.agents/skills` 只影响开发该仓库的会话，不会进入插件包给用户。若开发时要让 DSH 看到项目技能，才放 `.agents/skills`。

## site-check 怎么跑（P1 已在上文落地）

本机（2026-12-18）：Python `playwright 1.61.0` + pillow + WebKit 已装；Python 的 Chromium 1228 下载超时没装上，`check:web` 会自动找缓存里的 chromium-1255 并设置 `CHROME_PATH`（不需要再装 Python Chromium）。重建环境：`python -m pip install playwright==1.61.0 pillow; python -m playwright install chromium webkit`；若 Chromium 下载失败但全局 Playwright cache 已有 chrome.exe，给 `CHROME_PATH` 或依赖 wrapper 的自动发现。

```powershell
# 每天用：需要先有 dist/
npm run build
npm run check:web -- --quick       # 快速冒烟
npm run check:web                   # 全部 query; 见下
```

也可以直接调用上游 check.py（下面是人工最小命令）：

3D 页面用 `window.__ready === true` 作为就绪条件；非 3D 页面不要加这个条件：

```powershell
python .agents/skills/site-check/scripts/check.py "http://127.0.0.1:4173/" --out .tmp/site-check/home --widths 1440,768,390 --browser both --query "" --ready "window.__ready === true"
python .agents/skills/site-check/scripts/check.py "http://127.0.0.1:4173/" --out .tmp/site-check/route --widths 1440,768,390 --browser both --query "#/route" "#/route?stop=nantianmen" --ready "window.__ready === true"
python .agents/skills/site-check/scripts/check.py "http://127.0.0.1:4174/" --out .tmp/site-check/other --widths 1440,768,390 --browser both --query "#/atlas" "#/media" "#/making"
```

说明：脚本把 `--query` 直接拼到 URL 后面。传以 `#/` 开头的 hash 查询（如 `"#/route?stop=nantianmen"`）就能走本应用的 hash 路由；不要传 `stop=nantianmen` 给根 URL，那会落在 `location.search`，本项目只读 hash。端口按实际 dev server 输出改（本机被占用时 Vite 会换端口）。

判读要点：`report.json` 里看 `errors` / `blank_canvases` / `overflow` / `ms_per_frame` / `three.calls` / `three.triangles`；`gl.renderer` 若是 SwiftShader/llvmpipe，帧时间不可当真实 GPU 结论。截图联系表是 `sheet.jpg`。headless 数字只做同机同比，不冒充手机实测。

## 优先级与验收

### P0 — 本轮已完成
- [x] `.agents/skills` 引入 3 个技能并保留 MIT 出处；
- [x] 项目内技能 `shuyou-taishan-web3d`；
- [x] `window.__ready` / `window.__app.renderer`；
- [x] typecheck、build、Chromium 实际加载验证。

### P1 — 浏览器 QA 基线（进行中）
- [x] 安装 Python Playwright + WebKit，运行上面的 site-check 命令并保存 `report.json` / `sheet.jpg`；3D 26 shots 全通过；
- [x] 增 `npm run check:web` 包装（`scripts/web-check.mjs`）并 --quick 实测通过；
- [x] 修 WebKit 白滚动条：`html { color-scheme: dark; }`；
- [ ] **triage media 6 个已知问题**（见 P1 实际结果；先别删视频/controls）；
- [ ] 给首页的 mood / 相机 preset 增加可分享的 hash 参数或 QA-only 深链，让 `site-check --query` 能覆盖晨岚/晴昼/夕照与至少一个 preset（当前只读 `route.params.get('stop')`；home 的 mood/preset 是组件内 state）；
- [ ] 验证 WebKit 的高帧时间是否只是 Windows headless Playwright 现象（真实 Safari/macOS 另测）；
- [ ] 修完 media 后把完整 `npm run check:web` 跑绿。当前 `check:web` 完整模式会因 media 已知问题退出 1，这是预期的红灯。

### P2 — threejs-scene 定向改进（按测量做，1–2 天）
- 先读 `threejs-scene/references/performance.md`；以 site-check 的 calls / triangles / ms_per_frame 为依据再决定：Quality Tier（DPR 上限、阴影分辨率、后处理开关）、实例化、分辨率/视口策略。
- 已有 `renderer.setPixelRatio(min(devicePixelRatio,2))`、`RoomEnvironment`、fog、阴影；不要为用技能而整包重写。
- 可参考 `lighting.md` / `shaders.md`，但任何后处理 (AO/bloom) 必须先测帧时间，尤其移动端。
- 验收：改进前后同一 URL / 视口 / 机位的 site-check 数字与联系表对比；不降低数据正确性。

### P3 — 可选选题
- `frame-capture`：给项目录 60 fps 演示短片或 before/after（在 P1 之后）。
- `exploded-view`：只有在重导 GLB 带逐站零件层级之后才有意义；目前 `hongmen-route.glb` 的 33 个节点是材质桶（`mesh_roof_gold`、`mesh_rock`…），不是 26 个站。
- sculta：可用 WASM 做浏览器端参数化硬表面（例如石刻 / 石阶 / 底座小部件），但 GPL-3.0-or-later、WASM 约 1.9 MB（gzip 约 0.7 MB）；不是本应用当前主线，不建议进主包。
- 模型维护（重新建模时）可读 `cc-blender-skill` 的多视图/参考锁定校验思路；其运行依赖 Blender MCP，不装成运行时技能。

## 许可与边界

- 引入的 open-3d-skills 三项为 MIT；保留上游 `LICENSE` 与 commit（`abb53d2322de84e18c644c4fb43bbddd2cb6ca7e`）。修改后再分发时按 MIT 保留版权声明。
- 不把 `sculta`（GPL-3.0-or-later）代码粘进本项目；不把 `MifBlender` 的 server（source-available、非 OSI，限制发布修改版）或 `cxp-character-forge`（无许可证）代码/文档复制进仓库。
- 代码改动保持最小：新增 `sceneDiagnostics.ts`、`scripts/web-check.mjs`，改 2 个场景、`vite-env.d.ts`、`styles/base.css`（仅 `color-scheme: dark`）、`package.json`（仅 `check:web` script），加 `.agents/` 与 docs。未修改数据、模型、来源声明。
