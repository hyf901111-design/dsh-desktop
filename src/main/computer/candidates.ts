import { app, globalShortcut, powerMonitor, webContents, type Input, type WebContents } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { windowsComputerStopAccelerator } from '../../shared/desktop-menu'
import { computerUsePluginForPlatform } from '../integrations/bundled-computer-use'

const linuxEnvironment = ['DISPLAY', 'XAUTHORITY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR', 'XDG_SESSION_TYPE',
  'XDG_CURRENT_DESKTOP', 'XDG_SESSION_DESKTOP', 'XDG_DATA_HOME', 'XDG_DATA_DIRS', 'DBUS_SESSION_BUS_ADDRESS',
  'AT_SPI_BUS_ADDRESS', 'SWAYSOCK', 'HYPRLAND_INSTANCE_SIGNATURE', 'NIRI_SOCKET']

export function computerUseExecutableMap(nativeDirectory: string, platform = process.platform, arch = process.arch) {
  const candidate = computerUsePluginForPlatform(platform, arch)
  return candidate ? { [candidate.id]: join(nativeDirectory, candidate.executable) } : undefined
}

/** One desktop lease across all providers. Switching provider/account closes its process. */
export function createComputerCandidates({
  platform = process.platform, arch = process.arch, onActiveChanged
}: { platform?: NodeJS.Platform; arch?: NodeJS.Architecture; onActiveChanged?(active: boolean): void } = {}) {
  const candidate = computerUsePluginForPlatform(platform, arch)
  const windows = platform === 'win32'
  let windowsActive = false
  let windowsStopShortcut = false
  const windowsAccelerator = windowsComputerStopAccelerator
  function setWindowsActive(active: boolean) {
    if (!windows || windowsActive === active) return
    windowsActive = active
    onActiveChanged?.(active)
  }
  function removeWindowsStop() {
    setWindowsActive(false)
    if (windowsStopShortcut) {
      globalShortcut.unregister(windowsAccelerator)
      windowsStopShortcut = false
    }
  }
  let child: ChildProcessWithoutNullStreams | undefined
  let owner: string | undefined, plugin: string | undefined, started = 0, calls = 0, busy = false
  let idleDriver: NodeJS.Timeout | undefined
  let ending: Promise<void> | undefined
  let locked = false
  let linuxStopShortcut = false
  let lockCheck: NodeJS.Timeout | undefined
  const stopShortcut = 'CommandOrControl+Shift+Escape'
  const fallbackContents = new Set<WebContents>()
  const pending = new Map<string, { resolve(value: unknown): void; reject(error: Error): void }>()
  const stopped = new Set<string>()
  const failPending = (error: Error) => { for (const request of pending.values()) request.reject(error); pending.clear() }
  async function cancel(block = true) {
    if (owner && block) stopped.add(owner)
    clearTimeout(idleDriver)
    const idle = !owner
    const previous = child
    child = undefined; owner = undefined; plugin = undefined
    removeLinuxStop()
    removeWindowsStop()
    failPending(Error('桌面控制已停止；若输入已投递，请重新观察确认结果'))
    if (!previous) return ending
    const closing = new Promise<void>(resolve => {
      const timer = setTimeout(() => { previous.kill('SIGKILL'); resolve() }, 2500)
      timer.unref()
      previous.once('exit', () => { clearTimeout(timer); resolve() })
      // Windows termination signals cannot run the worker's cleanup handler.
      // EOF lets it close the native helper immediately, including an in-flight call.
      if (windows) previous.stdin.end()
      else previous.kill('SIGTERM')
    })
    if (idle) return closing
    ending = closing
    await closing
    if (ending === closing) ending = undefined
  }
  const stop = () => { void cancel() }
  const lock = () => { locked = true; stop() }
  const unlock = () => { locked = false }
  const systemLocked = () => (platform === 'linux' || windows) && powerMonitor.getSystemIdleState(1) === 'locked'
  const stopInApp = (event: Electron.Event, input: Input) => {
    if (!owner || input.type !== 'keyDown' || input.key !== 'Escape' || !input.control ||
      !input.shift || input.alt || input.meta) return
    event.preventDefault()
    stop()
  }
  function trackContents(contents: WebContents) {
    fallbackContents.add(contents)
    contents.on('before-input-event', stopInApp)
  }
  const createdContents = (_event: Electron.Event, contents: WebContents) => trackContents(contents)
  function removeLinuxStop() {
    if (platform !== 'linux') return
    if (linuxStopShortcut) {
      globalShortcut.unregister(stopShortcut)
      linuxStopShortcut = false
    }
    if (lockCheck) {
      clearInterval(lockCheck)
      lockCheck = undefined
      app.removeListener('web-contents-created', createdContents)
      for (const contents of fallbackContents) {
        if (!contents.isDestroyed()) contents.removeListener('before-input-event', stopInApp)
      }
      fallbackContents.clear()
    }
  }
  function installLinuxStop() {
    if (platform !== 'linux') return
    // Compositors may deny the portal binding after registration returns. Keep
    // the focused-window shortcut available independently of that response.
    linuxStopShortcut = globalShortcut.register(stopShortcut, stop)
    webContents.getAllWebContents().forEach(trackContents)
    app.on('web-contents-created', createdContents)
    lockCheck = setInterval(() => { if (systemLocked()) stop() }, 500)
    lockCheck.unref()
  }
  const hasStopShortcut = platform === 'darwin' && globalShortcut.register(stopShortcut, stop)
  powerMonitor.on('lock-screen', lock)
  powerMonitor.on('unlock-screen', unlock)
  powerMonitor.on('suspend', stop)
  function start(sessionId: string | undefined, pluginId: string) {
    if (!candidate || candidate.id !== pluginId) throw Error('未知桌面操作插件')
    const root = app.getAppPath()
    const node = join(root, 'node_modules', 'node', 'bin', windows ? 'node.exe' : 'node')
    const worker = join(root, 'node_modules/dsh-computer-backends/worker.js')
    const native = app.isPackaged ? join(process.resourcesPath, 'native') : join(root, 'build/native')
    const env: NodeJS.ProcessEnv = {}
    const environment = windows ? ['SystemRoot', 'WINDIR', 'TEMP', 'TMP']
      : ['HOME', 'PATH', 'TMPDIR', 'USER', 'LOGNAME', 'SHELL', 'LANG', ...(platform === 'linux' ? linuxEnvironment : [])]
    for (const key of environment) {
      if (process.env[key]) env[key] = process.env[key]
    }
    if (windows) {
      windowsStopShortcut = globalShortcut.register(windowsAccelerator, stop)
      if (!windowsStopShortcut) throw Error('无法启用电脑控制的停止快捷键 Ctrl+Shift+F12')
    }
    const args = windows ? [worker, native, String(process.pid)] : [worker, native]
    let processChild: ChildProcessWithoutNullStreams
    try {
      processChild = spawn(node, args, { env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    } catch (error) {
      removeWindowsStop()
      throw error
    }
    child = processChild; owner = sessionId; plugin = pluginId; started = Date.now(); calls = 0
    installLinuxStop()
    createInterface({ input: processChild.stdout }).on('line', line => {
      try {
        const response = JSON.parse(line), request = pending.get(response.id)
        if (!request) return
        pending.delete(response.id)
        response.error ? request.reject(Error(response.error)) : request.resolve(response.result)
      } catch { failPending(Error('桌面驱动响应格式无效')) }
    })
    processChild.stdin.on('error', error => { if (child === processChild) failPending(error) })
    processChild.stderr.on('data', () => {})
    const exited = (error: Error) => {
      if (child !== processChild) return
      child = undefined; owner = undefined; plugin = undefined
      removeLinuxStop()
      removeWindowsStop()
      failPending(error)
    }
    processChild.on('error', exited)
    processChild.on('exit', () => exited(Error('桌面驱动已退出，请重新开始本轮任务')))
    return processChild
  }
  return {
    // Warm the MCP connection during dictation. No lease, window lookup,
    // pixel capture or input until a normally authorized request takes it.
    warmCommand() {
      if (platform !== 'darwin' || !candidate || busy || ending || child || locked) return
      try {
        const idle = start(undefined, candidate.id)
        idle.stdin.write(JSON.stringify({op:'tools',id:randomUUID(),backend:candidate.backend,warmCommand:true})+'\n')
        idleDriver = setTimeout(() => {
          if (child === idle && !owner) void cancel(false)
        }, 20_000)
        idleDriver.unref()
      } catch { /* regular startup remains available */ }
    },
    coolCommand() {
      if (child && !owner) void cancel(false)
    },
    async run(input: unknown, signal: AbortSignal) {
      const value = input as { op: string; sessionId: string; pluginId: string; name?: string; arguments?: unknown }
      if (!value || typeof value.sessionId !== 'string' || !value.sessionId || value.sessionId.length > 256) throw Error('缺少桌面操作会话')
      if (value.op === 'finish' || value.op === 'release') {
        if (owner === value.sessionId) await cancel(value.op === 'finish')
        if (value.op === 'release') stopped.delete(value.sessionId)
        return { stopped: true }
      }
      if (!['tools', 'call'].includes(value.op)) throw Error('请先调用 tools 获取当前插件工具，再用 call 执行')
      if (stopped.has(value.sessionId)) throw Error('本轮桌面操作已经停止')
      if (busy || ending || owner && (owner !== value.sessionId || plugin !== value.pluginId)) throw Error('另一个桌面操作正在进行，请等待其结束')
      signal.throwIfAborted()
      if (locked || systemLocked()) throw Error('屏幕已锁定，请解锁后使用桌面操作')
      busy = true
      try {
        if (!candidate || candidate.id !== value.pluginId) throw Error('未知桌面操作插件')
        if (windows && value.op === 'call' && !windowsActive) throw Error('请先调用 tools 启动 Windows 电脑控制')
        if (!child) start(value.sessionId, value.pluginId)
        else if (!owner) {
          clearTimeout(idleDriver)
          owner = value.sessionId
          started = Date.now()
        }
        if (++calls > 100 || Date.now() - started > 10 * 60 * 1000) { await cancel(); throw Error('桌面任务达到本轮预算，已停止') }
        const id = randomUUID()
        const combined = AbortSignal.any([signal, AbortSignal.timeout(80000)])
        const abort = () => { void cancel() }
        combined.addEventListener('abort', abort, { once: true })
        try {
          combined.throwIfAborted()
          const result = await new Promise((resolve, reject) => {
            pending.set(id, { resolve, reject })
            child!.stdin.write(JSON.stringify({ ...value, backend: candidate.backend, id }) + '\n', error => {
              if (error) { pending.delete(id); reject(error) }
            })
          })
          if (value.op === 'tools' && owner === value.sessionId) setWindowsActive(true)
          return result
        } catch (error) {
          if (windows && !windowsActive && owner === value.sessionId) await cancel(false)
          throw error
        } finally { combined.removeEventListener('abort', abort) }
      } finally { busy = false }
    },
    cancel: stop,
    active: () => windowsActive,
    async dispose() { if (hasStopShortcut) globalShortcut.unregister(stopShortcut); powerMonitor.removeListener('lock-screen', lock); powerMonitor.removeListener('unlock-screen', unlock); powerMonitor.removeListener('suspend', stop); await cancel() }
  }
}
