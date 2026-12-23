export type Listener<T> = (payload: T) => void

/** Small typed event bus. Systems communicate through it instead of UI callbacks. */
export class EventBus<Events extends object> {
  private readonly listeners = new Map<keyof Events, Set<Listener<never>>>()

  on<K extends keyof Events>(type: K, fn: Listener<Events[K]>): () => void {
    let set = this.listeners.get(type)
    if (!set) { set = new Set(); this.listeners.set(type, set) }
    set.add(fn as Listener<never>)
    return () => this.off(type, fn)
  }

  once<K extends keyof Events>(type: K, fn: Listener<Events[K]>): () => void {
    const off = this.on(type, (payload) => { off(); fn(payload) })
    return off
  }

  emit<K extends keyof Events>(type: K, payload: Events[K]): void {
    const set = this.listeners.get(type)
    if (!set) return
    for (const fn of [...set]) (fn as Listener<Events[K]>)(payload)
  }

  off<K extends keyof Events>(type: K, fn: Listener<Events[K]>): void {
    this.listeners.get(type)?.delete(fn as Listener<never>)
  }

  clear(): void { this.listeners.clear() }
}
