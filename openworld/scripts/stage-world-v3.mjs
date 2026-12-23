/**
 * Stage world.v3: canonical world.v2.json + world-src/panorama/attractions.json -> public/data/world.v3.json
 *
 * Additive only: canonical world.v2.json, world-src/route-stations.json and all existing
 * evidence are untouched. world.v3 keeps the canonical routes/contentHash byte-for-byte and
 * adds attractions[] / attractionsHash / panorama{}.
 *
 * Steps:
 *   1. read canonical world.v2.json, verify contentHash
 *   2. attachAttractionsV3() -> public/data/world.v3.json
 *   3. validate-world.mjs --world world.v3.json -> evidence/.../world-v3-validation.json
 *   4. validate-panorama-gate.mjs --skip-inventory -> contract/schema/additive checks
 *   5. write evidence/p0-panorama-contract/world-v3-stage.json
 *
 * Usage: node scripts/stage-world-v3.mjs
 * (the full P0 gate incl. inventory: node scripts/validate-panorama-gate.mjs)
 */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { attachAttractionsV3 } from './world-v3-attach.mjs'
import { attractionsHash, sha16, sha256 } from './attraction-contract.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dataDir = join(root, 'public', 'data')
const canonicalPath = join(dataDir, 'world.v2.json')
const stagedPath = join(dataDir, 'world.v3.json')
const stationsPath = join(root, 'world-src', 'route-stations.json')
const evidenceDir = join(root, 'evidence', 'p0-panorama-contract')
const validationPath = join(evidenceDir, 'world-v3-validation.json')
const contractGatePath = join(evidenceDir, 'panorama-gate-contract-only.json')
const stagePath = join(evidenceDir, 'world-v3-stage.json')

await mkdir(evidenceDir, { recursive: true })
const canonicalBuf = await readFile(canonicalPath)
const canonical = JSON.parse(canonicalBuf.toString('utf8'))
if (canonical.schemaVersion !== 'world.v2') throw new Error('canonical world.v2.json schemaVersion != world.v2 (got ' + canonical.schemaVersion + '); refusing to restage from a non-v2 canonical')
if (canonical.contentHash !== sha16(JSON.stringify(canonical.routes ?? []))) throw new Error('canonical world.v2 contentHash mismatch')
if ('attractions' in canonical) throw new Error('canonical world.v2.json already carries attractions')
const canonicalSha = sha256(canonicalBuf)

const staged = structuredClone(canonical)
const attached = await attachAttractionsV3(staged, { root, stagedBy: 'scripts/stage-world-v3.mjs' })
const stagedText = JSON.stringify(staged, null, 2) + '\n'
const stagedBuf = Buffer.from(stagedText, 'utf8')
await writeFile(stagedPath, stagedBuf)
const stagedSha = sha256(stagedBuf)

// 3. validate-world (world.v3 additive block + unchanged v2 contract checks)
let validation = null
try {
  execFileSync(process.execPath, ['scripts/validate-world.mjs', '--world', stagedPath, '--stations', stationsPath, '--report', validationPath], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' })
  validation = JSON.parse(await readFile(validationPath, 'utf8'))
} catch (error) {
  const stderr = error?.stderr ? String(error.stderr) : ''
  console.error('world.v3 validate-world FAILED')
  console.error(stderr.slice(0, 4000))
  throw error
}
if (validation.contentHash !== staged.contentHash) throw new Error('validation contentHash != staged contentHash')
if (validation.errors?.length) throw new Error('world.v3 validate-world has ' + validation.errors.length + ' errors')

// 4. contract/schema/additive gate without inventory (inventory has its own P0 gate run)
let contractGate = null
try {
  execFileSync(process.execPath, ['scripts/validate-panorama-gate.mjs', '--world', stagedPath, '--skip-inventory', '--report', contractGatePath], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' })
  contractGate = JSON.parse(await readFile(contractGatePath, 'utf8'))
} catch (error) {
  const stderr = error?.stderr ? String(error.stderr) : ''
  console.error('panorama gate (contract-only) FAILED')
  console.error(stderr.slice(0, 4000))
  throw error
}
if (!contractGate.pass) throw new Error('panorama gate (contract-only) not passing')

const afterBuf = await readFile(canonicalPath)
const canonicalUntouched = sha256(afterBuf) === canonicalSha
if (!canonicalUntouched) throw new Error('canonical world.v2.json changed during staging')

const stageEvidence = {
  schemaVersion: 'p0-panorama-world-v3-stage-1',
  generatedAt: new Date().toISOString(),
  stage: 'panorama P0 world.v3 staged from canonical world.v2 (additive only; canonical untouched)',
  canonical: { path: 'public/data/world.v2.json', sha256: canonicalSha, bytes: canonicalBuf.length, contentHash: canonical.contentHash, generatedAt: canonical.generatedAt ?? null, untouched: canonicalUntouched },
  staged: { path: 'public/data/world.v3.json', sha256: stagedSha, bytes: stagedBuf.length, contentHash: staged.contentHash, attractionsHash: staged.attractionsHash, schemaVersion: staged.schemaVersion },
  attached,
  panorama: staged.panorama,
  counts: contractGate.contract?.summary ?? null,
  validation: { report: 'evidence/p0-panorama-contract/world-v3-validation.json', errors: validation.errors.length, warnings: validation.warnings.length },
  contractGate: { report: 'evidence/p0-panorama-contract/panorama-gate-contract-only.json', pass: contractGate.pass, checks: contractGate.checks?.filter((c) => c.ok).length ?? 0, totalChecks: contractGate.checks?.length ?? 0 },
  next: 'run node scripts/validate-panorama-gate.mjs for the full P0 gate (incl. landmark-inventory 26/26, 0 unknown)',
}
await writeFile(stagePath, JSON.stringify(stageEvidence, null, 2) + '\n')

console.log('staged public/data/world.v3.json:', stagedBuf.length, 'bytes; sha256', stagedSha.slice(0, 16) + '…')
console.log('  contentHash', staged.contentHash, '(unchanged from world.v2) ; attractionsHash', staged.attractionsHash)
console.log('  validate-world: PASS (' + validation.errors.length + ' errors, ' + validation.warnings.length + ' warnings); contract gate: ' + (contractGate.pass ? 'PASS' : 'FAIL'))
console.log('  evidence: evidence/p0-panorama-contract/world-v3-stage.json')
