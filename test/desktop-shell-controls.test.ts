import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import { Window } from 'happy-dom'
import { describe, expect, it } from 'vitest'
import { patchBetterSidebarClient } from '../scripts/lib/patch-sherlock-better-sidebar.mjs'
import { stripPendingConversationPanel } from '../scripts/lib/pending-conversation-panel.mjs'

const requireModule = createRequire(import.meta.url)
const { createElement } = requireModule('react') as {
  createElement: (type: unknown, props?: unknown, ...children: unknown[]) => unknown
}
const { act } = requireModule('react') as {
  act: (callback: () => void | Promise<void>) => Promise<void>
}
const { createRoot } = requireModule('react-dom/client') as {
  createRoot: (container: unknown) => {
    render(node: unknown): void
    unmount(): void
  }
}

type ClientBundle = Record<string, unknown>

async function loadLayoutBundle(browserWindow: Window): Promise<ClientBundle> {
  const source = await readFile(
    'node_modules/@deepseek-ai/dsh-client-ui-layout/lib/client.js',
    'utf8'
  )
  let descriptor: {
    factory(require: (id: string) => unknown): ClientBundle
  } | undefined
  Object.assign(browserWindow, {
    __ModuleLoader__: {
      load(value: typeof descriptor) {
        descriptor = value
      }
    }
  })
  runInNewContext(source, {
    window: browserWindow,
    document: browserWindow.document,
    navigator: browserWindow.navigator,
    localStorage: browserWindow.localStorage,
    ResizeObserver: browserWindow.ResizeObserver,
    requestAnimationFrame: browserWindow.requestAnimationFrame.bind(browserWindow),
    cancelAnimationFrame: browserWindow.cancelAnimationFrame.bind(browserWindow)
  })
  if (descriptor === undefined) throw new Error('layout bundle did not register')
  const react = requireModule('react')
  const jsxRuntime = requireModule('react/jsx-runtime')
  return descriptor.factory((id) => {
    if (id === 'react') return react
    if (id === 'react-dom') return requireModule('react-dom')
    if (id === 'react/jsx-runtime') return jsxRuntime
    if (id === '@deepseek-ai/dsh-client-runtime/client') {
      return { defineStore: (definition: unknown) => definition }
    }
    return {}
  })
}

describe('Sherlock desktop shell controls', () => {
  it('centers the Better Sidebar panel toggles lower in the macOS titlebar', async () => {
    const preload = await readFile('src/preload/index.ts', 'utf8')
    const shellStyles = await readFile('src/preload/shell-style.ts', 'utf8')

    expect(preload).toContain('mountDesktopShellStyles(document)')
    expect(shellStyles).toContain("import figmaPanelStyles from './figma-panels.css?raw'")
    expect(shellStyles).toContain('figmaPanelStyles')
  })

  it('keeps Research out of the native Details layout controller', async () => {
    const browserWindow = new Window({ url: 'https://sherlock.local/' })
    const client = await loadLayoutBundle(browserWindow)
    const LayoutController = client.LayoutController as new () => {
      attachPanels(actions: Record<string, (...args: unknown[]) => void>): void
      toggleSidebar(): void
      openDetails(): void
      closeDetails(): void
    }
    const layout = new LayoutController()
    const writes: unknown[][] = []
    layout.attachPanels({
      toggleSidebar: () => writes.push(['toggleSidebar']),
      openDetails: () => writes.push(['openDetails']),
      closeDetails: () => writes.push(['closeDetails'])
    })

    layout.toggleSidebar()
    layout.openDetails()
    layout.closeDetails()
    expect(writes).toEqual([['toggleSidebar'], ['openDetails'], ['closeDetails']])
    expect('enterResearch' in layout).toBe(false)
    expect('leaveResearch' in layout).toBe(false)
  })

  it('keeps one global right panel even when a saved native Details width exists', async () => {
    const browserWindow = new Window({ url: 'https://sherlock.local/' })
    const client = await loadLayoutBundle(browserWindow)
    expect(client.AppFrame).toBeTypeOf('function')
    if (typeof client.AppFrame !== 'function') return

    const previousEnvironment = {
      window: Object.getOwnPropertyDescriptor(globalThis, 'window'),
      document: Object.getOwnPropertyDescriptor(globalThis, 'document'),
      navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator'),
      act: Object.getOwnPropertyDescriptor(globalThis, 'IS_REACT_ACT_ENVIRONMENT')
    }
    Object.defineProperties(globalThis, {
      window: { configurable: true, value: browserWindow },
      document: { configurable: true, value: browserWindow.document },
      navigator: { configurable: true, value: browserWindow.navigator },
      IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true }
    })
    const host = browserWindow.document.createElement('div')
    browserWindow.document.body.appendChild(host)
    const root = createRoot(host)
    const panels = { sidebar: 280, details: 360, narrow: false, narrowExpanded: false }
    try {
      await act(async () => {
        root.render(createElement(client.AppFrame, {
          useStore: (select: (state: typeof panels) => unknown) => select(panels),
          useSessions: (select: (state: unknown) => unknown) => select({
            current: 'session-1',
            byId: { 'session-1': { blank: false } }
          }),
          actions: {
            setNarrow: () => undefined,
            closeDetails: () => undefined,
            setSidebar: () => undefined,
            setDetails: () => undefined
          },
          renderSlot: (name: string) => createElement('div', { 'data-slot-name': name })
        }))
      })

      const portal = host.querySelector('[data-details-portal-host]')
      expect(portal).toBeNull()
      expect(host.querySelector('[data-slot-name="details"]')).toBeNull()
      expect(host.querySelector('[data-slot-name="shell.overlay"]')).not.toBeNull()
      const frame = host.querySelector('[data-dsh-frame]')
      expect(frame?.getAttribute('data-details-collapsed')).toBe('true')
      expect(frame?.getAttribute('style')).toMatch(/grid-template-columns:[^;]* 0px/)
      expect(
        host.querySelector('[data-dsh-frame] > [data-pane="conversation"]')
      ).not.toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      for (const [key, descriptor] of Object.entries(previousEnvironment)) {
        const name = key === 'act' ? 'IS_REACT_ACT_ENVIRONMENT' : key
        if (descriptor === undefined) delete (globalThis as Record<string, unknown>)[name]
        else Object.defineProperty(globalThis, name, descriptor)
      }
      await browserWindow.happyDOM.close()
    }
  })

  it('patches the real Better Sidebar controls with independent four-state semantics', async () => {
    const source = await readFile(
      'build/sherlock-plugin-profile/vendor/dsh-better-sidebar/lib/client.js',
      'utf8'
    )
    const patched = patchBetterSidebarClient(source)

    expect(patched).toContain('/* sherlock:figma-panel-layout:v1 */')
    expect(patched).toContain('const showBottomToggle = (!scheduledPanel.active || workspacePanel.active) && !narrow && state.panelOpen;')
    expect(patched).toContain('showBottomToggle && /* @__PURE__ */')
    expect(patched).toContain('"aria-expanded": state.bottomOpen')
    expect(patched).toContain('"aria-expanded": state.panelOpen')
    expect(patched).toContain('"aria-controls": "odyssey-bottom-workspace-panel"')
    expect(patched).toContain('"aria-controls": "odyssey-right-workspace-panel"')
    expect(patched).toContain('id: "odyssey-bottom-workspace-panel"')
    expect(patched).toContain('id: "odyssey-right-workspace-panel"')
    expect(patched).toContain('"data-odyssey-panel-right": state.panelOpen ? "open" : "closed"')
    expect(patched).toContain('"data-odyssey-panel-bottom": state.bottomOpen ? "open" : "closed"')

    const panelStart = patched.indexOf('id: "odyssey-right-workspace-panel"')
    const bottomStart = patched.indexOf('id: "odyssey-bottom-workspace-panel"')
    expect(panelStart).toBeGreaterThanOrEqual(0)
    expect(bottomStart).toBeGreaterThan(panelStart)
    expect(patchBetterSidebarClient(patched)).toBe(patched)
  })

  it('opens the pending right pane without creating a session and preserves the underlying new-chat flow', async () => {
    const source = await readFile(
      'build/sherlock-plugin-profile/vendor/dsh-better-sidebar/lib/client.js',
      'utf8'
    )
    const patched = patchBetterSidebarClient(source)
    const sidebar = patched.slice(patched.indexOf('function Sidebar(props)'))
    const pending = sidebar.slice(sidebar.indexOf('if (state === void 0) return'), sidebar.indexOf('const onNewTab ='))
    expect(pending).toContain('"data-odyssey-panel-entry": "right"')
    expect(pending).toContain('"aria-expanded": false')
    expect(pending).toContain('onClick: () => store.reduce(state=>({...state,panelOpen:true}))')
    expect(pending).not.toContain('startSession')
    expect(pending).not.toContain('disabled: true')

    const base = stripPendingConversationPanel(patched)
    const noSessionStart = base.indexOf('if (state === void 0 || (!scheduledPanel.active && !workspacePanel.active && sessionId === void 0))')
    const noSessionEnd = base.indexOf('const onNewTab =', noSessionStart)
    const noSession = base.slice(noSessionStart, noSessionEnd)

    expect(noSession).toContain('"data-odyssey-panel-entry": "right"')
    expect(noSession).toContain('"aria-expanded": false')
    expect(noSession).not.toContain('IconPanelBottomOutline16')
    expect(noSession).not.toContain('disabled: true')
    expect(noSession).toContain('ctx.workspaces.startSession(void 0, (nextSessionId) =>')
    expect(noSession).toContain('store.reduceFor(nextSessionId, (current) => current.panelOpen ? current : { ...current, panelOpen: true })')
    expect(noSession).toContain('sessionId: nextSessionId')
  })

  it('publishes Figma panel geometry and right-occupancy CSS for shell integration', async () => {
    const styles = await readFile('src/preload/figma-panels.css', 'utf8')

    expect(styles).toContain('[data-dsh-panel-host][data-odyssey-panel-right="closed"]')
    expect(styles).toMatch(/\[data-odyssey-panel-right="closed"\] \.t8lSSG_toggleCluster\s*\{\s*top: 18px !important;\s*right: 18px !important/)
    expect(styles).toContain('[data-dsh-panel-host][data-odyssey-panel-right="open"]')
    expect(styles).toMatch(/\[data-odyssey-panel-right="open"\] \.t8lSSG_toggleCluster\s*\{\s*top: 18px !important;/)
    expect(styles).toContain('right: calc(var(--odyssey-panel-edge) + 8px) !important')
    expect(styles).toContain('--odyssey-right-occupancy: calc(var(--dsh-sidebar-width, 340px) + var(--odyssey-panel-gap))')
    expect(styles).toContain('[data-odyssey-panel-entry="right"][aria-expanded="true"]')
    expect(styles).toContain('[data-odyssey-panel-entry="bottom"][aria-expanded="true"]')
    expect(styles).toContain('border-radius: 7px')
  })
})
