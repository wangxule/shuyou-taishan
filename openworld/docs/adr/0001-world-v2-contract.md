# ADR 0001 · world.v2 数据契约（阶段 A）

状态：接受。阶段：A。

## 决定

1. `world.v2` 是运行时唯一读取的世界 manifest；现有 `cells.manifest.json` 仍可由迁移脚本临时生成，但新运行时代码不得再依赖它。
2. A 阶段因为现有验证区是两段互不连续的世界，顶层使用 `routes[]`（每项 `id/title/sMin/sMax/guide/guideHash/cells[]`）。B 阶段将把两段合并到同一 canonical 御道路由；`routes[]` 的 schema 保留，便于多入口/支线，但一个世界以一条主 route 为准。
3. 每个 cell 必须有 `layers`：`visual`（若干 GLB 记录）、`collision`（碰撞数据 URL 或内联 spec）、`gameplay`、`navigation`、`audio`、`hlod`。A 阶段允许 gameplay/navigation/audio/hlod 为 null（明确 null ≠ 已实现），但必须有字段与校验。
4. 每个资源记录包含 `url`（相对 `public/data`）、`bytes`、`sha256`（截 16 或完整）、`schemaVersion`。cell 的 `contentHash` 由层记录哈希稳定计算。
5. 字段来源/置信度/许可进入 `world-src/sources.json` 与 `world-src/provenance.json`；构建 manifest 的 `sources` 也会带 sourceId/confidence。A 阶段只覆盖当前使用数据。
6. `world.v2` 中不再出现散落的「区域字符串→特殊处理」。当前迁移保持 `street`/`stairs` 两个 route；`WorldDatabase` 统一读它，原有 zone 代码按 route id 选择 route 适配器，但不自己 fetch manifest。
7. 当前 collision 层的临时表示：街段是 per-cell OBB JSON + 从该 route 标准化 guide 派生的 ground strip；十八盘是 per-cell collision JSON（含 ground rows）。B 阶段会变为统一 `ColliderProxy[]` 合同。现在必须在层记录中明确 `format` 并保留现有验证。
8. 运行时 contentHash 必须匹配构建报告；加载器校验 schemaVersion，缺层或哈希不符时报明确错误，不默默运行。

## 数据流

`world-src`（作者/来源） → `scripts/build-world.mjs`（A 阶段仍由当前脚本执行，B 拆出 tools/world-bake） → `public/data/world.v2.json` + 层文件 → `WorldDatabase` → Streamer → Physics / Nav / Gameplay / Presentation。运行的物理/玩法状态不写回世界文件。

## 公共接口（A 阶段落点）

- `WorldDatabase.load()`：读 `world.v2.json`，验证 schema + 哈希，返回只读路由/ cell 索引。
- `WorldStreamer`（A 阶段从现有 street/stairs streamer 抽出公共类型与查询；B 做完整优先级/取消/重试实现）。
- `GameRoot` 状态机后续接管 `App`。A 阶段先加类型和构造边界，不改变可玩行为。
