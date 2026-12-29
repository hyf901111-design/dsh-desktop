import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { dirname, isAbsolute, join, normalize, resolve } from 'node:path'
import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import ts from 'typescript'
import { resolveDesktopIdentity } from '../src/main/app-identity'
import type { WindowsProfilePreparation } from '../src/main/bundled-plugin-profile'

const source = await readFile('src/main/index.ts', 'utf8')
const identity = source.slice(source.indexOf('function configureAppIdentity('), source.indexOf('\nasync function syncNativeTheme('))
const windows = source.slice(source.indexOf('async function showWindowsStartupWindow('), source.indexOf('\nasync function showSplash('))
const startup = source.slice(source.indexOf('\nconst initializeAppData ='))
const code = ts.transpileModule(identity + windows + startup, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText

function runStartup({
  ownsLock = true, platform = 'darwin', install = async () => ({ installed: false })
}: {
  ownsLock?: boolean
  platform?: string
  install?: (options: unknown, preparation?: WindowsProfilePreparation) => Promise<{ installed: boolean }>
} = {}) {
  const events: string[] = []
  const listeners = new EventEmitter()
  const paths: Record<string, string> = { appData: '/tmp/app-data', exe: '/tmp/install/EWork Odyssey.exe' }
  const quit = vi.fn(() => { events.push('quit') })
  let ready: () => Promise<void>
  let window: TestWindow
  class TestWindow extends EventEmitter {
    readonly webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler: vi.fn() })
    private destroyed = false
    constructor(options: {webPreferences: object}) {
      super()
      expect(options.webPreferences).toEqual({ sandbox: true, contextIsolation: true, nodeIntegration: false })
      window = this
      events.push('window')
    }
    async loadFile(file: string) { expect(file).toBe('splash.html') }
    isDestroyed() { return this.destroyed }
    isMinimized() { return true }
    restore() { events.push('restore') }
    show() { events.push('show') }
    focus() { events.push('focus') }
    destroy() { this.destroyed = true; this.emit('closed') }
  }
  const globals = {
    desktopAppId: 'com.evanarts.sherlock',
    app: {
      setAppUserModelId: vi.fn(),
      isPackaged: true,
      commandLine: { getSwitchValue: () => '' },
      getPath: (name: string) => paths[name],
      setPath: (name: string, value: string) => { paths[name] = value },
      getVersion: () => '1.8.5',
      requestSingleInstanceLock: () => { events.push('lock'); expect(paths.userData).toBe('/tmp/app-data/sherlock-desktop'); return ownsLock },
      quit, on: listeners.on.bind(listeners), once: listeners.once.bind(listeners),
      whenReady: () => ({
        then: (callback: () => Promise<void>) => ({
          catch: (handleError: (error: unknown) => Promise<void>) => {
            ready = () => Promise.resolve().then(callback).catch(handleError)
          }
        })
      })
    },
    BrowserWindow: TestWindow, AbortController, beginLinuxUpgradeSwitch: () => undefined, dialog: {}, harnessLocale: vi.fn(),
    windowsStartupWindow: undefined, profileAbort: undefined, profileInstall: undefined, runtime: undefined, quitting: false,
    desktopIconPath: vi.fn(), desktopResourcePath: (name: string) => name, nativeTheme: { shouldUseDarkColors: false },
    process: { platform, env: {}, resourcesPath: '/tmp/resources' },
    desktopChannel: 'notarized', resolveDesktopIdentity, configureDesktopName: vi.fn(), configureApplicationLocale: vi.fn(),
    migrateLegacyUserData: () => events.push('migrate'), ResearchBoardsStore: { prepareFreshInstallation: vi.fn() },
    preparePostUpdateIntro: vi.fn(), initializeFirstLaunchAppearance: vi.fn(),
    synchronizeBundledESkillOverrides: () => { events.push('skills'); return { upgraded: [] } },
    bundledPluginProfileVersion: () => undefined, startupProfile: undefined,
    installBundledPluginProfile: (...args: Parameters<typeof install>) => { events.push('plugins'); return install(...args) },
    bootstrap: () => events.push('bootstrap'), homedir: () => '/tmp/home', dirname, isAbsolute, normalize, join, resolve, console
  }
  const dismiss = runInNewContext(code + '\ndismissWindowsStartupWindow', globals) as () => void
  return { events, ready: () => ready(), listeners, dismiss, quit, closeWindow: () => window.destroy() }
}

describe('desktop single-instance profile ownership', () => {
  for (const ownsLock of [false, true]) {
    it(`${ownsLock ? 'initializes' : 'does not touch'} shared data when the instance ${ownsLock ? 'owns' : 'loses'} the lock`, async () => {
      const app = runStartup({ ownsLock })
      expect(app.events).toEqual(ownsLock ? ['lock'] : ['lock', 'quit'])
      if (ownsLock) {
        await app.ready()
        expect(app.events).toEqual(['lock', 'migrate', 'skills', 'plugins', 'bootstrap'])
      }
    })
  }

  it('keeps the Mac lock until a cancelled plugin copy has settled', async () => {
    let finish!: () => void
    const pending = new Promise<void>(resolve => { finish = resolve })
    const app = runStartup({ install: async options => {
      await pending
      const { signal } = options as { signal: AbortSignal }
      signal.throwIfAborted()
      return { installed: true }
    } })
    const start = app.ready()
    await vi.waitFor(() => expect(app.events).toContain('plugins'))
    const preventDefault = vi.fn()
    app.listeners.emit('before-quit', { preventDefault })
    expect(preventDefault).toHaveBeenCalledOnce()
    expect(app.quit).not.toHaveBeenCalled()
    finish()
    await start
    expect(app.quit).toHaveBeenCalledOnce()
    expect(app.events).not.toContain('bootstrap')
  })

  it('refocuses the only preparing window and hands off without quitting Windows', async () => {
    let complete!: () => void
    const pending = new Promise<void>(resolve => { complete = resolve })
    const app = runStartup({ platform: 'win32', install: async (_, preparation) => {
      await preparation!.showStartupWindow()
      await pending
      return { installed: true }
    } })
    const start = app.ready()
    await vi.waitFor(() => expect(app.events).toContain('show'))
    app.listeners.emit('second-instance')
    expect(app.events.slice(-3)).toEqual(['restore', 'show', 'focus'])
    expect(app.events.filter(item => item === 'window')).toHaveLength(1)
    expect(app.events).not.toContain('bootstrap')
    complete()
    await start
    app.dismiss()
    expect(app.events).toContain('bootstrap')
    expect(app.quit).not.toHaveBeenCalled()
  })

  it('waits for copy cleanup on repeated quits and never launches Harness after cancellation', async () => {
    let complete!: () => void
    let signal!: AbortSignal
    const pending = new Promise<void>(resolve => { complete = resolve })
    const app = runStartup({ platform: 'win32', install: async (_, preparation) => {
      signal = preparation!.signal
      await preparation!.showStartupWindow()
      await pending
      signal.throwIfAborted()
      return { installed: true }
    } })
    const start = app.ready()
    await vi.waitFor(() => expect(app.events).toContain('show'))
    app.closeWindow()
    expect(app.quit).toHaveBeenCalledTimes(1)
    const preventDefault = vi.fn()
    for (let i = 0; i < 2; i++) app.listeners.emit('before-quit', { preventDefault })
    expect(preventDefault).toHaveBeenCalledTimes(2)
    expect(signal.aborted).toBe(true)
    expect(app.quit).toHaveBeenCalledTimes(1)
    complete()
    await expect(start).resolves.toBeUndefined()
    expect(app.quit).toHaveBeenCalledTimes(2)
    expect(app.events).not.toContain('bootstrap')
  })
})
