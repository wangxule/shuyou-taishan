# B1 G5 portal coverage — owner decision request

状态：REQUESTED（待 owner 签）。当前 gate 28 PASS / 0 FAIL / 1 NOT_DONE / 1 blocker：`portals.coverage`。

## 事实

- 只有4个street portal有同口径s/width/height/clearanceS（一天门坊、孔子登临处坊、天阶坊、红门拱洞）。
- 源layout另有16个结构化portal对象：hongmengong 3个侧门（有宽高无s）、daimiao 12个（只有local position+outward，无宽/高/s）、shibapan.nantianmen.portal 1个（center+3.7×3.25m，无全局s）。
- 4/20=20%有完整同口径；8个有宽高；其余no s/宽高。另2 anchor candidate +15 text-level opening candidate，无编造。
- 详见 docs/plans/B1-portals-coverage.md、world-src/route-audit/portals-coverage.json。

## 请 owner 二选一签

- **W-P1（推荐，range waiver）**：B1 candidate 门只签收「4个同口径street portal 的覆盖清点已审计、其余16源对象明确列为未审/数据不足并保留在登记表」；不称完整净空QA。其余16个推迟到B2/C并记入风险登记。签后可将 portals.coverage 改为 PASS(范围受限) 或 accepted-exception。
- **W-P2**：在B2前补齐16个portal的 s/净宽/净高；B1 的 portals.coverage 暂保持 NOT_DONE，B1 不算通过。

## Sign-off

- owner: ______
- option: ______
- signedAt: ______

