export type InputContextName = 'title' | 'gameplay' | 'pause' | 'dialogue' | 'photo' | 'system'

/** Topmost context owns keyboard/mouse/touch. Contexts may nest (e.g. pause over gameplay). */
export class InputContextStack {
  private stack: InputContextName[] = ['title']
  get current(): InputContextName { return this.stack[this.stack.length - 1] ?? 'system' }
  get all(): readonly InputContextName[] { return this.stack }
  is(name: InputContextName): boolean { return this.current === name }
  isGameplay(): boolean { return this.current === 'gameplay' }
  push(ctx: InputContextName): void { this.stack.push(ctx) }
  /** Pops only the matching top context; callers cannot accidentally remove another layer. */
  pop(ctx: InputContextName): boolean {
    if (this.current !== ctx) return false
    this.stack.pop()
    if (!this.stack.length) this.stack.push('system')
    return true
  }
  reset(ctx: InputContextName = 'title'): void { this.stack = [ctx] }
}
