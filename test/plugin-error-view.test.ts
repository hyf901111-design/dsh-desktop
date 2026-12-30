import { readFile } from 'node:fs/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  extractPluginName,
  isPluginLoadError,
  installPluginBootRecovery,
  pluginErrorMessage
} from '../src/preload/plugin-error-view'

const sampleLoaderError =
  'failed to import loader entry 516a3af0 (@linxin666/dsh-client-ui-web-ui-settings): client-modules: bundle script /plugins/@linxin666/dsh-client-ui-web-ui-settings/client.js?rev=54840dfe7860 failed to load'

const sampleScriptError =
  'client-modules: bundle script /plugins/custom-plugin/client.js failed to load'

describe('plugin load error detection and extraction', () => {
  it('detects bundle script and loader entry failure errors', () => {
    expect(isPluginLoadError(new Error(sampleLoaderError))).toBe(true)
    expect(isPluginLoadError(sampleLoaderError)).toBe(true)
    expect(isPluginLoadError({ message: sampleScriptError })).toBe(true)
    expect(isPluginLoadError({ reason: sampleLoaderError })).toBe(true)
    expect(isPluginLoadError(new Error('SyntaxError: Unexpected token'))).toBe(false)
    expect(isPluginLoadError(undefined)).toBe(false)
    expect(isPluginLoadError(null)).toBe(false)
  })

  it('extracts plugin name from error messages', () => {
    expect(extractPluginName(sampleLoaderError)).toBe('@linxin666/dsh-client-ui-web-ui-settings')
    expect(extractPluginName(sampleScriptError)).toBe('custom-plugin')
    expect(extractPluginName('some generic error')).toBeUndefined()
  })

  it('formats localized messages for Chinese and English', () => {
    const zhWithPlugin = pluginErrorMessage('zh', '@linxin666/dsh-client-ui-web-ui-settings')
    expect(zhWithPlugin.title).toBe('插件加载异常')
    expect(zhWithPlugin.message).toContain('@linxin666/dsh-client-ui-web-ui-settings')
    expect(zhWithPlugin.message).toContain('重启 Harness')

    const enWithPlugin = pluginErrorMessage('en', 'custom-plugin')
    expect(enWithPlugin.title).toBe('Plugin Loading Error')
    expect(enWithPlugin.message).toContain('custom-plugin')
    expect(enWithPlugin.message).toContain('Restart Harness')

    const zhDefault = pluginErrorMessage('zh')
    expect(zhDefault.message).toContain('检测到插件已被卸载或加载失败')

    const enDefault = pluginErrorMessage('en')
    expect(enDefault.message).toContain('A plugin was uninstalled or failed to load')
  })
})

describe('desktop plugin boot recovery', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  function fixture() {
    vi.useFakeTimers()
    const events = new EventTarget()
    const unrelated = 'Private note\nFailed to load plugins\nDraft message'
    const panel = { firstElementChild: { textContent: 'Failed to load plugins' }, innerText: 'Failed to load plugins' }
    let visible = false
    const getElementById = (id: string) => visible && id === 'ework-plugin-boot-failure' ? panel : null
    vi.stubGlobal('window', Object.assign(events, { setTimeout, clearTimeout }))
    vi.stubGlobal('document', { getElementById, body: { textContent: unrelated, innerText: unrelated } })
    const recover = vi.fn()
    const check = installPluginBootRecovery(recover)
    return { events, recover, check, panel, show(on = true) { visible = on; check() } }
  }

  it('ignores text quoted in a chat or note and abandoned boot panels', () => {
    const { check, show, recover, events } = fixture()
    check()
    events.dispatchEvent(Object.assign(new Event('error'), { message: 'Failed to load plugins' }))
    vi.advanceTimersByTime(600)
    expect(recover).not.toHaveBeenCalled()
    show()
    show(false)
    vi.advanceTimersByTime(600)
    expect(recover).not.toHaveBeenCalled()
  })

  it('reads only the failure panel, including sibling diagnostics rendered after its title', () => {
    const { show, panel, check, recover } = fixture()
    show()
    vi.advanceTimersByTime(250)
    panel.innerText += '\n  @test/one \n\n @test/two\n   loader diagnostic'
    for (let i = 0; i < 10; i++) check()
    vi.advanceTimersByTime(200)
    expect(recover).toHaveBeenCalledExactlyOnceWith('Failed to load plugins\n@test/one\n@test/two\nloader diagnostic')
    check()
    vi.advanceTimersByTime(500)
    expect(recover).toHaveBeenCalledOnce()
  })

  it('allows the boot panel time to render after an earlier loader error', () => {
    const { events, recover, panel, show } = fixture()
    events.dispatchEvent(Object.assign(new Event('error'), { message: sampleScriptError }))
    vi.advanceTimersByTime(350)
    show()
    vi.advanceTimersByTime(200)
    panel.innerText += '\nlate diagnostic'
    vi.advanceTimersByTime(220)
    expect(recover).toHaveBeenCalledExactlyOnceWith(sampleScriptError + '\nFailed to load plugins\nlate diagnostic')
  })

  it('keeps both loader failures and reports each once even if the boot page is missing', () => {
    const { events, recover } = fixture()
    events.dispatchEvent(Object.assign(new Event('error'), { error: new Error(sampleLoaderError) }))
    for (let i = 0; i < 2; i++) {
      events.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: { message: sampleScriptError } }))
    }
    vi.advanceTimersByTime(500)
    expect(recover).toHaveBeenCalledExactlyOnceWith([sampleLoaderError, sampleScriptError].join('\n'))
  })

  it('wires the boot check on initial load and subsequent mutations to desktop recovery', async () => {
    const preload = await readFile('src/preload/index.ts', 'utf8')
    expect(preload).toMatch(/installPluginBootRecovery\([\s\S]*?ipcRenderer\.invoke\('harness:open-recovery'/)
    expect(preload).toContain('checkBootFailureInDom()\n  domObserver.observe')
    expect(preload).toContain('new MutationObserver(records => {\n  checkBootFailureInDom()')
  })
})
