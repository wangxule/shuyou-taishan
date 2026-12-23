# evidence/pano-w37 — W37 content-interiors (task-154)

6 个可进 hero 内景：`w37-hongmen-tea` 红门茶肆 · `w37-hutian-tea` 壶天茶寮 · `w37-yunbu-tea` 云步茶亭 ·
`w37-tianjie-inn` 天街客舍 · `w37-yuhuang-hall` 玉皇殿 · `w37-tangmoya-study` 唐摩崖·拓经书坊。

## 最终快照（W49 P1c FINAL · 4997064cd74b8e0d）

- world contentHash **4997064cd74b8e0d**（W49 P1c FINAL）；W31 union **0a86a610cf984450**（manifest ee401c17de3bd44d）；graph 25ab59c4d474125e · profile 2ad6f730da7c47ac · attractionsHash **ad9e1925a84a9366**
- world.v2 sha16 **e3bb50e0d4cd0036**（818,912 B）· v3 **bba552e5321ef8f7**（1,552,986 B）· v4 **01b2e7c389b3f044**（1,292,988 B）· attractions c98e5c6a · route-stations aa92bee9
- world.interiors contentHash **2d00039554336e45**（W49 P1b 迁址 + hongmen ramp；6 cells / 6 portals / 24 anchors / 36 layers / 49 gameplay nodes / 78 collision proxies）
- 6 interior cells 在 world.v2/v3/v4 顶层 interiors 里（kind interior，六层非 null，portal + anchors + contentHash）
- post-FINAL#3 stationSource sync：world.v3 sha → **50351566c02bc9f9**（内容 contentHash 4c379caa 不变；v2/v4/union/graph 不变；attractions 41e6cac4 / inventory 22665e73 / route-stations 085f24d4）。
- 历史：W37 交付时 contentHash 4b4daf39… / union 790d038a…；f6e2 → FINAL #3 4c37（W44 hairpin guard：full-061 回退 3 列 ramp）；d381 上 W44 wide ramp 曾让 hongmen 走不进（step-up down-cast 法线 0.59 < 0.6428），world-unify 在 7f3e 对 6 个 W37 interior chunk 回退 3 列 route-ground ramp，f6e2 为删 stale shoulder records 的最终修订。详见 doc §8A。

- W47 FINAL（step1 + step2）：LOD0 carve（13,745 tris）+ lod1/hlod carve（19 landmark，38 文件）+ terrain cap（3656 岩板）→ contentHash 797d387c；v3 f5a7a735 / v4 52f5e3b2 / attractions 14b43e27 / attractionsHash 4c1fafef / route-stations da8ed291；v2 c8f479e9。

- W49 P1b/P1c：**w37-hutian-tea 迁址 side +1→−1**（同 s 5457.435；W49 P1 的 hutian shell 曾盖住旧 room body 329/6720 hits）；**w37-hongmen-tea 门槛改缓坡**（step box → ~18° ramp b −1.5…−0.9，顶 240.30→240.45；W49 P1 后 ground 239.67 使 step-up normal 0.564<0.6428）；interiors 04d58eb5→cfd8e22d→**2d000395**；P1c FINAL 4997064c 复跑 e2e 180/180 / audit 182/182 / unit 9/9 / validate v2v3v4 PASS。

## 文件

| 文件 | 内容 |
|---|---|
| `summary.json` | 一页机器可读总结（hash / 每内景 / 检查数 / caveats） |
| `pano-w37-interiors-e2e.json` | 真浏览器 e2e **180/180 PASS**（~70 s）：6× walk-in → prompt → interactions → side/back wall → walk-out → evict → reload；0 console/page error |
| `static-audit.json` | 无浏览器 cleanroom 几何探针 **182/182 PASS**：门洞净宽/净高、depth path、墙/顶/家具 solid、union 无擦入（房体/approach/apron）、density、content、hlod |
| `build.json` | `build-w37-interiors.mjs` 输出：sites、floorY、steps、totals（4,698 visual tris / 632,440 B / 78 proxies / 96 hlod tris / 90 nav nodes） |
| `apply-report.json` | world.v2/v3/v4 前后 sha、contentHash 未变、interiors contentHash |
| `content-density.json` | W36 769 → **818** 点（+49）；393 窗 0 窗 <3、min 3；每内景 7–9 点 |
| `world-v2-validation.json` / `world-v3-validation.json` / `world-v4-validation.json` | `validate-world.mjs` 全层校验（含新 W37 interiors contract）v2/v3/v4 全 PASS |
| `unit-w37Interiors.log` | `node --experimental-strip-types --test tests/unit/w37Interiors.test.mjs` → **9/9 PASS** |
| `typecheck.log` | `npx tsc --noEmit` → EXIT 0 |
| `shots/w37-<key>-{approach,inside,door}.png` | 18 张：路线看门 → 进门后（带 G 交互提示 & 内景 toast）→ 门外回看 |
| `shots/contact-w37-e2e.png` | 18 张联系表 |

## 关键 e2e 结果（每内景）

- `walkedInThroughDoor`：teleport host.s 路线中心线 → fixedTick 朝门 → insideId 翻转（71–80 tick）→ end.y == floorY ±0.1，0 fall，grounded；
- `promptInsideAvailable`：inside 后出现 `int.w37.*` 可用提示（promptFilter 使其门外不显示）；
- `interact.*`：3 个免费互动 + 5 处 visit + take/turnin 全 ok → quest completed，18 w37 codex，`item.w37.visit_rubbing`，`w37.side.inners.done`；
- `sideWallBlocks`：150 tick 朝侧墙走 maxAbsA 1.44–1.45 ≤ aMax 1.86+0.12（且 ≥ aMax−0.45，确实走到墙）；`backWallBlocks` maxB ≤ bMax+0.12；inside 不变、0 fall；
- `walkedOutThroughDoor`：entry 锚点转身 34 tick 走出 → insideId null → inside flag 清、prompt 消失、audio interiorId 清；
- `releasedAndEvicted`：teleport host.s+30 → lease 释放 → 约 2–3 s 后六层全 false、`streamer.loaded` 不含该 cell；`reloadAfterEvict` 回去可再加载。

## 复现

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
node scripts\audit-w37-interiors.mjs
node --experimental-strip-types --test tests\unit\w37Interiors.test.mjs
$env:OPENWORLD_URL='http://127.0.0.1:4180'; node tests\pano-w37-interiors-e2e.mjs
```

数据/来源：`world-src/interiors/w37-interiors.design.json`、`world-src/gameplay/w37-interiors.content.json`、`world-src/content/w37-interior-density.json`。设计文档：`docs/plans/PANORAMA-W37-INTERIORS.md`。
