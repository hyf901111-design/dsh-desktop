import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { PassThrough, Writable } from 'node:stream'

const mocks = vi.hoisted(() => ({
  spawn: vi.fn(), register: vi.fn(), unregister: vi.fn(), power: new Map<string, Function>(),
  idle: vi.fn(), contents: vi.fn(), appEvents: new Map<string, Function>()
}))
vi.mock('node:child_process', () => ({ spawn: mocks.spawn }))
vi.mock('electron', () => ({
  app: { getAppPath: () => '/owned-app', isPackaged: false,
    on: (name: string, fn: Function) => mocks.appEvents.set(name, fn),
    removeListener: (name: string) => mocks.appEvents.delete(name) },
  globalShortcut: { register: mocks.register, unregister: mocks.unregister },
  powerMonitor: { on: (name: string, fn: Function) => mocks.power.set(name, fn), removeListener: (name: string) => mocks.power.delete(name),
    getSystemIdleState: mocks.idle },
  webContents: { getAllWebContents: mocks.contents }
}))
import { computerUseExecutableMap, createComputerCandidates } from '../src/main/computer/candidates'

let host: ReturnType<typeof createComputerCandidates>
let processes: ReturnType<typeof processFixture>[]
function processFixture() {
  const child = new EventEmitter() as EventEmitter & { stdout: PassThrough; stderr: PassThrough; stdin: Writable; kill: ReturnType<typeof vi.fn>; requests: any[]; reply(result: unknown): void }
  child.requests = []
  child.stdout = new PassThrough(); child.stderr = new PassThrough()
  child.stdin = new Writable({ write(data, _encoding, done) { child.requests.push(JSON.parse(String(data))); done() } })
  child.kill = vi.fn(() => { queueMicrotask(() => child.emit('exit', 0)); return true })
  child.reply = result => child.stdout.write(JSON.stringify({ id: child.requests.at(-1).id, result }) + '\n')
  return child
}
const request = (sessionId = 'a', pluginId = 'builtin:computer-use-peekaboo') => ({ op: 'tools', sessionId, pluginId })
beforeEach(() => {
  processes = []; mocks.spawn.mockReset(); mocks.register.mockReset(); mocks.unregister.mockClear()
  mocks.idle.mockReset().mockReturnValue('active'); mocks.contents.mockReset().mockReturnValue([])
  mocks.spawn.mockImplementation(() => { const child = processFixture(); processes.push(child); return child })
  host = createComputerCandidates({ platform: 'darwin' })
})
afterEach(async () => { await host.dispose(); vi.unstubAllEnvs() })

it('serializes desktop ownership and derives the driver from the registered plugin', async () => {
  const first = host.run({ ...request(), backend: 'uitars' }, new AbortController().signal)
  await expect(host.run(request('other'), new AbortController().signal)).rejects.toThrow('另一个桌面操作')
  expect(processes[0]!.requests[0].backend).toBe('peekaboo')
  const options = mocks.spawn.mock.calls[0]![2]
  expect(options.env.VOLCENGINE_AGENT_PLAN_API_KEY).toBeUndefined()
  expect(options.env.EWORK_INTEGRATION_BRIDGE).toBeUndefined()
  processes[0]!.reply({ data: { tools: [] } }); await first
  await expect(host.run(request('other', 'builtin:computer-use-peekaboo'), new AbortController().signal)).rejects.toThrow('另一个桌面操作')
  await host.run({ op: 'release', sessionId: 'a' }, new AbortController().signal)
  const next = host.run(request('b', 'builtin:computer-use-peekaboo'), new AbortController().signal)
  expect(processes[1]!.requests[0].backend).toBe('peekaboo')
  processes[1]!.reply({ data: { tools: [] } }); await next
})

it('aborting in flight kills the worker and prevents replay with the old session', async () => {
  const controller = new AbortController()
  const running = host.run(request(), controller.signal)
  const rejected = expect(running).rejects.toThrow('桌面控制已停止')
  controller.abort(); await rejected
  expect(processes[0]!.kill).toHaveBeenCalledWith('SIGTERM')
  await expect(host.run(request(), new AbortController().signal)).rejects.toThrow('已经停止')
})

it('screen lock stops active input and blocks new actions until unlock', async () => {
  const running = host.run(request(), new AbortController().signal)
  const rejected = expect(running).rejects.toThrow('桌面控制已停止')
  mocks.power.get('lock-screen')!(); await rejected
  await expect(host.run(request('b'), new AbortController().signal)).rejects.toThrow('屏幕已锁定')
  mocks.power.get('unlock-screen')!()
  const next = host.run(request('b'), new AbortController().signal)
  processes[1]!.reply({ data: { tools: [] } }); await next
})

it('rejects removed plugin IDs without starting a driver', async () => {
  for (const id of ['builtin:computer-use', 'builtin:computer-use-uitars']) {
    await expect(host.run(request('removed', id), new AbortController().signal)).rejects.toThrow('未知桌面操作插件')
  }
  expect(mocks.spawn).not.toHaveBeenCalled()
})

it('uses the packaged Linux driver and stops a lease from the focused app when the global binding is unavailable', async () => {
  await host.dispose()
  mocks.register.mockClear().mockReturnValue(false)
  const contents = Object.assign(new EventEmitter(), { isDestroyed: () => false })
  mocks.contents.mockReturnValue([contents])
  vi.stubEnv('DISPLAY', ':42')
  vi.stubEnv('DBUS_SESSION_BUS_ADDRESS', 'unix:path=/run/user/1000/bus')
  vi.stubEnv('CUA_DRIVER_RS_ENABLE_WAYLAND', '1')
  host = createComputerCandidates({ platform: 'linux' })
  expect(computerUseExecutableMap('/native', 'linux', 'x64')).toEqual({ 'builtin:computer-use-linux': join('/native', 'cua-driver-linux') })
  expect(computerUseExecutableMap('/native', 'linux', 'arm64')).toEqual({ 'builtin:computer-use-linux': join('/native', 'cua-driver-linux') })
  expect(computerUseExecutableMap('/native', 'win32', 'arm64')).toBeUndefined()
  expect(mocks.register).not.toHaveBeenCalled()
  const input = request('linux', 'builtin:computer-use-linux')
  await expect(host.run(request(), new AbortController().signal)).rejects.toThrow('未知桌面操作插件')
  const running = host.run(input, new AbortController().signal)
  const rejected = expect(running).rejects.toThrow('桌面控制已停止')
  expect(processes[0]!.requests[0].backend).toBe('cua-linux')
  expect(mocks.spawn.mock.calls[0]![2].env).toMatchObject({
    DISPLAY: ':42', DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/user/1000/bus'
  })
  expect(mocks.spawn.mock.calls[0]![2].env).not.toHaveProperty('CUA_DRIVER_RS_ENABLE_WAYLAND')
  expect(mocks.register).toHaveBeenCalledExactlyOnceWith('CommandOrControl+Shift+Escape', expect.any(Function))
  const event = { preventDefault: vi.fn() }
  contents.emit('before-input-event', event, { type: 'keyDown', key: 'Escape', control: true, shift: true })
  await rejected
  expect(event.preventDefault).toHaveBeenCalledOnce()
  expect(processes[0]!.kill).toHaveBeenCalledWith('SIGTERM')
  expect(contents.listenerCount('before-input-event')).toBe(0)
})

it('refuses Linux desktop control while the system reports the screen is locked', async () => {
  await host.dispose()
  host = createComputerCandidates({ platform: 'linux' })
  mocks.idle.mockReturnValue('locked')
  await expect(host.run(request('linux', 'builtin:computer-use-linux'), new AbortController().signal)).rejects.toThrow('屏幕已锁定')
  expect(mocks.spawn).not.toHaveBeenCalled()
})


it('starts Windows control with the Windows runtime and publishes lease status until the emergency stop', async () => {
  await host.dispose()
  mocks.register.mockClear().mockReturnValue(true)
  vi.stubEnv('SystemRoot', 'C:\\Windows')
  vi.stubEnv('EWORK_INTEGRATION_BRIDGE', 'secret')
  const onActiveChanged = vi.fn()
  host = createComputerCandidates({ platform: 'win32', arch: 'x64', onActiveChanged })
  expect(computerUseExecutableMap('/native', 'win32', 'x64')).toEqual({ 'builtin:computer-use-windows': join('/native', 'ework-computer-use-win.exe') })
  const running = host.run(request('windows', 'builtin:computer-use-windows'), new AbortController().signal)
  expect(mocks.spawn).toHaveBeenCalledWith(join('/owned-app', 'node_modules', 'node', 'bin', 'node.exe'),
    [join('/owned-app', 'node_modules/dsh-computer-backends/worker.js'), join('/owned-app', 'build/native'), String(process.pid)],
    expect.objectContaining({ windowsHide: true, env: expect.objectContaining({ SystemRoot: 'C:\\Windows' }) }))
  expect(mocks.spawn.mock.calls[0]![2].env).not.toHaveProperty('EWORK_INTEGRATION_BRIDGE')
  expect(processes[0]!.requests[0].backend).toBe('cua-windows')
  expect(host.active()).toBe(false)
  processes[0]!.reply({ data: { tools: [] } }); await running
  expect(host.active()).toBe(true)
  expect(onActiveChanged.mock.calls).toEqual([[true]])
  const stop = mocks.register.mock.calls.find(([key]) => key === 'CommandOrControl+Shift+F12')?.[1]
  expect(stop).toBeTypeOf('function')
  stop()
  expect(processes[0]!.stdin.writableEnded).toBe(true)
  expect(host.active()).toBe(false)
  expect(onActiveChanged.mock.calls).toEqual([[true], [false]])
  await expect(host.run(request('windows', 'builtin:computer-use-windows'), new AbortController().signal)).rejects.toThrow('已经停止')
  processes[0]!.emit('exit', 0)
})

it('declines to start Windows control when no emergency global shortcut can be installed or the screen is locked', async () => {
  await host.dispose()
  mocks.register.mockClear().mockReturnValue(false)
  host = createComputerCandidates({ platform: 'win32', arch: 'x64' })
  await expect(host.run(request('windows', 'builtin:computer-use-windows'), new AbortController().signal)).rejects.toThrow('停止快捷键')
  mocks.idle.mockReturnValue('locked')
  await expect(host.run(request('windows', 'builtin:computer-use-windows'), new AbortController().signal)).rejects.toThrow('屏幕已锁定')
  expect(mocks.spawn).not.toHaveBeenCalled()
})

it('warms only discovery, hands the same process to one authorized owner and respects lock and close', async()=>{
  host.warmCommand()
  host.warmCommand()
  expect(processes).toHaveLength(1)
  expect(processes[0]!.requests).toEqual([{op:'tools',id:expect.any(String),backend:'peekaboo',warmCommand:true}])
  const signal=new AbortController().signal
  const running=host.run(request(),signal)
  host.coolCommand()
  expect(processes[0]!.kill).not.toHaveBeenCalled()
  expect(processes[0]!.requests[1].sessionId).toEqual('a')
  processes[0]!.reply({data:{tools:[]}})
  await running
  await expect(host.run(request('b'),signal)).rejects.toThrow('另一个桌面操作')
  await host.run({op:'release',sessionId:'a'},signal)
  host.warmCommand()
  host.coolCommand()
  expect(processes[1]!.kill).toHaveBeenCalledOnce()
  const next=host.run(request('b'),signal)
  processes[2]!.reply({data:{tools:[]}})
  await next
  mocks.power.get('lock-screen')!()
  host.warmCommand()
  expect(processes).toHaveLength(3)
})
