import test from 'node:test'
import assert from 'node:assert/strict'
import {
  WorldStreamer,
  StreamError,
  STREAM_LAYERS,
  STREAMER_EVENT_TYPES,
  GATE_LAYERS,
  EVICT_DISPOSE_ORDER,
  DEFAULT_STREAMER_CONFIG,
  routeCellAtS,
  routeCellsInS,
} from '../../src/world/worldStreamer.ts'

// ---------------------------------------------------------------------------
// Fixtures: a fake WorldDatabase, fake manifest records and a scriptable loader.
// No Babylon, no DOM, no wall clock: time advances only through tick(dtMs).
// ---------------------------------------------------------------------------

const BYTES = { gameplay: 10, collision: 20, navigation: 30, visual: 100, audio: 5, hlod: 50 }

function layerRecord(cellId, layer, bytes) {
  return {
    format: 'fake-' + layer,
    bytes,
    records: [{
      url: 'mem://' + cellId + '/' + layer,
      bytes,
      sha256: '0'.repeat(64),
      schemaVersion: 'fake-v1',
    }],
  }
}

function makeCell(id, routeId, s, options = {}) {
  const present = options.present ?? ['gameplay', 'collision', 'navigation', 'visual']
  const bytes = options.bytes ?? {}
  const layers = {}
  for (const layer of STREAM_LAYERS) {
    layers[layer] = present.includes(layer) ? layerRecord(id, layer, bytes[layer] ?? BYTES[layer]) : null
  }
  const cell = {
    id,
    title: id,
    routeId,
    contentHash: 'hash-' + id,
    stats: { visualBytes: bytes.visual ?? 0, triangles: 0 },
    layers,
  }
  if (s !== undefined && s !== null) cell.s = s
  for (const key of ['kind', 'bounds', 'deps', 'prefetch', 'budgets']) {
    if (options[key] !== undefined) cell[key] = options[key]
  }
  return cell
}

function makeRoute(id, cells, options = {}) {
  const routeCells = cells.filter((c) => Array.isArray(c.s))
  const sMin = options.sMin ?? Math.min(...routeCells.map((c) => c.s[0]))
  const sMax = options.sMax ?? Math.max(...routeCells.map((c) => c.s[1]))
  return {
    id,
    title: id,
    kind: 'route',
    sMin,
    sMax,
    spawn: { s: options.spawnS ?? sMin },
    streaming: { lookaheadM: 150, keepBehindM: 75, ...(options.streaming ?? {}) },
    cells,
  }
}

/** Four 100 m route cells c0..c3 covering s in [0, 400]; full triad + visual. */
function mainRoute(options = {}) {
  return makeRoute('main', [
    makeCell('c0', 'main', [0, 100], options.cellOptions),
    makeCell('c1', 'main', [100, 200], options.cellOptions),
    makeCell('c2', 'main', [200, 300], options.cellOptions),
    makeCell('c3', 'main', [300, 400], options.cellOptions),
  ], options)
}

function makeDB(routes) {
  const byId = new Map()
  for (const route of routes) for (const cell of route.cells) byId.set(cell.id, cell)
  return {
    manifest: { schemaVersion: 'world.v2', routes },
    route(id) {
      const r = routes.find((x) => x.id === id)
      if (!r) throw new Error('unknown route ' + id)
      return r
    },
    cell(id) {
      const c = byId.get(id)
      if (!c) throw new Error('unknown cell ' + id)
      return c
    },
  }
}

class FakeLoader {
  constructor(name, disposalLog) {
    this.name = name
    this.disposalLog = disposalLog
    this.calls = []
    this.disposals = []
    this.mode = 'auto'
    this.failuresRemaining = 0
    this.failError = null
    this.behavior = null
    this.disposeBehavior = 'ok'
  }

  resourceFor(input) {
    return { cellId: input.cell.id, layer: input.layer, attempt: input.attempt }
  }

  load(input) {
    const call = {
      cellId: input.cell.id,
      layer: input.layer,
      attempt: input.attempt,
      signal: input.signal,
      records: input.records,
      input,
      answered: false,
    }
    this.calls.push(call)
    if (this.failuresRemaining > 0) {
      this.failuresRemaining -= 1
      call.answered = true
      return Promise.reject(this.failError ?? new Error('fake failure'))
    }
    if (this.behavior) return this.behavior(input, call)
    if (this.mode === 'hang') {
      return new Promise((resolve, reject) => {
        input.signal.addEventListener('abort', () => {
          reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
        }, { once: true })
      })
    }
    if (this.mode === 'manual') {
      return new Promise((resolve, reject) => {
        call.resolve = (value) => {
          if (call.answered) return
          call.answered = true
          resolve(value ?? this.resourceFor(input))
        }
        call.reject = (error) => {
          if (call.answered) return
          call.answered = true
          reject(error ?? new Error('manual failure'))
        }
      })
    }
    call.answered = true
    return Promise.resolve(this.resourceFor(input))
  }

  dispose(resource, info) {
    const entry = { ...info, resource, loader: this.name }
    this.disposals.push(entry)
    this.disposalLog.push(entry)
    if (this.disposeBehavior === 'throw') throw new Error(this.name + ' dispose boom')
    if (this.disposeBehavior === 'reject') return Promise.reject(new Error(this.name + ' dispose async boom'))
  }

  pendingCalls() {
    return this.calls.filter((c) => typeof c.resolve === 'function' && !c.answered)
  }

  answerNext(value) {
    const call = this.pendingCalls()[0]
    if (!call) throw new Error('no pending ' + this.name + ' call')
    call.resolve(value)
    return call
  }

  answerAll(value) {
    const calls = this.pendingCalls()
    for (const call of calls) call.resolve(value)
    return calls
  }
}

function makeHarness(options = {}) {
  const routes = options.routes ?? [mainRoute()]
  const db = makeDB(routes)
  const disposalLog = []
  const loaders = {}
  for (const layer of options.layers ?? STREAM_LAYERS) loaders[layer] = new FakeLoader(layer, disposalLog)
  for (const layer of options.manualLayers ?? []) loaders[layer].mode = 'manual'
  const config = { retryJitter: 0, ...(options.config ?? {}) }
  const streamer = new WorldStreamer({ db, loaders, config, random: options.random })
  const events = []
  for (const type of STREAMER_EVENT_TYPES) streamer.on(type, (event) => events.push(event))

  async function flush() {
    await new Promise((resolve) => setImmediate(resolve))
    await new Promise((resolve) => setImmediate(resolve))
  }

  async function step(dt = 16) {
    streamer.tick(dt)
    await flush()
  }

  async function advance(ms, dt = 16) {
    const steps = Math.max(1, Math.ceil(ms / dt))
    for (let i = 0; i < steps; i++) await step(dt)
  }

  async function advanceUntil(predicate, maxSteps = 5000, dt = 16) {
    for (let i = 0; i < maxSteps; i++) {
      if (predicate()) return i
      await step(dt)
    }
    throw new Error('advanceUntil timeout after ' + maxSteps + ' steps')
  }

  function eventsOf(type) {
    return events.filter((event) => event.type === type)
  }

  return { db, loaders, disposalLog, streamer, events, flush, step, advance, advanceUntil, eventsOf }
}

function capture(promise) {
  const out = { done: false }
  promise.then(
    (value) => { out.done = true; out.value = value },
    (error) => { out.done = true; out.error = error },
  )
  return out
}

// ---------------------------------------------------------------------------
// U-01 / U-02: distance window, strict bounds, epsilon, ahead prefetch
// ---------------------------------------------------------------------------

test('U-01: window is s-distance based (not cell index), direction aware, strict bounds', async () => {
  const h = makeHarness()
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 80, dirSign: 1 })
  assert.deepEqual(s.snapshot().desired.slice().sort(), ['c0', 'c1', 'c2'])
  await h.step()
  await h.step()

  s.setAnchor({ kind: 'route', routeId: 'main', s: 180, dirSign: -1 })
  assert.deepEqual(s.snapshot().desired.slice().sort(), ['c0', 'c1', 'c2'])

  s.setAnchor({ kind: 'route', routeId: 'main', s: 350, dirSign: 1 })
  assert.deepEqual(s.snapshot().desired.slice().sort(), ['c2', 'c3'])
  assert.equal(s.snapshot().anchor.s, 350)

  // strict: never clamp out-of-range s to the end cell
  assert.equal(s.isCovered(-0.01), false)
  assert.equal(s.isCovered(400.01), false)
  assert.throws(() => s.setAnchor({ kind: 'route', routeId: 'main', s: 401 }), RangeError)
  assert.throws(() => s.setAnchor({ kind: 'route', routeId: 'main', s: -1 }), RangeError)
  assert.equal(s.snapshot().anchor.s, 350, 'invalid setAnchor leaves previous anchor intact')

  const route = h.db.route('main')
  assert.equal(routeCellAtS(route, 100).id, 'c1', 'boundary belongs to the next cell')
  assert.equal(routeCellAtS(route, 399.9).id, 'c3')
  assert.equal(routeCellAtS(route, 400).id, 'c3', 's === sMax is the last cell (closed endpoint)')
  assert.equal(routeCellAtS(route, 400.0001), null)
  assert.equal(routeCellAtS(route, -0.0001), null)
  assert.deepEqual(routeCellsInS(route, 5, 230).map((c) => c.id), ['c0', 'c1', 'c2'])
})

test('U-01b: anchor epsilon debounce and direction flip replan', async () => {
  const route = makeRoute('main', [
    makeCell('c0', 'main', [0, 100]),
    makeCell('c1', 'main', [100, 200]),
    makeCell('c2', 'main', [200, 300]),
    makeCell('c3', 'main', [300, 400]),
  ], { streaming: { lookaheadM: 120, keepBehindM: 75 } })
  const h = makeHarness({ routes: [route] })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 80, dirSign: 1 })
  assert.deepEqual(s.snapshot().desired.slice().sort(), ['c0', 'c1'], 'window [5,200) excludes c2')

  s.setAnchor({ kind: 'route', routeId: 'main', s: 81, dirSign: 1 })
  assert.equal(s.snapshot().anchor.s, 81, 'anchor s always updates for stall timing')
  assert.deepEqual(s.snapshot().desired.slice().sort(), ['c0', 'c1'], 'delta 1 < epsilon 2: no replan')

  s.setAnchor({ kind: 'route', routeId: 'main', s: 82, dirSign: 1 })
  assert.deepEqual(s.snapshot().desired.slice().sort(), ['c0', 'c1', 'c2'], 'delta 2 >= epsilon: replan')

  // direction flip replans even with delta 0
  s.setAnchor({ kind: 'route', routeId: 'main', s: 100, dirSign: 1 })
  assert.deepEqual(s.snapshot().desired.slice().sort(), ['c0', 'c1', 'c2'])
  s.setAnchor({ kind: 'route', routeId: 'main', s: 100, dirSign: -1 })
  assert.deepEqual(s.snapshot().desired.slice().sort(), ['c0', 'c1'], 'negative window [−20,175] drops c2')
})

test('U-02: lookahead 150 prefetches two ahead cells (not just ci+1)', async () => {
  const h = makeHarness()
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 80, dirSign: 1 })
  await h.advanceUntil(() => s.snapshot().loaded.includes('c2'), 2000)
  assert.ok(s.snapshot().loaded.includes('c0'))
  assert.ok(s.snapshot().loaded.includes('c1'))
  assert.ok(s.snapshot().loaded.includes('c2'), 'c2 is 2 cells ahead of anchor cell c0')
  assert.ok(h.loaders.gameplay.calls.some((c) => c.cellId === 'c2'))
  // never goes to c3: window ends at 230
  assert.equal(h.loaders.gameplay.calls.some((c) => c.cellId === 'c3'), false)
})

// ---------------------------------------------------------------------------
// U-03: layer order and gate-first
// ---------------------------------------------------------------------------

test('U-03: maxConcurrent=1 strictly gameplay -> collision -> navigation -> visual', async () => {
  const h = makeHarness({ config: { maxConcurrent: 1, lookaheadM: 0, keepBehindM: 0 } })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  await h.advanceUntil(() => s.snapshot().visualLoaded.includes('c0'), 1000)
  const starts = h.eventsOf('layer.start').filter((e) => e.cellId === 'c0')
  assert.deepEqual(starts.map((e) => e.layer), ['gameplay', 'collision', 'navigation', 'visual'])
  const loadedAt = h.events.findIndex((e) => e.type === 'cell.loaded' && e.cellId === 'c0')
  const firstVisualAt = h.events.findIndex((e) => e.type === 'layer.start' && e.layer === 'visual')
  assert.ok(loadedAt >= 0 && loadedAt < firstVisualAt, 'cell.loaded must precede the first visual.start')
  assert.equal(s.isCovered(50), true)
})

test('U-03: maxConcurrent=2 gate-first: no visual.start before every window required layer is ready', async () => {
  const h = makeHarness({ config: { maxConcurrent: 2 } })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 0, dirSign: 1 })
  assert.deepEqual(s.snapshot().desired.slice().sort(), ['c0', 'c1'])
  let maxActive = 0
  for (let i = 0; i < 500; i++) {
    s.tick(16)
    const snap = s.snapshot()
    maxActive = Math.max(maxActive, snap.active)
    assert.ok(snap.active <= 2, 'active attempts must stay <= maxConcurrent')
    await h.flush()
    const after = s.snapshot()
    if (after.visualLoaded.includes('c0') && after.visualLoaded.includes('c1') && after.pending.length === 0) break
  }
  assert.equal(maxActive, 2)
  const evs = h.events
  const firstVisual = evs.findIndex((e) => e.type === 'layer.start' && e.layer === 'visual')
  assert.ok(firstVisual >= 0, 'visual must eventually start')
  let lastRequiredReady = -1
  for (let i = 0; i < evs.length; i++) {
    if (evs[i].type === 'layer.ready' && GATE_LAYERS.includes(evs[i].layer)) lastRequiredReady = i
  }
  assert.ok(lastRequiredReady >= 0 && firstVisual > lastRequiredReady, 'all window-required layers ready before any visual.start')
  const c0Loaded = evs.findIndex((e) => e.type === 'cell.loaded' && e.cellId === 'c0')
  const c1Loaded = evs.findIndex((e) => e.type === 'cell.loaded' && e.cellId === 'c1')
  assert.ok(c0Loaded >= 0 && c0Loaded < firstVisual)
  assert.ok(c1Loaded >= 0 && c1Loaded < firstVisual)
})

// ---------------------------------------------------------------------------
// U-04 / U-05: required-triad gate, ensure semantics and closure
// ---------------------------------------------------------------------------

test('U-04: full triad gate: gameplay+collision ready, navigation pending -> not covered, ensure unresolved', async () => {
  const h = makeHarness({ config: { maxConcurrent: 3, lookaheadM: 0, keepBehindM: 0 }, manualLayers: STREAM_LAYERS })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  const p = capture(s.ensure('c0'))
  await h.step()
  assert.equal(h.loaders.gameplay.calls.length, 1)
  assert.equal(h.loaders.collision.calls.length, 1)
  assert.equal(h.loaders.navigation.calls.length, 1)
  assert.equal(h.loaders.visual.calls.length, 0, 'no visual dispatch before the required triad is ready')
  assert.equal(s.snapshot().reservedBytes, 60)
  assert.equal(s.snapshot().loadedBytes, 0)
  assert.equal(s.snapshot().peakBytes, 60)

  h.loaders.gameplay.answerNext()
  h.loaders.collision.answerNext()
  await h.flush()
  assert.equal(s.isCovered(50), false, 'two of three required layers is not covered')
  assert.equal(p.done, false, 'ensure must not resolve early')
  assert.equal(s.snapshot().loaded.includes('c0'), false)
  assert.equal(h.eventsOf('cell.loaded').length, 0)

  await h.step()
  assert.equal(h.loaders.navigation.calls.length, 1)
  assert.equal(s.isCovered(50), false)
  assert.equal(s.snapshot().reservedBytes, 30)
  assert.equal(s.snapshot().loadedBytes, 30)

  h.loaders.navigation.answerNext()
  await h.flush()
  assert.equal(s.isCovered(50), true)
  assert.equal(p.done, true)
  assert.equal(p.value.cellId, 'c0')
  assert.deepEqual([...p.value.layers].sort(), ['collision', 'gameplay', 'navigation'])
  assert.equal(h.eventsOf('cell.loaded').length, 1)
  assert.equal(h.eventsOf('cell.visualReady').length, 0)
  assert.equal(h.loaders.visual.calls.length, 0, 'visual is only dispatched after a tick that sees the gate open')
  assert.equal(s.getLayer('c0', 'visual'), undefined)
  assert.equal(s.snapshot().reservedBytes, 0)
  assert.equal(s.snapshot().loadedBytes, 60)

  await h.step()
  assert.equal(h.loaders.visual.calls.length, 1)
  assert.equal(s.snapshot().reservedBytes, 100)
  assert.equal(s.snapshot().loadedBytes, 60)
  assert.equal(s.snapshot().peakBytes, 160)
  h.loaders.visual.answerNext()
  await h.flush()
  assert.equal(h.eventsOf('cell.visualReady').length, 1, 'cell.visualReady is a separate signal from cell.loaded')
  assert.equal(h.eventsOf('cell.loaded').length, 1)
  assert.equal(s.isCovered(50), true, 'visual is never part of the gate')
  assert.equal(s.snapshot().loadedBytes, 160)
  assert.equal(s.snapshot().reservedBytes, 0)
  assert.equal(s.snapshot().peakBytes, 160)
})

test('U-05: ensure(collision) resolves on collision only; gate still requires the full triad', async () => {
  const h = makeHarness({ config: { maxConcurrent: 3, lookaheadM: 0, keepBehindM: 0 }, manualLayers: STREAM_LAYERS })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  const p = capture(s.ensure('c0', ['collision']))
  await h.step()
  assert.equal(h.loaders.gameplay.calls.length, 1)
  assert.equal(h.loaders.collision.calls.length, 1)
  assert.equal(h.loaders.navigation.calls.length, 1)
  h.loaders.collision.answerNext()
  await h.flush()
  assert.equal(p.done, true, 'collision-only ensure resolves')
  assert.deepEqual([...p.value.layers], ['collision'])
  assert.equal(s.isCovered(50), false, 'but the gate is still closed without gameplay + navigation')
  h.loaders.gameplay.answerNext()
  h.loaders.navigation.answerNext()
  await h.flush()
  assert.equal(s.isCovered(50), true)
})

test('U-05: ensure(visual) auto-includes required prerequisites and resolves after visual', async () => {
  const h = makeHarness({ config: { maxConcurrent: 2 } })
  const s = h.streamer
  const p = capture(s.ensure('c0', ['visual']))
  await h.advanceUntil(() => p.done, 500)
  assert.equal(p.done, true)
  assert.ok(!p.error)
  assert.deepEqual([...p.value.layers].sort(), ['collision', 'gameplay', 'navigation', 'visual'])
  assert.equal(s.snapshot().visualLoaded.includes('c0'), true)
  assert.equal(s.isCovered(0), false, 'no anchor => no active route for isCovered')
  assert.deepEqual(h.eventsOf('layer.start').map((e) => e.layer).filter((l, i, arr) => arr.indexOf(l) === i), ['gameplay', 'collision', 'navigation', 'visual'])

  // already-ready ensure resolves without any tick
  const callsBefore = h.loaders.gameplay.calls.length
  const p2 = capture(s.ensure('c0'))
  await h.flush()
  assert.equal(p2.done, true)
  assert.equal(p2.value.cellId, 'c0')
  assert.equal(h.loaders.gameplay.calls.length, callsBefore)
})

test('U-05: ensure signal abort rejects aborted (anchor demand keeps loading)', async () => {
  const h = makeHarness({ config: { maxConcurrent: 2, lookaheadM: 0, keepBehindM: 0 } })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  const controller = new AbortController()
  const p = capture(s.ensure('c0', undefined, { signal: controller.signal }))
  s.tick(16)
  controller.abort()
  await h.flush()
  assert.equal(p.done, true)
  assert.equal(p.error && p.error.code, 'aborted')
  await h.advanceUntil(() => s.isCovered(50), 300)
  assert.equal(s.isCovered(50), true, 'anchor demand continues after only the caller demand aborted')
})

// ---------------------------------------------------------------------------
// U-06: dedupe and concurrency ceiling
// ---------------------------------------------------------------------------

test('U-06: 50 concurrent ensure(c0) share one attempt per layer (dedupe)', async () => {
  const h = makeHarness({ config: { maxConcurrent: 2 } })
  const s = h.streamer
  const ps = []
  for (let i = 0; i < 50; i++) ps.push(capture(s.ensure('c0')))
  await h.advanceUntil(() => ps.every((p) => p.done), 1000)
  for (const p of ps) {
    assert.equal(p.error, undefined)
    assert.equal(p.value.cellId, 'c0')
  }
  for (const layer of GATE_LAYERS) {
    assert.equal(h.loaders[layer].calls.filter((c) => c.cellId === 'c0').length, 1, layer + ' loaded once')
  }
  const snap = s.snapshot()
  assert.ok(snap.counters.dedupeHits > 0, 'dedupeHits counted')
  assert.equal(snap.counters.attempts, 3)
  assert.equal(snap.counters.retries, 0)
})

test('U-06: desired 6 cells never exceed maxConcurrent=2; a freed slot admits the next', async () => {
  const cells = Array.from({ length: 6 }, (_, i) => makeCell('c' + i, 'main', [i * 100, (i + 1) * 100]))
  const route = makeRoute('main', cells, { streaming: { lookaheadM: 1000, keepBehindM: 0 } })
  const h = makeHarness({ routes: [route], config: { maxConcurrent: 2 }, manualLayers: STREAM_LAYERS })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 0 })
  assert.equal(s.snapshot().desired.length, 6)

  s.tick(16)
  assert.equal(s.snapshot().active, 2, 'two attempts dispatched on the first tick')
  await h.flush()
  assert.equal(s.snapshot().active, 2, 'manual loaders leave attempts in flight')
  let totalCalls = STREAM_LAYERS.reduce((n, layer) => n + (h.loaders[layer]?.calls.length ?? 0), 0)
  assert.equal(totalCalls, 2)
  assert.equal(h.loaders.gameplay.calls[0].cellId, 'c0')
  assert.equal(h.loaders.collision.calls[0].cellId, 'c0')

  // resolve exactly one in-flight attempt -> the next tick may admit exactly one new task
  h.loaders.gameplay.answerNext()
  await h.flush()
  assert.equal(s.snapshot().active, 1)
  s.tick(16)
  assert.equal(s.snapshot().active, 2)
  await h.flush()
  totalCalls = STREAM_LAYERS.reduce((n, layer) => n + (h.loaders[layer]?.calls.length ?? 0), 0)
  assert.equal(totalCalls, 3, 'only one new attempt after one slot freed')

  let maxActive = 0
  for (let i = 0; i < 200; i++) {
    s.tick(16)
    maxActive = Math.max(maxActive, s.snapshot().active)
    assert.ok(s.snapshot().active <= 2, 'in-flight <= maxConcurrent at every tick')
    await h.flush()
    const snap = s.snapshot()
    if (snap.loaded.length === 6 && snap.pending.length === 0) break
    for (const layer of STREAM_LAYERS) {
      for (const call of h.loaders[layer]?.pendingCalls() ?? []) call.resolve()
    }
    await h.flush()
  }
  assert.equal(maxActive, 2)
  const done = s.snapshot()
  assert.equal(done.loaded.length, 6)
  assert.equal(done.pending.length, 0)
  assert.equal(done.counters.attempts, 24, '6 cells x (3 required + 1 visual)')
  assert.equal(done.loadedBytes, 6 * (10 + 20 + 30 + 100))
})

test('U-06: maxConcurrent is clamped to the hard ceiling of 3', async () => {
  const h = makeHarness({ config: { maxConcurrent: 99, lookaheadM: 0, keepBehindM: 0 }, manualLayers: STREAM_LAYERS })
  const s = h.streamer
  assert.equal(s.getConfig().maxConcurrent, 3)
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  s.tick(16)
  await h.flush()
  assert.equal(s.snapshot().active, 3)
})

// ---------------------------------------------------------------------------
// U-07: preemption
// ---------------------------------------------------------------------------

test('U-07: an in-flight B4 preload is preempted for a new B0 gate demand', async () => {
  const h = makeHarness({ config: { maxConcurrent: 1, lookaheadM: 0, keepBehindM: 0 }, manualLayers: STREAM_LAYERS })
  const s = h.streamer
  const ticket = s.preload(['c2'])
  s.tick(16)
  await h.flush()
  assert.equal(s.snapshot().active, 1)
  assert.equal(h.loaders.gameplay.calls.length, 1)
  assert.equal(h.loaders.gameplay.calls[0].cellId, 'c2')
  assert.equal(h.loaders.gameplay.calls[0].attempt, 1)

  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  s.tick(16)

  const cancelled = h.eventsOf('cell.cancelled').filter((e) => e.reason === 'preempted')
  assert.equal(cancelled.length, 1)
  assert.equal(cancelled[0].cellId, 'c2')
  assert.equal(cancelled[0].layer, 'gameplay')
  assert.equal(h.loaders.gameplay.calls[0].signal.aborted, true)
  assert.equal(h.loaders.gameplay.calls.length, 2, 'B0 gate attempt dispatched immediately in the same tick')
  assert.equal(h.loaders.gameplay.calls[1].cellId, 'c0')
  assert.equal(h.loaders.gameplay.calls[1].attempt, 1, 'cancellation does not consume an attempt number')
  assert.equal(s.snapshot().counters.preemptions, 1)
  assert.equal(s.snapshot().active, 1)
  // the preempted demand was not cancelled: it survives for a later tick
  assert.equal(ticket.cells.length, 1)
})

test('U-07: a current-visual in-flight attempt is never preempted for a new B0 demand', async () => {
  const h = makeHarness({
    config: { maxConcurrent: 1, lookaheadM: 0, keepBehindM: 0 },
    manualLayers: ['visual'],
  })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  await h.advanceUntil(() => h.loaders.visual.calls.length === 1, 300)
  assert.equal(s.snapshot().active, 1)
  assert.equal(h.loaders.visual.calls[0].cellId, 'c0')
  const visualSignal = h.loaders.visual.calls[0].signal

  const p = capture(s.ensure('c2', ['collision']))
  s.tick(16)
  await h.flush()
  assert.equal(visualSignal.aborted, false, 'current visual must not be preempted')
  assert.equal(h.loaders.collision.calls.filter((c) => c.cellId === 'c2').length, 0, 'no slot: the B0 demand waits')
  assert.equal(s.snapshot().counters.preemptions, 0)
  assert.equal(h.eventsOf('cell.cancelled').filter((e) => e.reason === 'preempted').length, 0)
  assert.equal(s.isCovered(50), true)

  h.loaders.visual.answerNext()
  await h.flush()
  s.tick(16)
  await h.flush()
  assert.equal(h.loaders.collision.calls.filter((c) => c.cellId === 'c2').length, 1)
  assert.equal(h.loaders.collision.calls.find((c) => c.cellId === 'c2').cellId, 'c2')
  assert.equal(p.done, true, 'collision ensure resolves after current visual finishes')
})

// ---------------------------------------------------------------------------
// U-08: abort, late results, no stale commit
// ---------------------------------------------------------------------------

test('U-08: abort while queued rejects ensure cancelled without calling the loader; repeated abort is idempotent', async () => {
  const h = makeHarness({ config: { maxConcurrent: 1, lookaheadM: 0, keepBehindM: 0 } })
  const s = h.streamer
  const p = capture(s.ensure('c0'))
  s.abort('c0')
  await h.flush()
  assert.equal(p.done, true)
  assert.equal(p.error && p.error.code, 'cancelled')
  assert.equal(h.loaders.gameplay.calls.length, 0)
  assert.equal(s.snapshot().pending.length, 0)
  const cancelsAfterFirst = s.snapshot().counters.cancels
  const eventCount = h.events.length
  s.abort('c0')
  await h.flush()
  assert.equal(h.events.length, eventCount, 'second abort is a no-op')
  assert.equal(s.snapshot().counters.cancels, cancelsAfterFirst)
})

test('U-08: abort while loading aborts the signal; late resolve is disposed, not committed; anchor demand reloads', async () => {
  const h = makeHarness({ config: { maxConcurrent: 1, lookaheadM: 0, keepBehindM: 0 } })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  const p = capture(s.ensure('c0'))
  s.tick(16)
  assert.equal(h.loaders.gameplay.calls.length, 1)
  s.abort('c0')
  assert.equal(h.loaders.gameplay.calls[0].signal.aborted, true)
  assert.equal(h.eventsOf('cell.cancelled').some((e) => e.cellId === 'c0' && e.layer === 'gameplay'), true)
  await h.flush()
  assert.equal(p.done, true)
  assert.equal(p.error && p.error.code, 'cancelled')
  assert.equal(s.snapshot().loaded.includes('c0'), false)
  assert.equal(s.isCovered(50), false)
  assert.equal(h.eventsOf('layer.ready').length, 0, 'late resolved result must not emit layer.ready')
  assert.equal(h.loaders.gameplay.disposals.length, 1, 'late resolved resource is disposed')
  assert.equal(s.snapshot().active, 0)

  // anchor still demands c0 -> the next tick re-queues and reloads from attempt 1
  s.tick(16)
  await h.flush()
  assert.equal(h.loaders.gameplay.calls.length, 2)
  assert.equal(h.loaders.gameplay.calls[1].attempt, 1, 'attempt counter restarts after a cancellation')
  await h.advanceUntil(() => s.isCovered(50), 300)
  assert.equal(s.isCovered(50), true)
  assert.equal(s.snapshot().loaded.includes('c0'), true)
  assert.equal(h.eventsOf('cell.loaded').length, 1)
})

test('U-08: abort("all") aborts non-lease in-flight work and leaves ready layers untouched', async () => {
  const h = makeHarness({ config: { maxConcurrent: 1, lookaheadM: 0, keepBehindM: 0 }, manualLayers: STREAM_LAYERS })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  s.tick(16); await h.flush()
  assert.equal(h.loaders.gameplay.calls.length, 1)
  h.loaders.gameplay.answerNext(); await h.flush()
  s.tick(16); await h.flush()
  assert.equal(h.loaders.collision.calls.length, 1)
  assert.equal(s.getLayer('c0', 'gameplay') !== undefined, true)

  s.abort('all')
  assert.equal(h.loaders.collision.calls[0].signal.aborted, true)
  assert.equal(h.loaders.gameplay.calls[0].signal.aborted, false)
  assert.equal(s.getLayer('c0', 'gameplay') !== undefined, true, 'ready layer stays ready across abort')
  await h.flush()
  assert.equal(s.getLayer('c0', 'gameplay') !== undefined, true)
  assert.equal(s.isCovered(50), false)
})

// ---------------------------------------------------------------------------
// U-10: retry with exponential backoff
// ---------------------------------------------------------------------------

test('U-10: backoff 400 -> 800 ms (jitter 0), attempt 3 succeeds; no duplicate attempt while waiting', async () => {
  const h = makeHarness({ config: { maxConcurrent: 2, retryBaseMs: 400, retryMaxMs: 8000, retryJitter: 0, maxAttempts: 3 } })
  const s = h.streamer
  h.loaders.gameplay.failuresRemaining = 2
  const p = capture(s.ensure('c0', ['gameplay']))
  await h.step()
  assert.equal(p.done, false)
  assert.equal(h.loaders.gameplay.calls.length, 1)
  assert.equal(h.loaders.gameplay.calls[0].attempt, 1)
  let failed = h.eventsOf('layer.failed')
  assert.equal(failed.length, 1)
  assert.equal(failed[0].attempt, 1)
  assert.equal(failed[0].terminal, false)
  assert.equal(failed[0].retryInMs, 400)
  assert.equal(s.snapshot().pending.length, 1)

  // ticking 320 ms more stays inside backoff: no attempt 2 yet
  await h.advance(320, 16)
  assert.equal(h.loaders.gameplay.calls.length, 1, 'no retry before retryAt')
  assert.equal(s.snapshot().pending[0].attempt, 2)

  let guard = 0
  while (h.loaders.gameplay.calls.length < 2 && guard++ < 100) await h.step()
  assert.equal(h.loaders.gameplay.calls.length, 2)
  assert.equal(h.loaders.gameplay.calls[1].attempt, 2)
  await h.flush()
  let starts = h.eventsOf('layer.start')
  assert.equal(starts[1].at - starts[0].at, 400, 'first retry after 400 ms of tick time')
  failed = h.eventsOf('layer.failed')
  assert.equal(failed.length, 2)
  assert.equal(failed[1].attempt, 2)
  assert.equal(failed[1].retryInMs, 800)

  guard = 0
  while (h.loaders.gameplay.calls.length < 3 && guard++ < 100) await h.step()
  await h.flush()
  starts = h.eventsOf('layer.start')
  assert.equal(starts[2].at - starts[1].at, 800, 'second retry after 800 ms of tick time')
  assert.equal(starts[2].attempt, 3)
  assert.equal(p.done, true)
  assert.equal(p.error, undefined)
  assert.equal(h.loaders.gameplay.calls.length, 3)
  const ready = h.eventsOf('layer.ready')
  assert.equal(ready.length, 1)
  assert.equal(ready[0].attempt, 3)
  const snap = s.snapshot()
  assert.equal(snap.counters.attempts, 3)
  assert.equal(snap.counters.retries, 2)
  assert.equal(snap.pending.length, 0)
  assert.equal(snap.failed.length, 0)
})

// ---------------------------------------------------------------------------
// U-11: terminal failure, manual retry
// ---------------------------------------------------------------------------

test('U-11: 3 terminal failures -> cell.failed once + ensure rejects; no retry storm; retry() restores', async () => {
  const h = makeHarness({ config: { maxConcurrent: 2, retryBaseMs: 20, retryMaxMs: 20, retryJitter: 0, maxAttempts: 3, lookaheadM: 0, keepBehindM: 0 } })
  const s = h.streamer
  h.loaders.gameplay.failuresRemaining = 3
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  const p = capture(s.ensure('c0'))
  await h.advanceUntil(() => p.done, 500)
  assert.equal(p.done, true)
  assert.equal(p.error instanceof StreamError, true)
  assert.equal(p.error.code, 'loader')
  assert.equal(h.loaders.gameplay.calls.filter((c) => c.cellId === 'c0').length, 3)
  assert.equal(h.eventsOf('cell.failed').length, 1)
  assert.equal(h.eventsOf('layer.failed').filter((e) => e.terminal).length, 1)
  assert.equal(s.isCovered(50), false)
  assert.deepEqual(s.snapshot().failed, [{ cellId: 'c0', layer: 'gameplay', code: 'loader', attempts: 3 }])
  assert.equal(s.snapshot().pending.length, 0)

  // a fresh ensure in terminal state rejects with the cached error and never re-loads
  const again = capture(s.ensure('c0'))
  await h.flush()
  assert.equal(again.done, true)
  assert.equal(again.error && again.error.code, 'loader')
  await h.advance(10000, 100)
  assert.equal(h.loaders.gameplay.calls.filter((c) => c.cellId === 'c0').length, 3, 'no automatic retry storm for 10 s')
  assert.equal(h.eventsOf('cell.failed').length, 1)

  s.retry('c0')
  const p2 = capture(s.ensure('c0'))
  await h.advanceUntil(() => p2.done, 500)
  assert.equal(p2.done, true)
  assert.equal(p2.error, undefined)
  assert.equal(s.isCovered(50), true)
  assert.equal(h.loaders.gameplay.calls.filter((c) => c.cellId === 'c0').length, 4, 'retry resets attempts and loads once more')
  assert.equal(h.eventsOf('cell.failed').length, 1)

  const before = h.loaders.gameplay.calls.length
  s.retry('c0')
  await h.step()
  assert.equal(h.loaders.gameplay.calls.length, before, 'retry() on a ready cell is a no-op')
  assert.equal(s.isCovered(50), true)
})

// ---------------------------------------------------------------------------
// U-09: timeout and stall
// ---------------------------------------------------------------------------

test('U-09: stall at ~3 s (once), timeout at ~15 s, 3 timeouts -> terminal; stall re-arms after retry', async () => {
  const route = makeRoute('main', [
    makeCell('c0', 'main', [0, 100], { present: ['collision'] }),
    makeCell('c1', 'main', [100, 200], { present: ['collision'] }),
    makeCell('c2', 'main', [200, 300], { present: ['collision'] }),
    makeCell('c3', 'main', [300, 400], { present: ['collision'] }),
  ], { streaming: { requiredLayers: ['collision'] } })
  const h = makeHarness({
    routes: [route],
    config: {
      maxConcurrent: 1, lookaheadM: 0, keepBehindM: 0,
      layerTimeoutMs: 15000, stallAfterMs: 3000,
      maxAttempts: 3, retryBaseMs: 400, retryMaxMs: 8000, retryJitter: 0,
    },
  })
  const s = h.streamer
  for (const layer of STREAM_LAYERS) if (h.loaders[layer]) h.loaders[layer].mode = 'hang'
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  const p = capture(s.ensure('c0'))

  await h.advanceUntil(() => h.eventsOf('stream.stalled').length === 1, 400)
  const stalled = h.eventsOf('stream.stalled')[0]
  assert.ok(stalled.at >= 3000 && stalled.at <= 3100, 'stall emitted around 3 s, got at=' + stalled.at)
  assert.ok(stalled.waitedMs >= 3000)
  assert.deepEqual(stalled.waitingFor.map((w) => w.cellId + ':' + w.layer).sort(), ['c0:collision'])
  assert.equal(s.snapshot().counters.stalls, 1)

  await h.advance(1000, 16)
  assert.equal(h.eventsOf('stream.stalled').length, 1, 'stall is edge-triggered once per waiting episode')
  assert.equal(s.snapshot().counters.stalls, 1)

  await h.advanceUntil(() => p.done, 6000)
  assert.equal(p.done, true)
  assert.equal(p.error && p.error.code, 'timeout')
  assert.equal(p.error instanceof StreamError, true)
  const timeoutFails = h.eventsOf('layer.failed').filter((e) => e.code === 'timeout')
  assert.equal(timeoutFails.length, 3)
  assert.equal(timeoutFails[0].at >= 15000 && timeoutFails[0].at <= 15200, true, 'first timeout near 15 s, got ' + timeoutFails[0].at)
  assert.deepEqual(timeoutFails.map((e) => e.retryInMs).slice(0, 2), [400, 800])
  assert.equal(timeoutFails[2].terminal, true)
  assert.equal(h.loaders.collision.calls.length, 3)
  assert.equal(h.eventsOf('cell.failed').length, 1)
  assert.deepEqual(s.snapshot().failed, [{ cellId: 'c0', layer: 'collision', code: 'timeout', attempts: 3 }])
  assert.equal(s.snapshot().active, 0)
  assert.equal(s.snapshot().pending.length, 0)
  assert.equal(s.snapshot().counters.timeouts, 3)
  assert.equal(h.eventsOf('stream.stalled').length, 1, 'terminal failure ends the waiting episode without another stall')

  await h.advance(10000, 100)
  assert.equal(h.loaders.collision.calls.length, 3, 'no retry storm after terminal timeout')

  // retry starts a fresh episode: stall fires again once after another 3 s
  s.retry('c0')
  await h.advanceUntil(() => h.eventsOf('stream.stalled').length === 2, 500)
  assert.equal(h.eventsOf('stream.stalled').length, 2)
  assert.equal(s.snapshot().counters.stalls, 2)
  assert.equal(h.loaders.collision.calls.length, 4)
})

// ---------------------------------------------------------------------------
// U-12: leases / refcount / demand protection
// ---------------------------------------------------------------------------

test('U-12: acquire protects across anchor move; release -> grace -> evict; double release no-op', async () => {
  const h = makeHarness({ config: { maxConcurrent: 2, lookaheadM: 0, keepBehindM: 0, evictGraceMs: 200 } })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  const lease = s.acquire('c0', 'physics', { layers: ['collision'] })
  assert.equal(lease.cellId, 'c0')
  assert.equal(lease.owner, 'physics')
  assert.deepEqual([...lease.layers], ['collision'])
  assert.equal(lease.released, false)
  const ready = capture(lease.ready)
  await h.advanceUntil(() => ready.done, 400)
  assert.equal(ready.error, undefined)
  assert.equal(ready.value.cellId, 'c0')
  await h.advanceUntil(() => s.snapshot().loaded.includes('c0'), 300)
  assert.deepEqual(s.snapshot().leases.map((l) => ({ leaseId: l.leaseId, cellId: l.cellId, owner: l.owner })), [
    { leaseId: lease.id, cellId: 'c0', owner: 'physics' },
  ])
  assert.equal(s.snapshot().counters.acquires, 1)

  s.setAnchor({ kind: 'route', routeId: 'main', s: 350 })
  await h.advance(10000, 100)
  assert.equal(s.snapshot().loaded.includes('c0'), true, 'lease keeps c0 loaded 10 s after it left the window')
  assert.equal(h.eventsOf('cell.evicted').filter((e) => e.cellId === 'c0').length, 0)
  assert.equal(s.getLayer('c0', 'collision') !== undefined, true)

  lease.release()
  assert.equal(lease.released, true)
  assert.deepEqual(s.snapshot().leases, [])
  assert.equal(s.snapshot().counters.releases, 1)
  lease.release()
  s.release(lease)
  assert.equal(s.snapshot().counters.releases, 1, 'double release must not decrement twice')
  await h.step()
  await h.advance(100, 16)
  assert.equal(s.snapshot().loaded.includes('c0'), true, 'still inside evictGraceMs after release')
  await h.advanceUntil(() => !s.snapshot().loaded.includes('c0'), 200)
  const ev = h.eventsOf('cell.evicted').filter((e) => e.cellId === 'c0')
  assert.equal(ev.length, 1)
  assert.equal(ev[0].reason, 'behind')
  assert.equal(s.getLayer('c0', 'collision'), undefined)
  assert.equal(s.isCovered(50), false)
})

test('U-12b: a resolved request ticket keeps demand alive until cancel(); cancel -> grace -> evict', async () => {
  const h = makeHarness({ config: { maxConcurrent: 2, lookaheadM: 0, keepBehindM: 0, evictGraceMs: 100 } })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  await h.advanceUntil(() => s.snapshot().loaded.includes('c0'), 400)

  const req = s.request('c0', { layers: ['collision'], reason: 'owner-check' })
  const rr = capture(req.promise)
  await h.advanceUntil(() => rr.done, 100)
  assert.equal(rr.done, true)
  assert.equal(rr.value.cellId, 'c0')

  s.setAnchor({ kind: 'route', routeId: 'main', s: 350 })
  await h.advance(5000, 100)
  assert.equal(s.snapshot().loaded.includes('c0'), true, 'a resolved but uncancelled request ticket still protects c0')
  assert.equal(h.eventsOf('cell.evicted').filter((e) => e.cellId === 'c0').length, 0)

  req.cancel()
  await h.step()
  await h.advance(300, 16)
  assert.equal(s.snapshot().loaded.includes('c0'), false)
  const ev = h.eventsOf('cell.evicted').find((e) => e.cellId === 'c0')
  assert.ok(ev && ev.reason === 'behind')
})

// ---------------------------------------------------------------------------
// U-13: eviction safety
// ---------------------------------------------------------------------------

test('U-13: out-of-window + grace evicts with fixed disposal order, clears getLayer, emits once', async () => {
  const h = makeHarness({ config: { maxConcurrent: 2, lookaheadM: 0, keepBehindM: 0, evictGraceMs: 200 } })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  await h.advanceUntil(() => {
    const sn = s.snapshot()
    return sn.loaded.includes('c0') && sn.visualLoaded.includes('c0') && sn.pending.length === 0
  }, 500)
  assert.equal(s.getLayer('c0', 'visual') !== undefined, true)

  s.setAnchor({ kind: 'route', routeId: 'main', s: 150 })
  await h.step()
  await h.advance(100, 16)
  assert.equal(s.snapshot().loaded.includes('c0'), true, 'still inside evictGraceMs')
  assert.equal(h.eventsOf('cell.evicted').length, 0)

  await h.advanceUntil(() => !s.snapshot().loaded.includes('c0'), 200)
  const ev = h.eventsOf('cell.evicted').filter((e) => e.cellId === 'c0')
  assert.equal(ev.length, 1)
  assert.equal(ev[0].reason, 'behind')
  assert.equal(ev[0].bytes, 160)
  assert.equal(s.getLayer('c0', 'collision'), undefined)
  assert.equal(s.getLayer('c0', 'visual'), undefined)
  assert.equal(s.snapshot().loaded.includes('c0'), false)
  const order = h.disposalLog.filter((d) => d.cellId === 'c0').map((d) => d.layer)
  assert.deepEqual(order, ['visual', 'gameplay', 'navigation', 'collision'], 'fixed dispose order: presentation first, collision last')
  for (const layer of order) {
    assert.equal(h.disposalLog.filter((d) => d.cellId === 'c0' && d.layer === layer).length, 1, layer + ' disposed exactly once')
  }
  await h.advance(500, 16)
  assert.equal(h.eventsOf('cell.evicted').filter((e) => e.cellId === 'c0').length, 1, 'evict is idempotent')
  assert.deepEqual(EVICT_DISPOSE_ORDER, ['hlod', 'audio', 'visual', 'gameplay', 'navigation', 'collision'])
})

test('U-13: re-entering the window inside grace cancels the pending eviction', async () => {
  const h = makeHarness({ config: { maxConcurrent: 2, lookaheadM: 0, keepBehindM: 0, evictGraceMs: 200 } })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  await h.advanceUntil(() => s.snapshot().loaded.includes('c0'), 400)
  s.setAnchor({ kind: 'route', routeId: 'main', s: 150 })
  await h.step()
  await h.advance(100, 16)
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  await h.advance(1000, 16)
  assert.equal(s.snapshot().loaded.includes('c0'), true)
  assert.equal(h.eventsOf('cell.evicted').filter((e) => e.cellId === 'c0').length, 0)
  assert.equal(h.disposalLog.filter((d) => d.cellId === 'c0').length, 0)
})

test('U-13: a throwing disposer is caught -> stream.error, other layers still disposed', async () => {
  const h = makeHarness({ config: { maxConcurrent: 2, lookaheadM: 0, keepBehindM: 0, evictGraceMs: 0 } })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  await h.advanceUntil(() => {
    const sn = s.snapshot()
    return sn.loaded.includes('c0') && sn.visualLoaded.includes('c0') && sn.pending.length === 0
  }, 500)
  h.loaders.visual.disposeBehavior = 'throw'
  s.setAnchor({ kind: 'route', routeId: 'main', s: 150 })
  await h.step()
  await h.advanceUntil(() => !s.snapshot().loaded.includes('c0'), 200)

  const errors = h.eventsOf('stream.error').filter((e) => e.phase === 'dispose')
  assert.equal(errors.length, 1)
  assert.equal(errors[0].cellId, 'c0')
  assert.equal(errors[0].layer, 'visual')
  assert.ok(errors[0].message.includes('dispose boom'))
  const order = h.disposalLog.filter((d) => d.cellId === 'c0').map((d) => d.layer)
  assert.deepEqual(order, ['visual', 'gameplay', 'navigation', 'collision'], 'after the throw the remaining layers still dispose in order')
  assert.equal(h.eventsOf('cell.evicted').filter((e) => e.cellId === 'c0').length, 1)
  assert.equal(s.getLayer('c0', 'collision'), undefined)
})

// ---------------------------------------------------------------------------
// U-14: budgets and LRU
// ---------------------------------------------------------------------------

test('U-14: visual budget evicts LRU out-of-window cells, then the queued visual proceeds', async () => {
  const h = makeHarness({ config: { maxConcurrent: 2, lookaheadM: 0, keepBehindM: 0, maxVisualBytes: 200, maxTotalBytes: 10000, evictGraceMs: 5000 } })
  const s = h.streamer
  const p0 = capture(s.ensure('c0', ['visual']))
  await h.advanceUntil(() => p0.done, 400)
  await h.step()
  const p1 = capture(s.ensure('c1', ['visual']))
  await h.advanceUntil(() => p1.done, 400)
  await h.step()
  assert.equal(s.snapshot().visualLoaded.includes('c0'), true)
  assert.equal(s.snapshot().visualLoaded.includes('c1'), true)
  assert.equal(s.snapshot().loadedBytes, 320)

  s.setAnchor({ kind: 'route', routeId: 'main', s: 350 })
  await h.advanceUntil(() => s.snapshot().visualLoaded.includes('c3'), 500)

  const evicted = h.eventsOf('cell.evicted')
  assert.equal(evicted.length, 1)
  assert.equal(evicted[0].cellId, 'c0', 'LRU: c0 was wanted before c1')
  assert.equal(evicted[0].reason, 'budget')
  assert.equal(s.getLayer('c0', 'visual'), undefined)
  assert.equal(s.snapshot().loaded.includes('c1'), true, 'c1 stays: only one eviction was needed to fit c3 visual')
  assert.equal(s.snapshot().visualLoaded.includes('c3'), true)
  assert.equal(s.snapshot().loadedBytes, 320)
  assert.ok(h.eventsOf('stream.budget').some((e) => e.reason === 'evict:c0' && e.skipped === 0))
})

test('U-14: budget never evicts leased/current-gate cells; blocked visual skips once per episode; release recovers', async () => {
  const h = makeHarness({ config: { maxConcurrent: 2, lookaheadM: 0, keepBehindM: 0, maxVisualBytes: 100, maxTotalBytes: 10000, evictGraceMs: 100000 } })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  await h.advanceUntil(() => {
    const sn = s.snapshot()
    return sn.loaded.includes('c0') && sn.visualLoaded.includes('c0') && sn.pending.length === 0
  }, 500)
  const lease = s.acquire('c0', 'keeper', { layers: ['collision'] })
  await lease.ready

  s.setAnchor({ kind: 'route', routeId: 'main', s: 350 })
  await h.advanceUntil(() => s.snapshot().loaded.includes('c3'), 400)
  await h.step()
  await h.step()
  assert.equal(h.eventsOf('stream.budget').filter((e) => e.skipped === 1).length, 1)
  assert.equal(s.snapshot().counters.budgetSkips, 1)
  assert.equal(s.snapshot().visualLoaded.includes('c3'), false)
  assert.equal(s.snapshot().loaded.includes('c0'), true, 'leased c0 is not evicted by budget pressure')
  assert.equal(s.eventsOf ? '' : '', '')
  assert.equal(h.eventsOf('cell.evicted').length, 0)

  const skipCount = h.eventsOf('stream.budget').filter((e) => e.skipped === 1).length
  await h.advance(1000, 16)
  assert.equal(h.eventsOf('stream.budget').filter((e) => e.skipped === 1).length, skipCount, 'budgetBlocked emits once per episode, not per tick')
  assert.equal(s.snapshot().visualLoaded.includes('c3'), false)
  assert.equal(h.eventsOf('cell.evicted').length, 0)

  lease.release()
  await h.advanceUntil(() => s.snapshot().visualLoaded.includes('c3'), 400)
  assert.equal(h.eventsOf('cell.evicted').some((e) => e.cellId === 'c0' && e.reason === 'budget'), true)
  assert.equal(s.getLayer('c0', 'visual'), undefined)
  assert.equal(s.snapshot().visualLoaded.includes('c3'), true)
  assert.equal(s.snapshot().counters.releases, 1)
})

test('U-14: required layers dispatch over a tiny total budget (visible overrun); visual is skipped once', async () => {
  const h = makeHarness({ config: { maxConcurrent: 2, lookaheadM: 0, keepBehindM: 0, maxVisualBytes: 1, maxTotalBytes: 1 } })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  await h.advanceUntil(() => s.snapshot().loaded.includes('c0'), 300)
  await h.advance(300, 16)

  assert.equal(s.isCovered(50), true, 'required layers must load regardless of soft budget')
  for (const layer of GATE_LAYERS) {
    assert.equal(h.loaders[layer].calls.filter((c) => c.cellId === 'c0').length, 1)
  }
  const snap = s.snapshot()
  assert.ok(snap.loadedBytes > snap.budgetBytes, 'overrun is visible in the snapshot')
  assert.ok(snap.counters.budgetOverruns >= 1)
  assert.ok(h.eventsOf('stream.budget').filter((e) => e.reason === 'required-overrun').length >= 1)
  assert.equal(h.eventsOf('stream.budget').filter((e) => e.skipped === 1).length, 1)
  assert.equal(s.getLayer('c0', 'visual'), undefined)
  assert.equal(snap.visualLoaded.includes('c0'), false)
  assert.equal(snap.counters.budgetSkips, 1)

  await h.advance(500, 16)
  assert.equal(h.eventsOf('stream.budget').filter((e) => e.skipped === 1).length, 1, 'the skipped visual is not re-emitted every frame')
  assert.equal(s.snapshot().counters.budgetSkips, 1)
})

// ---------------------------------------------------------------------------
// U-15 / U-16: teleport, transition hold, supersede, failure rollback
// ---------------------------------------------------------------------------

function nineCellRoute() {
  return makeRoute('main', Array.from({ length: 9 }, (_, i) => makeCell('c' + i, 'main', [i * 100, (i + 1) * 100])))
}

test('U-15: teleport holds old cells until the new gate is ready, aborts old in-flight work, then evicts', async () => {
  const h = makeHarness({
    routes: [nineCellRoute()],
    config: { maxConcurrent: 2, evictGraceMs: 0, teleportHoldMs: 5000 },
    manualLayers: ['visual'],
  })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  assert.deepEqual(s.snapshot().desired.slice().sort(), ['c0', 'c1'])
  await h.advanceUntil(() => s.snapshot().loaded.includes('c0') && s.snapshot().loaded.includes('c1'), 500)
  await h.advanceUntil(() => h.loaders.visual.calls.length >= 2, 200)
  assert.equal(s.snapshot().active, 2, 'both old visuals are in flight')
  assert.equal(h.loaders.visual.calls[0].signal.aborted, false)

  const tp = capture(s.teleport({ kind: 'route', routeId: 'main', s: 850 }))
  assert.equal(s.snapshot().epoch, 1)
  assert.equal(s.snapshot().anchor.s, 850)
  assert.equal(s.isCovered(850), false, 'new gate is not ready yet')
  assert.equal(s.snapshot().loaded.includes('c0'), true, 'old cell held')
  assert.equal(s.snapshot().loaded.includes('c1'), true, 'old cell held')
  assert.equal(h.loaders.visual.calls[0].signal.aborted, true, 'old in-flight visual aborted')
  assert.equal(h.loaders.visual.calls[1].signal.aborted, true)
  const oldVisualCancels = h.eventsOf('cell.cancelled').filter((e) => e.layer === 'visual' && e.reason === 'demand-lost')
  assert.equal(oldVisualCancels.length, 2)

  await h.step()
  assert.equal(s.isCovered(850), false)
  assert.equal(s.snapshot().loaded.includes('c0'), true, 'hold survives the first tick: grace is 0 yet old cells remain')
  await h.advanceUntil(() => tp.done, 2000)
  assert.equal(tp.done, true)
  assert.equal(tp.error, undefined)
  assert.equal(tp.value.cellId, 'c8')
  assert.equal(s.isCovered(850), true)
  assert.equal(s.snapshot().loaded.includes('c8'), true)
  assert.equal(h.eventsOf('cell.evicted').length, 0, 'no old-route cell was evicted before the new gate opened')

  await h.step()
  const evs = h.events
  const newLoadedAt = evs.findIndex((e) => e.type === 'cell.loaded' && e.cellId === 'c8')
  const firstEvictAt = evs.findIndex((e) => e.type === 'cell.evicted')
  assert.ok(newLoadedAt >= 0)
  assert.ok(firstEvictAt > newLoadedAt, 'old cells evict only after cell.loaded(c8)')
  const evictedOld = h.eventsOf('cell.evicted').filter((e) => e.cellId === 'c0' || e.cellId === 'c1')
  assert.equal(evictedOld.length, 2)
  for (const e of evictedOld) assert.equal(e.reason, 'teleport')
  assert.equal(s.snapshot().loaded.includes('c0'), false)
  assert.equal(s.getLayer('c0', 'collision'), undefined)
  assert.equal(s.isCovered(850), true)
})

test('U-15: consecutive teleport supersedes the first promise; only the last anchor takes effect', async () => {
  const h = makeHarness({ routes: [nineCellRoute()], config: { maxConcurrent: 2, evictGraceMs: 0 } })
  const s = h.streamer
  const p1 = capture(s.teleport({ kind: 'route', routeId: 'main', s: 850 }))
  const p2 = capture(s.teleport({ kind: 'route', routeId: 'main', s: 350 }))
  await h.advanceUntil(() => p1.done && p2.done, 1500)
  assert.equal(p1.done, true)
  assert.equal(p1.error && p1.error.code, 'superseded')
  assert.equal(p2.error, undefined)
  assert.equal(p2.value.cellId, 'c3')
  assert.equal(s.snapshot().epoch, 2)
  assert.equal(s.snapshot().anchor.s, 350)
  assert.equal(s.isCovered(350), true)
  assert.equal(s.isCovered(850), false)
  assert.deepEqual(s.snapshot().desired.slice().sort(), ['c2', 'c3', 'c4'])
  const touched = STREAM_LAYERS.flatMap((layer) => (h.loaders[layer]?.calls ?? []).map((c) => c.cellId))
  assert.equal(touched.includes('c7'), false, 'superseded target never dispatched')
  assert.equal(touched.includes('c8'), false)
})

test('U-16: teleport failure rejects; old cells stay held; rolling anchor back restores coverage without reload; retry succeeds', async () => {
  let failC3 = true
  const h = makeHarness({ config: { maxConcurrent: 2, retryBaseMs: 10, retryMaxMs: 20, retryJitter: 0, evictGraceMs: 0, teleportHoldMs: 5000 } })
  const s = h.streamer
  h.loaders.gameplay.behavior = (input) => {
    if (input.cell.id === 'c3' && failC3) return Promise.reject(new Error('c3 gameplay down'))
    return Promise.resolve({ cellId: input.cell.id, layer: input.layer, attempt: input.attempt })
  }
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  await h.advanceUntil(() => s.snapshot().loaded.includes('c0') && s.snapshot().loaded.includes('c1'), 500)
  const oldCalls = h.loaders.gameplay.calls.filter((c) => c.cellId === 'c0' || c.cellId === 'c1').length

  const tp = capture(s.teleport({ kind: 'route', routeId: 'main', s: 350 }))
  await h.advanceUntil(() => tp.done, 1000)
  assert.equal(tp.done, true)
  assert.equal(tp.error instanceof StreamError, true)
  assert.equal(tp.error.code, 'loader')
  assert.equal(s.isCovered(350), false)
  assert.equal(s.snapshot().loaded.includes('c0'), true, 'old cell still held after failure')
  assert.equal(s.snapshot().loaded.includes('c1'), true)
  assert.equal(s.isCovered(50), true, 'state-based gate for the old cell is still true')
  assert.equal(h.eventsOf('cell.evicted').filter((e) => e.cellId === 'c0' || e.cellId === 'c1').length, 0)

  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  await h.step()
  assert.equal(s.isCovered(50), true, 'rollback anchor is immediately covered')
  assert.equal(h.loaders.gameplay.calls.filter((c) => c.cellId === 'c0' || c.cellId === 'c1').length, oldCalls, 'old cells were never reloaded')
  assert.equal(s.snapshot().loaded.includes('c0'), true)

  failC3 = false
  s.retry('c3')
  const tp2 = capture(s.teleport({ kind: 'route', routeId: 'main', s: 350 }))
  await h.advanceUntil(() => tp2.done, 1000)
  assert.equal(tp2.error, undefined)
  assert.equal(tp2.done, true)
  assert.equal(s.isCovered(350), true)
  assert.equal(s.snapshot().loaded.includes('c3'), true)
})

// ---------------------------------------------------------------------------
// U-17: fast backtracking across a boundary
// ---------------------------------------------------------------------------

test('U-17: 10 boundary crossings with direction flips cause no reloads, no evictions, no leaks', async () => {
  const route = makeRoute('main', [
    makeCell('c0', 'main', [0, 100]),
    makeCell('c1', 'main', [100, 200]),
  ], { streaming: { lookaheadM: 20, keepBehindM: 20 } })
  const h = makeHarness({ routes: [route], config: { maxConcurrent: 2, evictGraceMs: 200 } })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 95, dirSign: 1 })
  await h.advanceUntil(() => {
    const sn = s.snapshot()
    return sn.loaded.length === 2 && sn.visualLoaded.length === 2 && sn.pending.length === 0
  }, 500)
  assert.deepEqual(s.snapshot().loaded.slice().sort(), ['c0', 'c1'])
  const callsBefore = STREAM_LAYERS.reduce((n, layer) => n + (h.loaders[layer]?.calls.length ?? 0), 0)
  const requestedBefore = h.eventsOf('cell.requested').length
  const bytesBefore = s.snapshot().loadedBytes

  for (let i = 0; i < 10; i++) {
    s.setAnchor({ kind: 'route', routeId: 'main', s: 105, dirSign: 1 })
    await h.step()
    s.setAnchor({ kind: 'route', routeId: 'main', s: 95, dirSign: -1 })
    await h.step()
  }
  await h.advance(500, 16)

  const after = s.snapshot()
  assert.deepEqual(after.loaded.slice().sort(), ['c0', 'c1'])
  assert.equal(after.visualLoaded.length, 2)
  const callsAfter = STREAM_LAYERS.reduce((n, layer) => n + (h.loaders[layer]?.calls.length ?? 0), 0)
  assert.equal(callsAfter, callsBefore, 'no new loads after 10 back-and-forth crossings')
  assert.equal(after.counters.evictions, 0)
  assert.equal(h.eventsOf('cell.evicted').length, 0)
  assert.equal(h.eventsOf('cell.requested').length, requestedBefore)
  assert.equal(after.counters.cancels, 0)
  assert.equal(after.counters.attempts, 8)
  assert.equal(after.loadedBytes, bytesBefore)
})

// ---------------------------------------------------------------------------
// U-18: switchRoute
// ---------------------------------------------------------------------------

function twoRouteFixture() {
  return [
    makeRoute('a', [makeCell('a0', 'a', [0, 100]), makeCell('a1', 'a', [100, 200])]),
    makeRoute('b', [makeCell('b0', 'b', [1000, 1100]), makeCell('b1', 'b', [1100, 1200])]),
  ]
}

test('U-18: switchRoute success evicts old route only after new gate; old lease stale; old ensure route-changed', async () => {
  const h = makeHarness({ routes: twoRouteFixture(), config: { maxConcurrent: 2, lookaheadM: 0, keepBehindM: 0, evictGraceMs: 0 } })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'a', s: 50 })
  await h.advanceUntil(() => {
    const sn = s.snapshot()
    return sn.loaded.includes('a0') && sn.visualLoaded.includes('a0') && sn.pending.length === 0
  }, 500)
  const lease = s.acquire('a0', 'portal', { layers: ['collision'] })
  await lease.ready
  // a1's gameplay load hangs: the old ensure stays pending while the switch is in flight
  h.loaders.gameplay.behavior = (input) => {
    if (input.cell.id === 'a1') return new Promise(() => {})
    return Promise.resolve({ cellId: input.cell.id, layer: input.layer, attempt: input.attempt })
  }
  const oldEnsure = capture(s.ensure('a1'))
  assert.equal(oldEnsure.done, false)

  const sw = capture(s.switchRoute('b', { kind: 'route', routeId: 'b', s: 1050 }))
  await h.advanceUntil(() => sw.done, 1500)
  await h.flush()
  assert.equal(sw.done, true)
  assert.equal(sw.error, undefined)
  assert.equal(sw.value.cellId, 'b0')
  assert.equal(s.snapshot().epoch, 1)
  assert.equal(s.snapshot().anchor.routeId, 'b')
  assert.equal(s.snapshot().anchor.s, 1050)
  assert.equal(s.isCovered(1050), true)
  assert.equal(s.isCovered(50), false)
  assert.deepEqual(s.snapshot().desired, ['b0'])

  assert.equal(oldEnsure.done, true)
  assert.equal(oldEnsure.error && oldEnsure.error.code, 'route-changed')
  assert.equal(lease.released, true)
  assert.equal(lease.stale, true)
  assert.equal(s.snapshot().leases.length, 0)
  const releasesBefore = s.snapshot().counters.releases
  s.release(lease)
  assert.equal(s.snapshot().counters.releases, releasesBefore, 'releasing a stale lease is a no-op')

  const evicted = h.eventsOf('cell.evicted')
  const oldEvicted = evicted.filter((e) => e.cellId === 'a0' || e.cellId === 'a1')
  assert.equal(oldEvicted.length, 2)
  for (const e of oldEvicted) assert.equal(e.reason, 'route-switch')
  const b0LoadedAt = h.events.findIndex((e) => e.type === 'cell.loaded' && e.cellId === 'b0')
  const firstEvictAt = h.events.findIndex((e) => e.type === 'cell.evicted')
  assert.ok(b0LoadedAt >= 0 && firstEvictAt > b0LoadedAt, 'old route evicted only after new gate cell.loaded')
  assert.equal(s.snapshot().loaded.includes('a0'), false)
  assert.equal(s.snapshot().loaded.includes('b0'), true)
  assert.equal(h.disposalLog.some((d) => d.cellId === 'a0' && d.layer === 'collision'), true)
})

test('U-18: switchRoute failure restores old anchor and keeps old cells + lease alive; retry then succeeds', async () => {
  let failB0 = true
  const h = makeHarness({ routes: twoRouteFixture(), config: { maxConcurrent: 2, lookaheadM: 0, keepBehindM: 0, evictGraceMs: 0, retryBaseMs: 10, retryMaxMs: 20, retryJitter: 0 } })
  const s = h.streamer
  h.loaders.gameplay.behavior = (input) => {
    if (input.cell.id === 'b0' && failB0) return Promise.reject(new Error('b0 down'))
    return Promise.resolve({ cellId: input.cell.id, layer: input.layer, attempt: input.attempt })
  }
  s.setAnchor({ kind: 'route', routeId: 'a', s: 50 })
  await h.advanceUntil(() => {
    const sn = s.snapshot()
    return sn.loaded.includes('a0') && sn.pending.length === 0
  }, 500)
  const lease = s.acquire('a0', 'portal', { layers: ['collision'] })
  await lease.ready

  const sw = capture(s.switchRoute('b', { kind: 'route', routeId: 'b', s: 1050 }))
  await h.advanceUntil(() => sw.done, 1000)
  assert.equal(sw.done, true)
  assert.equal(sw.error instanceof StreamError, true)
  assert.equal(sw.error.code, 'loader')
  assert.equal(s.snapshot().anchor.routeId, 'a')
  assert.equal(s.snapshot().anchor.s, 50)
  assert.equal(s.isCovered(50), true)
  assert.equal(s.snapshot().loaded.includes('a0'), true)
  assert.equal(h.eventsOf('cell.evicted').filter((e) => e.cellId === 'a0').length, 0)
  assert.equal(lease.released, false)
  assert.equal(lease.stale, false)
  assert.equal(s.snapshot().leases.length, 1)
  assert.equal(s.isCovered(1050), false)

  failB0 = false
  s.retry('b0')
  const sw2 = capture(s.switchRoute('b', { kind: 'route', routeId: 'b', s: 1050 }))
  await h.advanceUntil(() => sw2.done, 1000)
  assert.equal(sw2.error, undefined)
  assert.equal(sw2.done, true)
  assert.equal(s.isCovered(1050), true)
  assert.equal(s.snapshot().loaded.includes('b0'), true)
})

// ---------------------------------------------------------------------------
// U-19: data boundary / legacy requiredLayers / missing required layer
// ---------------------------------------------------------------------------

test('U-19: legacy requiredLayers:["collision"] gates on collision only; implicit triad with a null layer fails missing-layer', async () => {
  const legacy = makeRoute('legacy', [
    makeCell('l0', 'legacy', [0, 100], { present: ['collision', 'visual'] }),
    makeCell('l1', 'legacy', [100, 200], { present: ['collision', 'visual'] }),
  ], { streaming: { requiredLayers: ['collision'], lookaheadM: 0, keepBehindM: 0 } })
  const h = makeHarness({ routes: [legacy], config: { maxConcurrent: 2, lookaheadM: 0, keepBehindM: 0 } })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'legacy', s: 50 })
  await h.advanceUntil(() => s.snapshot().loaded.includes('l0'), 200)
  assert.equal(s.isCovered(50), true)
  assert.equal(h.eventsOf('cell.failed').length, 0)
  assert.equal(h.loaders.gameplay.calls.length, 0, 'legacy route never demands gameplay')
  assert.equal(h.loaders.navigation.calls.length, 0)
  assert.equal(h.loaders.collision.calls.filter((c) => c.cellId === 'l0').length, 1)

  // No requiredLayers declared => implicit full triad; missing gameplay/nav must fail loudly, never silently pass
  const broken = makeRoute('broken', [makeCell('x0', 'broken', [0, 100], { present: ['collision', 'visual'] })])
  const h2 = makeHarness({ routes: [broken], config: { maxConcurrent: 2, lookaheadM: 0, keepBehindM: 0 } })
  h2.streamer.setAnchor({ kind: 'route', routeId: 'broken', s: 50 })
  await h2.advance(200, 16)
  assert.equal(h2.streamer.isCovered(50), false)
  const missing = h2.streamer.snapshot().failed.find((f) => f.layer === 'gameplay')
  assert.ok(missing && missing.code === 'missing-layer')
  assert.equal(h2.eventsOf('cell.failed').some((e) => e.code === 'missing-layer'), true)
  assert.equal(h2.loaders.collision.calls.length, 0, 'halted cell stops dispatching siblings after the terminal missing-layer')
  assert.equal(h2.loaders.visual.calls.length, 0)
})

// ---------------------------------------------------------------------------
// U-20: 2D point anchor, interior cells anchor, HLOD, deps
// ---------------------------------------------------------------------------

function plazaFixture() {
  return makeRoute('plaza', [
    makeCell('p0', 'plaza', undefined, { kind: 'plaza', bounds: { min: [0, 0, 0], max: [100, 10, 100] } }),
    makeCell('p1', 'plaza', undefined, { kind: 'plaza', bounds: { min: [100, 0, 0], max: [200, 10, 100] } }),
    makeCell('i0', 'plaza', undefined, { kind: 'interior', bounds: { min: [40, 0, 40], max: [60, 10, 60] } }),
    makeCell('h0', 'plaza', undefined, { kind: 'hlod', bounds: { min: [0, 0, 0], max: [200, 10, 100] }, present: ['hlod'] }),
  ], { sMin: 0, sMax: 100, streaming: { lookaheadM: 100, keepBehindM: 100 } })
}

test('U-20: point anchor selects plaza tiles by bounds, isCoveredAt is half-open, interior/hlod never become gate', async () => {
  const h = makeHarness({ routes: [plazaFixture()], config: { maxConcurrent: 2, evictGraceMs: 100 } })
  const s = h.streamer
  assert.equal(s.isCoveredAt(50, 50), false)
  s.setAnchor({ kind: 'point', routeId: 'plaza', x: 50, z: 50, radiusM: 60 })
  assert.deepEqual(s.snapshot().desired.slice().sort(), ['h0', 'p0', 'p1'])
  assert.equal(s.snapshot().desired.includes('i0'), false, 'point anchor never auto-selects interior cells')
  assert.equal(s.isCovered(50), false, 'a point anchor does not open route isCovered')

  await h.advanceUntil(() => s.isCoveredAt(50, 50) && s.isCoveredAt(150, 50), 500)
  assert.equal(s.isCoveredAt(50, 50), true)
  assert.equal(s.isCoveredAt(150, 50), true)
  assert.equal(s.isCoveredAt(100, 50), true, 'boundary x=100 belongs to p1 (min-inclusive, max-exclusive)')
  assert.equal(s.isCoveredAt(250, 50), false)
  assert.equal(s.isCoveredAt(50, 150), false)
  assert.equal(s.snapshot().loaded.includes('p0'), true)
  assert.equal(s.snapshot().loaded.includes('p1'), true)
  assert.equal(s.snapshot().loaded.includes('h0'), false, 'hlod-kind cells are never marked loaded/gated')
  assert.equal(s.snapshot().loaded.includes('i0'), false)
  await h.advanceUntil(() => h.loaders.hlod.calls.some((c) => c.cellId === 'h0'), 100)
  assert.equal(h.loaders.hlod.calls.some((c) => c.cellId === 'h0'), true, 'hlod layer is still fetched for display')
  assert.equal(s.isCoveredAt(50, 50), true)

  // explicit cells anchor selects only the listed interior cell; tiles leave via grace
  s.setAnchor({ kind: 'cells', cellIds: ['i0'] })
  assert.deepEqual(s.snapshot().desired, ['i0'])
  await h.advanceUntil(() => s.snapshot().loaded.includes('i0'), 400)
  await h.advance(300, 16)
  assert.deepEqual(s.snapshot().loaded, ['i0'])
  assert.equal(s.isCoveredAt(50, 50), false, 'plaza tiles were evicted after the explicit anchor')
})

test('U-20: route anchor ignores interior/plaza cells even when they carry s', async () => {
  const route = makeRoute('mixed', [
    makeCell('c0', 'mixed', [0, 100]),
    makeCell('i0', 'mixed', [0, 100], { kind: 'interior' }),
    makeCell('p0', 'mixed', [0, 100], { kind: 'plaza', bounds: { min: [0, 0, 0], max: [10, 10, 10] } }),
  ], { streaming: { lookaheadM: 0, keepBehindM: 0 } })
  const h = makeHarness({ routes: [route], config: { maxConcurrent: 2, lookaheadM: 0, keepBehindM: 0 } })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'mixed', s: 50 })
  assert.deepEqual(s.snapshot().desired, ['c0'])
  await h.advanceUntil(() => s.isCovered(50), 200)
  assert.equal(s.isCovered(50), true)
  assert.equal(h.loaders.gameplay.calls.every((c) => c.cellId === 'c0'), true)
})

test('U-20: HLOD layer never gates; gate opens while hlod is still pending; hlod waits for gate-first', async () => {
  const route = makeRoute('main', [
    makeCell('c0', 'main', [0, 100]),
    makeCell('c1', 'main', [100, 200]),
    makeCell('h0', 'main', [0, 100], { kind: 'hlod', present: ['hlod'] }),
  ], { streaming: { lookaheadM: 0, keepBehindM: 0 } })
  const h = makeHarness({ routes: [route], config: { maxConcurrent: 2, lookaheadM: 0, keepBehindM: 0 }, manualLayers: ['hlod'] })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  assert.equal(s.snapshot().desired.includes('h0'), true)
  await h.advanceUntil(() => s.snapshot().loaded.includes('c0'), 300)
  assert.equal(s.isCovered(50), true, 'hlod pending must not gate')
  await h.advanceUntil(() => h.loaders.hlod.calls.length >= 1, 50)
  assert.equal(s.isCovered(50), true)
  assert.equal(s.snapshot().loaded.includes('h0'), false)
  h.loaders.hlod.answerAll()
  await h.advance(50, 16)
  assert.equal(s.isCovered(50), true)
})

test('U-20: deps commit before dependent dispatch, and a dep is protected while its dependent is alive', async () => {
  const route = makeRoute('main', [
    makeCell('c0', 'main', [0, 100]),
    makeCell('c1', 'main', [100, 200], { deps: ['c0'] }),
    makeCell('c2', 'main', [200, 300]),
  ])
  const h = makeHarness({ routes: [route], config: { maxConcurrent: 1, lookaheadM: 0, keepBehindM: 0, evictGraceMs: 0 } })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 150 })
  assert.deepEqual(s.snapshot().desired, ['c1'])
  await h.advanceUntil(() => s.isCovered(150), 500)

  const evs = h.events
  const firstC1Start = evs.findIndex((e) => e.type === 'layer.start' && e.cellId === 'c1')
  let lastC0ReqReady = -1
  for (let i = 0; i < evs.length; i++) {
    if (evs[i].type === 'layer.ready' && evs[i].cellId === 'c0' && GATE_LAYERS.includes(evs[i].layer)) lastC0ReqReady = i
  }
  assert.ok(lastC0ReqReady >= 0 && firstC1Start > lastC0ReqReady, 'c1 required is not dispatched until all c0 required layers are committed')
  assert.equal(s.snapshot().loaded.includes('c0'), true)
  assert.equal(s.snapshot().loaded.includes('c1'), true)

  await h.advanceUntil(() => s.snapshot().pending.length === 0, 500)
  s.setAnchor({ kind: 'route', routeId: 'main', s: 250 })
  await h.step()
  assert.equal(s.snapshot().loaded.includes('c1'), false, 'c1 is evicted first (grace 0)')
  assert.equal(s.snapshot().loaded.includes('c0'), true, 'c0 is dep-protected while c1 is still alive in the eviction pass')
  await h.step()
  assert.equal(s.snapshot().loaded.includes('c0'), false, 'after c1 is gone c0 evicts on the following tick')
})

// ---------------------------------------------------------------------------
// U-21: events, snapshot purity, listener isolation, whenIdle
// ---------------------------------------------------------------------------

test('U-21: seq monotonic, payload fields present, listener throw -> stream.error and later listeners still fire', async () => {
  const h = makeHarness({ config: { maxConcurrent: 2, lookaheadM: 0, keepBehindM: 0 } })
  const s = h.streamer
  let laterListenerCalls = 0
  const streamErrors = []
  s.on('layer.start', () => { throw new Error('listener boom') })
  s.on('layer.start', () => { laterListenerCalls += 1 })
  s.on('stream.error', (e) => streamErrors.push(e))

  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  await h.advanceUntil(() => s.snapshot().visualLoaded.includes('c0') && s.snapshot().pending.length === 0, 400)

  assert.ok(laterListenerCalls >= 1, 'listeners registered after a throwing one still receive events')
  assert.ok(streamErrors.some((e) => e.phase.startsWith('listener:layer.start')))
  assert.ok(s.snapshot().counters.listenerErrors >= 1)
  assert.equal(s.isCovered(50), true, 'scheduling continues after listener failures')

  const seqs = h.events.map((e) => e.seq)
  assert.ok(seqs.every((v, i) => i === 0 || v > seqs[i - 1]), 'seq strictly increases in dispatch order')
  assert.ok(h.events.every((e) => typeof e.at === 'number' && typeof e.type === 'string'))
  for (const e of h.events) {
    assert.ok(Number.isFinite(e.seq) && Number.isFinite(e.at))
    assert.ok('type' in e)
  }

  const requested = h.eventsOf('cell.requested')[0]
  assert.deepEqual(Object.keys(requested).sort(), ['at', 'cause', 'cellId', 'layers', 'seq', 'type'])
  assert.equal(requested.cellId, 'c0')
  assert.equal(requested.cause, 'anchor')
  assert.deepEqual(requested.layers.slice().sort(), ['collision', 'gameplay', 'navigation', 'visual'])

  const start = h.eventsOf('layer.start')[0]
  assert.deepEqual(Object.keys(start).sort(), ['at', 'attempt', 'band', 'bytes', 'cellId', 'layer', 'seq', 'type'])
  const ready = h.eventsOf('layer.ready')[0]
  assert.deepEqual(Object.keys(ready).sort(), ['at', 'attempt', 'bytes', 'cellId', 'layer', 'ms', 'seq', 'type'])
  const loaded = h.eventsOf('cell.loaded')[0]
  assert.deepEqual(Object.keys(loaded).sort(), ['at', 'bytes', 'cellId', 'ms', 'requiredLayers', 'seq', 'type'])
  assert.equal(loaded.requiredLayers.length, 3)
  assert.deepEqual(h.eventsOf('cell.visualReady')[0] && Object.keys(h.eventsOf('cell.visualReady')[0]).sort(), ['at', 'cellId', 'ms', 'seq', 'type'])
  assert.equal(h.eventsOf('stream.idle').length, 1, 'one idle edge after the queue drains')
  await h.advance(200, 16)
  assert.equal(h.eventsOf('stream.idle').length, 1, 'idle is edge-triggered, not repeated while idle')
})

test('U-21: snapshot is pure data (mutation does not leak); event ring honours eventRing; whenIdle', async () => {
  const h = makeHarness({ config: { maxConcurrent: 2, lookaheadM: 0, keepBehindM: 0, eventRing: 5 } })
  const s = h.streamer
  await s.whenIdle() // idle at start resolves immediately
  let idleResolved = false
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  s.whenIdle().then(() => { idleResolved = true })
  await h.advanceUntil(() => idleResolved, 400)
  assert.equal(idleResolved, true)
  assert.equal(s.snapshot().pending.length, 0)

  const snap = s.snapshot()
  assert.equal(snap.events.length, 5, 'event ring capped at eventRing=5')
  const firstSeq = snap.events[0].seq
  const lastSeq = snap.events[snap.events.length - 1].seq
  assert.ok(lastSeq > firstSeq)
  assert.ok(lastSeq > 5, 'seq keeps increasing beyond the ring size')
  assert.ok(snap.loaded.includes('c0'))

  snap.events[0].seq = -999
  snap.events[0].type = 'hacked'
  snap.loaded.push('ghost')
  snap.desired.push('ghost')
  snap.anchor.s = -1
  snap.anchor.kind = 'hacked'
  snap.counters.attempts = -1
  snap.pending.push({ cellId: 'ghost', layer: 'visual', attempt: 99, band: 'gate' })
  const snap2 = s.snapshot()
  assert.notEqual(snap2.events[0].seq, -999)
  assert.notEqual(snap2.events[0].type, 'hacked')
  assert.equal(snap2.loaded.includes('ghost'), false)
  assert.equal(snap2.desired.includes('ghost'), false)
  assert.equal(snap2.anchor.s, 50)
  assert.equal(snap2.anchor.kind, 'route')
  assert.equal(snap2.counters.attempts > 0, true)
  assert.equal(snap2.pending.some((p) => p.cellId === 'ghost'), false)

  const st = s.state('c0')
  assert.ok(st)
  st.layers.gameplay.status = 'hacked'
  assert.notEqual(s.state('c0').layers.gameplay.status, 'hacked')
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(s.snapshot())))
})

// ---------------------------------------------------------------------------
// U-22: dispose
// ---------------------------------------------------------------------------

test('U-22: dispose aborts in-flight, disposes loaded layers, stales leases, is idempotent; later requests reject disposed', async () => {
  const h = makeHarness({ config: { maxConcurrent: 2, lookaheadM: 0, keepBehindM: 0, disposeWaitMs: 25 }, manualLayers: ['navigation'] })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  // tick 1: gameplay + collision auto-load
  await h.step()
  assert.equal(s.getLayer('c0', 'gameplay') !== undefined, true)
  assert.equal(s.getLayer('c0', 'collision') !== undefined, true)
  // tick 2: navigation is manual -> in flight
  s.tick(16)
  await h.flush()
  assert.equal(h.loaders.navigation.calls.length, 1)
  const navSignal = h.loaders.navigation.calls[0].signal
  assert.equal(s.snapshot().active, 1)

  const lease = s.acquire('c0', 'tester')
  const leaseReady = capture(lease.ready)
  const pendingEnsure = capture(s.ensure('c0'))
  const dp = s.dispose()
  assert.equal(s.snapshot().disposed, true)
  assert.equal(navSignal.aborted, true, 'in-flight signal aborted synchronously')
  assert.equal(lease.released, true)
  assert.equal(lease.stale, true)
  await dp
  assert.equal(leaseReady.done, true)
  assert.equal(leaseReady.error && leaseReady.error.code, 'disposed')
  assert.equal(pendingEnsure.done, true)
  assert.equal(pendingEnsure.error && pendingEnsure.error.code, 'disposed')
  assert.equal(s.snapshot().loaded.length, 0)
  assert.equal(s.snapshot().loadedBytes, 0)
  assert.equal(s.snapshot().active, 0)
  const disposedEvict = h.eventsOf('cell.evicted').filter((e) => e.cellId === 'c0')
  assert.equal(disposedEvict.length, 1)
  assert.equal(disposedEvict[0].reason, 'dispose')
  const disposedLayers = h.disposalLog.filter((d) => d.cellId === 'c0').map((d) => d.layer)
  assert.deepEqual(disposedLayers, ['gameplay', 'collision'], 'manual navigation was not committed so it has no resource to dispose')

  // idempotent: same promise, no extra evictions
  const dp2 = s.dispose()
  assert.equal(dp2, dp)
  await dp2
  assert.equal(h.eventsOf('cell.evicted').filter((e) => e.cellId === 'c0').length, 1)
  assert.equal(s.snapshot().counters.evictions, 1)

  // tick / setAnchor are no-ops after dispose
  const evCount = h.events.length
  s.tick(16)
  s.setAnchor({ kind: 'route', routeId: 'main', s: 150 })
  await h.flush()
  assert.equal(h.events.length, evCount)
  assert.equal(s.snapshot().anchor.s, 50)

  await assert.rejects(s.ensure('c0'), (e) => e.code === 'disposed')
  const r = s.request('c0')
  await assert.rejects(r.promise, (e) => e.code === 'disposed')
  const l = s.acquire('c0', 'late')
  await assert.rejects(l.ready, (e) => e.code === 'disposed')
  const pt = s.preload(['c0'])
  await pt.settled
  pt.cancel()
  assert.equal(s.snapshot().leases.length, 0)
  const releasesBefore = s.snapshot().counters.releases
  s.release(lease)
  assert.equal(s.snapshot().counters.releases, releasesBefore, 'release after dispose is a no-op')
  await s.whenIdle()

  // late resolve of the aborted navigation attempt is disposed, not committed, and emits nothing new to listeners
  const lateResource = { late: true }
  h.loaders.navigation.calls[0].resolve(lateResource)
  await h.flush()
  assert.equal(h.disposalLog.filter((d) => d.cellId === 'c0' && d.layer === 'navigation').length, 1, 'late resource disposed')
  assert.equal(h.eventsOf('layer.ready').filter((e) => e.layer === 'navigation').length, 0)
  assert.equal(s.snapshot().loaded.length, 0)
  assert.equal(h.eventsOf('cell.evicted').filter((e) => e.cellId === 'c0').length, 1)
})

test('U-22: dispose is bounded when a loader ignores AbortSignal and never settles', async () => {
  const h = makeHarness({ config: { maxConcurrent: 1, lookaheadM: 0, keepBehindM: 0, disposeWaitMs: 30 } })
  for (const layer of STREAM_LAYERS) if (h.loaders[layer]) h.loaders[layer].mode = 'hang'
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  await h.step()
  assert.equal(s.snapshot().active, 1)
  const start = Date.now()
  await s.dispose()
  const elapsed = Date.now() - start
  assert.ok(elapsed < 1000, 'dispose returns despite a never-settling loader, elapsed=' + elapsed)
  assert.equal(s.snapshot().disposed, true)
  assert.equal(s.snapshot().active, 0)
  assert.equal(s.snapshot().loaded.length, 0)
})

// ---------------------------------------------------------------------------
// U-23: config precedence, jitter determinism, pause
// ---------------------------------------------------------------------------

test('U-23: config precedence: defaults < route.streaming < cell.prefetch < constructor config', async () => {
  const route = makeRoute('main', [
    makeCell('c0', 'main', [0, 100], { prefetch: { aheadM: 30, keepBehindM: 10 } }),
    makeCell('c1', 'main', [100, 200]),
    makeCell('c2', 'main', [200, 300]),
  ], {
    streaming: {
      lookaheadM: 60, keepBehindM: 30, visualLookaheadM: 40, maxConcurrent: 1,
      layerTimeoutMs: 5000, stallAfterMs: 1500, evictGraceMs: 250, teleportHoldMs: 900,
      retry: { maxAttempts: 4, baseMs: 100, maxMs: 200, jitter: 0.5 },
      budgets: { maxVisualBytes: 1234, maxTotalBytes: 2345 },
    },
  })
  const h0 = makeHarness({ config: { retryJitter: undefined } })
  assert.deepEqual(h0.streamer.getConfig(), DEFAULT_STREAMER_CONFIG, 'no route => built-in defaults')

  const h = makeHarness({ routes: [route], config: { retryJitter: undefined } })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  let cfg = s.getConfig()
  assert.equal(cfg.lookaheadM, 30, 'cell.prefetch.aheadM beats route.streaming.lookaheadM')
  assert.equal(cfg.keepBehindM, 10)
  assert.equal(cfg.visualLookaheadM, 40)
  assert.equal(cfg.maxConcurrent, 1)
  assert.equal(cfg.layerTimeoutMs, 5000)
  assert.equal(cfg.stallAfterMs, 1500)
  assert.equal(cfg.evictGraceMs, 250)
  assert.equal(cfg.teleportHoldMs, 900)
  assert.equal(cfg.maxAttempts, 4)
  assert.equal(cfg.retryBaseMs, 100)
  assert.equal(cfg.retryMaxMs, 200)
  assert.equal(cfg.retryJitter, 0.5)
  assert.equal(cfg.maxVisualBytes, 1234)
  assert.equal(cfg.maxTotalBytes, 2345)

  s.setAnchor({ kind: 'route', routeId: 'main', s: 150 })
  cfg = s.getConfig()
  assert.equal(cfg.lookaheadM, 60, 'outside the prefetch cell the route streaming value applies')
  assert.equal(cfg.keepBehindM, 30)
  assert.equal(cfg.visualLookaheadM, 40)

  const h2 = makeHarness({
    routes: [route],
    config: { retryJitter: undefined, lookaheadM: 20, keepBehindM: 5, visualLookaheadM: 7, maxConcurrent: 3, maxAttempts: 2, maxTotalBytes: 999 },
  })
  h2.streamer.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  const cfg2 = h2.streamer.getConfig()
  assert.equal(cfg2.lookaheadM, 20, 'constructor config beats cell.prefetch and route.streaming')
  assert.equal(cfg2.keepBehindM, 5)
  assert.equal(cfg2.visualLookaheadM, 7)
  assert.equal(cfg2.maxConcurrent, 3)
  assert.equal(cfg2.maxAttempts, 2)
  assert.equal(cfg2.maxTotalBytes, 999)
})

test('U-23: jitter = 0 is deterministic; jitter > 0 only consumes the injected random()', async () => {
  async function retryDelay(randomValue) {
    const h = makeHarness({
      config: { maxConcurrent: 2, retryBaseMs: 1000, retryJitter: 0.5, maxAttempts: 2 },
      random: () => randomValue,
    })
    h.loaders.gameplay.failuresRemaining = 1
    capture(h.streamer.ensure('c0', ['gameplay']))
    await h.step()
    const ev = h.eventsOf('layer.failed')[0]
    return ev && ev.retryInMs
  }
  assert.equal(await retryDelay(0), 500)
  assert.equal(await retryDelay(0), 500, 'same injected random => same delay')
  assert.equal(await retryDelay(0.5), 1000)
  assert.equal(await retryDelay(1), 1500)

  const h = makeHarness({ config: { maxConcurrent: 2, retryBaseMs: 400, retryJitter: 0, maxAttempts: 2 } })
  h.loaders.gameplay.failuresRemaining = 1
  capture(h.streamer.ensure('c0', ['gameplay']))
  await h.step()
  assert.equal(h.eventsOf('layer.failed')[0].retryInMs, 400)
})

test('pause freezes clock-driven timeout/stall timers; resume continues where it left off', async () => {
  const route = makeRoute('main', [
    makeCell('c0', 'main', [0, 100], { present: ['collision'] }),
    makeCell('c1', 'main', [100, 200], { present: ['collision'] }),
  ], { streaming: { requiredLayers: ['collision'] } })
  const h = makeHarness({ routes: [route], config: { maxConcurrent: 1, lookaheadM: 0, keepBehindM: 0, layerTimeoutMs: 1000, stallAfterMs: 500 } })
  for (const layer of STREAM_LAYERS) if (h.loaders[layer]) h.loaders[layer].mode = 'hang'
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  await h.advance(300, 16)
  assert.equal(h.eventsOf('stream.stalled').length, 0)
  s.pause('tab-hidden')
  const eventCount = h.events.length
  await h.advance(5000, 100)
  assert.equal(h.events.length, eventCount, 'no timeout / stall advances while paused')
  assert.equal(h.loaders.collision.calls.length, 1)
  assert.equal(s.snapshot().paused, true)
  s.resume()
  await h.advanceUntil(() => h.eventsOf('stream.stalled').length === 1, 200)
  assert.equal(h.eventsOf('stream.stalled').length, 1)
  await h.advanceUntil(() => h.eventsOf('layer.failed').length === 1, 200)
  assert.equal(h.eventsOf('layer.failed')[0].code, 'timeout')
})

// ---------------------------------------------------------------------------
// Preload tickets (soft demand)
// ---------------------------------------------------------------------------

test('preload: settled resolves after required layers are ready; ticket persists until cancel; cancel settles too', async () => {
  const h = makeHarness({ config: { maxConcurrent: 2 } })
  const s = h.streamer
  const t = s.preload(['c2'])
  let settled = false
  t.settled.then(() => { settled = true })
  assert.equal(settled, false)
  await h.advanceUntil(() => settled, 500)
  assert.equal(settled, true)
  assert.equal(s.snapshot().loaded.includes('c2'), true)
  assert.equal(h.loaders.gameplay.calls.every((c) => c.cellId === 'c2'), true)

  // ticket is not cancelled by settling: preload demand protects c2 beyond evictGraceMs
  await h.advance(3000, 100)
  assert.equal(s.snapshot().loaded.includes('c2'), true, 'preload demand protects from out-of-window eviction')
  assert.equal(h.eventsOf('cell.evicted').length, 0)

  t.cancel()
  await h.step()
  await h.advance(2500, 100)
  assert.equal(s.snapshot().loaded.includes('c2'), false)
  const ev = h.eventsOf('cell.evicted').find((e) => e.cellId === 'c2')
  assert.ok(ev && ev.reason === 'behind')

  // cancel before the layers are ready resolves settled (never rejects) and never calls the loader
  const h2 = makeHarness({ config: { maxConcurrent: 2 } })
  const t2 = h2.streamer.preload(['c3'])
  let settled2 = false
  t2.settled.then(() => { settled2 = true })
  t2.cancel()
  await h2.flush()
  assert.equal(settled2, true)
  await h2.advance(100, 16)
  assert.equal(h2.loaders.gameplay.calls.length, 0)
})

test('U-14: budget pressure drops soft preload demand before evicting committed cells', async () => {
  const h = makeHarness({ config: { maxConcurrent: 2, lookaheadM: 0, keepBehindM: 0, maxVisualBytes: 100, maxTotalBytes: 10000 } })
  const s = h.streamer
  s.setAnchor({ kind: 'route', routeId: 'main', s: 50 })
  await h.advanceUntil(() => {
    const sn = s.snapshot()
    return sn.visualLoaded.includes('c0') && sn.pending.length === 0
  }, 500)
  assert.equal(s.snapshot().loadedBytes, 160)

  const t = s.preload(['c2'], { layers: ['visual'] })
  let settled = false
  t.settled.then(() => { settled = true })
  await h.advanceUntil(() => settled, 300)
  assert.equal(settled, true, 'budget pressure drops the preload and resolves settled')
  assert.equal(h.eventsOf('stream.budget').some((e) => String(e.reason).startsWith('drop-preload:')), true)
  assert.equal(h.loaders.visual.calls.some((c) => c.cellId === 'c2'), false, 'blocked preload visual was never dispatched')
  assert.equal(s.snapshot().visualLoaded.includes('c2'), false)
  assert.equal(s.snapshot().visualLoaded.includes('c0'), true, 'the current visual was not evicted')
  assert.equal(s.snapshot().loaded.includes('c0'), true)
  assert.ok(s.snapshot().counters.budgetSkips >= 1)
})
