# W42 独立验收 review — ONE-TAISHAN-V2 · Wave 1–2

> **审阅**：`review-gates`（team task-159）· 2026-12-21 14:18–14:50 +08（06:18–06:50Z）· 只读审阅（唯一写入 `docs/audits/W42-ACCEPTANCE-REVIEW.md`；复跑脚本/输出在 `.tmp/w42-review/`，未改 evidence / src / world / gate）
> **对照**：`docs/plans/ONE-TAISHAN-V2.md`（13,035 B）· W31–W40 设计文档 · `evidence/pano-w31…pano-w40` · 当前 `world.v2/v3/v4` / `world-src` / `tests`
> **快照（14:20–14:32 +08 实测）**：world contentHash **4b4daf39ae2ba9f6** · world.v2 **bee255f5b77df3e4**（964,220 B）· v3 **1a239c49203c6118**（1,510,694 B）· v4 **e66f07b21d4737ed**（1,510,694 B）· union **790d038a56d15c2f** · interiors **04d58eb556847cac** · app.ts **c2f860f30101a9ed**（331,209 B）· main.ts **0c3315101c4babee**
> **并发警告**：审阅期间 **W41（pano-gate-rebind / task-158）正在运行**——14:21 起改 `evidence/b1-after-bypass-*`，14:24–14:30 改 `tests/unit/{navGraph,b4Navigation,npcWalker,npcRuntime,pwa,worldDatabase,streetCMainline,hikeMergeWiring,landscapeBackdropVeg,b2CollisionAdoption}.test.mjs` 等。**本报告的“当前状态”是 14:21–14:32 的时点快照**；W41 完成后的数字会变（见 §5 复验清单）。

> **后续（17:40 +08）**：W41 已于 15:39Z 重冻（world **b96bf9ba**）并修了本报告多条（W36 runtime 接线、requiredLayers 三件套、unit 1146/1138、footIK/w40Living 入 test:unit）；其后 W43/W44 出新 world **d38126de**。W43/W44 回归复核与 d381 重绑状态见 [`W43-W44-REGRESSION-REVIEW.md`](W43-W44-REGRESSION-REVIEW.md)。本页保留为 14:20–14:32 的 W42 时点记录。

## 0. 一页结论

**Wave 1/2 有真实交付，关键证据复跑一致；但截至 14:32 不能签「全部通过 / literal 达标」。**

### 0.1 已在当前快照上复跑 PASS（我在 14:28–14:32 亲自跑）

| 项 | 证据原值 | 我的复跑 | 备注 |
|---|---:|---:|---|
| W31 spatialAssembly e2e | 87/87 | **87/87 PASS**（14:28:30Z） | worldContentHash 4b4daf39；0 console/page error |
| W32 拱北石 climb e2e | 9/9 | **9/9 PASS**（14:28:48Z） | world 4b4daf39；injected:false（真实 union world） |
| W33 斜上坡 e2e | 22/22 | **22/22 PASS**（14:29:26Z） | data slope 5.60–7.56%、walk 26903/26825 tick |
| W37 interiors e2e | 180/180 | **180/180 PASS**（14:29:39Z） | w2/w4 sha16 绑当前；18 图写临时目录 |
| W39 layers e2e | 34/34 | **34/34 PASS**（14:32:03Z） | totals 1072 nodes / 50,951 tris / 6,696,376 B 一致 |
| spatialAssembly static | 21/21 | **21/21 PASS**（14:20:20Z） | 复跑 inputs.worldV3Sha16=1a239c49（存档里是旧 85e15d7e） |
| validate-world v2/v3/v4 | PASS | **全 0 errors / 0 warnings** | layerCoverage: visual 79+1 delegated, collision/nav/gameplay/audio/hlod 全 80 |
| `npx tsc --noEmit` | PASS | **exit 0** | — |
| unit（W41 改测试后，14:30） | — | **1104 tests / 1096 pass / 0 fail / 8 skipped / exit 0** | 8 skip = 6 个 `W41 RETIRED` + 2 个旧 skip |
| 被排除的 unit 5 套件 | — | **37/37 PASS** | footIK 13 / w36Content 6 / w40Living 11 / avatarRobe 4 / panoW14Copy 3 |

### 0.2 仍红 / 未闭环（14:32 时点）

- **gates 全是旧快照**：`evidence/*-gate-report.json` 仍为 2026-12-21T03:12Z、`snapshot` 指 world **2012082d**（不是 4b4daf39）。只读复跑 14:22：**C = NOT_PASS / exit 1**（3 PASS / 2 FAIL / 5 NOT_DONE，7 active）、**D = NOT_PASS**（0 PASS / 3 FAIL / 5 NOT_DONE）、**E = NOT_PASS**（0 PASS / 0 FAIL / 4 NOT_DONE）、**F = NOT_PASS**（1 PASS / 0 FAIL / 5 NOT_DONE，32/37 checks）、**B1 = 18/29（11 fail）**。W41 正在重绑，完成后应重跑。
- **`npm run world:validate` 第二步炸**：`validate-world` v2/v3/v4 全 PASS 0/0，但链上的 `validate-collider-proxy.mjs --allow-non-v1 --qa` → **exit 1，3,145 errors / 76 warnings**（source_unknown 等，union collider 旧契约不兼容）。→ **`npm run check` 现在不可用**。W39 README 已自述（“pre-existing 3,145 errors”）。
- **unit 在 W41 改测试前（14:21）是红的**：1104 tests / **1079 pass / 23 fail** / 2 skipped。23 fail 大多是 hash pin / 旧 collision 语义 / 数字 pin（见 §2 W42-01），W41 在 14:24–14:30 重新 pin 后转绿；但 **6 个 b2CollisionAdoption 测试被 `skip` 退役**（无新等价单测；引用的 `docs/plans/PANORAMA-W41-REBIND.md` 当时还不存在）。
- **旧 world sha16 断链**：W31/W33/W39 的 summary/README、W35 e2e `world.sha256` 等仍写 W37 之前的旧 sha（995c82b8 / 85e15d7e / 1f4359bf / fcabdaad…）。W37 加 interiors 后 `world.v2/v3/v4` 的 sha16 已变，**只有 contentHash 4b4daf39 不变**——而 W31/W32/W33/W39/W40 的 e2e 只绑 contentHash（W31/32/33/39 的现存 evidence 还早于 W37 apply / 最终 app）。
- **W36 的“支线 2→10 / 密度 7.78 / POI 259”是数据级（ledger）**：`src` 里 **0 处引用 `w36-route-life`**；app 只 merge c-slice / extend / d-mainline / w37 内容（`app.ts:98,108-110`）。W36 文档自己也写「未接 app runtime」→ **可玩支线仍只有 c-slice 2 条 + W37 1 条 = 3**（W36 8 条不可玩）。20/20 门洞是 **数据 + 静态 union probe**，不是走测；桥 2/2 同样静态且 rail 未建。
- **W38 foot-ik = opt-in / default OFF**（`?footik=1` 才开）；证据无 world/app hash；它的 unit 13 条不在 `test:unit`。
- **14:32 仍无法声称 Wave1/2 literal 通过**：gates 未重绑 + W36 未接线 + 门洞/桥只有静态 probe + W38 默认关。

**总评**：W31 世界 union 重构与 W31–W40 的“可执行证据”总体真实、可复跑（我复跑的 5 项 e2e + 2 个静态 validator 全部与声称一致，没有发现伪造 PASS）；但「Wave1/2 完成」当前只能读作 **“交付已落盘，W41 未重绑、字面验收未完成”**。

---

## 1. 快照与复跑方法

### 1.1 当前对象（14:20–14:32 +08）

| 对象 | 值 |
|---|---|
| `public/data/world.v2.json` | 964,220 B · sha16 `bee255f5b77df3e4` · schema `world.v2` · contentHash `4b4daf39ae2ba9f6` |
| `public/data/world.v3.json` | 1,510,694 B · sha16 `1a239c49203c6118` · contentHash 同上 · attractions 26 |
| `public/data/world.v4.json` | 1,510,694 B · sha16 `e66f07b21d4737ed` · contentHash 同上 |
| `world-src/spatial/walkable-union.json` | 123,125 B · sha16 `f1969be5757e2231` · contentHash `790d038a56d15c2f` · 80 chunks · 2,753 proxies / 503,725 tris / 18,393,186 B |
| `world-src/spatial/spatial-graph.json` | 223,642 B · sha16 `da108afb87026914` |
| `public/data/generated/full-profile.json` | 3,712,988 B · sha16 `2ad6f730da7c47ac` · 22,246 rows / 6,249 steps / 15 stairSections |
| `world-src/route-stations.json` | 91,272 B · sha16 `184f6cc77d4e1904` |
| interiors（W37） | contentHash `04d58eb556847cac` · 6 cells / 6 portals / 24 anchors / 36 layers / 78 proxies |
| `src/game/app.ts` | 331,209 B · sha16 `c2f860f30101a9ed` · mtime 05:59:49Z |
| `src/main.ts` | 8,522 B · sha16 `0c3315101c4babee` |
| `package.json` | 10,164 B · sha16 `f590c4b40a023d4c` |

各 wave 的 mtime / generatedAt 关键时点（UTC）：W36 05:30 · W39 05:35 · W33 05:37 · W31 05:38 · W32 05:48 · W35 05:58 → **app.ts 05:59:49** → W37 world apply **06:04:34** → W38 06:04:35 → W40 06:10:46 → W37 e2e 06:14:18 → W34 e2e 06:17:33。

### 1.2 我复跑的方式（不写 evidence）

- 把 5 个 e2e（W31 / W32 / W33 / W37 / W39）复制到 `.tmp/w42-review/*-rerun.mjs`，把 `ROOT` 改成绝对路径、`OUT` / `SHOT(S)` 改到 `.tmp/w42-review/` 后运行；效果=同测试同 4180 dev server、不触碰 `evidence/`。
- 只读命令：`validate-spatial-assembly --report %TEMP%`、`validate-world --world … --report %TEMP%`、`validate-collider-proxy --allow-non-v1 --qa --report %TEMP%`、`validate-{c,d,e,f}-gate`（无 --report）、`validate-b1-gate --json`；`npm run test:unit`（stdout 落 `.tmp/w42-review/unit*.log`）；`npx tsc --noEmit`。
- **未复跑**（时间预算内）：W34 51/51、W35 81/81、W38 40/40、W40 66/66 的完整 e2e；W36 的 3 个 audit 脚本；B6 gate（会跑 live unit/typecheck）。这些只做了 evidence 静态对账（§2 标注）。

### 1.3 复跑结果明细

```text
W31 spatial e2e rerun      PASS 87/87   (generatedAt 06:28:30Z; worldContentHash 4b4daf39; 0 console/page)
W32 gongbei e2e rerun      PASS 9/9     (06:28:48Z; world 4b4daf39; injected:false)
W33 slope e2e rerun        PASS 22/22   (06:29:26Z; worldContentHash 4b4daf39; walk fwd 26903 / rev 26825, 0 ungrounded)
W37 interiors e2e rerun    PASS 180/180 (06:29:39Z; w2sha16 bee255f5b77df3e4 / w4sha16 e66f07b21d4737ed)
W39 layers e2e rerun       PASS 34/34   (06:32:03Z; totals: 80 cells / 1072 nodes / 50951 tris / 6696376 B)
validate-spatial-assembly  PASS 21/21   (worldV3Sha16 1a239c49 after rerun)
validate-world v2/v3/v4     exit 0       errors [] warnings []  (layerCoverage allDelivered=true, nullSlots=1 delegatedVisual=1)
validate-collider-proxy    exit 1       3145 errors / 76 warnings (legacy collider-proxy-v1 vs union)
npx tsc --noEmit            exit 0
npm run test:unit @14:21    exit 1       1104 tests / 1079 pass / 23 fail / 2 skipped   (W41 改测试之前)
npm run test:unit @14:30    exit 0       1104 tests / 1096 pass / 0 fail / 8 skipped    (W41 改测试之后)
excluded unit suites        exit 0       37/37 pass (footIK 13, w36Content 6, w40Living 11, avatarRobe 4, panoW14Copy 3)
validate-c-gate (readonly)  exit 1       NOT_PASS literal; 3 PASS / 2 FAIL / 5 NOT_DONE; 7 active; health 4P/9W/7F
validate-d-gate (readonly)  exit 1       NOT_PASS literal; 0 PASS / 3 FAIL / 5 NOT_DONE; 8 active
validate-e-gate (readonly)  exit 1       NOT_PASS literal; 0 PASS / 0 FAIL / 4 NOT_DONE; 4 active
validate-f-gate (readonly)  exit 1       NOT_PASS literal; 1 PASS / 0 FAIL / 5 NOT_DONE; 5 active; 32/37 checks
validate-b1-gate (readonly) exit 1       18/29 pass, 11 fail
```

复跑产物：`.tmp/w42-review/{w31,w32,w33,w37,w39}-e2e-rerun.json`、`excluded-unit.log`、`unit-2.log`。

---

## 2. Findings

### W42-01 · BLOCKER · 当前不是全绿：gates 仍指旧 world；`npm run check` 链断；unit 刚被 W41 重 pin 过

**14:22 只读复跑（当前 4b4daf39 / app c2f860f3 快照）**

| gate | 存档（03:12Z，world 2012082d） | 只读复跑 | 备注 |
|---|---|---|---|
| C | PASS waiver-aware · 5P/5 waived · health 13P/7W | **NOT_PASS literal / exit 1** · 3 PASS / 2 FAIL / 5 NOT_DONE · 7 active · health 4P/9W/7F | waiver 未生效（blockerIds 对不上） |
| D | PASS waiver-aware · 5P/3 waived | **NOT_PASS** · 0 PASS / 3 FAIL / 5 NOT_DONE · 8 active | design/runtime 都 NOT_DONE |
| E | PASS waiver-aware · 1P/3 waived | **NOT_PASS** · 0 PASS / 0 FAIL / 4 NOT_DONE · 4 active | — |
| F | PASS waiver-aware · 2P/4 waived · 37/37 | **NOT_PASS** · 1 PASS / 0 FAIL / 5 NOT_DONE · 32/37 checks | — |
| B1 | PASS 29/29（03:11Z） | **18/29, 11 fail** | W39 README 已自述 |
| B6 | PASS waiver-aware 24P/5 waived/4 adv（03:12Z） | 未复跑 | 旧 world 快照 |

- **存档 gate 报告的 snapshot 全部指 2012082d（W23–W30 时期），无一提 4b4daf39 或 c2f860f3**；`docs/gates/*-status.md` 也仍是 11:12 +08 的旧版。
- **`npm run world:validate` 不可用**：`validate-world` 三份 0 errors / 0 warnings（我复跑 exit 0），但 package 脚本链的第二步 `validate-collider-proxy.mjs --allow-non-v1 --qa` → **exit 1，3,145 errors / 76 warnings**（例：`source_unknown` — sourceId `guandimiao-tree-trunk-w8`、`street-c-mainline-2026` 不在 `world.v2.sources[]`；union collider 的 `trimesh` schema/budget 也不被旧 validator 接受）。W39 README“未做完/handoff”已自认这一点。→ `npm run check`（typecheck → world:validate → unit → check:b1 → b6:camera）当前会挂在第二步。
- **`npm run test:unit` 在 W41 改测试前是红的**：14:21 实测 **1104 tests / 1079 pass / 23 fail / 2 skipped / exit 1**。23 fail 分布：`b2CollisionAdoption` 6 · `b4Navigation` 4 · `navGraph` 3 · `npcWalker` 2 · `pwa` 2 · `worldDatabase` 2 · `hikeMergeWiring` 1 · `landscapeBackdropVeg` 1 · `npcRuntime` 1 · `streetCMainline` 1。
  - 多数是 hash / 数字 pin 过时：`worldDatabase.test.mjs:21` 期待 2012082d 得到 4b4daf39；`pwa.test.mjs:136` street bytes 期望 15,275,467 实得 15,547,136；`npcWalker.test.mjs:374` 326,623 !== 326,626；`npcRuntime.test.mjs:106` 10887.407 != 10887.502；`b2CollisionAdoption` 旧 896-proxy/14,442-row 语义（`12972 !== 14442`）与 union 覆盖后的 collision 不符 → 18 validation errors。
  - 两条不像是单纯 hash pin：`hikeMergeWiring.test.mjs:94`「deep link waits for streamed coverage」、`landscapeBackdropVeg.test.mjs:577`「app.ts missing: this.roadside.tick(this.lastS)」。W41 在 14:28 把前者对齐到 `await this.zone.ensureCoverage?.(targetS, this.player?.feet)`（app.ts:6615 实际存在）、后者对齐到 `this.roadside.tick(this.streamAnchorS())`（app.ts:2376 实际存在）→ 看起来是对齐当前 app 的旧断言，不是掩盖。
- **W41 14:24–14:30 已改测试**：14:30 复跑 unit → **1104/1096 pass/0 fail/8 skipped/exit 0**。8 skip = 原 2 + **6 个 `b2CollisionAdoption.test.mjs` 以 `{ skip: "W41 RETIRED …" }` 退役**（行 141/389/463/486/630/679）。退役理由写「superseded by W31 union（validate-spatial-assembly 21/21, pano-w31 87/87）… see docs/plans/PANORAMA-W41-REBIND.md」——**该文件当时不存在**；且我未看到等价的 unit 级新断言（`b2CollisionAdoption` 只是加 skip；新增的 union 覆盖在 e2e 与 validate-spatial-assembly）。
  - 这是“旧断言 retire”合规性的关键检查点：需要 W41 写出等价新断言/明确列出被放弃的断言（collision-proxy-v1 的 schema、bake 确定性、validator CLI、G2 行级校验都没了）。**不能只 skip 了事**。
- W41 仍未停（14:32 时还在写 evidence `b-full-route-probe.json` 等）→ 上述 gate/unit 数字会变。**重绑完成后必须按 §6 复验**。

### W42-02 · HIGH · world sha16 断链：“FINAL” 的 Wave1/2 证据仍绑 W37 之前的旧 sha；e2e 只绑 contentHash（4b4daf39 不变）

W37 在 world 顶层加 `interiors` 后，**routes/contentHash 没变（4b4daf39）但 world 文件 sha16 变了**（`bee255f5/1a239c49/e66f07b2`）。W37 doc 也承认「旧证据里绑旧 sha16 的需 W41 重绑」（`PANORAMA-W37-INTERIORS.md:80,154`）。当前仍 stale 的：

| 位置 | 旧值 | 当前值 |
|---|---|---|
| `evidence/pano-w31/summary.json` `hashes.worldV2Sha16/V3/V4` | 995c82b8 / 85e15d7e / 1f4359bf | bee255f5 / 1a239c49 / e66f07b2 |
| `evidence/pano-w31/spatial-assembly.json.inputs.worldV3Sha16` | 85e15d7e0359701a | 1a239c495…（我复跑的输出是这个；21/21 仍 PASS） |
| `docs/plans/PANORAMA-W31-WORLD-V4.md:6` 的“后记”与 `:202` | v2 sha 995c82b8 / 692,551 B | bee255f5 / 964,220 B |
| `evidence/pano-w33/w33-final-hashes.json`、`README.md` | 995c82b8 / 85e15d7e / 1f4359bf | 同上 |
| `evidence/pano-w39/summary.json`、`README.md` | 995c82b8 / 85e15d7e / 1f4359bf | 同上 |
| `evidence/pano-w35/pano-hike-merge-e2e.json.world.sha256`（+ README） | fcabdaad…（v2）；doc 写 v3 60ac0cc1 / v4 4d9fae53 | bee255f5…；1a239c49 / e66f07b2 |
| `evidence/pano-w36/README.md` 开头 | contentHash b377130b（W36 时点） | 4b4daf39 |

- **Freshness**：W31 e2e 05:38:50Z、W32 05:48:58Z、W33 05:37:18Z、W35 05:58:07Z、W36 05:30Z、W39 05:35:33Z 都早于最终 `app.ts`（05:59:49Z）；也早于 W37 world apply（06:04:34Z）。只有 W38 06:04:35、W40 06:10:46、W37 06:14:18、W34 06:17:33 在 app 改动后。
- **app 绑定**：只有 W34 的 evidence 写 `app.ts c2f860f3…` + `srcBinding.digest 0e42e2c7…`（117 文件）；W37 只绑 w2/w4 sha16；W31/W32/W33/W35/W38/W39/W40 的 evidence **没有任何 app sha**。W38 连 world hash 都没有。
- **重要含义**：由于 `contentHash = sha16(JSON.stringify(routes))` 在 W37 前后不变，**W31/W32/W33/W39/W40 的 e2e 即使 world 文件已换（加了 interiors）也会“通过”**——它们写的 `worldContentHash: 4b4daf39` 不是文件绑定。要证明“在当前 world 文件上跑过”，必须绑 **sha16/bytes**（W37/W34 的做法）或 W41 重跑。
- 我复跑的 W31/W32/W33/W37/W39 五份都在当前文件上 PASS（所以这些 claim 现在是真的），但**存档原 evidence 的 sha 绑定仍是旧值**——审计里要把“原证据”与本轮“复核重跑”分开引用。

### W42-03 · HIGH · W36 的「支线 2→10 / 密度 7.78 / 259 POI」是数据级，玩家看不到：app 没接 W36 内容

- `world-src/gameplay/w36-route-life.content.json`：8 quests (`w36.side.*`) / 297 interactions / 267 codex；`w36-density-ledger` 769 点 / 7.78 per 100m / 0/393 窗 <3（`evidence/pano-w36/content-density-final.json`，我读得 totalPoints 769、per100mMean 7.78、minWindowCount 3、below3Windows 0、pass true — 数字与文档一致）；proxy 364 / 3.68 / below3 0。
- **没接 runtime**：`rg w36 src/` = 0 命中。`app.ts` 的 gameplay 内容只 import `c-street-slice.content.json`、`c-slice-extend.json`、`d-mainline.content.json`、`w37-interiors.content.json`（`app.ts:35,98,108-110`）；W36 自己的 doc 也写「未接 app runtime——玩家当前跑 mainline 还看不到这 8 条支线与 POI」（`PANORAMA-W36-CONTENT.md:21-23,221`）。
- **可玩支线数**：c-slice = `cslice.side.tea` + `cslice.side.market`（2）；W37 = `w37.side.inners`（1）→ **3**。W36 的 8 条 + 297 交互不在任何 GameplayController。→ 计划硬指标「支线 ≥10」（ONE-TAISHAN-V2 §4）只在数据账本成立，**字面未达**。
- **W39 的 gameplay layer 不是接线**：`streamerLoaders.ts:215-232` 的 gameplay loader 只存 `{cellId, nodes: count}`，不喂给 GameplayController / quest 系统；`routeRuntime.ts:240-241` 只把 `ensureLayers` 暴露为 `__w39Streamer` debug API（`app.ts` 不调用）。`world.v2` gameplay 层 1072 nodes/749 contentRefs 是索引数据。
- **门洞 20/20 不是走测**：`evidence/pano-w36/portal-clearance.json` counts = total 20 / pass 20 / `streetAudited:4`、`unionStaticProbe:16`、13 个离路线 16–314m、5 个无净宽净高；W36 doc 明确「20/20 = 数据 + 静态 union probe；不是 20/20 走测」（`PANORAMA-W36-CONTENT.md:14,170`）。桥 `route-bridges.json` counts total 2 pass 2（云步桥面 + 经石峪漱玉桥“示意”），**rail 0**、非 walk。
- **结论**：W36 的 PASS 是 “design-level 内容 + audit”；ONE-TAISHAN-V2 §4「内容数量是硬指标…不能以 waiver 收尾」→ 在缺 runtime 接线、缺 20/20 走测/桥 rail 的情况下不能签「达标」。建议：接 W36 content 到 d-mainline/GameplayController（+ W36 node → interactions）并 e2e 一条 `w36.side.*` 从接取到完成，或标 NOT_DONE。

### W42-04 · MED · W38 foot-ik 是 opt-in（default OFF），且 evidence 无 world/app 绑定

- W38 文档：`状态：opt-in / default OFF（?footik=1 可用；默认保持 W38 之前路径）。lead 决定 2026-12-21：默认切换待独立视觉评审后再议`（`PANORAMA-W38-FOOTIK.md:4,8,13`）。e2e 40/40 PASS（`A` 默认 OFF 回归 + `?footik=1`）。
- `evidence/pano-w38/footik-e2e.json` **没有任何 `4b4daf39` / sha / hash 字段**（search 0）→ 这份 06:04:35Z 的 evidence（恰在 W37 apply 06:04:34Z 之后 1.5 s）无法绑定到 world/app 版本；我在当前 app 上未复跑它。
- `footIK.test.mjs` 13 条 **不在 `test:unit`**，只由 `pano:w38:unit`（`pano:hike:unit` 也含）单独跑；我跑 → 13/13 PASS。
- 复跑/接受含义：功能“可用（opt-in）”，但“脚部 IK 可用”作为默认体验字面未达；lead 已另作决定，应作为显式 carry-forward 记，不算默认通过。

### W42-05 · MED · unit 总账：37 条新/旧单测在 `test:unit` 之外；6 条 RETIRED 无等价 unit；2 个旧 skip 仍在

- `tests/unit` 62 个文件，`package.json:21` 的 `test:unit` 列 57 个 → 5 套件 **37 tests 不在 test:unit**：`footIK.test.mjs`（13）、`w36Content.test.mjs`（6）、`w40Living.test.mjs`（11）、`avatarRobe.test.mjs`（4）、`panoW14Copy.test.mjs`（3）。我单独跑这 5 个 → **37/37 PASS**。
- `w36Content` / `w40Living` 没有任何 npm script（只能手敲 README 的 `node --experimental-strip-types --test …`）；`footIK` 只在 `pano:w38:unit` / `pano:hike:unit`。→ 文档里「W36 unit 6/6」「W40 unit 11/11」「W38 unit 13/13」不在标准 `test:unit` 总账，`npm run check` 不会覆盖它们。
- 2 个旧 skip 仍在（`b2CollisionAdoption.test.mjs:591,635` legacy G2 / S4 mixed）；W41 之后 `skipped` 8 = 2 + 6 RETIRED。
- 建议：把 37 条并入 `test:unit`（或一个 `test:unit:all` 脚本并进入 check）；6 个 RETIRED 给出等价 union 断言或写进 W41-retire 记录。

### W42-06 · MED · W31 的文档数字 / 诊断与它的 e2e 证据不一致（不影响 PASS 结论）
- `docs/plans/PANORAMA-W31-WORLD-V4.md:39` 写「66 roundtrip; **69 corner**; 10 gate×双向」；e2e 证据的 check 是 `corner.stress72`，`samples.corners.length = 72`，24 个唯一 corner `s`（含 287.7 > 284；实际是 24×3=72，不是 23×3=69）。文档 §6 的「23 corners × … = 69」已过时（代码 `CORNERS.filter(s => s > 284)` 留了 287.7）。
- `tests/pano-w31-spatial-assembly-e2e.mjs:109` 的诊断字段 `loaded: !!(streamer.loaded.includes(s === 0 ? 'full-000' : undefined))` 对非 0 的 s 永远为 false（samples 里除了 full-000 全部 `loaded:false`）。**该字段不参与 `ok`**（`ok` 用 grounded/fall/stuck/adv；unionDocs 用 `dbg.unionDocIds`），所以不是 false pass，但会让读 evidence 的人误读。
- 同类的 prose / evidence 小差：W31 文档 `23 corners` / 69 已在 e2e 修后未回写；W39 doc 的 `34/34` 与 evidence 一致（我复跑 34/34），`30/30` audit 与 evidence checks 30 一致；W37 `182/182` static 与 evidence checks 182 一致。

### W42-07 · MED · 「六层完整 / 默认流式」语义：data-level 80/80，但 requiredLayers 仍是 collision+navigation，gameplay/audio/hlod 只靠 debug `ensureLayers` 加载
- `world.v2.routes[*].streaming.requiredLayers` 仍为 `["collision","navigation"]`（我读当前 world 确认）。`world.v2` 的 `layerCoverage`：visual 79 + delegated 1（full-000，由 daimiao landmark 负责）、collision 80、navigation 80、gameplay 80、audio 80、hlod 80 → `allDelivered:true`、`nullSlots:1`。**六层是数据层齐全，不是默认流式加载全部六层**。
- 运行时装载口：`routeRuntime.ts:240-241` 把 `ensureLayers` 挂在 `globalThis.__w39Streamer`（debug API）；W39 e2e 里每 cell 调它（full 66 3560 ms）。`streamerLoaders.ts:215-232` 的 gameplay loader 只 `w39State.gameplay.set(cellId,{cellId,nodes})`，不驱动 gameplay；audio loader 记录 musicSection/guideStations；hlod loader 建 mesh 但默认 hidden（`setHlodVisible` 才开）。
- 这是 W39 doc 自己写明的限制（README「Not done / handoff」4）；W42 仅提醒：在别的审计/汇报里不要把“六层 80/80”说成“默认加载/玩法已接”。

### W42-08 · LOW · 未复跑项与证据强度（时序/时间预算）
- **未复跑**：W34 51/51（evidence 有 app c2f860f3 + world sha16 当前 + srcBinding digest 0e42e2c7；可信度最高）、W35 81/81（evidence 有旧 world sha）、W38 40/40（无 hash 绑定）、W40 66/66（contentHash 绑定；`anchor sha f9b48582`）、W36 的 3 个 audit。它们只做了 evidence 数字对账（与 doc 一致），没在本轮重跑。
- W34 对账：`51/51`、`passed=51`、`total=51`、`ok=true`；`world.contentHash 4b4daf39`、`worldV2Sha16 bee…`、`worldV3Sha16 1a23…`、`worldV4Sha16 e66…`、`app.ts c2f860f3`、`srcBinding.digest 0e42e2c7…` → 该份是 W37/W40 之后的最终快照，可引。
- W40：66/66，`worldContentHash 4b4daf39`，`generatedAt 06:10:46Z`（在 W37 apply / app 之后），但**无 sha16/app 绑定**；doc 自述 FPS 仅 headless 观测、不作硬门。
- W35：81/81、`generatedAt 05:58:07Z`（早于 app 05:59:49Z 与 W37 06:04:34Z）；`world.sha256 fcabdaad…` 是旧 world.v2。**W41 前不可当作当前绑定证据**。
- W32 / W33 / W31 / W39 我已经在当前 snapshot 上复跑 PASS（见 §0.1），它们的原 evidence 绑定问题见 W42-02。

### W42-09 · LOW · 旧 gates / waivers 在 V2 下只能算历史；“W41 重绑”不是把旧绿当新绿
- 旧 C/D/E/F/B6/B1 报告的 `snapshot` 是 2012082d（03:12Z）；现在读他们是 stale。**旧 waiver 的 blockerIds 对不上当前 literal blockers → fail-safe 回 literal NOT_PASS**（我 14:22 复跑 C/D/E/F 时 waiver 均未生效）。ONE-TAISHAN-V2 §1.2 明确「旧 gates 证据仅作历史…新 world v4 schema 与新的验收可以推翻旧 hash 链」。
- W41 重新生成的 `C/D/E/F/B6` 如果又要 waiver：① 只能按 W41 当时 literal blockers 精确重建 scope（validator 会验），② 不要用旧 owner 授权把新 blockers 静默 waive；按 V2，新验收应以 W42 的 Wave1/2 指标 + 新证据为准。
- B2 legacy QA（`evidence/b2-collider-qa-canonical.json`）与 `validate-collider-proxy` 对 union 已不适用（3,145 errors）；旧 B2「896 proxies」叙述也过时 → W41 要明确 retire 还是重建 union QA。

---

## 3. ONE-TAISHAN-V2 Wave1/2 硬指标逐项判定（截至 14:32）

| 指标（计划） | 当前 | W42 判定 |
|---|---|---|
| W31 80/80 可走 / 0 void / 0 fall/stuck / 0 夹缝 / 默认 free-roam / 无旧边界阻挡 | e2e 87/87 复跑 + static 21/21 复跑；union 2,753 proxies / 503,725 tris；80 chunks | **PASS（复跑）**；W41 需重绑 sha |
| W32 从日观峰平台走/跳到石顶，站 120 tick grounded，不穿石 | 9/9 复跑（climb 281 tick → 1537.98；stand 120/120；solid maxY <1535） | **PASS（复跑）** |
| W33 s694.1–1677.3 斜上坡 4–9%、+64.7m、无平段、不新增 stair | 22/22 复跑（5.60–7.56%；走 26903/26825 tick；6/6 visual） | **PASS（复跑）** |
| W34 26/26 站覆盖 / ready 后启动 / 跳过暂停不锁输入 | 51/51 evidence 带 app sha + 当前 world sha（未复跑） | **证据可信，待 W41 复跑确认** |
| W35 #/hike 融合 / 旧站不改 / 同世界 | 81/81 evidence（05:58Z，旧 world sha；未复跑） | **待重绑 + 复跑** |
| 密度 ≥3/100m | ledger 769 点 7.78 / proxy 3.68、0/393 <3（数字核实） | **数据级 PASS；未接 runtime → 字面未达** |
| 支线 ≥10 | 数据 10（c-slice 2 + w36 8）；**可玩 3**（+w37 1） | **字面 NOT DONE**（W36 8 条未接） |
| 内景 5–8 | 6 个 / 180/180 复跑 | **PASS（复跑）** |
| 门洞 20/20 | 20 行数据 + 20 静态 union probe；4 street-audited、16 static；非走测 | **部分（数据级）** |
| 桥覆盖全部 route bridge feature | 2/2 静态 deck probe；云步桥 + 经石峪漱玉桥（示意）；rail 0 | **部分（静态）** |
| 脚部 IK 可用 | 40/40（?footik=1）；default OFF | **可用（opt-in）；默认未启用** |
| 80 cell gameplay/audio/hlod 非 null | 80/80/80（visual 79+1 delegated）；e2e 34/34 复跑 | **数据 PASS；默认加载只 collision+nav** |
| W40 living 6 hero / 动态 audit | 66/66 evidence，6 hero shots；未复跑 | **证据在，待复跑** |
| 性能仍实测（不设硬门） | W40 headless 86.7 vs 97.4 fps；明确不作硬门 | 只作记录 |

**W42 总判定**：Wave1「世界重构与自由行动」= 核心可复跑通过（W31/W32/W33 + W37/W39 复跑）；Wave2「内容、建筑与游玩」= 部分：内景/层/living 有证据，**W36 的支线/门洞/桥/W38 默认启用未字面达标**。W41 重绑与上述接线完成之后才能签 Wave1/2 完成。

---

## 4. 诚实 / 做得好的地方

1. **没有发现伪造 PASS**：我复跑的 W31 87/87、W32 9/9、W33 22/22、W37 180/180、W39 34/34 与存档一致；spatial-assembly 21/21、validate-world 0/0 复现。新 e2e 里没有 `check(..., true)` 空转（grep 0）；断言有实际数值（climb y、ticks、grounded、tris、nodes）。
2. **W31 union 的静态审计强**：21 checks 覆盖 structure/anchor/ground/terrain/seam/portal/overlap；我复跑 21/21 通过。
3. **W37/W39/W40 的限制写得诚实**：W39「B1 gate 未重绑 … 3145 errors … requiredLayers 仍是 collision+nav …」；W40「FPS 为 headless/共享机噪声不作硬门」「NPC 仍在红门街市」；W36「未接 app runtime / 非 20/20 走测」都白纸黑字（这也是我能在审计中直接引用的原因）。
4. **W34 绑定最强**：app sha + world sha16 + src digest；W37 e2e 绑 w2/w4 sha16。可以作为“什么才算绑定”的模板。
5. **W41 的修法总体对路**：把 hash pin 重绑、把两条 app-wiring 断言对齐到实际 app 代码（不是硬改阈值）；对 6 条 union 后失效的旧 collision 单测采用显式 `W41 RETIRED` 标注而不是删掉。仍需补 doc/等价位。

## 5. 给 W41/lead 的复验清单（W41 完成后逐项打勾）

1. [ ] `docs/gates/{C,D,E,F}-status.md` + B6/B1 报告 generatedAt 晚于 W41 最后改动；`snapshot.worldV2` 的 sha16 = bee255f5 / v3 1a239c49 / v4 e66f07b2，contentHash 4b4daf39，app c2f860f3。
2. [ ] 只读复跑 C/D/E/F/B6/B1 + B2 QA + panorama gate：确认 verdict / literalVerdict / health 完整，没有新增未 waiver 的 FAIL；旧的 waiver 范围按当前 literal blockers 重新对齐（不是扩大）。
3. [ ] `npm run check` exit 0（含 `validate-collider-proxy` 那步：retire or union-aware），`npm run test:unit` exit 0（skip 8 → 说明 6 RETIRED + 2 legacy）；excluded 37 tests 纳入或列入总账。
4. [ ] `docs/plans/PANORAMA-W41-REBIND.md` 存在：6 条 retired 的等价新断言/被放弃范围写清；旧 gate 数字/waiver 只作历史。
5. [ ] 重跑或重绑 W34/W35/W38/W40；e2e 记录 `world` sha16 + `app.ts` sha；旧 sha 摘要（995c82b8 等）、旧 document 数字清掉或标历史。
6. [ ] 决定并记录 W36 的 8 条支线/POI 是否接 app runtime（否则 W42 的「支线≥10」保持 NOT_DONE）；门洞 20/20 若要字面：补走测或降级口径。
7. [ ] W38 默认是否开（当前 opt-in）；W39 六层的 requiredLayers 是否升级（当前只 debug ensureLayers）。
8. [ ] 重跑 W42 §1.3 的复跑集，确认 CURRENT 全绿；然后把本审计 §3 的判定改成 PASS。

## 6. 附：我的复跑清单 / 文件（`.tmp/w42-review/`）

- `w31-e2e-rerun.mjs` → `w31-e2e-rerun.json`（87/87, 06:28:30Z）· `w31-e2e-rerun.log`
- `w32-e2e-rerun.mjs` → `w32-e2e-rerun.json`（9/9, 06:28:48Z）
- `w33-e2e-rerun.mjs` → `w33-e2e-rerun.json`（22/22, 06:29:26Z）· `w33-shots/`
- `w37-e2e-rerun.mjs` → `w37-e2e-rerun.json`（180/180, 06:29:39Z）· `w37-shots/`
- `w39-e2e-rerun.mjs` → `w39-e2e-rerun.json`（34/34, 06:32:03Z）· `w39-shots/`
- `unit-2.log`（W41 改测试后 14:30：1104/1096/0 fail/8 skipped）· `excluded-unit.log`（37/37）
- 复跑方式：只替换 ROOT→绝对路径、OUT/SHOT(S)→`.tmp/w42-review/`；测试断言原样不动。未写 `evidence/`。

_审阅结束 · 14:36 +08（06:36Z）· W41 仍在运行中，故本报告是快照而非终判。所有引用请带时点/快照。_

