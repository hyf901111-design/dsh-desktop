import { execFile, spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { cp, mkdtemp, realpath, rm, stat } from 'node:fs/promises'
import { win32 } from 'node:path'
import { promisify } from 'node:util'

const runSystemTool = promisify(execFile)

function windowsSystemDirectory(): string | undefined {
  const root = process.env.SystemRoot
  if (root && /^[A-Z]:[\\/]/i.test(root)) return win32.join(root, 'System32')
}

/** Use the system binary only, with the installing user's existing file permissions. */
function copyUsingRobocopy(tool: string, source: string, target: string, signal: AbortSignal): Promise<boolean> {
  const child = spawn(tool, [
    source, target, '/E', '/COPY:DAT', '/DCOPY:DAT', '/MT:8', '/R:1', '/W:1',
    // Preserve links and junctions themselves. Following them could leave the bundled tree.
    '/SJ', '/SL', '/NFL', '/NDL', '/NJH', '/NJS', '/NP'
  ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  return new Promise((resolve, reject) => {
    let failure: NodeJS.ErrnoException | undefined
    let diskFull = false
    const stop = () => { child.kill() }
    for (const stream of [child.stdout, child.stderr]) {
      let tail = ''
      stream?.on('data', (chunk: Buffer) => {
        const output = tail + chunk.toString('ascii')
        tail = output.slice(-32)
        // Windows error 112 or 39, independent of the display language.
        if (!diskFull && /\(0x000000(?:70|27)\)/i.test(output)) {
          diskFull = true
          stop()
        }
      })
    }
    // An error (including failure to start) is followed by close. Wait for close
    // so a cancelled native writer can never race staging cleanup or another launch.
    child.on('error', error => { failure = error })
    child.once('close', (code, terminatedBy) => {
      signal.removeEventListener('abort', stop)
      if (signal.aborted) reject(signal.reason)
      else if (diskFull) reject(Object.assign(Error('Windows 插件目录所在磁盘的可用空间不足。'), { code: 'ENOSPC' }))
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
  const system = windowsSystemDirectory()
  if (system) {
    const executable = win32.join(system, 'robocopy.exe')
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

/** A sibling of the application directory survives NSIS upgrades and uninstall. */
export async function createPrivateWindowsProfileRoot(
  installationDirectory: string,
  userStage: string,
  signal: AbortSignal
): Promise<string | undefined> {
  signal.throwIfAborted()
  const system = windowsSystemDirectory()
  if (!system) return
  const installation = await realpath(installationDirectory)
  const parent = win32.dirname(installation)
  if (parent === installation || !/^[A-Z]:\\/i.test(parent)) return
  const [installVolume, userVolume] = await Promise.all([stat(parent), stat(userStage)])
  if (installVolume.dev === userVolume.dev) return
  const options = { signal, windowsHide: true }
  const user = await runSystemTool(win32.join(system, 'whoami.exe'), ['/user', '/fo', 'csv', '/nh'], options)
  const sid = /,"(S-1-(?:\d+-)*\d+)"\s*$/i.exec(user.stdout)?.[1]
  if (!sid) throw Error('无法识别当前 Windows 用户以保护备用插件目录。')
  const directory = await mkdtemp(win32.join(parent, '.ework-profile-'))
  try {
    await runSystemTool(win32.join(system, 'icacls.exe'), [
      directory, '/inheritance:r', '/grant:r',
      `*${sid}:(OI)(CI)F`, '*S-1-5-18:(OI)(CI)F', '*S-1-5-32-544:(OI)(CI)F'
    ], options)
    return directory
  } catch (error) {
    await rm(directory, { recursive: true, force: true, maxRetries: 3 })
    throw error
  }
}
