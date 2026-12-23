export type GameScreen = 'boot' | 'title' | 'loading' | 'playing' | 'paused' | 'dialogue' | 'photo' | 'result'

const NEXT: Record<GameScreen, readonly GameScreen[]> = {
  boot: ['title', 'loading'],
  title: ['loading', 'playing'],
  loading: ['title', 'playing'],
  playing: ['paused', 'dialogue', 'photo', 'result', 'loading', 'title'],
  paused: ['playing', 'title'],
  dialogue: ['playing'],
  photo: ['playing'],
  result: ['title', 'loading'],
}

export interface GameScreenChange { from: GameScreen; to: GameScreen; at: number }

/** A-stage state-machine skeleton; it will become the single owner of app flow in A3. */
export class GameRoot {
  private screen: GameScreen = 'boot'
  private readonly listeners = new Set<(c: GameScreenChange) => void>()
  get state(): GameScreen { return this.screen }
  canTransition(to: GameScreen): boolean { return to === this.screen || NEXT[this.screen].includes(to) }
  transition(to: GameScreen): GameScreenChange {
    if (to === this.screen) return { from: this.screen, to, at: Date.now() }
    if (!this.canTransition(to)) throw new Error(`GameRoot: illegal transition ${this.screen} -> ${to}`)
    const change = { from: this.screen, to, at: Date.now() }
    this.screen = to
    for (const fn of [...this.listeners]) fn(change)
    return change
  }
  onScreenChange(fn: (c: GameScreenChange) => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
}
