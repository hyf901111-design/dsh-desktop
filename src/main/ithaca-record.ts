import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Harness changes loopback ports between launches. Keep the small campaign save
// in the signed-in desktop profile. The caller cannot select a file or profile.
function isSave(text: unknown): text is string {
  if (typeof text !== 'string' || text.length > 4096) return false
  try {
    const save = JSON.parse(text)
    return (
      Array.isArray(save?.deck) &&
      Array.isArray(save?.progress?.earned) &&
      Number.isSafeInteger(save.progress.xp) &&
      Array.isArray(save.victories)
    )
  } catch {
    return false
  }
}

export function ithacaRecord(userData: string, profile: string | null, update?: unknown) {
  if (!profile || !/^[a-f0-9]{64}$/.test(profile)) return null
  const directory = join(userData, 'ithaca')
  const path = join(directory, profile + '.json')
  let data: string | null = null
  try {
    const raw = readFileSync(path, 'utf8')
    if (isSave(raw)) data = raw
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return null
  }
  if (update === undefined) return { profile, data }
  if (!update || typeof update !== 'object') return null
  const pending = update as Record<string, unknown>
  // Reject a stale game instance after an account switch or another window's save.
  if (pending.profile !== profile || pending.data !== data || !isSave(pending.next)) return null
  const tmp = path + '.' + process.pid + '.tmp'
  try {
    mkdirSync(directory, { recursive: true, mode: 0o700 })
    writeFileSync(tmp, pending.next, { mode: 0o600 })
    renameSync(tmp, path)
    return { profile, data: pending.next }
  } finally {
    rmSync(tmp, { force: true })
  }
}
