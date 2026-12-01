import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { cp } from 'node:fs/promises'
import { win32 } from 'node:path'

/** Use the system binary only, with the installing user's existing file permissions. */
function copyUsingRobocopy(tool: string, source: string, target: string, signal: AbortSignal): Promise<boolean> {
  const child = spawn(tool, [
    source, target, '/E', '/COPY:DAT', '/DCOPY:DAT', '/MT:8', '/R:1', '/W:1',
    // Preserve links and junctions themselves. Following them could leave the bundled tree.
    '/SJ', '/SL', '/NFL', '/NDL', '/NJH', '/NJS', '/NP'
  ], { windowsHide: true, stdio: 'ignore' })
  return new Promise((resolve, reject) => {
    let failure: NodeJS.ErrnoException | undefined
    const stop = () => { child.kill() }
    // An error (including failure to start) is followed by close. Wait for close
    // so a cancelled native writer can never race staging cleanup or another launch.
    child.on('error', error => { failure = error })
    child.once('close', (code, terminatedBy) => {
      signal.removeEventListener('abort', stop)
      if (signal.aborted) reject(signal.reason)
      else if (failure?.code === 'ENOENT' && child.pid === undefined) resolve(false)
      else if (failure) reject(failure)
      else if (code === 0 || code === 1) resolve(true)
      // This is a new, private staging directory. Extra or mismatched files
      // (bits 2/4) are unexpected even though Robocopy treats them as nonfatal.
      else reject(Error(`Bundled plugin copy into empty staging returned Robocopy status ${code ?? terminatedBy}.`))
    })
    signal.addEventListener('abort', stop, { once: true })
    if (signal.aborted) stop()
  })
}

export async function copyWindowsProfile(source: string, target: string, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted()
  const systemRoot = process.env.SystemRoot
  if (systemRoot && /^[A-Z]:[\\/]/i.test(systemRoot)) {
    const executable = win32.join(systemRoot, 'System32', 'robocopy.exe')
    if (await copyUsingRobocopy(executable, source, target, signal)) return
  }
  signal.throwIfAborted()
  await cp(source, target, {
    recursive: true,
    force: true,
    preserveTimestamps: true,
    mode: constants.COPYFILE_FICLONE,
    filter: () => {
      signal.throwIfAborted()
      return true
    }
  })
}
