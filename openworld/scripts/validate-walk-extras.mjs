#!/usr/bin/env node
/**
 * validate-walk-extras.mjs -- B1 G6 walk-extras validator (read-only).
 *
 * Checks evidence/b-full-route-walk-extras.json and its per-tick trace artifact
 * against the current world snapshot:
 *   walk.perTickTrace        per-tick trace (tick/t/s/x/y/z/lateral/grounded/speed/cell)
 *   walk.continuousRoundTrip one continuous 0 -> sMax -> 0 round trip, no teleport
 *   walk.robustness          lookAhead / lateral-offset / 33 fps full-route variants
 *
 * Usage:
 *   node scripts/validate-walk-extras.mjs --json
 *   node scripts/validate-walk-extras.mjs [--evidence <path>] [--world <path>] [--quiet]
 * Exit code: 0 all checks pass; 1 missing/stale/failed evidence.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_EVIDENCE = 'evidence/b-full-route-walk-extras.json'
const DEFAULT_WORLD = 'public/data/world.v2.json'
const REQUIRED_FIELDS = ['tick', 't', 's', 'x', 'y', 'z', 'lateral', 'grounded', 'speed', 'cell']
const TICK_HZ = 60

const sha256Hex = (buf) => createHash('sha256').update(buf).digest('hex')
const iso = () => new Date().toISOString()

function failReport(evidencePath, error) {
  return {
    schemaVersion: 'b1-walk-extras-check-1',
    generatedAt: iso(),
    ok: false,
    missing: true,
    evidencePath,
    error,
    checks: [{ id: 'evidence.readable', ok: false, section: 'evidence', detail: error }],
    failures: ['evidence.readable'],
    summary: {
      perTickTrace: { ok: false, missing: true },
      continuousRoundTrip: { ok: false, missing: true },
      robustness: { ok: false, missing: true },
    },
  }
}

/**
 * Validate walk-extras evidence against the current world.
 * Returns a report object; report.missing is true when the evidence file is absent.
 */
export function verifyWalkExtras(options = {}) {
  const evidencePath = options.evidencePath ? resolve(ROOT, options.evidencePath) : resolve(ROOT, DEFAULT_EVIDENCE)
  const worldPath = options.worldPath ? resolve(ROOT, options.worldPath) : resolve(ROOT, DEFAULT_WORLD)
  const evidenceRel = evidencePath.startsWith(ROOT) ? evidencePath.slice(ROOT.length + 1).split('\\').join('/') : evidencePath

  let evBuf
  let ev
  try {
    evBuf = readFileSync(evidencePath)
    ev = JSON.parse(evBuf.toString('utf8'))
  } catch (e) {
    return failReport(evidenceRel, 'cannot read ' + evidenceRel + ': ' + (e && e.message ? e.message : String(e)))
  }

  const checks = []
  const add = (section, id, ok, detail) => { checks.push({ id, ok: !!ok, section, detail }); return !!ok }

  // ---- schema -------------------------------------------------------------
  add('evidence', 'evidence.schema', ev && ev.schemaVersion === 'b1-walk-extras-1', 'schemaVersion=' + JSON.stringify(ev && ev.schemaVersion) + ' (want b1-walk-extras-1)')
  add('evidence', 'evidence.ready', ev.ready === true, 'ready=' + ev.ready)
  add('evidence', 'evidence.consolePageErrors', Array.isArray(ev.consoleErrors) && ev.consoleErrors.length === 0 && Array.isArray(ev.pageErrors) && ev.pageErrors.length === 0, 'consoleErrors=' + (ev.consoleErrors ? ev.consoleErrors.length : 'n/a') + ' pageErrors=' + (ev.pageErrors ? ev.pageErrors.length : 'n/a'))

  // ---- snapshot binding ---------------------------------------------------
  let worldBuf, world
  try {
    worldBuf = readFileSync(worldPath)
    world = JSON.parse(worldBuf.toString('utf8'))
  } catch (e) {
    add('binding', 'world.readable', false, 'cannot read world: ' + e.message)
    return finish(evidencePath, evBuf, checks)
  }
  const worldSha = sha256Hex(worldBuf)
  const recomputed = sha256Hex(Buffer.from(JSON.stringify(world.routes || []))).slice(0, 16)
  const worldBound = ev.worldContentHash === world.contentHash && ev.worldContentHash === recomputed
  add('binding', 'binding.worldContentHash', worldBound, 'evidence=' + ev.worldContentHash + ' current=' + world.contentHash + ' recomputed=' + recomputed)
  add('binding', 'binding.worldV2Sha256', ev.worldV2Sha256 === worldSha, 'evidence=' + String(ev.worldV2Sha256).slice(0, 16) + '... current=' + worldSha.slice(0, 16) + '...')
  const route = (world.routes || []).find((r) => r.id === 'full') || null
  const er = ev.route || {}
  const routeOk = !!route && er.id === route.id && er.sMin === route.sMin && er.sMax === route.sMax && er.cellCount === (route.cells || []).length
  add('binding', 'binding.route', routeOk, 'evidence route ' + er.id + ' [' + er.sMin + ',' + er.sMax + '] cells=' + er.cellCount + '; current [' + (route ? route.sMin : '?') + ',' + (route ? route.sMax : '?') + '] cells=' + (route ? route.cells.length : '?'))
  const guidePath = route ? resolve(dirname(worldPath), String(route.guide && route.guide.url ? route.guide.url : '')) : ''
  let guideSha = null
  try { guideSha = sha256Hex(readFileSync(guidePath)) } catch {}
  const guideOk = !!route && !!guideSha && ev.guideFileSha256 === guideSha && ev.guideSha256 === guideSha.slice(0, 16) && route.guide.sha256 === ev.guideSha256
  add('binding', 'binding.guideSha256', guideOk, 'evidence guide=' + ev.guideSha256 + ' file=' + String(guideSha).slice(0, 16) + '... manifest=' + (route && route.guide ? route.guide.sha256 : 'n/a'))
  const b = ev.binding || {}
  const sig = (s) => !!s && s.worldContentHash === ev.worldContentHash && s.worldV2Sha256 === ev.worldV2Sha256 && s.guideSha256 === ev.guideSha256 && s.guideFileSha256 === ev.guideFileSha256 && s.routeId === er.id
  add('binding', 'binding.beforeAfter', sig(b.before) && sig(b.after), 'before=' + (b.before && b.before.capturedAt) + ' after=' + (b.after && b.after.capturedAt) + ' (both match top-level hashes)')
  add('binding', 'binding.stableDuringProbe', b.stableDuringProbe === true && b.ok === true, 'stableDuringProbe=' + b.stableDuringProbe + ' ok=' + b.ok)
  const sv = b.served || {}
  const servedOk = sv.checked === true && sv.contentHash === ev.worldContentHash && sv.recomputed === recomputed && sv.matchesDisk === true && sv.matchesInitialState === true
  add('binding', 'binding.servedWorld', servedOk, 'served contentHash=' + sv.contentHash + ' recomputed=' + sv.recomputed + ' matchesDisk=' + sv.matchesDisk + ' matchesInitialState=' + sv.matchesInitialState)
  add('binding', 'binding.initialState', ev.initialState && ev.initialState.zone === er.id && ev.initialState.routeMaxS === er.sMax, 'initialState zone=' + (ev.initialState && ev.initialState.zone) + ' routeMaxS=' + (ev.initialState && ev.initialState.routeMaxS))

  const sMax = Number(route ? route.sMax : NaN)
  const cellCount = route && Array.isArray(route.cells) ? route.cells.length : 0
  const cells = route && Array.isArray(route.cells) ? route.cells : []
  // P2 B 岱庙去主路化 (courtyard cut): walk starts at the courtyard exit s=courtyardSMax (s~284).
  const courtyardSMax = route && typeof route.courtyardSMax === 'number' ? route.courtyardSMax : 0
  const walkStartTol = 2.0
  const nearWalkStart = (s) => Number.isFinite(s) && Math.abs(s - courtyardSMax) <= walkStartTol
  const traceableCellCount = cells.filter((c) => !(courtyardSMax > 0 && c.s[1] <= courtyardSMax + 1e-9)).length

  // ---- continuous round trip ---------------------------------------------
  const rt = ev.continuousRoundTrip || null
  add('continuousRoundTrip', 'roundTrip.present', !!rt, rt ? 'present' : 'missing continuousRoundTrip')
  if (rt) {
    add('continuousRoundTrip', 'roundTrip.ok', rt.ok === true, 'ok=' + rt.ok)
    add('continuousRoundTrip', 'roundTrip.reachedBoth', rt.reachedTurn === true && rt.reachedStopAt === true, 'reachedTurn=' + rt.reachedTurn + ' reachedStopAt=' + rt.reachedStopAt + ' turnS=' + rt.turnS + ' endS=' + rt.endS)
    add('continuousRoundTrip', 'roundTrip.noStuckNoFall', rt.stuck === false && rt.fallRespawns === 0, 'stuck=' + rt.stuck + ' stuckAtS=' + rt.stuckAtS + ' fallRespawns=' + rt.fallRespawns)
    add('continuousRoundTrip', 'roundTrip.noTeleport', rt.teleports === 0 && rt.roundTrip === true && rt.direction === 1, 'teleports=' + rt.teleports + ' roundTrip=' + rt.roundTrip + ' direction=' + rt.direction)
    const covers = Number.isFinite(rt.startS) && Number.isFinite(rt.endS) && Number.isFinite(rt.turnS) && nearWalkStart(rt.startS) && nearWalkStart(rt.endS) && rt.turnS >= sMax - 1 && rt.turnS <= sMax + 1 && rt.turnS - rt.startS > 0.95 * (sMax - courtyardSMax)
    add('continuousRoundTrip', 'roundTrip.coversFullRoute', covers, 'startS=' + rt.startS + ' turnS=' + rt.turnS + ' endS=' + rt.endS + ' sMax=' + sMax + ' courtyardStart=' + courtyardSMax + ' (courtyard 0..' + courtyardSMax + ' is free-roam; covered by panorama-e2e)')
    const tickAccount = rt.forwardTicks + rt.returnTicks === rt.simulatedTicks && rt.turnTick === rt.forwardTicks && rt.forwardTicks > 0 && rt.returnTicks > 0 && rt.simulatedTicks > 100000
    add('continuousRoundTrip', 'roundTrip.tickAccounting', tickAccount, 'forwardTicks=' + rt.forwardTicks + ' returnTicks=' + rt.returnTicks + ' simulatedTicks=' + rt.simulatedTicks + ' turnTick=' + rt.turnTick)
    const groundedOk = rt.groundedTicks + rt.ungroundedTicks === rt.simulatedTicks && rt.groundedTicks > 0 && rt.ungroundedTicks > 0
    add('continuousRoundTrip', 'roundTrip.groundedCounts', groundedOk, 'grounded=' + rt.groundedTicks + ' ungrounded=' + rt.ungroundedTicks + ' total=' + rt.simulatedTicks)
    add('continuousRoundTrip', 'roundTrip.fixedTickClock', rt.tickHz === TICK_HZ && rt.frames === rt.simulatedTicks && rt.clockDroppedTicks === 0 && rt.frameFps === null, 'tickHz=' + rt.tickHz + ' frames=' + rt.frames + ' clockDroppedTicks=' + rt.clockDroppedTicks + ' frameFps=' + rt.frameFps)
    add('continuousRoundTrip', 'roundTrip.noErrors', rt.consoleErrorsDuring === 0 && rt.pageErrorsDuring === 0, 'consoleErrorsDuring=' + rt.consoleErrorsDuring + ' pageErrorsDuring=' + rt.pageErrorsDuring)
  }

  // ---- per-tick trace -----------------------------------------------------
  const tr = ev.trace || null
  let traceSummary = { ok: false }
  if (rt && tr) {
    let gz = null
    try { gz = readFileSync(resolve(ROOT, tr.path)) } catch (e) { add('perTickTrace', 'trace.readable', false, 'cannot read trace file: ' + (e && e.message ? e.message : e)) }
    if (gz) {
      add('perTickTrace', 'trace.readable', true, tr.path + ' (' + gz.length + ' B gz, sha256 ' + sha256Hex(gz).slice(0, 16) + '...)')
      add('perTickTrace', 'trace.sha256', sha256Hex(gz) === tr.sha256 && gz.length === tr.bytes, 'sha256 match=' + (sha256Hex(gz) === tr.sha256) + ' bytes match=' + (gz.length === tr.bytes))
      add('perTickTrace', 'trace.fieldsDeclared', Array.isArray(tr.fields) && REQUIRED_FIELDS.every((f) => tr.fields.includes(f)), 'fields=' + JSON.stringify(tr.fields))
      let text = null
      try { text = gunzipSync(gz).toString('utf8') } catch (e) { add('perTickTrace', 'trace.gzip', false, 'gunzip failed: ' + e.message) }
      if (text != null) {
        add('perTickTrace', 'trace.gzip', true, 'gunzip ok; text ' + text.length + ' chars; declared textBytes=' + tr.textBytes)
        const nl = text.indexOf('\n')
        let header = null
        try { header = JSON.parse(text.slice(0, nl)) } catch {}
        add('perTickTrace', 'trace.header', !!header && header.schemaVersion === 'b1-walk-trace-1' && Array.isArray(header.fields) && REQUIRED_FIELDS.every((f) => header.fields.includes(f)), 'header fields=' + (header ? JSON.stringify(header.fields) : 'unparseable'))
        const lines = text.slice(nl + 1).split('\n')
        if (lines.length && lines[lines.length - 1] === '') lines.pop()
        const rows = lines.length
        add('perTickTrace', 'trace.rows', rows === tr.rows && rows === rt.simulatedTicks && header && header.rows === rows, 'rows=' + rows + ' trace.rows=' + tr.rows + ' simulatedTicks=' + rt.simulatedTicks + ' header.rows=' + (header && header.rows))
        const fields = (header && header.fields) || tr.fields || []
        const idx = {}
        for (const f of REQUIRED_FIELDS) idx[f] = fields.indexOf(f)
        const cellsLen = cells.length
        const cellAt = (s) => {
          let lo = 0, hi = cellsLen - 1
          while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (cells[mid].s[0] <= s) lo = mid; else hi = mid - 1 }
          return lo
        }
        const seenCells = new Set()
        let firstTick = null, lastTick = null, prevTick = null
        let badTick = 0, badField = 0, badCell = 0, badTime = 0
        let prevS = null, prevX = null, prevZ = null
        let maxAbsDs = 0, maxDxz = 0, maxDx = 0, maxDz = 0
        let minS = Infinity, maxS = -Infinity, maxSIdx = -1
        let grounded = 0, ungrounded = 0
        let minY = Infinity, maxY = -Infinity
        let cellChanges = 0, prevCell = null
        let nonMonoForward = 0, nonMonoBack = 0
        let parseErrors = 0
        const sVals = new Float64Array(rows)
        for (let i = 0; i < rows; i++) {
          let a
          try { a = JSON.parse(lines[i]) } catch { parseErrors++; continue }
          if (!Array.isArray(a) || a.length !== fields.length) { badField++; continue }
          const tick = a[idx.tick], t = a[idx.t], s = a[idx.s], x = a[idx.x], y = a[idx.y], z = a[idx.z], lat = a[idx.lateral], gr = a[idx.grounded], sp = a[idx.speed], cell = a[idx.cell]
          if (i === 0) firstTick = tick
          lastTick = tick
          if (prevTick !== null && tick !== prevTick + 1) badTick++
          if (tick !== i + 1) badTick++
          prevTick = tick
          if (Math.abs(t - tick / TICK_HZ) > 0.0006) badTime++
          if (![s, x, y, z, lat, sp].every((v) => typeof v === 'number' && Number.isFinite(v)) || (gr !== 0 && gr !== 1) || typeof cell !== 'string') { badField++; continue }
          const ci = cellAt(s)
          let cellMatch = cells[ci] && cells[ci].id === cell
          if (!cellMatch && ci + 1 < cellsLen && cells[ci + 1].id === cell && Math.abs(s - cells[ci].s[1]) <= 0.011) cellMatch = true
          if (!cellMatch && ci - 1 >= 0 && cells[ci - 1].id === cell && Math.abs(s - cells[ci].s[0]) <= 0.011) cellMatch = true
          if (!cellMatch) badCell++
          if (ci >= 0 && ci < cellsLen) seenCells.add(cell)
          if (cell !== prevCell) cellChanges++
          prevCell = cell
          sVals[i] = s
          if (s < minS) minS = s
          if (s > maxS) { maxS = s; maxSIdx = i }
          if (gr === 1) grounded++; else ungrounded++
          if (y < minY) minY = y
          if (y > maxY) maxY = y
          if (prevS !== null) {
            const ds = Math.abs(s - prevS)
            if (ds > maxAbsDs) maxAbsDs = ds
            const dx = Math.abs(x - prevX), dz = Math.abs(z - prevZ)
            if (dx > maxDx) maxDx = dx
            if (dz > maxDz) maxDz = dz
            const d = Math.hypot(dx, dz)
            if (d > maxDxz) maxDxz = d
          }
          prevS = s; prevX = x; prevZ = z
        }
        for (let i = 0; i < maxSIdx; i++) if (sVals[i + 1] < sVals[i] - 0.011) nonMonoForward++
        for (let i = maxSIdx + 1; i < rows; i++) if (sVals[i] > sVals[i - 1] + 0.011) nonMonoBack++
        const valuesOk = parseErrors === 0 && badField === 0 && badTick === 0 && badTime === 0 && badCell === 0
        add('perTickTrace', 'trace.values', valuesOk, 'rows=' + rows + ' parseErrors=' + parseErrors + ' badField=' + badField + ' badTick=' + badTick + ' badTime=' + badTime + ' badCell=' + badCell)
        add('perTickTrace', 'trace.cellCoverage', seenCells.size === traceableCellCount && traceableCellCount > 0 && maxSIdx > 0, 'cells visited=' + seenCells.size + '/' + traceableCellCount + ' (of ' + cellCount + '; courtyard cells below s=' + courtyardSMax + ' excluded) cell changes=' + cellChanges)
        add('perTickTrace', 'trace.tickContiguity', firstTick === 1 && lastTick === rows && badTick === 0, 'firstTick=' + firstTick + ' lastTick=' + lastTick + ' rows=' + rows)
        add('perTickTrace', 'trace.monotonicOutAndBack', nonMonoForward <= 2 && nonMonoBack <= 2, 'maxS=' + maxS + ' at tick=' + (maxSIdx + 1) + ' nonMonoForward=' + nonMonoForward + ' nonMonoBack=' + nonMonoBack)
        add('perTickTrace', 'trace.noTeleportJump', maxDxz <= 0.25, 'max per-tick |dxz|=' + maxDxz.toFixed(4) + ' m; max |dx|=' + maxDx.toFixed(4) + ' max |dz|=' + maxDz.toFixed(4) + '; max |ds|=' + maxAbsDs.toFixed(4) + ' m')
        add('perTickTrace', 'trace.trajectoryMatchesRoundTrip', Math.abs(sVals[0] - rt.startS) <= 0.011 && Math.abs(sVals[rows - 1] - rt.endS) <= 0.011 && Math.abs(maxS - rt.turnS) <= 0.011 && Math.abs(maxSIdx + 1 - rt.turnTick) <= 5, 'trace s0=' + sVals[0] + ' sEnd=' + sVals[rows - 1] + ' sPeak=' + maxS + ' peakTick=' + (maxSIdx + 1) + '; roundTrip startS=' + rt.startS + ' endS=' + rt.endS + ' turnS=' + rt.turnS + ' turnTick=' + rt.turnTick)
        add('perTickTrace', 'trace.groundedMatches', grounded === rt.groundedTicks && ungrounded === rt.ungroundedTicks, 'trace grounded=' + grounded + ' ungrounded=' + ungrounded + '; roundTrip grounded=' + rt.groundedTicks + ' ungrounded=' + rt.ungroundedTicks)
        add('perTickTrace', 'trace.yRangeMatches', Math.abs(minY - rt.minY) <= 0.02 && Math.abs(maxY - rt.maxY) <= 0.02, 'trace y=[' + minY + ',' + maxY + ']; roundTrip y=[' + rt.minY + ',' + rt.maxY + ']')
        traceSummary = {
          ok: checks.filter((c) => c.section === 'perTickTrace').every((c) => c.ok),
          rows, fields, tracePath: tr.path, traceSha256: tr.sha256, traceBytes: tr.bytes,
          cellsVisited: seenCells.size, cellCount, cellChanges,
          maxStepXZ: +maxDxz.toFixed(4), maxAbsDs: +maxAbsDs.toFixed(4),
          minS, maxS: +maxS.toFixed(2), peakTick: maxSIdx + 1,
          groundedTicks: grounded, ungroundedTicks: ungrounded,
          minY: +minY.toFixed(2), maxY: +maxY.toFixed(2),
          nonMonotonicForward: nonMonoForward, nonMonotonicBack: nonMonoBack,
        }
      }
    }
  } else {
    add('perTickTrace', 'trace.present', false, 'missing ev.trace / continuousRoundTrip')
  }

  // ---- robustness ---------------------------------------------------------
  const rb = ev.robustness || null
  const variants = rb && Array.isArray(rb.variants) ? rb.variants : []
  add('robustness', 'robustness.present', !!rb && variants.length > 0, rb ? variants.length + ' variants' : 'missing robustness')
  if (rb && variants.length) {
    const passOne = (v) => v && v.ok === true && v.reachedStopAt === true && v.stuck === false && v.fallRespawns === 0 && v.consoleErrorsDuring === 0 && v.pageErrorsDuring === 0 && Number.isFinite(v.endS) && v.endS >= sMax - 1 && nearWalkStart(v.startS) && v.simulatedTicks > 1000 && v.groundedTicks + v.ungroundedTicks === v.simulatedTicks
    const failing = variants.filter((v) => !passOne(v)).map((v) => (v && v.id) || '?')
    add('robustness', 'robustness.allVariantsPass', failing.length === 0, 'variants=' + variants.length + ' failing=' + JSON.stringify(failing))
    add('robustness', 'robustness.baseline', variants.some((v) => v.kind === 'baseline' && v.lookAhead === 1.5 && v.lateralOffset === 0 && v.ok === true), 'baseline variant lookAhead 1.5 present=' + variants.some((v) => v.kind === 'baseline'))
    const la = [...new Set(variants.filter((v) => v.kind === 'lookAhead').map((v) => v.lookAhead))].sort((a, b) => a - b)
    add('robustness', 'robustness.lookAheadSpread', la.length >= 2 && la[0] < 1.5 && la[la.length - 1] > 1.5, 'lookAhead values=' + JSON.stringify(la))
    const latP = variants.filter((v) => v.kind === 'lateral' && v.lateralOffset > 0 && Math.abs(v.setup && v.setup.startLateral) >= 0.5 && v.setup.startLateral > 0)
    const latN = variants.filter((v) => v.kind === 'lateral' && v.lateralOffset < 0 && Math.abs(v.setup && v.setup.startLateral) >= 0.5 && v.setup.startLateral < 0)
    add('robustness', 'robustness.lateralBothSides', latP.length > 0 && latN.length > 0, 'lateral+=' + latP.length + ' lateral-=' + latN.length + (latP[0] ? ' (startLateral=' + latP[0].setup.startLateral + ')' : '') + (latN[0] ? ' (startLateral=' + latN[0].setup.startLateral + ')' : ''))
    const baseV = variants.find((x) => x.kind === 'baseline')
    const fpsV = variants.filter((v) => v.kind === 'fps' && v.frameFps === 33 && v.tickHz === TICK_HZ)
    const fpsOk = fpsV.length > 0 && fpsV.every((v) => v.frames > 0 && v.clockDroppedTicks === 0 && Math.abs(v.simulatedTicks - v.frames * (TICK_HZ / 33)) <= TICK_HZ / 33 + 1 && !!baseV && Math.abs(v.simulatedTicks - baseV.simulatedTicks) <= 10)
    add('robustness', 'robustness.fps33FixedTick', fpsOk, fpsV.length ? 'frames=' + fpsV[0].frames + ' simulatedTicks=' + fpsV[0].simulatedTicks + ' frameFps=' + fpsV[0].frameFps + ' tickHz=' + fpsV[0].tickHz + ' clockDroppedTicks=' + fpsV[0].clockDroppedTicks + ' ratio=' + (fpsV[0].simulatedTicks / fpsV[0].frames).toFixed(4) + ' (60/33=' + (60 / 33).toFixed(4) + ') baselineTicks=' + (baseV ? baseV.simulatedTicks : 'n/a') : 'no fps=33 variant')
    add('robustness', 'robustness.allPassFlag', rb.allPass === true, 'robustness.allPass=' + rb.allPass)
    add('robustness', 'robustness.consolePageClean', variants.every((v) => v.consoleErrorsDuring === 0 && v.pageErrorsDuring === 0), 'all variants console/page errors 0')
  }

  return finish(evidencePath, evBuf, checks, {
    traceSummary,
    roundTrip: rt ? { ok: rt.ok === true, startS: rt.startS, turnS: rt.turnS, endS: rt.endS, simulatedTicks: rt.simulatedTicks, forwardTicks: rt.forwardTicks, returnTicks: rt.returnTicks, turnTick: rt.turnTick, stuck: rt.stuck, fallRespawns: rt.fallRespawns, teleports: rt.teleports, groundedTicks: rt.groundedTicks, ungroundedTicks: rt.ungroundedTicks } : null,
    robustness: rb ? { ok: variants.length > 0 && variants.every((v) => v.ok === true && v.reachedStopAt === true && v.stuck === false && v.fallRespawns === 0), variantCount: variants.length, variants: variants.map((v) => ({ id: v.id, kind: v.kind, lookAhead: v.lookAhead, lateralOffset: v.lateralOffset, fps: v.fps, simulatedTicks: v.simulatedTicks, frames: v.frames, frameFps: v.frameFps, endS: v.endS, ok: v.ok })) } : null,
  })
}

function finish(evidencePath, evBuf, checks, extra = {}) {
  const sectionOk = (sec) => checks.some((c) => c.section === sec) && checks.filter((c) => c.section === sec).every((c) => c.ok)
  const failures = checks.filter((c) => !c.ok).map((c) => c.id)
  return {
    schemaVersion: 'b1-walk-extras-check-1',
    generatedAt: iso(),
    ok: failures.length === 0,
    missing: false,
    evidencePath: evidencePath.startsWith(ROOT) ? evidencePath.slice(ROOT.length + 1).split('\\').join('/') : evidencePath,
    evidenceSha256: evBuf ? sha256Hex(evBuf) : null,
    checks,
    failures,
    summary: {
      perTickTrace: extra.traceSummary ? Object.assign({ ok: sectionOk('perTickTrace') }, extra.traceSummary) : { ok: sectionOk('perTickTrace') },
      continuousRoundTrip: Object.assign({ ok: sectionOk('continuousRoundTrip') }, extra.roundTrip || {}),
      robustness: Object.assign({ ok: sectionOk('robustness') }, extra.robustness || {}),
    },
  }
}

// ---- CLI -------------------------------------------------------------------
function parseArgs(argv) {
  const o = { json: false, quiet: false, evidence: null, world: null }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--json') o.json = true
    else if (a === '--quiet') o.quiet = true
    else if (a === '--evidence') o.evidence = argv[++i] || null
    else if (a === '--world') o.world = argv[++i] || null
    else throw new Error('unknown argument: ' + a)
  }
  return o
}

let isMain = false
try { isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) } catch {}
if (isMain) {
  let opts
  try { opts = parseArgs(process.argv.slice(2)) } catch (e) { console.error(String(e.message || e)); process.exitCode = 1; opts = null }
  if (opts) {
    const report = verifyWalkExtras({ evidencePath: opts.evidence || undefined, worldPath: opts.world || undefined })
    if (opts.json) console.log(JSON.stringify(report, null, 2))
    else {
      console.log('B1 walk-extras check: ' + report.evidencePath + (report.missing ? ' [MISSING]' : ''))
      for (const c of report.checks) console.log((c.ok ? 'PASS' : 'FAIL') + '  ' + c.id + ' - ' + c.detail)
      console.log('')
      console.log('B1-WALK-EXTRAS-CHECK: ' + (report.ok ? 'PASS' : 'FAIL') + ' (' + report.checks.filter((c) => c.ok).length + '/' + report.checks.length + ' checks)')
    }
    process.exitCode = report.ok ? 0 : 1
  }
}
