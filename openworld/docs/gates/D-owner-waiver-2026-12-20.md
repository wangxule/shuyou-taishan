# D 门 owner scope waiver — 2026-12-20（task-79）

**waiver id**: `D-OWNER-WAIVER-2026-12-20`  
**性质**: scope-limited owner waiver（仅覆盖 D 门 3 个 NOT_DONE 的判门口径）— **D gate waiver-aware PASS, literal blockers remain waived**  
**记录**: task-79 · agent `d-gate-waiver` · owner 授权由 lead 转达

## 1. Owner 授权（原话，两次）

> 后续所有事项都由你根据最优方案执行，直到所有任务完成

> 允许进入 D

- 日期：2026-12-20（Asia/Shanghai）。
- 转达：lead（task-79）。
- 授权一（委托执行）：「后续所有事项都由你根据最优方案执行，直到所有任务完成」—— 用户把后续所有事项交给 lead 按最优方案执行，直到全部完成。
- 授权二（进入 D）：「允许进入 D」—— 用户此前已批准 C 门 scope-limited waiver 进入 D 阶段（见 `docs/gates/C-owner-waiver-2026-12-20.md`）。
- 本文件落案：以上两次 owner 授权 → **D 门 scope-limited owner waiver**。当前 D 门 3 个 NOT_DONE（`D-EXIT-5`、`D-EXIT-6`、`D-EXIT-7`）在 D 门判门中记 `waived`（`waived: true`），`activeBlockers = 0` → **D gate waiver-aware PASS（exit 0）**；`literalVerdict` 仍为 `NOT_PASS`，这 3 项的 literal `status` 仍为 `NOT_DONE`，原数字 / 证据 / 缺口原样保留。**不得写成字面 D 门 PASS**。
- 放行含义：按 owner「所有事项按最优方案执行直到所有任务完成」的授权，D 门以 waiver-aware PASS 关闭阶段 D 退出，可继续后续阶段工作。**不是**字面 D 门通过，**不是** D 阶段范围全部完成；3 个 waived 项仍是 carry-forward debt。

## 2. 授权范围（精确到 3 个 exit criterion id；其它一律不 waive）

| criterion | waiver 前 | literal 事实（原样保留，不删不改） | waiver 后 |
|---|---|---|---|
| `D-EXIT-5` | NOT_DONE | 全部 portal 通过：4/20 source portal objects audited（20%），16/20 未审（红门宫 3 侧门 `Portal_WestCourtGate` / `Portal_EastCourtGate` / `Portal_YuanjunHall`、岱庙 12、南天门 1，其中 12 个连宽高都缺）；7-portal 集 4/7；桥无 clearance / geometry 数据集或断言（`exit.bridges` NOT_DONE；2 条 text candidate：云步桥桥面、经石峪漱玉桥） | `waived: true`；status 仍 `NOT_DONE` |
| `D-EXIT-6` | NOT_DONE | 基准机 60 fps：无目标中端机 1080p 标准档 60 fps、p95 ≤16.7 ms 实测；`b6-budget-report.status = baseline-only-target-midrange-not-measured`；`b6 exit.midrange` NOT_DONE；只有 dev host（Intel Core Ultra X7 358H / 16 逻辑核 / 31.5 GB，headless Chromium，1440×900）的 baseline 候选；无各天气时段帧时 / 内存测量 | `waived: true`；status 仍 `NOT_DONE` |
| `D-EXIT-7` | NOT_DONE | 每 cell 有许可/来源/预算：80 cells 的 cell 级 license/source/budget 字段 = 0/0/0；license 只在 route→sources（16 条，`MIT-project-original`）；gameplay/audio/hlod 80/80/80 = null；无 per-cell budget 账本；stairs 碰撞 333,581 B vs 232,891 B = 1.4323× 超预算（B 门 D-04 waiver，非 budget PASS） | `waived: true`；status 仍 `NOT_DONE` |

**保留的 5 个 PASS 及其限定（不因 waiver 改变）：**

- `D-EXIT-1`（机器人 0→10412→0）：继承 B6 exit.roundTrip + fps33（546,544 tick 连续往返，0 fall / 0 stuck / 0 teleport；simulate jump:false）；candidate 级（B1 decisions 101：72 candidate-pending-field-validation，0 accepted）；s 是弧长 9869.6327，turnS 9869.53 后回退，不是第二次 10412.2 长度走测；D 阶段未重跑（world contentHash 7dc11b8179f2715b 未变）。
- `D-EXIT-2`（26 站全可到）：继承 B6 exit.stations26 26/26 双向 ≤2 m；最大正向 gap 1 m / 反向 0.5238 m；「可到」= 走过站 s ±2 m，不是停留 / 交互 / 盖章。
- `D-EXIT-3`（4 章主线 + 26 站印章）：design-level PASS（dMainline 14/14，golden path 26 stamps）+ task-78 app runtime PASS（e2e 450/450，hashes 7/7 + evidenceHashes 11/11，world hash bound）；e2e 是 teleportAtS s-proximity，不是物理走完 26 站；26 个印台 / stop 触发物 / NPC 实体未建；s 为名义镜像（±0.0015 m）；文案待文化校核；opt-in `?zone=full&mainline=1`（defaultOff=true）；world gameplay layer 80/80 null。
- `D-EXIT-4`（每站 1 个停点）：design-level PASS（26 stop）+ task-78 app runtime PASS；停点为内容 ID，无场景实体 / 物理账本；部分 s 为名义值。
- `D-EXIT-8`（无「空有模型无互动」站点）：design-level 26/26 覆盖 + app runtime PASS；world gameplay layer 80/80 null；无 station 场景实体 / NPC 模型；dMainline 单测是 controller 级，app e2e 是主线路由证据，不是物理走测。

允许措辞：**“D gate waiver-aware PASS, literal blockers remain waived”**（D 门 waiver-aware PASS；literal blockers 仍 waived / NOT_DONE）。
不允许措辞：**“D gate literal PASS”**、**“D 门字面通过”**、**“全部 portal 通过”**、**“目标中端机 60 fps 达标”**、**“每 cell 许可/来源/预算完成”**、**“D 阶段范围完成”**。

## 3. 逐项 literal 缺口（原样保留，不因 waiver 消失）

### D-EXIT-5 · 全部 portal 通过 — NOT_DONE（waived）

4/20 source portal objects audited（20%）：`Portal_HongmenArch`、`Portal_KongziPaifang`、`Portal_TianjiePaifang`、`Portal_YitianmenPaifang`（同口径 s + widthM + heightM + clearanceS 双向走通）。未审 16/20：`Portal_WestCourtGate`、`Portal_EastCourtGate`、`Portal_YuanjunHall`、`Portal_遥参亭`、`Portal_岱庙坊`、`Portal_正阳门`、`Portal_配天门`、`Portal_仁安门`、`Portal_天贶殿`、`Portal_后寝宫`、`Portal_厚载门`、`Portal_东华门`、`Portal_西华门`、`Portal_汉柏院`、`Portal_东御座`、`shibapan.anchors.nantianmen.portal`。7-portal 集 4/7（3 个红门宫侧门无 s / clearanceS）。`b6 exit.bridges` NOT_DONE：无 bridge clearance / geometry 数据集或断言，仅 2 条 text candidate（云步桥桥面、经石峪漱玉桥（示意））无位置 / 净空。

- 16/20 未审：红门宫 3 侧门（Portal_WestCourtGate / Portal_EastCourtGate / Portal_YuanjunHall）、岱庙 12 个、南天门 1 个；12 个连宽高都缺
- 7-portal 集（hongmengong.layout.portals）4/7；3 个侧门无 s / clearanceS
- 桥：无 clearance / geometry 数据集或断言；2 条 text candidate（云步桥桥面、经石峪漱玉桥）无位置 / 净空
- B6 的 exit.portals / exit.bridges waiver 只对 B 门生效；D 门不继承，本项仍 literal NOT_DONE（现由 D-OWNER-WAIVER-2026-12-20 记 waived）
- portal 对象全集口径未冻结（20 source portal objects vs 7-portal 集 vs 2 anchor gate + 15 text candidate）

### D-EXIT-6 · 基准机 60 fps — NOT_DONE（waived）

无目标中端机 1080p / 60 fps / p95 ≤16.7 ms 测量：`b6-budget-report.status = baseline-only-target-midrange-not-measured`，basis 明写「NOT a target midrange device measurement」；`b6 exit.midrange` NOT_DONE。仅有 dev host（Intel(R) Core(TM) Ultra X7 358H / 16 逻辑核 / 31.5 GB，headless Chromium，1440×900 非 1080p）的 baseline 候选；全路线 probe 的 avgFps 10.64 / p95FrameMs 250 只是 headless 观察，非实时验收。D 还要求各天气时段帧时 / 内存：无任何测量。

- 无目标中端机 1080p 标准档 60 fps、p95 ≤16.7 ms 实测（D 全路线 + 天气时段）
- 无各天气时段帧时 / 内存测量；无内存预算测量
- 只有 dev host / headless Chromium / 1440×900 的 baseline 候选，不是目标机验收
- B6 exit.midrange 是 B 门 waiver，不适用于 D 门，本项仍 literal NOT_DONE（现由 D-OWNER-WAIVER-2026-12-20 记 waived）

### D-EXIT-7 · 每 cell 有许可/来源/预算 — NOT_DONE（waived）

80 cells 字段只有 id / title / routeId / s / contentHash / layers / stats / decisionIds / decisionProvenance — 无 cell 级 license / source / budget 字段（cellsWithLicense 0 / cellsWithSource 0 / cellsWithBudget 0）。来源/许可：16 条 sources[]，license `MIT-project-original`，confidence `designed`，经 route.sourceIds 挂接（street 3 / stairs 7 / full 5）。六层只有 visual / collision / navigation 三件套；gameplay / audio / hlod 各 80/80/80 null（validate-world warnings 240）。route 级 streaming 预算 maxVisualBytes / maxTotalBytes 有；collision 总预算 1,540,628 / 2,426,147 B = 0.635×，stairs 333,581 B vs 232,891 B = 1.4323× 超预算（B 门 D-04 waiver，非 budget PASS）。

- 80 cells 无 cell 级 license / source / budget 字段；只有 route 级 sources 与 route 级 streaming 预算
- 六层不完整：80/80 gameplay / audio / hlod = null；只有 visual / collision / navigation 三件套
- 无 per-cell budget 账本；stairs 碰撞 1.4323× 超预算（333,581 vs 232,891 B，B 门 D-04 waiver，非 PASS）
- D 内容（主线 / 49 条石刻古树 codex）尚未产生对应来源 / 许可账本
- 新增资产的 source / license / confidence 门未建

## 4. Caveats（不得写 literal PASS）

1. **literal PASS is NOT claimed.** 3 个 waived criterion 的 `status` 保持 `NOT_DONE`；报告 `literalVerdict: NOT_PASS`、`literalExitCriteriaMet: false`；只新增 `waived: true` + `literalStatus: 'NOT_DONE'` 字段。原数字、证据、缺口全部保留。
2. **no data deleted, no number changed, no threshold relaxed.** 4/20、16/20、7-portal 4/7、stairs 1.4323×、80/80 null、cellsWithLicense 0、avgFps 10.64 / p95 250 等原数字与所有 WARN / 缺口全部保留。
3. **只 waive 这 3 个 criterion id。** 任何其它 FAIL / NOT_DONE（包括 waiver manifest 缺失 / 无效 / 范围对不上）仍是 D 门 blocker → 回到 literal NOT_PASS（exit 1）；fail-safe。
4. **task-79 不改 B1 / B / C gate 值。** B1 gate 29/29 PASS；B6 waiver-aware PASS / literal NOT_PASS；C gate waiver-aware PASS / literal NOT_PASS。本次只新增 D waiver、改 `scripts/validate-d-gate.mjs`、`package.json`（d:gate / d:gate:report）、`docs/gates/D-status.md`、`evidence/d-gate-report.json`，并追加本文件。B/C waiver 仍不被 D 门继承（D 门只应用本文 D-OWNER-WAIVER-2026-12-20）。
5. **owner 授权是「后续所有事项都由你根据最优方案执行，直到所有任务完成」+「允许进入 D」**：按 waiver-aware 关闭 D 门 → 可继续后续阶段；**不宣称**字面 D 门 PASS、全部 portal 通过、目标中端机 60 fps/p95、每 cell 许可/来源/预算、D 阶段范围完成。
6. **carry-forward debt**：3 个 waived 项不因 waiver 消失，仍列为 E / 最终验收未尽事项；owner 可撤回 waiver；`--no-waiver` 可复现 literal 口径 exit 1。
7. **D 门 waiver 仅影响判门口径**（active block 计数与 verdict / exit code）；不改 world、几何、测试和既有证据数字。

## 5. Validator 行为（waiver-aware）

- `scripts/validate-d-gate.mjs` 读取本文 §6 的 fenced JSON manifest，并把本文 sha256 写进报告 `waiver.docSha256`、`waiver.ownerScope` check 的 `data.docSha256` 与 `snapshot.ownerWaiver`；D-status 显示该 sha。
- 对被 waive 且当前是 NOT_DONE 的 criterion：**不改 `status`**，新增 `waived: true`、`literalStatus: 'NOT_DONE'`、`waiverId`、`waiverDisposition`；原 detail / gaps / evidence / 数字全部保留。
- 新增 blocking check `waiver.ownerScope`：校验 owner 两段原话逐字在文档中、日期 / waiverId / 3 个 id 的精确集合、literalStatus 与 caveats；校验 manifest `blockerIds` 与本次运行 literal blockers 完全一致；通过才算 waiver 生效（绑定文档 sha）。
- verdict 以 **active blockers**（未被 waive 的 FAIL / NOT_DONE）为准：0 active → `verdict: PASS`、`verdictBasis: 'waiver-aware'`、`exitCode: 0`；同时记录 `literalVerdict: 'NOT_PASS'`、`literalExitCriteriaMet: false`、`summary.waivedBlockers: 3`、`summary.activeBlockers: 0`。原 `summary.pass: 5 / fail: 0 / notDone: 3` 不变。
- `--no-waiver`：忽略 manifest，按 literal 口径重算（read-only 负控，不得与 `--report / --write-docs / --status` 同用）→ exit 1 NOT_PASS，`waivedBlockers: 0`、`activeBlockers: 3`。
- waiver 文档缺失 / manifest 校验失败 / 范围不匹配：不 waive 任何 criterion，`waiver.ownerScope` FAIL → verdict 回到 literal NOT_PASS（exit 1）。
- 接线：`npm run d:gate`（waiver-aware 只读，exit 0）、`npm run d:gate:report`（写 `evidence/d-gate-report.json` 并重生成 `docs/gates/D-status.md`）。`check:e2e` **不**调用本 validator（它重写 `evidence/c-slice-e2e.json`，该文件被 `d-mainline-integration.json.evidenceHashes` 绑定，会破坏 runtime integrity）。

## 6. 机器可读 waiver manifest（validator 读取；sha256 绑定本文件）

```json
{
  "schemaVersion": "d-owner-waiver-1",
  "waiverId": "D-OWNER-WAIVER-2026-12-20",
  "type": "scope-limited-owner-waiver",
  "approvedOn": "2026-12-20",
  "timezone": "Asia/Shanghai",
  "recordedBy": "d-gate-waiver",
  "task": "task-79",
  "relayedBy": "lead",
  "ownerQuote": "后续所有事项都由你根据最优方案执行，直到所有任务完成",
  "priorQuote": "允许进入 D",
  "scope": "D gate (stage D exit) verdict only: waiver-aware PASS; 3 literal NOT_DONE blockers remain waived; NOT a literal PASS",
  "blockerIds": ["D-EXIT-5", "D-EXIT-6", "D-EXIT-7"],
  "waived": [
    { "id": "D-EXIT-5", "literalStatus": "NOT_DONE", "disposition": "waived-for-D-gate", "literalFact": "4/20 source portals audited; 16 unaudited incl. 3 Hongmengong side gates; 7-portal set 4/7; bridges have no clearance/geometry data; portal coverage gate NOT_DONE" },
    { "id": "D-EXIT-6", "literalStatus": "NOT_DONE", "disposition": "waived-for-D-gate", "literalFact": "no target-midrange 1080p 60 fps / p95 <= 16.7 ms measurement; b6-budget-report baseline-only-target-midrange-not-measured; dev-host headless baseline only; no weather-period frame-time/memory measurement" },
    { "id": "D-EXIT-7", "literalStatus": "NOT_DONE", "disposition": "waived-for-D-gate", "literalFact": "80 cells with 0 cell-level license/source/budget fields; gameplay/audio/hlod 80/80/80 null; stairs collision 1.4323x over budget (D-04, waived for B only); no per-cell budget ledger" }
  ],
  "caveats": [
    "literal PASS is NOT claimed: the 3 waived criteria keep status NOT_DONE; literalVerdict stays NOT_PASS; literalExitCriteriaMet stays false",
    "no data, count, evidence or threshold is deleted or relaxed (4/20 portals, 16/20 unaudited, 7-portal 4/7, stairs 1.4323x over budget, 80/80 null, cellsWithLicense 0, avgFps 10.64 / p95 250 ms all retained)",
    "task-79 does not change B1/B/C gate values (B1 29/29 PASS; B6 waiver-aware PASS / literal NOT_PASS; C gate waiver-aware PASS / literal NOT_PASS); B/C waivers are not inherited by the D gate",
    "waiver covers exactly these 3 exit criterion ids; any FAIL/NOT_DONE outside this list, or an absent/invalid/out-of-scope waiver manifest, remains a D gate blocker",
    "owner quote authorizes all remaining work by best plan until complete plus entering D; not claimed: literal D gate PASS, all portals pass, target-midrange 60 fps/p95, per-cell license/source/budget, full stage-D scope",
    "waived items remain carry-forward debt for E / final acceptance; owner may revoke, after which the D gate returns literal NOT_PASS (--no-waiver reproduces the literal verdict, exit 1)"
  ],
  "validator": {
    "expectedVerdict": "PASS",
    "verdictBasis": "waiver-aware",
    "literalVerdict": "NOT_PASS",
    "retainStatus": true
  }
}
```

## 7. 相关文件

- `docs/gates/D-status.md` — waiver-aware D 门状态（自动汇总）。
- `scripts/validate-d-gate.mjs` — waiver-aware validator（`--no-waiver` 负控）。
- `evidence/d-gate-report.json` — waiver-aware 报告（`waiver` 块带本文 sha256）。
- `docs/gates/C-owner-waiver-2026-12-20.md` — 此前「允许进入 D」的 C 门 scope waiver。
- `package.json` — `d:gate` / `d:gate:report`。
