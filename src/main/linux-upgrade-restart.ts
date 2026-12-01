import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync, readlinkSync, realpathSync, statSync } from 'node:fs'
import { createServer } from 'node:net'
import { constants, hostname } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import type { App, Dialog } from 'electron'

type ReplacedLinuxInstance = { pid: number; device: bigint; inode: bigint }

export function findReplacedLinuxInstance(
  userData: string,
  executable: string,
  procDirectory = '/proc'
): ReplacedLinuxInstance | undefined {
  try {
    // Chromium writes <hostname>-<pid> as the target of the profile's singleton link.
    const lock = readlinkSync(join(userData, 'SingletonLock'))
    const localHost = `${hostname()}-`
    if (!lock.startsWith(localHost)) return
    const owner = lock.slice(localHost.length)
    if (!/^[1-9]\d*$/.test(owner)) return
    const pid = Number(owner)
    if (!Number.isSafeInteger(pid) || pid <= 1 || pid === process.pid) return

    const processDirectory = join(procDirectory, owner)
    if (statSync(processDirectory).uid !== process.getuid?.()) return
    const runningExecutable = join(processDirectory, 'exe')
    const installedExecutable = realpathSync(executable)
    if (readlinkSync(runningExecutable) !== `${installedExecutable} (deleted)`) return

    const running = statSync(runningExecutable, { bigint: true })
    const installed = statSync(installedExecutable, { bigint: true })
    if (running.dev === installed.dev && running.ino === installed.ino) return
    return { pid, device: running.dev, inode: running.ino }
  } catch {
    // The lock or its process can disappear while the other instance quits.
    return undefined
  }
}

async function switchReplacedLinuxInstance(
  userData: string,
  executable: string,
  previous: ReplacedLinuxInstance,
  confirm: () => Promise<boolean>
): Promise<'ready' | 'cancelled' | 'busy' | 'timeout'> {
  // The kernel releases this address if the launcher exits. One launch owns
  // the dialog and can signal this instance even if the desktop opens it twice.
  const address = `\0ework-upgrade-${process.getuid?.()}-${previous.pid}-${previous.device}-${previous.inode}`
  const guard = createServer(socket => socket.destroy())
  try {
    const listening = once(guard, 'listening')
    guard.listen(address)
    await listening
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') return 'busy'
    throw error
  }

  try {
    if (!await confirm()) return 'cancelled'

    const owner = findReplacedLinuxInstance(userData, executable)
    if (owner?.pid !== previous.pid || owner.device !== previous.device || owner.inode !== previous.inode) return 'ready'
    try {
      // Electron routes SIGTERM through Browser::Quit, including before-quit cleanup.
      // Chromium resets the signal handler on receipt. A later launch may wait
      // for cleanup again, but must not send a second, now-fatal signal.
      const status = readFileSync(`/proc/${previous.pid}/status`, 'utf8')
      const caught = status.match(/^SigCgt:\s*([\da-f]+)$/im)?.[1]
      const sigterm = 1n << BigInt(constants.signals.SIGTERM - 1)
      if (caught && (BigInt(`0x${caught}`) & sigterm) !== 0n) {
        process.kill(previous.pid, 'SIGTERM')
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code === 'ENOENT' || code === 'ESRCH') return 'ready'
      throw error
    }

    const deadline = performance.now() + 30_000
    while (performance.now() < deadline) {
      await delay(250)
      try {
        const running = statSync(`/proc/${previous.pid}/exe`, { bigint: true })
        if (running.dev !== previous.device || running.ino !== previous.inode) return 'ready'
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 'ready'
        throw error
      }
    }
    return 'timeout'
  } finally {
    guard.close()
  }
}

export function beginLinuxUpgradeSwitch(
  app: App,
  dialog: Dialog,
  locale: () => 'en' | 'zh'
): Promise<void> | undefined {
  if (process.platform !== 'linux' || !app.isPackaged) return
  const userData = app.getPath('userData')
  const executable = process.execPath
  // Check before contacting Chromium's singleton. The previous release retains
  // its profile lock until it has finished its normal shutdown.
  const previous = findReplacedLinuxInstance(userData, executable)
  if (!previous) return

  return app.whenReady().then(async () => {
    const zh = locale() === 'zh'
    const title = app.getName()
    const result = await switchReplacedLinuxInstance(userData, executable, previous, async () => {
      const { response } = await dialog.showMessageBox({
        type: 'info',
        title,
        message: zh ? '新版已安装，旧版仍在运行' : 'An update is installed while the previous version is still running',
        detail: zh
          ? '请先保存工作。切换版本会结束旧版中的任务，并打开新版。'
          : 'Save your work first. Switching will end tasks in the previous version and open the update.',
        buttons: zh ? ['退出旧版并启动新版', '稍后'] : ['Quit and open update', 'Later'],
        cancelId: 1,
        defaultId: 1,
        noLink: true
      })
      return response === 0
    })
    if (result === 'ready') {
      const updated = spawn(executable, process.argv.slice(1), { detached: true, stdio: 'ignore' })
      await once(updated, 'spawn')
      updated.unref()
    } else if (result === 'timeout') {
      await dialog.showMessageBox({
        type: 'warning',
        title,
        message: zh ? '旧版尚未退出' : 'The previous version is still running',
        detail: zh ? '请在旧版完成当前工作后，再重新打开 EWork Odyssey。' : 'Finish your work in the previous version and open EWork Odyssey again.'
      })
    }
  }).catch(error => {
    console.warn('[desktop] unable to switch to the installed Linux update', error)
    dialog.showErrorBox(app.getName(), locale() === 'zh'
      ? '无法切换到新版。请正常退出旧版后，再重新打开 EWork Odyssey。'
      : 'Could not open the update. Quit the previous version and open EWork Odyssey again.')
  })
}
