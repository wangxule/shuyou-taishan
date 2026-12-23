/** W14 (task-123): display-only 文案清理 + narrative copy invariants. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { plainUiCopy } from '../../src/ui/gameplayUi.ts'

test('plainUiCopy strips design-note wording from data-driven names', () => {
  assert.equal(plainUiCopy('一日登顶 · 通关文牒（设计级）'), '一日登顶 · 通关文牒')
  assert.equal(plainUiCopy('第一章 · 山麓晨钟（设计级）'), '第一章 · 山麓晨钟')
  assert.equal(plainUiCopy('红门初印（设计级）'), '红门初印')
})

test('plainUiCopy rewrites design-level descriptions into player-facing prose', () => {
  assert.equal(plainUiCopy('设计级图鉴条目：岱庙位于泰山南麓。'), '岱庙位于泰山南麓。')
  assert.equal(plainUiCopy('红门街市沿街盖印的折页。设计级测试道具。'), '红门街市沿街盖印的折页。山行小物。')
  assert.equal(plainUiCopy('古槐与石桌，是歇脚的好去处。设计级导览条目。'), '古槐与石桌，是歇脚的好去处。导览小记。')
  assert.equal(plainUiCopy('设计级印章：关帝庙印台。'), '关帝庙印台。')
  assert.equal(plainUiCopy('设计级货币：红门街市流通的铜钱。'), '红门街市流通的铜钱。')
})

test('plainUiCopy is a no-op for clean text and leaves ids untouched', () => {
  assert.equal(plainUiCopy('岱庙 · 一日登顶'), '岱庙 · 一日登顶')
  assert.equal(plainUiCopy(''), '')
  assert.ok(!plainUiCopy('设计级测试道具').includes('设计级'))
})
