/**
 * C keybind remapping (task-73) — pure keymap model, no DOM.
 *
 * A binding is a KeyboardEvent.code string (layout independent). The default
 * keys mirror the pre-task-73 hard-coded app.ts dispatch; the app resolves a
 * physical key through resolveKeybindCode() to the canonical default code so
 * existing onKey branches keep working without a second dispatch table.
 *
 * Fixed keys (Esc / Enter / Space / WASD / Shift / C / arrows / digits 1-9)
 * are core controls and cannot be bound to an action.
 */

export const KEYBIND_ACTIONS = ['map', 'journal', 'interact', 'photo', 'camera', 'tierMode', 'tierPrev', 'tierNext', 'reset', 'hud', 'fullscreen'] as const

export type KeybindAction = (typeof KEYBIND_ACTIONS)[number]
export type KeybindMap = Record<KeybindAction, string>

export interface KeybindMeta {
  action: KeybindAction
  label: string
  hint: string
  defaultCode: string
}

export const KEYBIND_META: readonly KeybindMeta[] = Object.freeze([
  { action: 'map', label: '路线地图', hint: '打开 / 关闭御道全图（26 站 · 里程）', defaultCode: 'KeyM' },
  { action: 'journal', label: '山行手记', hint: '打开 / 关闭山行手记', defaultCode: 'KeyJ' },
  { action: 'interact', label: '交互 / 确认', hint: '交互、交易、对话推进（Enter 始终可用）', defaultCode: 'KeyG' },
  { action: 'photo', label: '拍照模式', hint: '进入 / 退出留影（P）', defaultCode: 'KeyP' },
  { action: 'camera', label: '切换视角', hint: '第一 / 第三人称', defaultCode: 'KeyV' },
  { action: 'tierMode', label: '速度档开关', hint: '五档步速 / 旧两档（慢走 · 快走）', defaultCode: 'KeyT' },
  { action: 'tierPrev', label: '降低速度档', hint: '上一档（缓步 ← 疾行）', defaultCode: 'KeyQ' },
  { action: 'tierNext', label: '提高速度档', hint: '下一档', defaultCode: 'KeyE' },
  { action: 'reset', label: '回到起点', hint: '回到山门起点', defaultCode: 'KeyR' },
  { action: 'hud', label: '隐去界面', hint: '显示 / 隐去界面 HUD', defaultCode: 'Tab' },
  { action: 'fullscreen', label: '全屏', hint: '进入 / 退出浏览器全屏', defaultCode: 'KeyF' },
])

export const DEFAULT_KEYBINDS: Readonly<KeybindMap> = Object.freeze({
  map: 'KeyM',
  journal: 'KeyJ',
  interact: 'KeyG',
  photo: 'KeyP',
  camera: 'KeyV',
  tierMode: 'KeyT',
  tierPrev: 'KeyQ',
  tierNext: 'KeyE',
  reset: 'KeyR',
  hud: 'Tab',
  fullscreen: 'KeyF',
})

export const KEYBIND_ACTION_LABELS = Object.freeze(Object.fromEntries(KEYBIND_META.map((m) => [m.action, m.label])) as Record<KeybindAction, string>)

/** Core controls that stay on their physical keys regardless of the keymap. */
export const FIXED_KEY_CODES: readonly string[] = Object.freeze([
  'Escape', 'Enter', 'NumpadEnter', 'Space',
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyC',
  'ShiftLeft', 'ShiftRight',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9',
])

/** Bindable physical codes: letters, 0/6-9, F1-F12, Tab and common punctuation. */
const BINDABLE_CODE_RE = /^(?:Key[A-Z]|Digit[0-9]|F(?:[1-9]|1[0-2])|Tab|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash)$/

export type KeybindRejectReason = 'reserved' | 'unsupported'

export function keybindRejectReason(code: string): KeybindRejectReason | null {
  if (typeof code !== 'string' || code.length === 0) return 'unsupported'
  if (FIXED_KEY_CODES.includes(code)) return 'reserved'
  if (!BINDABLE_CODE_RE.test(code)) return 'unsupported'
  return null
}

export function isBindableKey(code: string): boolean {
  return keybindRejectReason(code) === null
}

/** Fallback pool for corrupted/duplicated persisted maps (all bindable, not reserved). */
const KEYBIND_FALLBACK_CODES: readonly string[] = Object.freeze([
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((ch) => 'Key' + ch),
  'Digit0', ...Array.from({ length: 12 }, (_, i) => 'F' + (i + 1)),
  'Backquote', 'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash', 'Semicolon', 'Quote', 'Comma', 'Period', 'Slash',
].filter(isBindableKey))

/** Human-readable key label for <kbd> text (KeyM → M, Digit0 → 0, Tab → Tab). */
export function keybindCodeLabel(code: string): string {
  if (typeof code !== 'string') return '—'
  if (code.startsWith('Key') && code.length === 4) return code.slice(3)
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5)
  if (/^F(?:[1-9]|1[0-2])$/.test(code)) return code
  const special: Record<string, string> = { Tab: 'Tab', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/' }
  return special[code] ?? code
}

/**
 * Coerce persisted / unknown keymap input into a complete, conflict-free map.
 * Valid explicit bindings win (first action in KEYBIND_ACTIONS order); other
 * actions fall back to their default, then to the first unused fallback code.
 */
export function sanitizeKeybinds(input: unknown): KeybindMap {
  const raw = (input !== null && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const picked: Partial<KeybindMap> = {}
  const used = new Set<string>()
  for (const action of KEYBIND_ACTIONS) {
    const candidate = raw[action]
    if (typeof candidate === 'string' && isBindableKey(candidate) && !used.has(candidate)) {
      picked[action] = candidate
      used.add(candidate)
    }
  }
  for (const action of KEYBIND_ACTIONS) {
    if (picked[action]) continue
    const fallback = DEFAULT_KEYBINDS[action]
    if (!used.has(fallback)) { picked[action] = fallback; used.add(fallback) }
  }
  for (const action of KEYBIND_ACTIONS) {
    if (picked[action]) continue
    const fallback = KEYBIND_FALLBACK_CODES.find((c) => !used.has(c))
    if (fallback) { picked[action] = fallback; used.add(fallback) }
  }
  const ordered = {} as KeybindMap
  for (const action of KEYBIND_ACTIONS) ordered[action] = picked[action] ?? DEFAULT_KEYBINDS[action]
  return ordered
}

export type KeybindAssignFailReason = KeybindRejectReason | 'conflict' | 'unknown-action'

export type KeybindAssignResult =
  | { ok: true; keybinds: KeybindMap; changed: boolean }
  | { ok: false; reason: KeybindAssignFailReason; conflict?: KeybindAction; message: string }

/** Try to bind `code` to `action` in `current` (conflicts are rejected, not swapped). */
export function assignKeybind(current: KeybindMap, action: KeybindAction, code: string): KeybindAssignResult {
  if (!(KEYBIND_ACTIONS as readonly string[]).includes(action)) {
    return { ok: false, reason: 'unknown-action', message: '未知的键位动作：' + String(action) }
  }
  const reject = keybindRejectReason(code)
  if (reject === 'reserved') {
    return { ok: false, reason: 'reserved', message: '该键是固定操控键（Esc / WASD / Shift / 空格 / 方向键 / 数字档），不可绑定' }
  }
  if (reject === 'unsupported') {
    return { ok: false, reason: 'unsupported', message: '请按字母、数字 0、F1–F12 或常用符号键' }
  }
  if (current[action] === code) return { ok: true, keybinds: { ...current }, changed: false }
  const conflict = KEYBIND_ACTIONS.find((other) => other !== action && current[other] === code)
  if (conflict) {
    return { ok: false, reason: 'conflict', conflict, message: '该键已被「' + KEYBIND_ACTION_LABELS[conflict] + '」占用，请先改掉它或选择其它键' }
  }
  const next = sanitizeKeybinds({ ...current, [action]: code })
  if (next[action] !== code) return { ok: false, reason: 'conflict', message: '该键与现有键位冲突，未更改' }
  return { ok: true, keybinds: next, changed: true }
}

/**
 * Map a physical KeyboardEvent.code to the canonical default code of the action
 * currently bound to it (so app.onKey keeps its existing `code === 'KeyV'`
 * branches). A default code that was rebound away returns '' (no action) so the
 * old key really stops working after a rebind. Unknown keys pass through.
 */
export function resolveKeybindCode(keybinds: KeybindMap, code: string): string {
  for (const action of KEYBIND_ACTIONS) {
    if (keybinds[action] === code) return DEFAULT_KEYBINDS[action]
  }
  for (const action of KEYBIND_ACTIONS) {
    if (DEFAULT_KEYBINDS[action] === code) return ''
  }
  return code
}

/** Which action (if any) is currently bound to `code`. */
export function actionForCode(keybinds: KeybindMap, code: string): KeybindAction | null {
  for (const action of KEYBIND_ACTIONS) {
    if (keybinds[action] === code) return action
  }
  return null
}

/** Deep copy of a keymap (fresh object with actions in canonical order). */
export function cloneKeybinds(keybinds: KeybindMap): KeybindMap {
  const out = {} as KeybindMap
  for (const action of KEYBIND_ACTIONS) out[action] = keybinds[action]
  return out
}
