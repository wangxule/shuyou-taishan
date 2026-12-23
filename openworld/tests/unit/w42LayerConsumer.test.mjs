// W42 unit: LayerContentConsumer consumes loaded gameplay/audio/hlod layer docs (no DOM/Babylon).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LayerContentConsumer } from '../../src/game/layerContent.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const DATA = join(ROOT, 'public', 'data')
const gpDoc = (id) => JSON.parse(readFileSync(join(DATA, 'gameplay/cells', id + '.gameplay.json'), 'utf8'))
const auDoc = (id) => JSON.parse(readFileSync(join(DATA, 'audio/cells', id + '.audio.json'), 'utf8'))

test('W42 consumer: gameplay doc ingest makes its node ids the prompt authority', () => {
  const c = new LayerContentConsumer()
  c.setRoute('full')
  const d0 = gpDoc('full-000')
  assert.equal(c.ingestGameplay('full-000', d0), true)
  assert.equal(c.nodesLoaded, d0.nodes.length)
  assert.equal(c.hasNode('int:int.d.daimiao.seal'), true)
  assert.equal(c.hasNode('int:int.w36.side.bell.take'), true)
  assert.equal(c.hasNode('int:no.such.interaction'), false)
  assert.deepEqual(c.loadedGameplayCells(), ['full-000'])
  const snap = c.snapshot()
  assert.equal(snap.nodesLoaded, d0.nodes.length)
  assert.deepEqual(snap.byCategory, d0.summary.byCategory)
  assert.equal(snap.gameplayIngests, 1)
  // ingest another cell adds its nodes; drop removes only that cell's node ids
  const d19 = gpDoc('full-019')
  c.ingestGameplay('full-019', d19)
  assert.equal(c.nodesLoaded, d0.nodes.length + d19.nodes.length)
  assert.equal(c.hasNode('int:int.d.jingshiyu.seal'), true)
  c.drop('full-000', 'gameplay')
  assert.equal(c.hasNode('int:int.d.daimiao.seal'), false)
  assert.equal(c.hasNode('int:int.d.jingshiyu.seal'), true)
  assert.equal(c.nodesLoaded, d19.nodes.length)
})

test('W42 consumer: rejects malformed / mis-bound docs and never throws', () => {
  const c = new LayerContentConsumer()
  assert.equal(c.ingestGameplay('x', null), false)
  assert.equal(c.ingestGameplay('x', { schemaVersion: 'cell-gameplay-v1', cellId: 'other', nodes: [] }), false)
  assert.equal(c.ingestGameplay('x', { schemaVersion: 'nope', cellId: 'x', nodes: [] }), false)
  assert.equal(c.ingestAudio('x', { schemaVersion: 'bad' }), false)
  assert.equal(c.ingestHlod('x', null), false)
  assert.equal(c.nodesLoaded, 0)
  assert.equal(c.hasNode('int:x'), false)
  assert.equal(c.audioPlanForS(0), null)
})

test('W42 consumer: loaded audio doc plan is only applied inside its cell s range', () => {
  const c = new LayerContentConsumer()
  const a0 = auDoc('full-000')
  assert.equal(c.ingestAudio('full-000', a0), true)
  assert.equal(c.audioPlanForS(0)?.sectionId, a0.music.sectionId)
  assert.equal(c.audioPlanForS(0)?.cellId, 'full-000')
  assert.deepEqual(c.audioPlanForS(0)?.guideStations, ['daimiao'])
  assert.equal(c.audioPlanForS(3800), null) // no fallback outside the loaded cell range
  c.ingestAudio('full-019', auDoc('full-019'))
  assert.equal(c.audioPlanForS(3800)?.sectionId, 'shandao')
  assert.equal(c.audioPlanForS(3800)?.cellId, 'full-019')
  c.drop('full-019', 'audio')
  assert.equal(c.audioPlanForS(3800), null)
  assert.equal(c.audioPlanForS(0)?.cellId, 'full-000')
})

test('W42 consumer: hlod layer info + snapshot expose fallback inputs', () => {
  const c = new LayerContentConsumer()
  c.ingestHlod('full-000', { triangles: 1969, bytes: 115376, records: 2, meshes: 4 })
  c.ingestHlod('full-020', { triangles: 108, bytes: 15360 })
  assert.deepEqual(c.loadedHlodCells().sort(), ['full-000', 'full-020'])
  const snap = c.snapshot(0)
  assert.equal(snap.hlod.length, 2)
  assert.equal(snap.hlod.find((x) => x.cellId === 'full-000').triangles, 1969)
  assert.equal(snap.hlodIngests, 2)
  c.drop('full-020', 'hlod')
  assert.deepEqual(c.loadedHlodCells(), ['full-000'])
})

test('W42 consumer: layer dispose of one layer keeps the other documents', () => {
  const c = new LayerContentConsumer()
  c.ingestGameplay('full-000', gpDoc('full-000'))
  c.ingestAudio('full-000', auDoc('full-000'))
  c.ingestHlod('full-000', { triangles: 1 })
  c.drop('full-000', 'audio')
  assert.equal(c.loadedGameplayCells().length, 1)
  assert.equal(c.loadedHlodCells().length, 1)
  assert.equal(c.loadedAudioCells().length, 0)
  c.drop('full-000', 'hlod')
  assert.equal(c.loadedGameplayCells().length, 1)
  assert.equal(c.loadedHlodCells().length, 0)
})
