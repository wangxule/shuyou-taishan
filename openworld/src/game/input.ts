import type { SpeedTier } from './playerController'

export interface MoveIntent {
  forward: number
  strafe: number
  run: boolean
  jump: boolean
}

export const IDLE_INTENT: MoveIntent = { forward: 0, strafe: 0, run: false, jump: false }

/** B5: digit keys 1..5 select the base speed tier (walk → brisk → jog → run → sprint). */
export const TIER_DIGIT_KEYS: Readonly<Record<string, SpeedTier>> = Object.freeze({
  Digit1: 'walk',
  Digit2: 'brisk',
  Digit3: 'jog',
  Digit4: 'run',
  Digit5: 'sprint',
})

/**
 * B5: derive this tick's tier from held keys. C = walk, Shift = run,
 * Shift+C = sprint; with no modifier the selected base tier applies.
 * Legacy callers that never call speedTier() keep Shift = run / otherwise 2.3 m/s.
 */
export function heldSpeedTier(down: ReadonlySet<string>, base: SpeedTier): SpeedTier {
  const shift = down.has('ShiftLeft') || down.has('ShiftRight')
  const creep = down.has('KeyC')
  if (shift && creep) return 'sprint'
  if (shift) return 'run'
  if (creep) return 'walk'
  return base
}

/** B5: cycle the selected base tier through the given order (wraps; Q = -1, E = +1). */
export function cycleSpeedTier(base: SpeedTier, order: readonly SpeedTier[], step: number): SpeedTier {
  const n = order.length
  if (n === 0) return base
  const current = order.indexOf(base)
  return order[((current < 0 ? 0 : current) + step + n * 100) % n]
}

/**
 * CUI-01: true when a keydown comes from a text field or another native form control that owns
 * its own keyboard semantics (typing, IME, Space/Arrow/Tab, checkbox/range/select).
 * Kept structural (tagName / closest / isContentEditable) so it is unit-testable without a DOM.
 */
export function isEditableKeyboardTarget(target: EventTarget | null | undefined): boolean {
  if (!target || typeof target !== 'object') return false
  const el = target as { tagName?: unknown; isContentEditable?: unknown; closest?: (selector: string) => unknown }
  if (el.isContentEditable === true) return true
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : ''
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (typeof el.closest === 'function') {
    try {
      return !!el.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')
    } catch { /* not a real DOM element */ }
  }
  return false
}

/** Keyboard/mouse input. Keeps controls outside of simulation, game state and UI. */
export class DesktopInput {
  private down = new Set<string>()
  private jumpQueued = false
  private listeners: Array<() => void> = []
  public yaw = Math.PI
  public pitch = -0.03
  public sensitivity = 0.0022
  /** C settings (task-66): invert the vertical mouse look axis. */
  public invertY = false
  /** C photo (task-66): only Playing may lock the pointer (photo drags must not re-lock on click). */
  public canRequestPointerLock: () => boolean = () => true
  /** W35 hike-merge: #/hike allows WASD/joystick intent while the pointer is unlocked (touch + drag-look). */
  public allowUnlockedIntent = false
  public onKey?: (code: string) => void
  /** C keybinds (task-73): translate a physical code to the canonical action code before onKey (default: identity). */
  public resolveKeyCode: (code: string) => string = (code) => code
  /** B5: base tier when no modifier is held (digit keys 1..5 / Q,E select it). */
  public baseTier: SpeedTier = 'brisk'

  private target: HTMLCanvasElement

  constructor(target: HTMLCanvasElement) {
    this.target = target
    const keydown = (e: KeyboardEvent) => {
      // CUI-01/02: editable controls own their keystrokes. Never swallow Space/arrows/Tab and
      // never route typed characters (e.g. the 听山 question field typing "u") into hotkeys.
      if (isEditableKeyboardTarget(e.target)) return
      // Leave browser/OS shortcuts (Ctrl+R, Cmd+…, Alt+…) to the browser.
      if (e.ctrlKey || e.metaKey || e.altKey) return
      // CUI-01: only consume the page's default keys while the pointer is locked for gameplay;
      // in menus / dialogs Tab must move focus and Space must activate native controls.
      if (document.pointerLockElement === this.target && (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault()
      if (e.repeat) return
      this.down.add(e.code)
      if (e.code === 'Space') this.jumpQueued = true
      this.onKey?.(this.resolveKeyCode(e.code))
    }
    const keyup = (e: KeyboardEvent) => this.down.delete(e.code)
    const blur = () => { this.down.clear(); this.jumpQueued = false }
    const mouse = (e: MouseEvent) => {
      if (document.pointerLockElement !== this.target) return
      this.yaw -= e.movementX * this.sensitivity
      this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch + (this.invertY ? 1 : -1) * e.movementY * this.sensitivity))
    }
    const canvasClick = () => {
      if (document.pointerLockElement !== this.target && this.canRequestPointerLock()) void this.target.requestPointerLock?.()
    }
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', keyup)
    window.addEventListener('blur', blur)
    document.addEventListener('mousemove', mouse)
    this.target.addEventListener('click', canvasClick)
    this.listeners.push(
      () => window.removeEventListener('keydown', keydown),
      () => window.removeEventListener('keyup', keyup),
      () => window.removeEventListener('blur', blur),
      () => document.removeEventListener('mousemove', mouse),
      () => this.target.removeEventListener('click', canvasClick),
    )
  }

  isLocked(): boolean {
    return document.pointerLockElement === this.target
  }

  releaseKeys(): void {
    this.down.clear()
    this.jumpQueued = false
  }

  setBaseTier(tier: SpeedTier): void {
    this.baseTier = tier
  }

  /** Cycle the base tier through the given order (Q = -1, E = +1). */
  cycleBaseTier(order: readonly SpeedTier[], step: number): SpeedTier {
    this.baseTier = cycleSpeedTier(this.baseTier, order, step)
    return this.baseTier
  }

  /** B5 tier for this tick: held modifiers (C/Shift) override the selected base tier. */
  speedTier(): SpeedTier {
    return heldSpeedTier(this.down, this.baseTier)
  }

  /** Call once per fixed tick. Jump is edge-triggered and consumed. */
  intent(): MoveIntent {
    if (!this.isLocked() && !this.allowUnlockedIntent) return { ...IDLE_INTENT }
    const forward = (this.down.has('KeyW') || this.down.has('ArrowUp') ? 1 : 0) - (this.down.has('KeyS') || this.down.has('ArrowDown') ? 1 : 0)
    const strafe = (this.down.has('KeyD') ? 1 : 0) - (this.down.has('KeyA') ? 1 : 0)
    const run = this.down.has('ShiftLeft') || this.down.has('ShiftRight')
    const jump = this.jumpQueued
    this.jumpQueued = false
    if (this.down.has('ArrowLeft')) this.yaw += 1.8 / 60
    if (this.down.has('ArrowRight')) this.yaw -= 1.8 / 60
    return { forward, strafe, run, jump }
  }

  dispose(): void {
    for (const off of this.listeners) off()
    this.listeners = []
  }
}
