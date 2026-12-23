/**
 * CUI-01 / CUI-02 / CUI-03 regression tests (task-139).
 *
 * DOM-free: DesktopInput is exercised with a tiny fake window/document/canvas so the keydown
 * routing can be asserted without a browser; the browser e2e lives in tests/core-ui-fixes-e2e.mjs.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { DesktopInput, isEditableKeyboardTarget } from '../../src/game/input.ts'
import { SettingsService, DEFAULT_SETTINGS, safeLocalStorage } from '../../src/core/settings.ts'

function installFakeDom() {
  const listeners = new Map()
  const add = (scope, type, fn) => {
    const key = scope + ':' + type
    if (!listeners.has(key)) listeners.set(key, new Set())
    listeners.get(key).add(fn)
  }
  const remove = (scope, type, fn) => { listeners.get(scope + ':' + type)?.delete(fn) }
  const win = { addEventListener: (t, f) => add('window', t, f), removeEventListener: (t, f) => remove('window', t, f) }
  const doc = { pointerLockElement: null, addEventListener: (t, f) => add('document', t, f), removeEventListener: (t, f) => remove('document', t, f) }
  const canvas = { addEventListener: (t, f) => add('canvas', t, f), removeEventListener: (t, f) => remove('canvas', t, f), requestPointerLock: () => {} }
  const prevWin = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const prevDoc = Object.getOwnPropertyDescriptor(globalThis, 'document')
  Object.defineProperty(globalThis, 'window', { value: win, configurable: true, writable: true })
  Object.defineProperty(globalThis, 'document', { value: doc, configurable: true, writable: true })
  const restore = () => {
    if (prevWin) Object.defineProperty(globalThis, 'window', prevWin); else delete globalThis.window
    if (prevDoc) Object.defineProperty(globalThis, 'document', prevDoc); else delete globalThis.document
  }
  const fire = (scope, type, ev) => { for (const fn of [...(listeners.get(scope + ':' + type) ?? [])]) fn(ev) }
  return { doc, canvas, fire, restore }
}

function keyEvent(code, target = { tagName: 'BODY' }, extra = {}) {
  const ev = { code, target, repeat: false, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, defaultPrevented: false, preventDefault() { ev.defaultPrevented = true }, ...extra }
  return ev
}

test('CUI-01: isEditableKeyboardTarget recognises text fields, selects and contenteditable', () => {
  assert.equal(isEditableKeyboardTarget(null), false)
  assert.equal(isEditableKeyboardTarget(undefined), false)
  assert.equal(isEditableKeyboardTarget({}), false)
  assert.equal(isEditableKeyboardTarget({ tagName: 'INPUT' }), true)
  assert.equal(isEditableKeyboardTarget({ tagName: 'TEXTAREA' }), true)
  assert.equal(isEditableKeyboardTarget({ tagName: 'SELECT' }), true)
  assert.equal(isEditableKeyboardTarget({ tagName: 'div', isContentEditable: true }), true)
  assert.equal(isEditableKeyboardTarget({ tagName: 'SPAN', closest: () => ({ tagName: 'DIV' }) }), true)
  assert.equal(isEditableKeyboardTarget({ tagName: 'BUTTON', closest: () => null }), false)
})

test('CUI-01/02: editable targets never reach hotkeys or get their default keys swallowed', () => {
  const dom = installFakeDom()
  try {
    const input = new DesktopInput(dom.canvas)
    const seen = []
    input.onKey = (code) => seen.push(code)
    const field = { tagName: 'INPUT', closest: () => null }
    for (const code of ['KeyU', 'Space', 'ArrowLeft', 'Tab', 'KeyP']) {
      const ev = keyEvent(code, field)
      dom.fire('window', 'keydown', ev)
      assert.equal(ev.defaultPrevented, false, code + ' must keep its browser default in a text field')
    }
    assert.deepEqual(seen, [], 'typing u / p / space in the question field must not fire hotkeys')
    assert.equal(input.down.size, 0, 'typed keys must not become held movement keys')
  } finally { dom.restore() }
})

test('CUI-01: Tab/Space/Arrow are only preventDefault-ed while the pointer is locked', () => {
  const dom = installFakeDom()
  try {
    const input = new DesktopInput(dom.canvas)
    const seen = []
    input.onKey = (code) => seen.push(code)
    // Dialog / title: focus must be able to move (Tab) and native buttons/controls work (Space).
    dom.doc.pointerLockElement = null
    for (const code of ['Tab', 'Space', 'ArrowRight']) {
      const ev = keyEvent(code)
      dom.fire('window', 'keydown', ev)
      assert.equal(ev.defaultPrevented, false, code + ' must not be swallowed outside pointer lock')
    }
    assert.deepEqual(seen, ['Tab', 'Space', 'ArrowRight'])
    // Pointer-locked gameplay: the same keys are consumed by the game as before.
    seen.length = 0
    dom.doc.pointerLockElement = dom.canvas
    for (const code of ['Tab', 'Space', 'ArrowRight']) {
      const ev = keyEvent(code)
      dom.fire('window', 'keydown', ev)
      assert.equal(ev.defaultPrevented, true, code + ' must be consumed while pointer-locked')
    }
    assert.deepEqual(seen, ['Tab', 'Space', 'ArrowRight'])
    // Ordinary keys still reach onKey in both modes.
    dom.doc.pointerLockElement = null
    seen.length = 0
    const ev = keyEvent('KeyP')
    dom.fire('window', 'keydown', ev)
    assert.deepEqual(seen, ['KeyP'])
  } finally { dom.restore() }
})

test('CUI-01: browser shortcuts, key repeats and disposed inputs do not reach hotkeys', () => {
  const dom = installFakeDom()
  try {
    const input = new DesktopInput(dom.canvas)
    const seen = []
    input.onKey = (code) => seen.push(code)
    dom.fire('window', 'keydown', keyEvent('KeyR', undefined, { ctrlKey: true }))
    dom.fire('window', 'keydown', keyEvent('KeyR', undefined, { metaKey: true }))
    dom.fire('window', 'keydown', keyEvent('KeyR', undefined, { altKey: true }))
    assert.deepEqual(seen, [], 'Ctrl/Cmd/Alt shortcuts belong to the browser')
    dom.fire('window', 'keydown', keyEvent('KeyR', undefined, { repeat: true }))
    assert.deepEqual(seen, [], 'auto-repeat must not re-trigger hotkeys')
    // resolveKeyCode still maps physical → canonical (map panel rebinding path).
    input.resolveKeyCode = (code) => (code === 'KeyN' ? 'KeyM' : code)
    dom.fire('window', 'keydown', keyEvent('KeyN'))
    assert.deepEqual(seen, ['KeyM'])
    input.dispose()
    dom.fire('window', 'keydown', keyEvent('KeyP'))
    assert.deepEqual(seen, ['KeyM'], 'dispose removes the window keydown listener')
  } finally { dom.restore() }
})

test('CUI-03: a throwing localStorage getter no longer breaks SettingsService construction', () => {
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new DOMException('Access denied by privacy settings', 'SecurityError') },
  })
  try {
    assert.equal(safeLocalStorage(), null)
    let svc = null
    assert.doesNotThrow(() => { svc = new SettingsService() })
    assert.deepEqual(svc.load(), DEFAULT_SETTINGS)
    assert.doesNotThrow(() => svc.save(DEFAULT_SETTINGS))
    assert.equal(svc.hasSaved(), false)
  } finally {
    if (prev) Object.defineProperty(globalThis, 'localStorage', prev); else delete globalThis.localStorage
  }
})

test('CUI-03: safeLocalStorage still returns a working storage when accessible', () => {
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const data = new Map()
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
  try {
    assert.equal(safeLocalStorage(), storage)
    const svc = new SettingsService()
    svc.save({ ...DEFAULT_SETTINGS, sensitivity: 2 })
    assert.equal(new SettingsService().load().sensitivity, 2)
  } finally {
    if (prev) Object.defineProperty(globalThis, 'localStorage', prev); else delete globalThis.localStorage
  }
})
