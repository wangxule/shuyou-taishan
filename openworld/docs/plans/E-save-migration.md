# E-EXIT-2 · Save migration v1→v2、多槽、导入导出、校验/备份、IndexedDB adapter

> **任务**：task-82 · e-save-migration · 2026-12-20
> **性质**：实现 + 单测 + 浏览器 e2e；本文件不是 E gate signoff（E gate 由独立审计另判）。
> **新文件**：src/core/saveMigration.ts · src/core/saveStore.ts · tests/unit/saveMigration.test.mjs · tests/e-save-migration-e2e.mjs · docs/plans/E-save-migration.md · evidence/e-save-*（验证输出）
> **改既有**：src/core/saveService.ts（v2 facade，旧 API 不变）· 4 个既有单测里的 saveVersion === 1 字面断言 → 2 · package.json test:unit 追加 1 个文件
> **未改**：src/game/app.ts（e-npc-runtime 同时改 app.ts）· 既有 c-slice / d-mainline e2e 文件 · 既有 evidence/c-slice-e2e.json 等官方快照（未覆盖）
> **验证快照**：2026-12-20 10:51 +08:00，app.ts 最终快照 sha256 = b96b2f34cd478e99df5396af07a3af6ef682fcea4672149cd4fa8979d781ad86（10:46:24，e-npc-runtime 确认不再改；e2e 复跑前后未变）
> **机器可读汇总**：evidence/e-save-migration-report.json（文件哈希 / 验证计数 / 已闭环缺口 / 未宣称项）
> **未执行任何 git 操作**。

## 0. 结论

E-EXIT-2 审计缺口（docs/gates/E-status.md §2 E-EXIT-2 / §3.4 E-QA-4）中的存档项逐条落地：

| 审计缺口（E-status） | 本次交付 | 验证 |
|---|---|---|
| SAVE_VERSION=1，migrateSave 只认 v1 | **SAVE_VERSION=2**；v1 信封自动迁移 v2；未知/未来版本拒绝并给错误 | 单测 61/61；e2e migrat.boot.* 12 条 |
| localStorage 单槽 shuyou-ts.save.v1 | **多槽**：auto + slot-1/2/3 + 任意 slot-<id>；旧 key 仍是 auto 槽 | 单测；e2e migrat.slot.* |
| 无备份、损坏不能恢复 | **滚动备份环**（每槽 3 份）；主档损坏 → 自动读最新有效备份并回写 heal；损坏原文另存 corrupt key | 单测 6 条；e2e migrat.recover.* 5 条 |
| 无导出/导入 | **JSON 导出 bundle + 导入校验/迁移**，可导入任意槽 | 单测 5 条；e2e migrat.export/import.* 4 条 |
| 无校验 | 结构 schema 校验 + **fnv1a64 状态 checksum** + 迁移链校验；错误逐项定位 | 单测 validate* 5 条；e2e checksumValid |
| 无 IndexedDB | **IndexedDbSaveAdapter**（Promise KV）+ **IndexedDbSaveStore**（同槽语义）；无 indexedDB 时 isAvailable()=false 干净拒绝 | 单测 4 条（fake IDBFactory） |
| 无 E 存档回归 / e2e 无 migrat 检查 | **tests/e-save-migration-e2e.mjs：32/32 PASS**（真实 app + localStorage，检查名 migrat.*） | evidence/e-save-migration-e2e.json |

**回归（最终快照复跑）**：

| 验证 | 结果 | 产物 |
|---|---|---|
| npx tsc --noEmit | exit 0 | — |
| node --experimental-strip-types --test tests/unit/saveMigration.test.mjs | **61 / 61 pass**（约 0.24 s） | — |
| npm run test:unit | **759 / 759 pass，0 fail**（9.9 s） | — |
| npm run build（vite prod） | exit 0（1.32 s，dist 重建） | — |
| c-slice e2e（旧 e2e，未改；含保存/重载 26 条） | **308 / 308 PASS** | evidence/e-save-c-slice-e2e.json（sha 518a1722bb9463b1） |
| d-mainline e2e（旧 e2e，未改；含 reload 16 条） | **450 / 450 PASS** | evidence/e-save-d-mainline-e2e.json（sha 0e01efcf09f585e2） |
| e-save-migration-e2e（新增） | **32 / 32 PASS** | evidence/e-save-migration-e2e.json（sha e67390a58c11457b） |

## 1. 依据

- docs/development-plan.md:167（E 门退出）：所有对话/任务/商店/收集/**Save migration 回归通过**。
- docs/development-plan.md:210（§5.2 故障与边界）：**存档损坏/旧版本/配额满/无痕模式/跨版本**必须有测试：备份读取、迁移失败回退、导出恢复提示，**不静默清进度**。
- docs/gates/E-status.md §2 E-EXIT-2 / §3.4 E-QA-4：SAVE_VERSION=1 仅 v1；单槽；无 IndexedDB/备份/导出导入；e2e 中 migrat 0 条。
- docs/plans/C-slice-integration.md：v1 兼容四字段 flags/stamps/inventory/quests + 可选 gameplay/timeWeather/npcSchedule 的加性约定。

## 2. 版本策略：为什么可以升 v2 又不破 e2e

旧 e2e（c-slice / d-mainline）有两处直接读 localStorage：

~~~js
JSON.parse(localStorage.getItem('shuyou-ts.save.v1')).state.npcSchedule
JSON.parse(localStorage.getItem('shuyou-ts.save.v1')).state.timeWeather
JSON.parse(localStorage.getItem('shuyou-ts.save.v1')).state.gameplay.counters['wallet.coin']
~~~

因此本次**不改 key、不改 state 形状**，只升信封版本：

| | v1（旧） | v2（今） |
|---|---|---|
| 位置 | localStorage['shuyou-ts.save.v1'] | **同一 key**（auto 槽） |
| 信封 | { saveVersion:1, savedAt, reason, state } | { saveVersion:2, schema:'shuyou-ts.save', savedAt, reason, state, checksum, migrations } |
| state | 四兼容字段 + 可选 gameplay/timeWeather/npcSchedule | **同上原样** + stateVersion/saveId/createdAt/revision |
| 旧读者 | — | 读 .state.* 的 e2e 继续通过（已复跑 308/308、450/450） |

- 旧 e2e 不读 saveVersion；4 个旧单测里断言 saveVersion === 1 的 4 行按新语义改成 2（语义变化是任务本身要求；见 §6）。
- **v1 信封仍被接受**：migrateSave() / SaveService.load() 遇到 v1 会迁移到 v2；load 时默认回写 heal（可 {heal:false} 关闭）。
- **未来版本拒绝**：saveVersion > 2 或 exportVersion > 1 → 明确错误（不静默丢进度、不尝试降级）。
- 新存档第一次写入即 v2（newSaveState 直接返回 v2 state；buildSaveEnvelope 为没有 v2 身份的 state 补身份）。
- **未知顶层 state 字段原样保留**（v1→v2 迁移、v2 校验、save 重写都不丢），供后续 E 内容 / e-npc-runtime 等加字段（本轮 e-npc-runtime 确认不新增 state 字段）。

## 3. v1 → v2 迁移规则（saveMigration.ts）

### 3.1 信封

- saveVersion: 1 → 2；schema → 'shuyou-ts.save'。
- savedAt：合法 ISO 字符串保留；缺失或非法 → '1970-01-01T00:00:00.000Z' + warning（旧行为是缺失时 epoch）。
- reason：字符串保留；缺失 → 'unknown'。
- migrations: [{ from:1, to:2, at: <now> }]（迁移时刻；同 lineage 后续 save 一直保留该记录）。
- checksum: 'fnv1a64:' + hash64(stableStringify(state))。
- 输入是 JSON 字符串时也接受（JSON.parse 失败 → errors 含 'invalid JSON'）；**从不抛出**，返回 {ok:false, errors, warnings}（migrateSave 包装成 null）。

### 3.2 state

| v1 输入 | v2 输出 |
|---|---|
| 缺省 worldVersion / routeId | 'world.v2' / 'street' |
| 缺省 playtimeSec / s | 0；负数/NaN/Infinity → 0 + warning |
| 缺省 flags / stamps / inventory / quests | {} / [] / {} / {} |
| flags 非布尔值 | 丢该 key + warning（保留布尔项） |
| stamps 重复 / 非字符串 / 空串 | 去重（保序）/ 丢弃 + warning |
| inventory 非有限数字 | 丢该 key + warning（负数保留并在校验中 warning） |
| quests[id] 非对象 | 丢该 id + warning |
| quests[id].stage 非有限或负 | 0 + warning；有限小数 → trunc |
| quests[id].objectives 非 object | {} + warning；条目非有限数字 → 丢 + warning；保留 status 等额外字段 |
| gameplay / timeWeather / npcSchedule | 存在且为对象 → JSON 深拷贝原样保留（字节等价，非别名）；非对象 → 丢弃 + warning（不致命） |
| 其它未知顶层字段 | JSON 深拷贝保留（forward-compatible） |
| state 已是 newSaveState()（含 v2 身份） | 保留其 saveId / createdAt / revision（兼容旧单测把 newSaveState() 放进 v1 信封） |
| stateVersion / saveId / createdAt / revision | 补：2 / 见下 / 见下 / 见下 |

v2 身份补充：

- saveId：v1 state 已有合法 saveId 则保留；否则 **确定性** 'legacy-' + fnv1a64(stableStringify(rawState) + '|' + savedAt) 前 16 hex —— 同一个 v1 档反复迁移得到同一 saveId（保证 load→save 的 lineage 连续，无需先把 v1 写回）。
- createdAt：state.createdAt（合法）→ legacy savedAt（合法）→ now。
- revision：1（或 state 已有正整数 revision 时保留）。

### 3.3 lineage / revision（buildSaveEnvelope，写入路径）

- 传入 state 的 saveId 与「该槽当前已存信封」的 saveId 相同 → 同 lineage：saveId/createdAt 保留，revision = max(prev.revision, incoming.revision) + 1，prev.migrations 保留。
- 传入 state 没有 saveId 而该槽有 prev → **沿用 prev 的 lineage**（legacy 调用方）。
- saveId 不同 → 新 lineage：用传入 revision（默认 1），migrations 重置为 []。
- 新 newSaveState() 的 saveId = 'save-' + crypto.randomUUID()（无 crypto 时时间+随机回退）。
- **不修改调用方 state 对象**（build 返回新 state）。

### 3.4 校验（validateSaveEnvelope / validateSaveState）

- 信封：saveVersion===2、schema、savedAt ISO、reason string、migrations 数组（链连续、to>from、末项 to===2）、checksum 格式 + 重算比对。
- state：stateVersion===2、saveId 非空、createdAt ISO、revision 正整数、worldVersion/routeId 非空、playtimeSec/s 有限非负、flags 值 boolean、stamps 字符串数组（重复 → warning）、inventory 有限数字、quests {stage,objectives} 形状、可选字段若存在须为对象。
- 未知顶层字段**允许**（v2 前向兼容）；重复 stamps 是 warning 不是 error。
- **checksum 语义**：FNV-1a 64-bit over stableStringify(state)（key 递归排序、undefined 忽略、数组 undefined→null）。用于**防误损/意外改动**，不是密码学签名，不防恶意篡改。
- 校验失败的错误是带路径的字符串，如 'checksum: mismatch …'、'state.inventory.x: expected finite number'、'state.quests.q.stage: …'。

## 4. 存储层 saveStore.ts

### 4.1 键布局

| 键 | 内容 |
|---|---|
| shuyou-ts.save.v1 | **auto 槽**主 payload（v2 envelope）；旧 e2e 读的这个 key |
| shuyou-ts.save.slot.<slotId> | 手动槽（slot-1 / slot-2 / slot-3 / slot-<id>） |
| shuyou-ts.save.backup.<slotId> | 备份环 {version:1, entries:[{at, envelope}]}，newest-first，默认 3 |
| shuyou-ts.save.corrupt.<slotId> | {at, raw}：最近一次被覆盖前的不可读 payload（诊断用，不自动删） |
| shuyou-ts.save.slots.v2 | 额外手动槽 id 索引（默认 auto/slot-1/2/3 始终列出） |

槽 id：auto 或 /^slot-[a-z0-9][a-z0-9_-]{0,30}$/；非法 id 的 save/load/delete 返回失败（不抛）。

### 4.2 写入 / 备份 / 恢复

saveSlot(slotId, state, {reason, savedAt, now, backup})：

1. 读既有 raw；若可迁移/校验 → 得到 previous envelope（用于 lineage）。
2. buildSaveEnvelope(state, {previous})；过大（默认 maxSlotBytes 4,000,000 chars）→ 失败。
3. 若既有 raw 是有效档 → **先 push 到备份环**（超 3 条截断；备份失败只加 warning 不阻断主写）。
   若既有 raw 不可读 → 把 raw 原文写 shuyou-ts.save.corrupt.<id>（best effort），随后覆盖主档。
4. setItem 主档；抛错（QuotaExceededError 等）→ 返回 {ok:false,error}，**旧主档保持不动**（localStorage 替换是原子的）。
5. 成功 → 登记 slot index。

loadSlot(slotId)（只读）：

1. 主档 migrateSaveDetailed 成功 → {ok:true, source:'slot', fromVersion, migrated}。
2. 失败 → 依次尝试备份环（newest→oldest），第一个有效 → {ok:true, source:'backup', recoveredFromBackup:true, backupIndex:i, warnings:[main 错误..., ...]}。
3. 都没有 → {ok:false, isEmpty:false, errors:main errors}；**不删主档**。

SaveService.load() 默认自愈（heal）：若 migrated 或 recoveredFromBackup → 调 healSlot 把结果 envelope 写回主档（best effort；corrupt 原文先落 corrupt key）。{heal:false} 关闭；load 返回值本身不受影响。

listBackups(slotId) → [{index, at, savedAt, reason, revision, playtimeSec, routeId, s, bytes, valid}]。
restoreBackup(slotId, index=0) → 把环中第 index 条写回主档（**不改备份环**，不再备份当前档）。
deleteSlot / clearAll / clear()（clear 只删 auto 及其 backup/corrupt）。

### 4.3 导出 / 导入 JSON

导出 bundle（exportSlot / exportSave）——pretty JSON：

~~~json
{
  "format": "shuyou-ts.save.export",
  "exportVersion": 1,
  "exportedAt": "2026-12-20T03:00:00.000Z",
  "app": "shuyou-taishan-openworld",
  "slotId": "auto",
  "save": { "saveVersion": 2, "schema": "shuyou-ts.save", "savedAt": "...", "reason": "...", "state": {}, "checksum": "fnv1a64:...", "migrations": [] }
}
~~~

- exportSlot 走 loadSlot（主损坏会导出备份恢复后的 envelope）；空槽 → null。
- importSlot(slotId, input)：input 可为 bundle JSON 文本 / 对象，或**裸 v1/v2 envelope**。parseSaveExport → migrateSaveDetailed → 通过后走同一 persist（备份目标槽旧档）→ 返回 {ok, fromVersion, migrated, exportedAt, sourceSlotId, backedUp, warnings...}。
- 拒绝：非法 JSON、exportVersion≠1（含未来版本）、saveVersion 未来版本、checksum 不匹配、形状错误 → {ok:false, error}，**不写目标槽**。
- 未来 exportVersion 独立于 saveVersion：exportVersion 99 报 'exportVersion: unsupported future export version 99 …'。

### 4.4 配额 / 无痕 / 无 storage

- SaveService.save 永不抛：失败返回 null，this.lastError 记录 'storage write failed: QuotaExceededError: …'；旧档仍在（load 仍可读）。
- this.lastLoadWarnings 记录最近一次 load 的迁移/备份提示。
- new SaveService(null)（无 localStorage / 无痕）→ save null、load null、listSlots []、exportSave null、clear no-op；lastError='storage unavailable'。
- 写入过大（>4M chars）→ 'save too large: N chars (limit 4000000)'；不写。

## 5. IndexedDB adapter（opt-in；默认路径仍是 localStorage）

- **IndexedDbSaveAdapter**（implements AsyncKeyValueStorage）：DB 'shuyou-ts-save'，object store 'kv'，version 1；getItem / setItem / removeItem / keys / close；构造不触碰全局；isAvailable()；可选 {dbName, storeName, version, factory} 供测试注入。无 indexedDB（Node/受限模式）→ isAvailable()=false，操作 reject('indexedDB is not available in this environment')。
- **IndexedDbSaveStore**（async，同槽语义）：每次操作 snapshot（adapter.keys()）→ 内存 Map 上复跑同一 SaveSlotStore → 只 flush 变更的 key → 返回同样的结果对象；实例内用 promise 链串行化。
  方法：slotIds / listSlots / loadSlot / saveSlot / writeEnvelope / deleteSlot / listBackups / restoreBackup / exportSlot / importSlot / clearAll。
- 测试用**内存 fake IDBFactory**（纯 Node，无浏览器）真跑了 adapter CRUD 与 store 的 save/load/backup/export/import/persist-across-instance。
- **未接 app**：app 仍 new SaveService() 同步 localStorage（不破坏 e2e）。IndexedDB 是给后续 UI/角色用的可选异步后端；也可用 factory 注入任意 AsyncKeyValueStorage 测试。

## 6. 文件 / 改动清单

| 文件 | 变化 | bytes / sha16 |
|---|---|---|
| src/core/saveMigration.ts | **新**：v1/v2 类型、校验、checksum、stableStringify、migrateSaveDetailed、migrateSave、migrateV1ToV2、buildSaveEnvelope、newSaveState、normalizeSaveState | 28246 / 691dcb3a22770a14 |
| src/core/saveStore.ts | **新**：SaveSlotStore、备份环、export/import、SaveExportBundle、evaluateSlotLoad、IndexedDbSaveAdapter、IndexedDbSaveStore、createMemoryStorage | 34704 / ee730aafbd506625 |
| src/core/saveService.ts | 重写为 v2 facade：保留 new SaveService(storage?)/save/load/clear、SAVE_VERSION、newSaveState、migrateSave 导出；加 lastError/lastLoadWarnings + saveSlot/loadSlot/listSlots/deleteSlot/listBackups/restoreBackup/exportSlot/importSlot/exportSave/importSave | 9772 / 8d5a1251d3edf3d7 |
| tests/unit/saveMigration.test.mjs | **新**：61 单测 | 52412 / eb91893c1638933c |
| tests/e-save-migration-e2e.mjs | **新**：浏览器 e2e，32 checks（migrat.*） | 14479 / 4f55e38a676f5a67 |
| tests/unit/core.test.mjs | 1 行断言 1→2 + import SAVE_VERSION + 测试名 | 47f25a31ef16fb9d |
| tests/unit/cAppExtend.test.mjs | 1 行断言 1→2 + 测试名 | 0365b51b72e5c7ee |
| tests/unit/gameplaySlice.test.mjs | 1 行断言 1→2 + 测试名 | 8d5d2452efb1e641 |
| tests/unit/npcScheduleWire.test.mjs | 1 行断言 1→2 | 33f88d7a3dedc2d2 |
| package.json | test:unit 追加 tests/unit/saveMigration.test.mjs（**唯一改动**） | 4668 / 40f5a62d7d918aef |
| src/game/app.ts | **未改**（e-npc-runtime 并发改；验证时 sha 前 16 = b96b2f34cd478e99） | 116676 |

旧单测的 655 → **759**：+43（task-80 npcPopulation，此前未入 test:unit）+61（本次 saveMigration）。既有 4 个改动的测试总数不变（仍各计 1 条）。

### 6.1 改了哪 4 行断言（语义变更点，不是掩盖失败）

- core.test.mjs: 'SaveService round-trips v2 and rejects unknown versions'：saved.saveVersion === SAVE_VERSION === 2。
- cAppExtend.test.mjs: 名字改为 '… on saveVersion 2'；env.saveVersion === 2。
- gameplaySlice.test.mjs: 名字改为 '… on saveVersion 2 (v1 migrates)'；saved.saveVersion === 2。
- npcScheduleWire.test.mjs: env.saveVersion === 2。

其余断言（旧档 migrate、可选字段、state 内容 round-trip）**原样保留**并全部通过——证明 v1 兼容层未变语义。

## 7. 测试明细

### 7.1 tests/unit/saveMigration.test.mjs（61 条，61 pass）

- 常量/状态/checksum（3）：SAVE_VERSION=2 + 链 1→2；newSaveState v2 身份 + 旧默认字段；stableStringify/key-order + hash64 + checksum。
- buildSaveEnvelope lineage（7）：fresh→v2、同 saveId 续 lineage/rev+1、不同 saveId 新 lineage、无 saveId 沿用 prev、迁移日志保持、legacy-shaped state + 未知字段保留、非对象报错。
- v1→v2 迁移（11）：全字段 + 3 个可选 payload 保留、深拷贝非别名、确定性 legacy saveId、缺省默认、stamps/数值规范化 + warnings、已是 v2 身份保留、非法 savedAt/reason 回退、坏 v1 拒绝、可选 payload 坏不致命、migrateV1ToV2、未知/未来版本 + JSON 字符串。
- 校验（6）：checksum 防篡改、缺/坏 checksum、信封形状逐项、state 字段逐项、重复 stamps 仅 warning、迁移链连续 + 正常化 helper。
- SaveService（15）：legacy key v2 写入/读回；**v1 自动迁移 + 回写**；load heal:false；revision 递增 + lineage；不 mutate 输入；**损坏→备份恢复+heal+corrupt 保留**；损坏无备份→null/不清档；**配额失败**→null + 旧档保留；null storage；手动槽独立；export/import；listBackups/restoreBackup；clear 只清 auto；legacy-shaped state 写入。
- SaveSlotStore（14）：默认 4 槽；summary；槽隔离；revision/savedAt；备份环 cap 3；corrupt→backup→heal；覆盖 corrupt 原文保留；非法 id；deleteSlot；export/import roundtrip + 目标备份；import 拒绝；裸 v1 导入；oversize；parseSaveExport / parseBackupRing / evaluateSlotLoad。
- IndexedDB（4）：无 indexedDB 拒绝；fake IDB adapter CRUD + 跨实例；IndexedDbSaveStore slots/backups/跨实例；export/import/restore/delete。

### 7.2 tests/e-save-migration-e2e.mjs（32 条，32 pass）

真实 app + 真实 localStorage（在首屏前 addInitScript 种 v1）：

- migrat.boot.*（12）：ready；v1→v2 回写；legacy- saveId；createdAt=旧 savedAt；迁移记录 1→2；checksum 校验；旧字段保留；s 恢复 1666.6（1667 投影）；flag 恢复；印章恢复；heal 后备份环 1 条；title。
- migrat.play.started（1）：点开始进 playing。
- migrat.save.*（7）：gameplaySave 后 revision=2；lineage/createdAt 不变；migration 记录保留；gameplay/timeWeather/npcSchedule 写入；reason；顶层 state 仍 v1 兼容形状。
- migrat.slot.*（2）：SaveService.saveSlot('slot-1') 成功；auto / slot-1 / slot-2 三槽非空且互不覆盖。
- migrat.export.bundleShape、migrat.import.roundtripSlot2、migrat.import.rejectsFutureExport（3）。
- migrat.recover.*（5）：localStorage 主档弄坏 → SaveService.load() 从 backup 恢复 s=1667 / revision 1 + warning；heal 后主档校验通过；corrupt key 保留原文；lineage/migration 仍完整。
- errors.console / errors.page = 0（2）。

证据：evidence/e-save-migration-e2e.json（samples 含 boot 信封摘要、afterSave、slots、recovery）。

### 7.3 回归

- npm run test:unit：**759/759 pass**（9.93 s）。
- npx tsc --noEmit：exit 0。
- npm run build：exit 0（vite production build，1.32 s）。
- c-slice e2e（原测试，未改）：**308/308**（e-save-c-slice-e2e.json；同一 dev server 4180；含 reload 26 条）。
- d-mainline e2e（原测试，未改）：**450/450**（e-save-d-mainline-e2e.json；含 reload 16 条）。
- e2e 复跑期间 app.ts sha 前后一致（b96b2f34…），排除并发改动混入。

## 8. 建议复现命令

~~~powershell
cd D:/project/opensource/shuyou-taishan/openworld

npx tsc --noEmit
node --experimental-strip-types --test tests/unit/saveMigration.test.mjs
npm run test:unit

# 需要 dev server 在 127.0.0.1:4180（npm run dev；本快照时 4180 已在跑）
node tests/e-save-migration-e2e.mjs
$env:C_SLICE_E2E_OUT='evidence/e-save-c-slice-e2e.json'; node tests/c-slice-e2e.mjs
$env:D_MAINLINE_E2E_OUT='evidence/e-save-d-mainline-e2e.json'; node tests/d-mainline-e2e.mjs
~~~

## 9. 边界 / 未做（诚实清单）

1. **无 UI**：多槽选择、导出/导入按钮、备份恢复入口还没有界面；本轮交付是 SaveService/SaveSlotStore API + 文档 + 测试（app 的暂停菜单/设置未改，避免与 e-npc-runtime 改 app.ts 冲突）。谁接 UI 可直接用 SaveService 的 listSlots/saveSlot/exportSlot/importSlot/restoreBackup。
2. **默认后端仍 localStorage**：IndexedDB adapter/store 已实现并测试，但未接入 app 默认存取路径（同步 API 不能 await IDB；要切换需要 app 改 async init，本轮明确不做）。也未实现 localStorage ↔ IDB 自动搬迁。
3. **无跨标签页并发锁**：last write wins；backup 环可缓解误覆盖，但不是跨 tab 事务。
4. **迁移链只到 v2**：v1→v2 一步。未知/未来版本明确拒绝；无降级/回滚到 v1 writer（v1 信封一旦被 v2 覆盖，旧版代码将读不了，这是升版固有）。
5. **checksum 非密码学**：FNV-1a 64 只防误损/误改，不防有意伪造。
6. **备份环大小**默认 3、按槽；envelope 体积 x3 量级增长，靠 maxSlotBytes 4M 与备份写失败 warning 兜底；未做备份清理 UI。
7. **迁移策略是宽容修复**：v1 的坏字段以 warning 丢弃/归零而不是拒绝（缺省默认沿用旧 newSaveState 语义）；若坏到 state 不是对象则拒绝。v2 校验严格（checksum 不匹配即拒）。
8. **e2e 覆盖是真实 app 的一个切片**：v1 种档 → 迁移 → 存档 → 槽/导出导入 → 损坏恢复；不覆盖跨区（stairs/full 已由 d-mainline reload 覆盖）、不覆盖 UI 键位级的多槽操作（无 UI）。
9. 本轮未改 docs/gates/E-status.md / validate-e-gate.mjs / 任何 gate 证据；E gate 判定由 audit/lead 另做。
10. 旧 4 个单测的 saveVersion===1 断言按新版本语义改为 2（语义变更说明见 §6.1）；若审计要求最严格口径，可把该 4 处视为「版本号期望随 SAVE_VERSION 升级」的机械更新，其余旧断言零改动且全绿。

## 10. 复算摘要（2026-12-20 10:48 +08:00）

| 对象 | bytes | sha256 前 16 |
|---|---:|---|
| src/core/saveMigration.ts | 28246 | 691dcb3a22770a14 |
| src/core/saveStore.ts | 34704 | ee730aafbd506625 |
| src/core/saveService.ts | 9772 | 8d5a1251d3edf3d7 |
| tests/unit/saveMigration.test.mjs | 52412 | eb91893c1638933c |
| tests/e-save-migration-e2e.mjs | 14479 | 4f55e38a676f5a67 |
| src/game/app.ts（并发快照） | 116676 | b96b2f34cd478e99 |
| package.json | 4668 | 40f5a62d7d918aef |
| evidence/e-save-c-slice-e2e.json | 56421 | 518a1722bb9463b1 |
| evidence/e-save-d-mainline-e2e.json | 76017 | 0e01efcf09f585e2 |
| evidence/e-save-migration-e2e.json | 6774 | e67390a58c11457b |
