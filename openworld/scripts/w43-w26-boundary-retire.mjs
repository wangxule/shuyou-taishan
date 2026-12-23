#!/usr/bin/env node
/**
 * W43-follow-up → W26 audit fix: after the guandimiao whole-complex left shift (D=10.5 m), three
 * W25-retired boundary-wall proxies (guandimiao:boundary:wall:03/04/05) have s-spans reaching
 * 1723.75 and now conflict with street-c bays L-11/R-11 (s 1723.745..1727.732) in
 * scripts/audit-w26-street-landmark.mjs. Boundary walls are W25-retired and NOT part of the
 * union collider (build-walkable-union skips landmark-boundary-wall), so we retire those three
 * segments from the collision doc (退让) — the road is not re-blocked (不要恢复压路).
 * Updates collision sha/bytes → attraction.collision, manifest.collision, attractionsHash.
 * Usage: node scripts/w43-w26-boundary-retire.mjs [--write]
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { attractionsHash } from './attraction-contract.mjs'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'public/data')
const WRITE = process.argv.includes('--write')
const sha = (b) => createHash('sha256').update(b).digest('hex')
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))
const IDS = ['guandimiao:boundary:wall:03', 'guandimiao:boundary:wall:04', 'guandimiao:boundary:wall:05']
const colPath = path.join(DATA, 'landmarks/guandimiao/collision.json')
const col = readJson(colPath)
const before = col.proxies.length
const removed = col.proxies.filter((p) => IDS.includes(p.id))
if (removed.length !== 3) throw new Error('expected 3 boundary walls, got ' + removed.length)
if (removed.some((p) => p.kind !== 'landmark-boundary-wall')) throw new Error('not boundary wall')
col.proxies = col.proxies.filter((p) => !IDS.includes(p.id))
col.notes = [...(col.notes || []), 'W43 follow-up: retired W25 boundary-wall segments 03/04/05 (after guandimiao left shift their s-span now enters street-c bays L-11/R-11); boundary walls are not part of the union collider (W25 retired).']
const buf = Buffer.from(JSON.stringify(col))
const h = sha(buf)
if (WRITE) fs.writeFileSync(colPath, buf)
const aPath = path.join(ROOT, 'world-src/panorama/attractions.json')
const aDoc = readJson(aPath); const a = aDoc.attractions.find((x) => x.stationId === 'guandimiao')
a.collision = { ...a.collision, bytes: buf.length, sha256: h.slice(0, 16), sha256Full: h }
const mPath = path.join(ROOT, 'world-src/landmarks/guandimiao/manifest.json')
const m = readJson(mPath); if (m.collision) m.collision = { ...m.collision, bytes: buf.length, sha256: h.slice(0, 16), sha256Full: h }
const w3Path = path.join(DATA, 'world.v3.json'); const w3 = readJson(w3Path)
w3.attractions = aDoc.attractions; w3.attractionsHash = attractionsHash(aDoc.attractions)
if (WRITE) { fs.writeFileSync(aPath, JSON.stringify(aDoc, null, 2) + '\n'); fs.writeFileSync(mPath, JSON.stringify(m, null, 2) + '\n'); fs.writeFileSync(w3Path, JSON.stringify(w3, null, 1) + '\n') }
const rep = { schemaVersion: 'pano-w43-w26-boundary-retire-1', generatedAt: new Date().toISOString(), write: WRITE, removed: IDS, proxiesBefore: before, proxiesAfter: col.proxies.length, collisionBytes: buf.length, collisionSha16: h.slice(0, 16), attractionsHash: w3.attractionsHash }
fs.writeFileSync(path.join(ROOT, 'evidence/pano-w43/w26-boundary-retire.json'), JSON.stringify(rep, null, 2) + '\n')
console.log('[w43-w26]', JSON.stringify(rep))
