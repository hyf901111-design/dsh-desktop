import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import { Window } from 'happy-dom'
import { describe, expect, it } from 'vitest'

import { WorkspaceSurfaceHost } from '../src/preload/workspace-surface-host'
import { IntegrationView } from '../src/preload/integrations/view'
// @ts-expect-error The resident sidebar adapter is injected JavaScript.
import { installFactorySidebarTabs } from '../scripts/lib/knowledge-client.mjs'
import { patchBetterSidebarClient } from '../scripts/lib/patch-sherlock-better-sidebar.mjs'

const requireModule = createRequire(import.meta.url)
const react = requireModule('react') as Record<string, unknown>
const jsxRuntime = requireModule('react/jsx-runtime') as Record<string, unknown>
const { createElement, act, useState } = react as {
  createElement: (type: unknown, props?: unknown, ...children: unknown[]) => unknown
  act: (callback: () => void | Promise<void>) => Promise<void>
  useState: <T>(initial: T | (() => T)) => [T, (value: T) => void]
}
const { createRoot } = requireModule('react-dom/client') as {
  createRoot(container: Element): { render(node: unknown): void; unmount(): void }
}

async function mountStatefulSidebar(desktop = false, noSession = false, liveRegistry=false) {
  const source = await readFile(new URL('../build/sherlock-plugin-profile/vendor/dsh-better-sidebar/lib/client.js', import.meta.url), 'utf8')
  const patched = patchBetterSidebarClient(source)
  expect(patchBetterSidebarClient(patched)).toBe(patched)
  const browserWindow = new Window({ url: 'https://sherlock.local/' })
  Object.defineProperty(browserWindow, 'innerWidth', { configurable: true, writable: true, value: 1380 })
  Object.defineProperty(browserWindow, 'innerHeight', { configurable: true, value: 900 })
  if (desktop) Object.assign(browserWindow, { dshDesktop: {} })
  class ResizeObserverStub { observe() {} disconnect() {} }
  class WebSocketStub { static OPEN = 1; close() {} }
  let descriptor: { factory(require: (id: string) => unknown): Record<string, unknown> } | undefined
  Object.assign(browserWindow, { __ModuleLoader__: { load(value: typeof descriptor) { descriptor = value } } })
  const executable = patched.replace(
    '\t\texports.apply = apply;',
    '\t\texports.__testSidebar = Sidebar;\n\t\texports.__testSidebarStore = SidebarStore;\n\t\texports.__testSidebarService = createBetterSidebarService;\n\t\texports.apply = apply;'
  )
  runInNewContext(executable, {
    window: browserWindow,
    document: browserWindow.document,
    navigator: browserWindow.navigator,
    localStorage: browserWindow.localStorage,
    sessionStorage: browserWindow.sessionStorage,
    location: browserWindow.location,
    CustomEvent: browserWindow.CustomEvent,
    DOMRect: browserWindow.DOMRect,
    HTMLElement: browserWindow.HTMLElement,
    MutationObserver: browserWindow.MutationObserver,
    ResizeObserver: ResizeObserverStub,
    WebSocket: WebSocketStub,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    AbortController,
    structuredClone,
    requestAnimationFrame: browserWindow.requestAnimationFrame.bind(browserWindow),
    cancelAnimationFrame: browserWindow.cancelAnimationFrame.bind(browserWindow),
    queueMicrotask,
    setTimeout,
    clearTimeout,
    console
  })
  if (descriptor === undefined) throw new Error('Better Sidebar bundle did not register')

  let mounts = 0
  const StatefulProbe = ({ visible }: { visible: boolean }) => {
    const [instance] = useState(() => String(++mounts))
    const [draft, setDraft] = useState('initial')
    return createElement('section', { 'data-motion-instance': instance, 'data-visible': String(visible) },
      createElement('input', { 'data-motion-draft': true, value: draft, readOnly: true }),
      createElement('button', { 'data-motion-write': true, onClick: () => setDraft('unsent draft') }, 'write'),
      createElement('div', { 'data-motion-scroll': true, style: { height: '40px', overflow: 'auto' } },
        createElement('div', { style: { height: '400px' } }, 'scroll content'))
    )
  }
  const NullPrimitive = () => null
  const Tooltip = ({ children }: { children: unknown }) => children
  const Menu = ({ anchor,open,items,onSelect,className }:any) =>
    liveRegistry && open && className==='odyssey-file-new-tab-menu' ? createElement('div',{},anchor,...items.map((item:any)=>
      createElement('button',{'data-new-tab':item.id,onClick:()=>onSelect(item.id),key:item.id},item.icon,item.label))) : anchor
  const client = descriptor.factory((id) => {
    if (id === 'react') return react
    if (id === 'react/jsx-runtime') return jsxRuntime
    if (id === 'react-dom/client') return { createRoot }
    if (id === '@deepseek-ai/dsh-client-ui-primitives') return new Proxy({ Tooltip, Menu }, { get(target, key) { return Reflect.get(target, key) ?? NullPrimitive } })
    return new Proxy({}, { get: () => NullPrimitive })
  })
  const SidebarStore = client.__testSidebarStore as new () => any
  const Sidebar = client.__testSidebar as (props: Record<string, unknown>) => unknown
  const store = new SidebarStore()
  const createSidebarService = client.__testSidebarService as (target: typeof store) => any
  const service = createSidebarService(store)
  store.setPrefs({ ...store.getPrefs(), openByDefault: true, bottomPanelAutoTerminal: false, tabsEnabled: { editor: false, probe: true } })
  store.setSession(noSession ? undefined : 'motion-session')
  store.reduce((state: any) => ({
    ...state,
    panelOpen: true,
    bottomOpen: true,
    bottomOpenedOnce: true,
    activePane: state.bottomSplits.id,
    bottomSplits: {
      ...state.bottomSplits,
      active: 'motion-probe',
      tabs: [{ id: 'motion-probe', type: 'probe', title: 'Motion probe' }]
    }
  }))
  let sessionSnapshot = { current: noSession ? undefined : 'motion-session', ids: ['motion-session','next-session'],
    byId: { 'motion-session': { cwd: '/tmp' }, 'next-session': { cwd: '/tmp' } } }
  const sessionListeners = new Set<() => void>()
  const ctx = {
    locale: { subscribe: () => () => {}, getSnapshot: () => ({ active: 'zh' }) },
    sessions: { list: { subscribe: (listener: () => void) => { sessionListeners.add(listener);return () => sessionListeners.delete(listener) },
      getSnapshot: () => sessionSnapshot } },
    betterSidebar: liveRegistry ? service : {
      getTabs: () => [{ id: 'probe', title: 'Motion probe', component: StatefulProbe }],
      getTab: (id: string) => id === 'probe' ? { id: 'probe', title: 'Motion probe', component: StatefulProbe } : service.getTab(id),
      isTabEnabled: (id: string) => id === 'probe',
      activateTab: service.activateTab,
      closeTab: () => undefined,
      openTab: () => undefined
    },
    workspaces: { startSession: () => undefined }
  }
  const shellRoot = browserWindow.document.createElement('div')
  shellRoot.id = 'root'
  const center = browserWindow.document.createElement('main')
  Object.defineProperty(center, 'getBoundingClientRect', { value: () => ({ left: 80, right: 1016, top: 10, bottom: 890, width: 936, height: 880, x: 80, y: 10, toJSON: () => ({}) }) })
  const conversation = browserWindow.document.createElement('div')
  conversation.setAttribute('data-slot', 'conversation')
  center.appendChild(conversation)
  shellRoot.appendChild(center)
  browserWindow.document.body.appendChild(shellRoot)
  const host = browserWindow.document.createElement('div')
  browserWindow.document.body.appendChild(host)
  const previous = {
    window: Object.getOwnPropertyDescriptor(globalThis, 'window'),
    document: Object.getOwnPropertyDescriptor(globalThis, 'document'),
    HTMLElement: Object.getOwnPropertyDescriptor(globalThis, 'HTMLElement'),
    act: Object.getOwnPropertyDescriptor(globalThis, 'IS_REACT_ACT_ENVIRONMENT')
  }
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: browserWindow },
    document: { configurable: true, value: browserWindow.document },
    HTMLElement: { configurable: true, value: browserWindow.HTMLElement },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true }
  })
  const root = createRoot(host as unknown as Element)
  await act(async () => { root.render(createElement(Sidebar, { ctx, store })) })
  return {
    browserWindow,
    host,
    store,
    service,
    selectSession: (id: string) => {
      sessionSnapshot = {...sessionSnapshot,current:id}
      for (const listener of sessionListeners) listener()
    },
    mounts: () => mounts,
    restore: async () => {
      await act(async () => { root.unmount() })
      for (const [key, value] of Object.entries(previous)) {
        const property = key === 'act' ? 'IS_REACT_ACT_ENVIRONMENT' : key
        if (value === undefined) delete (globalThis as Record<string, unknown>)[property]
        else Object.defineProperty(globalThis, property, value)
      }
      await browserWindow.happyDOM.close()
    }
  }
}

describe('Figma panel production lifecycle', () => {
  it('holds the minimum width and can reverse a collapse before releasing the right divider', async () => {
    const { browserWindow, host, store, restore } = await mountStatefulSidebar(true)
    const doc = browserWindow.document
    const handle = host.querySelector('.t8lSSG_panelResize')!
    const panel = host.querySelector('#odyssey-right-workspace-panel')!
    const toggle = host.querySelector('[data-odyssey-panel-entry="right"]')!
    const initialWidth = store.getSnapshot().state.width
    const initialX = 1370 - initialWidth
    const minimumX = initialX + initialWidth - 280
    const pointer = (type: string, clientX: number, target = browserWindow, pointerId = 1) =>
      act(async () => {
        target.dispatchEvent(new browserWindow.PointerEvent(type, { pointerId, clientX, bubbles: true, button: 0 }))
        if (type === 'pointermove') await new Promise(resolve => browserWindow.requestAnimationFrame(resolve))
      })
    const preview = () => doc.body.getAttribute('data-odyssey-right-drag')
    const width = () => doc.documentElement.style.getPropertyValue('--dsh-sidebar-width')
    const resistance = () => Number(doc.body.style.getPropertyValue('--odyssey-right-drag-resistance'))
    try {
      Object.assign(handle, { setPointerCapture() {}, hasPointerCapture: () => false })
      await act(async () => {
        handle.dispatchEvent(new browserWindow.PointerEvent('pointerdown', { pointerId: 1, clientX: initialX, bubbles: true, button: 0 }))
      })
      await pointer('pointermove', initialX - 40)
      expect(width()).toBe(`${initialWidth + 40}px`)
      expect(resistance()).toBe(0)
      await pointer('pointermove', minimumX + 70)
      expect(width()).toBe('280px')
      expect(resistance()).toBeGreaterThan(0)
      const halfResistance = resistance()
      await pointer('pointermove', minimumX + 139)
      expect(width()).toBe('280px')
      expect(preview()).toBe('open')
      expect(resistance()).toBeGreaterThan(halfResistance)
      expect(doc.body.hasAttribute('data-odyssey-right-drag-snap')).toBe(false)
      await pointer('pointermove', minimumX + 140)
      expect(preview()).toBe('closed')
      expect(doc.body.hasAttribute('data-odyssey-right-drag-snap')).toBe(true)
      expect(store.getSnapshot().state.panelOpen).toBe(true)
      await pointer('pointermove', minimumX + 1)
      expect(preview()).toBe('closed')
      await pointer('pointermove', minimumX)
      expect(preview()).toBe('open')
      expect(host.querySelector('#odyssey-right-workspace-panel')).toBe(panel)
      await pointer('pointermove', minimumX - 50)
      expect(width()).toBe('330px')
      await pointer('pointerup', minimumX - 60, browserWindow, 2)
      expect(store.getSnapshot().state.width).toBe(initialWidth)
      await pointer('pointerup', minimumX - 60)
      expect(store.getSnapshot().state).toMatchObject({ panelOpen: true, width: 340 })

      await act(async () => {
        handle.dispatchEvent(new browserWindow.PointerEvent('pointerdown', { pointerId: 1, clientX: minimumX - 60, bubbles: true, button: 0 }))
      })
      await pointer('pointermove', minimumX + 155)
      await pointer('pointercancel', 0)
      expect(preview()).toBeNull()
      expect(store.getSnapshot().state).toMatchObject({ panelOpen: true, width: 340 })
      expect(width()).toBe('340px')

      await act(async () => {
        handle.dispatchEvent(new browserWindow.PointerEvent('pointerdown', { pointerId: 1, clientX: minimumX - 60, bubbles: true, button: 0 }))
      })
      await pointer('pointerup', minimumX + 155)
      expect(store.getSnapshot().state).toMatchObject({ panelOpen: false, width: 340 })
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      await act(async () => { (toggle as unknown as HTMLButtonElement).click() })
      expect(store.getSnapshot().state).toMatchObject({ panelOpen: true, width: 340 })
      expect(host.querySelector('#odyssey-right-workspace-panel')).toBe(panel)
    } finally { await restore() }
  })

  it('installs a saved workspace conversation without revealing its collapsed drawer', async () => {
    const mounted = await mountStatefulSidebar(true)
    const { browserWindow, host, store, service, selectSession } = mounted
    const tabId = 'sherlock-research-conversation'
    const drawer = host.querySelector('[data-dsh-panel-host]')
    try {
      store.reduceFor('next-session', (state: any) => ({ ...state, panelOpen: false }))
      await act(async () => selectSession('next-session'))
      expect(drawer?.getAttribute('data-odyssey-panel-right')).toBe('closed')
      const changes: string[] = []
      browserWindow.addEventListener('sherlock:global-right-panel-state', () => {
        changes.push(drawer?.getAttribute('data-odyssey-panel-right') ?? 'missing')
      })
      service.registerTab({ id: tabId, title: '对话' })
      await act(async () => service.openTab({
        id: tabId, type: tabId, path: 'sherlock://research/conversation',
        meta: { sherlockPinned: true, sherlockClosable: false }
      }, { sessionId: 'next-session' }))

      expect(store.tabOpen('next-session', tabId)).toBe(true)
      expect(drawer?.getAttribute('data-odyssey-panel-right')).toBe('closed')
      expect(changes).toEqual([])
    } finally { await mounted.restore() }
  })

  it('restores the saved Chat and Files selections during project history loading', async () => {
    const mounted = await mountStatefulSidebar(true)
    const { browserWindow, host, service, selectSession } = mounted
    const doc = browserWindow.document
    const tabId = 'sherlock-research-conversation'
    const openChat = (sessionId: string) => service.openTab({
      id: tabId, type: tabId, path: 'sherlock://research/conversation',
      meta: { sherlockPinned: true, sherlockClosable: false }
    }, { sessionId })
    const chat = () => host.querySelector('[data-odyssey-resident-conversation-tab]')
    const selection = () => host.querySelector('#odyssey-right-workspace-panel [role="tab"][aria-selected="true"]')
    const panelChanges: Array<string | undefined> = []
    browserWindow.addEventListener('sherlock:global-right-panel-state', () => {
      panelChanges.push(doc.body.dataset.odysseyGlobalRightOpen)
    })
    const opening = doc.createElement('div')
    opening.className = 'history-opening-preview'
    const openHistory = async (sessionId: string, mode: string) => {
      await act(async () => {
        opening.dataset.sessionOpeningId = sessionId
        opening.dataset.sessionOpeningMode = mode
        doc.dispatchEvent(new browserWindow.Event('sherlock:history-opening-preview-change'))
        selectSession(sessionId)
      })
    }
    try {
      service.registerTab({ id: tabId, title: '对话', component: () => null })
      service.registerTab({ id: 'test-files', title: '文件', component: () => null })
      await act(async () => {
        openChat('motion-session')
        service.activateTab(tabId, { sessionId: 'motion-session' })
        openChat('next-session')
        service.openTab({ type: 'test-files' }, { sessionId: 'next-session' })
        doc.body.append(opening)
      })
      await openHistory('next-session', 'app-factory')
      expect(selection()?.textContent).toContain('文件')
      await openHistory('motion-session', 'image')
      expect(chat()).not.toBeNull()
      expect(chat()).toBe(selection())
      await openHistory('next-session', 'app-factory')
      expect(selection()?.textContent).toContain('文件')
      expect(panelChanges).toEqual([])
    } finally { await mounted.restore() }
  })

  it('refreshes the native plus menu on catalog changes and opens a single app on the right even after using the bottom pane',async()=>{
    const {browserWindow,service,store,host,restore}=await mountStatefulSidebar(true,false,true)
    const doc=browserWindow.document, id='factory-app-12345678-0000-4000-8000-000000000001'
    const pane='#odyssey-right-workspace-panel '
    let apps:any[]=[]
    Object.assign((browserWindow as any).dshDesktop,{appFactoryPanelTabs:()=>apps,appFactoryPanelIcon:()=>'data:image/svg+xml,%3Csvg%2F%3E'})
    const dispose=installFactorySidebarTabs({document:doc,service,React:react})
    const change=()=>act(async()=>{browserWindow.dispatchEvent(new browserWindow.Event('odyssey:factory-catalog-changed'))})
    const click=(selector:string)=>act(async()=>{(host.querySelector(pane+selector) as any).click()})
    const item='[data-new-tab="odyssey-'+id+'"]'
    try{
      await act(async()=>{service.registerTab({id:'probe',title:'Probe',component:()=>null})
        store.reduce((state:any)=>({...state,panelOpen:true,activePane:state.bottomSplits.id,
          splits:{...state.splits,active:'initial',tabs:[{id:'initial',type:'probe',title:'初始页面'}]}}))})
      await click('.t8lSSG_tabBarPlus')
      expect(host.querySelector(pane+item)).toBeNull()
      apps=[{id,name:'专注时钟'}]
      await change()
      expect(host.querySelector(pane+item)?.textContent).toBe('专注时钟')
      await click(item)
      const app=()=>host.querySelector(pane+'[data-factory-panel-app]')
      expect(app()?.getAttribute('data-factory-panel-app')).toBe(id)
      await click('.t8lSSG_tabBarPlus')
      await click(item)
      expect(host.querySelectorAll('[data-factory-panel-app]')).toHaveLength(1)
      apps=[{id,name:'番茄钟'}]
      await change()
      expect(host.querySelector(pane+'[aria-selected=true]')?.textContent).toContain('番茄钟')
      apps=[]
      await change()
      expect(app()).toBeNull()
      expect(service.getTab('odyssey-'+id)).toBeUndefined()
    }finally{await act(async()=>dispose());await restore()}
  })

  it('keeps the right panel new-tab menu without adding a second plus next to Work', async () => {
    const mounted = await mountStatefulSidebar(true)
    const { browserWindow, host, store, service } = mounted
    const doc = browserWindow.document
    const chatId = 'sherlock-research-conversation'
    const pane = '#odyssey-right-workspace-panel '
    const create = () => host.querySelector(pane + '[data-odyssey-new-app-session]')
    const changeMode = (mode: string) => act(async () => {
      doc.body.dataset.eworkResidentChatMode = mode
      doc.dispatchEvent(new browserWindow.Event('sherlock:resident-chat-change'))
    })
    const starts: string[] = []
    doc.addEventListener('sherlock:resident-new-chat', () => starts.push(doc.body.dataset.eworkResidentChatMode!))
    try {
      const placement = { subscribe: () => () => {}, getSnapshot: () => ({ binding: { active: true } }) }
      service.registerTab({ id: chatId, title: '工作', component: () => null, conversationPlacement: () => placement })
      await act(async () => store.reduce((state: any) => ({
        ...state, panelOpen: true, activePane: state.splits.id,
        splits: { ...state.splits, active: chatId, tabs: [
          { id: chatId, type: chatId, title: '工作', meta: { sherlockPinned: true } },
          { id: 'files', type: 'editor', title: '文件' }
        ] }
      })))
      expect(create()).toBeNull()
      const modes = ['browser','research','notes','presentation','spreadsheet','image-factory','knowledge',
        'messaging','app-factory','scheduled','integrations']
      for (const mode of modes) {
        await changeMode(mode)
        await act(async () => service.activateTab('files', { sessionId: 'motion-session' }, true))
        expect(host.querySelector(pane + '[aria-selected=true]')?.getAttribute('data-odyssey-panel-tab-id')).toBe('files')
        expect(store.getSnapshot().state.rightFilesSelectedByUser).toBe(true)
        expect(create()).toBeNull()
        expect(host.querySelectorAll(pane + '.t8lSSG_tabBarPlus')).toHaveLength(1)
      }
      expect(starts).toEqual([])
      doc.body.dataset.workspaceSurface = 'app-welcome'
      await changeMode('research')
      expect(create()).toBeNull()
      delete doc.body.dataset.workspaceSurface
      await changeMode('chat')
      expect(create()).toBeNull()
    } finally { await mounted.restore() }
  })

  it('defaults old research sessions to Chat and remembers a trusted Files choice per session', async () => {
    const mounted = await mountStatefulSidebar(true)
    const { browserWindow, host, store, service, selectSession } = mounted
    const doc = browserWindow.document
    const chatId = 'sherlock-research-conversation'
    const filesId = 'native-files'
    const first = 'motion-session'
    const second = 'next-session'
    const opening = doc.createElement('div')
    opening.className = 'history-opening-preview'
    opening.dataset.sessionOpeningMode = 'research'
    const openBoard = (sessionId: string) => act(async () => {
      opening.dataset.sessionOpeningId = sessionId
      doc.dispatchEvent(new browserWindow.Event('sherlock:history-opening-preview-change'))
      selectSession(sessionId)
    })
    const tab = (id: string) => host.querySelector(`#odyssey-right-workspace-panel [data-odyssey-panel-tab-id="${id}"]`)!
    const selected = () => host.querySelector('#odyssey-right-workspace-panel [aria-selected="true"]')?.getAttribute('data-odyssey-panel-tab-id')
    const selectByUser = (id: string) => act(async () => {
      const event = new browserWindow.MouseEvent('click', { bubbles: true })
      Object.defineProperty(event, 'isTrusted', { value: true })
      tab(id).dispatchEvent(event)
    })
    try {
      const researchPlacement = {
        subscribe: () => () => {},
        getSnapshot: () => ({ binding: { active: true, presentation: { view: 'research' } } })
      }
      service.registerTab({
        id: chatId, title: '对话', component: () => null,
        conversationPlacement: () => researchPlacement
      })
      for (const id of [first, second]) {
        store.reduceFor(id, (state: any) => ({
          ...state, panelOpen: true, rightTabDefault: false, activePane: state.splits.id,
          splits: { ...state.splits, active: filesId, tabs: [
            { id: chatId, type: chatId, title: '对话', meta: { sherlockPinned: true } },
            { id: filesId, type: 'editor', title: '文件' }
          ] }
        }))
      }
      doc.body.append(opening)
      await openBoard(second)
      expect(selected()).toBe(chatId)
      await act(async () => service.activateTab(filesId, { sessionId: second }))
      expect(selected()).toBe(filesId)
      expect(store.getSnapshot().state.rightFilesSelectedByUser).toBe(false)
      await openBoard(first)
      expect(selected()).toBe(chatId)
      await selectByUser(filesId)
      expect(selected()).toBe(filesId)
      expect(store.getSnapshot().state.rightFilesSelectedByUser).toBe(true)
      await act(async () => service.activateTab(chatId, { sessionId: first }))
      expect(selected()).toBe(chatId)
      await openBoard(second)
      expect(selected()).toBe(chatId)
      await openBoard(first)
      expect(selected()).toBe(filesId)
      await selectByUser(chatId)
      expect(store.getSnapshot().state.rightFilesSelectedByUser).toBe(false)
      await act(async () => service.activateTab(filesId, { sessionId: first }))
      await act(async () => {
        opening.remove()
        doc.dispatchEvent(new browserWindow.Event('sherlock:history-opening-preview-change'))
        selectSession(second)
      })
      await act(async () => selectSession(first))
      expect(selected()).toBe(chatId)
    } finally { await mounted.restore() }
  })

  it.each([1380,801])('avoids intermediate drawer toggles during right-pane session handoff at %d px', async width => {
    const mounted = await mountStatefulSidebar(true)
    const {browserWindow,host,store,selectSession}=mounted
    const doc=browserWindow.document
    const visible=()=>host.querySelector('[data-dsh-panel-host]')?.getAttribute('data-odyssey-panel-right')
    const toggle=()=> (host.querySelector('[data-odyssey-panel-entry="right"]') as unknown as HTMLButtonElement).click()
    try {
      // The new native session has never opened its right pane.
      store.reduceFor('next-session',(state: any)=>({...state,panelOpen:false}))
      if(width<840) {
        await act(async()=>{
          Object.defineProperty(browserWindow,'innerWidth',{configurable:true,value:width})
          browserWindow.dispatchEvent(new browserWindow.Event('resize'))
        })
        await act(async()=>toggle())
      }
      expect(visible()).toBe('open')
      const changes:(string | undefined)[]=[]
      browserWindow.addEventListener('sherlock:global-right-panel-state',()=>changes.push(doc.body.dataset.odysseyGlobalRightOpen))
      await act(async()=>{
        doc.dispatchEvent(new browserWindow.CustomEvent('sherlock:workspace-session-panel-handoff',{
          detail:{from:'motion-session',to:'next-session'}
        }))
        selectSession('next-session')
      })
      expect(store.getSnapshot().sessionId).toBe('next-session')
      expect(visible()).toBe('open')
      expect(changes).toEqual([])
      await act(async()=>toggle())
      expect(changes).toEqual(['false'])
      expect(visible()).toBe('closed')
    } finally {await mounted.restore()}
  })

  it('reuses one native pane control in both states and preserves focus and drafts through real clicks', async () => {
    const mounted=await mountStatefulSidebar(true)
    const {browserWindow,host: nativeHost,store}=mounted, doc=browserWindow.document as unknown as Document
    const workspace=new WorkspaceSurfaceHost(doc)
    const view=new IntegrationView(doc,{request:async()=>({type:'snapshot',snapshot:{revision:0,rows:[]}})},workspace)
    try {
      for (const path of ['figma-panels.css','figma-refinements.css']) {
        const style=doc.createElement('style');style.textContent=await readFile(new URL('../src/preload/'+path,import.meta.url),'utf8');doc.head.append(style)
      }
      const before=structuredClone(store.getSnapshot().state)
      await act(async()=>{view.mount();await view.open()})
      const click=async(selector:string)=>{await act(async()=>{doc.querySelector<HTMLButtonElement>(selector)!.click()})}
      await click('[data-tab=apps]');await click('[data-action=add]');await click('[data-add=api]')
      const draft=doc.querySelector<HTMLInputElement>('[name=url]')!
      draft.value='https://unsaved.example.test';draft.dispatchEvent(new browserWindow.Event('input',{bubbles:true}) as unknown as Event)
      expect(doc.querySelector('.ig-root [data-action=panel]')).toBeNull()
      const nativeButton=nativeHost.querySelector('[data-odyssey-panel-entry=right]') as unknown as HTMLButtonElement
      const nativeCluster=nativeButton.parentElement!
      const style=(element:Element)=>doc.defaultView!.getComputedStyle(element)
      expect(nativeHost.querySelector('[data-workspace-panel=integrations]')).not.toBeNull()
      expect(doc.querySelectorAll('[data-odyssey-panel-entry=right]')).toHaveLength(1)
      expect(nativeButton.getAttribute('aria-expanded')).toBe('true')
      expect(nativeButton.getAttribute('aria-label')).toBe('收起右侧屏')
      await click('[data-odyssey-panel-entry=right]')
      expect(nativeButton.getAttribute('aria-expanded')).toBe('false')
      expect(nativeButton.getAttribute('aria-label')).toBe('展开右侧屏')
      expect(style(nativeCluster).visibility).toBe('visible')
      nativeButton.focus()
      await click('[data-odyssey-panel-entry=right]')
      expect(nativeHost.querySelector('[data-odyssey-panel-entry=right]')).toBe(nativeButton)
      expect(nativeButton.getAttribute('aria-expanded')).toBe('true')
      expect(nativeButton.getAttribute('aria-label')).toBe('收起右侧屏')
      expect(workspace.isRightPaneExpanded()).toBe(true)
      expect(doc.activeElement).toBe(nativeButton)
      expect(style(nativeCluster).visibility).toBe('visible')
      expect(style(nativeCluster).top).toBe('18px')
      expect(style(nativeButton).width).toBe('28px')
      expect(style(doc.querySelector('.workspace-back-button')!).display).not.toBe('none')
      await click('[data-odyssey-panel-entry=right]')
      expect(nativeButton.getAttribute('aria-expanded')).toBe('false')
      expect(workspace.isRightPaneExpanded()).toBe(false)
      expect(doc.activeElement).toBe(nativeButton)
      expect(style(nativeCluster).visibility).toBe('visible')
      expect(doc.querySelectorAll('[data-odyssey-panel-entry=right]')).toHaveLength(1)
      expect(doc.querySelector<HTMLInputElement>('[name=url]')).toBe(draft)
      expect(draft.value).toBe('https://unsaved.example.test')
      expect(store.getSnapshot().state).toEqual(before)
    } finally {await act(async()=>{view.dispose();workspace.dispose()});await mounted.restore()}
  })
  it('connects the integrations workspace toggle to real shell geometry and restores native state', async () => {
    const mounted=await mountStatefulSidebar(true)
    try {
      const {browserWindow,host,store}=mounted
      const before=structuredClone(store.getSnapshot().state)
      await act(async()=>{browserWindow.dispatchEvent(new browserWindow.CustomEvent('sherlock:workspace-surface-change',{detail:{surface:'integrations',active:true}}))})
      await act(async()=>{browserWindow.dispatchEvent(new browserWindow.CustomEvent('sherlock:workspace-panel',{detail:{surface:'integrations',open:false}}))})
      expect(host.querySelector('[data-dsh-panel-host]')!.getAttribute('data-odyssey-panel-right')).toBe('closed')
      expect(browserWindow.document.documentElement.style.getPropertyValue('--dsh-sidebar-width')).toBe('0px')
      await act(async()=>{browserWindow.dispatchEvent(new browserWindow.CustomEvent('sherlock:workspace-panel',{detail:{surface:'integrations',open:true}}))})
      expect(host.querySelector('[data-dsh-panel-host]')!.getAttribute('data-odyssey-panel-right')).toBe('open')
      expect(Number.parseFloat(browserWindow.document.documentElement.style.getPropertyValue('--dsh-sidebar-width'))).toBeGreaterThan(0)
      expect(store.getSnapshot().state).toEqual(before)
      await act(async()=>{browserWindow.dispatchEvent(new browserWindow.CustomEvent('sherlock:workspace-surface-change',{detail:{active:false}}))})
      expect(store.getSnapshot().state).toEqual(before)
    } finally {await mounted.restore()}
  })
  it.each(['integrations','scheduled'])('opens and closes the %s pane without creating a conversation when no session exists', async surface => {
    const mounted=await mountStatefulSidebar(true,true)
    try {
      const {browserWindow,host,store}=mounted
      const before=structuredClone(store.getSnapshot().state)
      await act(async()=>{browserWindow.dispatchEvent(new browserWindow.CustomEvent('sherlock:workspace-surface-change',{detail:{surface,active:true}}))})
      expect(host.querySelector('[data-workspace-panel]')?.getAttribute('data-workspace-panel')).toBe(surface)
      if (surface === 'scheduled') {
        browserWindow.document.body.dataset.scheduledComponent = 'true'
        await act(async () => {
          browserWindow.dispatchEvent(new browserWindow.CustomEvent('sherlock:scheduled-panel', {detail:{active:true,open:true,component:true}}))
        })
      }
      const bottom = host.querySelector('[data-odyssey-panel-entry=bottom]') as unknown as HTMLButtonElement
      expect(bottom?.getAttribute('aria-expanded')).toBe('true')
      await act(async () => { bottom.click() })
      expect(host.querySelector('#odyssey-bottom-workspace-panel')?.getAttribute('aria-hidden')).toBe('true')
      expect(browserWindow.document.documentElement.style.getPropertyValue('--dsh-sidebar-height')).toBe('0px')
      await act(async () => { bottom.click() })
      expect(host.querySelector('#odyssey-bottom-workspace-panel')?.getAttribute('aria-hidden')).toBe('false')
      if (surface === 'scheduled') {
        await act(async () => {
          browserWindow.dispatchEvent(new browserWindow.CustomEvent('sherlock:scheduled-panel', {detail:{active:false,open:false}}))
        })
      }
      await act(async()=>{browserWindow.dispatchEvent(new browserWindow.CustomEvent('sherlock:workspace-panel',{detail:{surface,open:true}}))})
      expect(host.querySelector('[data-dsh-panel-host]')!.getAttribute('data-odyssey-panel-right')).toBe('open')
      expect(store.getSnapshot().sessionId).toBeUndefined()
      expect(store.getSnapshot().state).toEqual(before)
      await act(async()=>{browserWindow.dispatchEvent(new browserWindow.CustomEvent('sherlock:workspace-surface-change',{detail:{active:false}}))})
      expect(host.querySelector('[data-workspace-panel]')).toBeNull()
      expect(store.getSnapshot().state).toEqual(before)
    } finally {await mounted.restore()}
  })
  it('opens the global shell without creating or selecting a session', async () => {
    const mounted = await mountStatefulSidebar(true, true)
    try {
      const {browserWindow, host, store} = mounted
      const before=structuredClone(store.getSnapshot().state)
      await act(async () => {
        browserWindow.dispatchEvent(new browserWindow.CustomEvent('sherlock:scheduled-panel', {detail:{active:true,open:true}}))
      })
      expect(host.querySelector('#odyssey-right-workspace-panel')).not.toBeNull()
      expect(host.querySelector('[data-scheduled-panel-slot]')!.hasAttribute('hidden')).toBe(false)
      expect(store.getSnapshot().sessionId).toBeUndefined()
      expect(store.getSnapshot().state).toEqual(before)
      await act(async () => {
        browserWindow.dispatchEvent(new browserWindow.CustomEvent('sherlock:scheduled-panel', {detail:{active:false,open:false}}))
      })
      expect(host.querySelector('[data-scheduled-panel]')).toBeNull()
      expect(store.getSnapshot().state).toEqual(before)
    } finally { await mounted.restore() }
  })
  it('hosts global task detail in the native shell and restores workspace panel state', async () => {
    const mounted = await mountStatefulSidebar(true)
    try {
      const {browserWindow, host, store} = mounted
      const before = structuredClone(store.getSnapshot().state)
      const panel = host.querySelector('#odyssey-right-workspace-panel')!
      const probe = host.querySelector('[data-motion-instance]')!
      const request = async (active: boolean, open: boolean) => act(async () => {
        browserWindow.dispatchEvent(new browserWindow.CustomEvent('sherlock:scheduled-panel', {detail:{active,open}}))
      })
      await request(true, true)
      expect(host.querySelector('#odyssey-right-workspace-panel')).toBe(panel)
      expect(host.querySelector('[data-motion-instance]')).toBe(probe)
      expect(host.querySelector('[data-scheduled-panel-slot]')!.hasAttribute('hidden')).toBe(false)
      expect(host.querySelectorAll('[data-odyssey-panel-entry="right"]')).toHaveLength(1)
      expect(host.querySelector('[data-odyssey-panel-entry="bottom"]')).toBeNull()
      expect(store.getSnapshot().state).toEqual(before)
      const toggle = host.querySelector('[data-odyssey-panel-entry="right"]') as unknown as HTMLButtonElement
      await act(async () => { toggle.click() })
      expect(host.querySelector('[data-dsh-panel-host]')!.getAttribute('data-odyssey-panel-right')).toBe('closed')
      await act(async () => { toggle.click() })
      expect(host.querySelector('[data-dsh-panel-host]')!.getAttribute('data-odyssey-panel-right')).toBe('open')
      const handle = host.querySelector('.t8lSSG_panelResize') as unknown as HTMLElement
      let captured = false
      Object.assign(handle, {setPointerCapture: () => {captured=true}, hasPointerCapture: () => captured, releasePointerCapture: () => {captured=false}})
      const pointer = (type: string, x: number) => handle.dispatchEvent(new browserWindow.PointerEvent(type, {bubbles:true,pointerId:1,clientX:x,clientY:200,button:0}) as unknown as Event)
      await act(async () => { pointer('pointerdown', 1000) })
      await act(async () => { pointer('pointermove', 920) })
      await act(async () => { pointer('pointerup', 920) })
      expect(store.getSnapshot().state.width).toBe(before.width + 80)
      expect(store.getSnapshot().state.panelOpen).toBe(before.panelOpen)
      expect(store.getSnapshot().state.bottomOpen).toBe(before.bottomOpen)
      await request(false, false)
      expect(store.getSnapshot().state).toEqual({...before,width:before.width+80})
      expect(host.querySelector('[data-scheduled-panel-slot]')!.hasAttribute('hidden')).toBe(true)
      expect(host.querySelector('[data-motion-instance]')).toBe(probe)
    } finally { await mounted.restore() }
  })

  it('reserves an independent desktop pane when manually opened below 840 px and preserves stored state', async () => {
    const mounted = await mountStatefulSidebar(true)
    try {
      const { browserWindow, host, store } = mounted
      const before = structuredClone(store.getSnapshot().state)
      const probe = host.querySelector('[data-motion-instance]')!
      await act(async () => {
        Object.defineProperty(browserWindow, 'innerWidth', { configurable:true, writable:true, value:801 })
        browserWindow.dispatchEvent(new browserWindow.Event('resize'))
        await new Promise(resolve => browserWindow.setTimeout(resolve, 24))
      })
      const panelHost = host.querySelector('[data-dsh-panel-host]')!
      const right = host.querySelector('[data-odyssey-panel-entry="right"]') as unknown as HTMLButtonElement
      expect(panelHost.getAttribute('data-odyssey-panel-right')).toBe('closed')
      expect(browserWindow.document.documentElement.style.getPropertyValue('--dsh-sidebar-width')).toBe('0px')
      await act(async () => { right.click() })
      expect(panelHost.getAttribute('data-odyssey-panel-right')).toBe('open')
      expect(panelHost.hasAttribute('data-odyssey-panel-overlay')).toBe(false)
      expect(browserWindow.document.documentElement.style.getPropertyValue('--dsh-sidebar-width')).toBe('340px')
      expect(host.querySelector('[data-motion-instance]')).toBe(probe)
      expect(store.getSnapshot().state).toEqual(before)
      await act(async () => { right.click() })
      expect(browserWindow.document.documentElement.style.getPropertyValue('--dsh-sidebar-width')).toBe('0px')
      await act(async () => {
        Object.defineProperty(browserWindow, 'innerWidth', { configurable:true, writable:true, value:1380 })
        browserWindow.dispatchEvent(new browserWindow.Event('resize'))
        await new Promise(resolve => browserWindow.setTimeout(resolve, 24))
      })
      expect(panelHost.getAttribute('data-odyssey-panel-right')).toBe('open')
      expect(browserWindow.document.documentElement.style.getPropertyValue('--dsh-sidebar-width')).toBe('340px')
      expect(store.getSnapshot().state).toEqual(before)
      expect(host.querySelector('[data-motion-instance]')).toBe(probe)
    } finally {
      await mounted.restore()
    }
  })

  it('keeps the same bottom view, draft and scroll through right-closed/bottom-open and rapid reversals', async () => {
    const mounted = await mountStatefulSidebar()
    try {
      const probe = mounted.host.querySelector('[data-motion-instance]') as unknown as HTMLElement
      const write = probe.querySelector('[data-motion-write]') as unknown as HTMLButtonElement
      const scroll = probe.querySelector('[data-motion-scroll]') as unknown as HTMLElement
      await act(async () => { write.click() })
      scroll.scrollTop = 137
      expect((probe.querySelector('[data-motion-draft]') as unknown as HTMLInputElement).value).toBe('unsent draft')

      const right = mounted.host.querySelector('[data-odyssey-panel-entry="right"]') as unknown as HTMLButtonElement
      await act(async () => { right.click() })
      expect(mounted.host.querySelector('[data-dsh-panel-host]')?.getAttribute('data-odyssey-panel-right')).toBe('closed')
      expect(mounted.host.querySelector('[data-dsh-panel-host]')?.getAttribute('data-odyssey-panel-bottom')).toBe('open')
      expect(mounted.host.querySelector('[data-motion-instance]')).toBe(probe)

      await act(async () => { right.click(); right.click() })
      expect(mounted.host.querySelector('[data-motion-instance]')).toBe(probe)
      expect(mounted.mounts()).toBe(1)

      await act(async () => { right.click() })
      const bottomEntry = mounted.host.querySelector('[data-odyssey-panel-entry="bottom"]') as unknown as HTMLButtonElement
      await act(async () => { bottomEntry.click() })
      expect(mounted.host.querySelector('[data-motion-instance]')).toBe(probe)
      expect(mounted.browserWindow.document.documentElement.style.getPropertyValue('--dsh-sidebar-height')).toBe('0px')
      await act(async () => { bottomEntry.click() })
      expect(mounted.host.querySelector('[data-motion-instance]')).toBe(probe)
      expect(mounted.browserWindow.document.documentElement.style.getPropertyValue('--dsh-sidebar-height')).toBe('220px')
      expect((probe.querySelector('[data-motion-draft]') as unknown as HTMLInputElement).value).toBe('unsent draft')
      expect(scroll.scrollTop).toBe(137)
      expect(mounted.mounts()).toBe(1)
    } finally {
      await mounted.restore()
    }
  })

  it('reports the existing narrow migration as a rendered re-home with a new view instance', async () => {
    const mounted = await mountStatefulSidebar()
    try {
      const desktopProbe = mounted.host.querySelector('[data-motion-instance]')
      Object.defineProperty(mounted.browserWindow, 'innerWidth', { configurable: true, writable: true, value: 700 })
      await act(async () => {
        mounted.browserWindow.dispatchEvent(new mounted.browserWindow.Event('resize'))
        await new Promise(resolve => mounted.browserWindow.setTimeout(resolve, 24))
      })
      const narrowProbe = mounted.host.querySelector('[data-motion-instance]')
      expect(mounted.host.querySelector('#odyssey-bottom-workspace-panel')).toBeNull()
      expect(narrowProbe).not.toBeNull()
      expect(narrowProbe).not.toBe(desktopProbe)
      expect(mounted.mounts()).toBe(2)
      const state = mounted.store.getSnapshot().state
      expect(state.bottomOpen).toBe(false)
      expect(state.bottomSplits.tabs).toHaveLength(0)
      expect(state.splits.tabs.some((tab: { id: string }) => tab.id === 'motion-probe')).toBe(true)
    } finally {
      await mounted.restore()
    }
  })
})
