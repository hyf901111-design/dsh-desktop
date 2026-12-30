import { spawn } from 'node:child_process'
import { resolve as absolute } from 'node:path'

/**
 * Copy the shipped tree into a new, private staging directory. macOS cp
 * clones on APFS and falls back to a regular copy across volumes. Preserve
 * timestamps, modes and links without following links outside the package.
 * Return false only when no system writer ran and Node may safely take over.
 */
export async function tryCopyMacProfile(
  source: string,
  target: string,
  signal?: AbortSignal
): Promise<boolean> {
  signal?.throwIfAborted()
  const child = spawn('/bin/cp', ['-cRpP', absolute(source), absolute(target)], { stdio: 'ignore' })
  return new Promise((resolve, reject) => {
    let failure: NodeJS.ErrnoException | undefined
    const stop = () => { child.kill() }
    // A process error can precede close. Never remove staging or release the
    // single-instance lock while the writer might still be running.
    child.on('error', error => { failure = error })
    child.once('close', (code, terminatedBy) => {
      signal?.removeEventListener('abort', stop)
      if (signal?.aborted) reject(signal.reason)
      else if (failure?.code === 'ENOENT' && child.pid === undefined) resolve(false)
      else if (failure) reject(failure)
      else if (code === 0) resolve(true)
      else reject(new Error(`Bundled plugin copy failed with macOS cp status ${code ?? terminatedBy}.`))
    })
    signal?.addEventListener('abort', stop, { once: true })
    if (signal?.aborted) stop()
  })
}
