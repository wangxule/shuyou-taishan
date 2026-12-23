export const PHYSICS_HZ = 60
export const FIXED_DT = 1 / PHYSICS_HZ

/** Accumulates render-frame time and yields a bounded number of fixed simulation ticks. */
export class FixedStepClock {
  private accumulator = 0
  private maxCatchupTicks: number

  constructor(maxCatchupTicks = 5) {
    this.maxCatchupTicks = maxCatchupTicks
  }

  /** dtSeconds is real elapsed render time. Returns the number of fixed ticks to simulate. */
  take(dtSeconds: number): number {
    this.accumulator += Math.max(0, Math.min(0.25, dtSeconds))
    let ticks = Math.floor(this.accumulator / FIXED_DT + 1e-9)
    if (ticks > this.maxCatchupTicks) {
      // We would spiral if we caught up all at once after a long stall. Drop the
      // excess and report it as lost time through the public counter.
      const dropped = ticks - this.maxCatchupTicks
      this.droppedTicks += dropped
      ticks = this.maxCatchupTicks
      this.accumulator %= FIXED_DT
    } else {
      this.accumulator -= ticks * FIXED_DT
    }
    return ticks
  }

  droppedTicks = 0

  reset(): void {
    this.accumulator = 0
  }

  get alpha(): number {
    return this.accumulator / FIXED_DT
  }
}
