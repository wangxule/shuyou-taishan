/**
 * B3 streaming defaults shared by scripts/build-world.mjs and scripts/stage-b3-streaming.mjs.
 *
 * The canonical world.v2.json (contentHash 9ee23d194051617a) is bound by the B1 gate evidence
 * chain, so B3 fields are staged into public/data/world.v2.b3.json instead of mutating it.
 * A future rebuild with build-world.mjs writes the same fields into the rebuilt manifest.
 *
 * Legacy transition (docs/plans/B3-streamer-v2.md 4.3): game navigation/gameplay layers are
 * still null, so requiredLayers is explicitly ["collision"] and legacyRequired=true marks the
 * downgrade for validator warnings. Do NOT read this as the final B3 gate triad.
 */
export const B3_REQUIRED_LAYERS = ['collision']

export const B3_STREAM_DEFAULTS = {
  maxConcurrent: 2,
  layerTimeoutMs: 15000,
  stallAfterMs: 3000,
  evictGraceMs: 2000,
  teleportHoldMs: 5000,
  retry: { maxAttempts: 3, baseMs: 400, maxMs: 8000, jitter: 0.2 },
  budgets: { maxVisualBytes: 33554432, maxTotalBytes: 50331648 },
}

/** Returns the additive B3 streaming fields for a legacy route, preserving its existing window. */
export function b3StreamingFor(route) {
  const s = route?.streaming ?? {}
  const lookaheadM = Number.isFinite(s.lookaheadM) ? s.lookaheadM : 150
  const keepBehindM = Number.isFinite(s.keepBehindM) ? s.keepBehindM : (Number.isFinite(s.unloadBehindM) ? s.unloadBehindM : 75)
  return {
    requiredLayers: [...B3_REQUIRED_LAYERS],
    legacyRequired: true,
    keepBehindM,
    maxConcurrent: B3_STREAM_DEFAULTS.maxConcurrent,
    visualLookaheadM: lookaheadM,
    layerTimeoutMs: B3_STREAM_DEFAULTS.layerTimeoutMs,
    stallAfterMs: B3_STREAM_DEFAULTS.stallAfterMs,
    evictGraceMs: B3_STREAM_DEFAULTS.evictGraceMs,
    teleportHoldMs: B3_STREAM_DEFAULTS.teleportHoldMs,
    retry: { ...B3_STREAM_DEFAULTS.retry },
    budgets: { ...B3_STREAM_DEFAULTS.budgets },
  }
}

/** Mutates a world manifest's routes in place (rebuild / stage use only). */
export function applyB3StreamingToRoutes(routes) {
  for (const route of routes) route.streaming = { ...(route.streaming ?? {}), ...b3StreamingFor(route) }
  return routes
}
