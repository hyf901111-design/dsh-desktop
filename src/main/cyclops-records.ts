import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

function score(value: unknown) {
  if (!value || typeof value !== 'object') return null
  const { fastest, accuracy, perfect } = value as Record<string, unknown>
  if (
    typeof fastest !== 'number' ||
    !Number.isFinite(fastest) ||
    fastest <= 0 ||
    typeof accuracy !== 'number' ||
    !Number.isInteger(accuracy) ||
    accuracy < 0 ||
    accuracy > 100 ||
    typeof perfect !== 'boolean'
  )
    return null
  return { fastest, accuracy, perfect }
}

// Harness binds a different loopback port on restart. Keep scores in the desktop
// profile. Only the main process supplies the account hash and destination.
export function cyclopsRecord(userData: string, profile: string | null, hard: unknown, result?: unknown) {
  if (!profile || !/^[a-f0-9]{64}$/.test(profile) || typeof hard !== 'boolean') return null
  const directory = join(userData, 'cyclops')
  const file = join(directory, profile + (hard ? '-hard.json' : '-normal.json'))
  let best = null
  try {
    best = score(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    // Missing or corrupt scores should never block starting a new game.
  }
  const entry = score(result)
  if (!entry) return best
  if (best) {
    entry.fastest = Math.min(entry.fastest, best.fastest)
    entry.accuracy = Math.max(entry.accuracy, best.accuracy)
    entry.perfect ||= best.perfect
  }
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const tmp = file + '.' + process.pid + '.tmp'
  try {
    writeFileSync(tmp, JSON.stringify(entry), { mode: 0o600 })
    renameSync(tmp, file)
  } finally {
    rmSync(tmp, { force: true })
  }
  return entry
}
