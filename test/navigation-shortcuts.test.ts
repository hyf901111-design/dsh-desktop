import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { Window } from 'happy-dom'
import { defaultNavigationShortcuts, filterFactoryShortcuts, moveSidebarShortcut, normalizeNavigationShortcuts, orderedSidebar, replaceNavigationShortcut, type FactoryAppId } from '../src/shared/navigation-shortcuts'
import { digitalEfundAppId, troyAppId } from '../src/shared/builtin-workspace-apps'
import { listWorkspaceApps, listFactoryApps, setFactoryProfile, writeFactoryApp } from '../src/preload/app-factory/catalog'
import { mountSessionWorkspaceViewShortcuts, mountWorkspaceViewCustomization } from '../src/preload/workspace-view-shortcuts'
import { mountHomeAppShortcuts, navigationAppIcon } from '../src/preload/home-app-shortcuts'
import { mountNavigationShortcuts } from '../src/preload/navigation-shortcuts'
import { mountWorkspaceAppWelcome, type WorkspaceWelcomeApp } from '../src/preload/workspace-welcome'
import { WorkspaceSurfaceHost } from '../src/preload/workspace-surface-host'
import { registerNavigationShortcutPreferences } from '../src/main/navigation-shortcut-preferences'
import type { TrustedWindowEvent } from '../src/main/ipc-trust'

it('retains an unlimited, ordered list of pins including a movable permanent Chat entry', () => {
  const apps = Array.from({ length: 42 }, (_, i) =>
    ('factory-app-45dd3841-6402-42e5-b35c-' + String(i).padStart(12, '0')) as FactoryAppId)
  let stored = normalizeNavigationShortcuts({ side: [...apps, ...apps, 'browser', 'messaging', 'unknown'] })
  expect(stored.side).toEqual([...apps, 'browser'])
  stored = replaceNavigationShortcut(stored, 'side', stored.side.length, 'note')
  stored = moveSidebarShortcut(stored, 'messaging', apps[1]!)
  stored = moveSidebarShortcut(stored, 'note', apps[0]!)
  stored = normalizeNavigationShortcuts(JSON.parse(JSON.stringify(stored)))
  expect(orderedSidebar(stored)).toEqual(['note', ...apps.slice(0, 2), 'messaging', ...apps.slice(2), 'browser'])
  expect(stored.top).toEqual(defaultNavigationShortcuts.top)
  expect(moveSidebarShortcut(stored, 'note', 'note')).toBe(stored)
  expect(moveSidebarShortcut(stored, 'plugin', 'note')).toBe(stored)
  stored = filterFactoryShortcuts(stored, id => id !== apps[0])
  stored = replaceNavigationShortcut(stored, 'side', 0, null)
  expect(orderedSidebar(stored)).toEqual([apps[1], 'messaging', ...apps.slice(2), 'browser'])
  expect(orderedSidebar(normalizeNavigationShortcuts({side: ['note'], messagingIndex: 500}))).toEqual(['note','messaging'])
})

it('joins repeated clicks on an opening app and clears stale errors on navigation', async () => {
  const win = new Window()
  const doc = win.document as unknown as Document
  doc.body.innerHTML = '<aside data-dsh-sidebar-root><div class="hHd-Xa_newSessionGroup"></div></aside>'
  let finish!: () => void
  const open = vi.fn((_app: unknown, _signal: AbortSignal) => new Promise<void>(resolve => { finish = resolve }))
  const manager = mountNavigationShortcuts(doc, {read: () => ({side: ['spreadsheet']}), save: () => true, open})
  try {
    const sheet = doc.querySelector<HTMLButtonElement>('[data-navigation-app=spreadsheet]')!
    const status = doc.querySelector('[data-navigation-status]')!
    sheet.click()
    sheet.click()
    expect(open).toHaveBeenCalledTimes(1)
    expect(open.mock.calls[0]?.[1].aborted).toBe(false)
    finish()
    await Promise.resolve()
    open.mockRejectedValueOnce(new win.DOMException('已切换', 'AbortError'))
    sheet.click()
    await Promise.resolve()
    expect(status.textContent).toBe('')
    open.mockRejectedValueOnce(new Error('Unavailable'))
    sheet.click()
    await Promise.resolve()
    expect(status.textContent).toBe('应用打开失败')
    doc.dispatchEvent(new win.Event('sherlock:sidebar-home-opened') as unknown as Event)
    expect(status.textContent).toBe('')
  } finally {
    manager.dispose()
    await win.happyDOM.abort()
  }
})

it('places the town directly after Chat by default, keeping every existing shortcut', () => {
  expect(orderedSidebar(normalizeNavigationShortcuts(undefined))).toEqual([
    'messaging', digitalEfundAppId, 'research', 'spreadsheet', 'browser', 'note', 'knowledge', 'image-factory'
  ])
  expect(normalizeNavigationShortcuts({ top: ['browser', 'browser', null, 'chat', 'note'], side: ['browser'] })).toEqual({
    top: ['browser', null, null, null], side: ['browser', null, null, null, null, null]
  })
  expect(normalizeNavigationShortcuts({ top: [], side: [] })).toEqual({
    top: [null, null, null, null], side: [null, null, null, null, null, null]
  })
  expect(replaceNavigationShortcut(defaultNavigationShortcuts, 'top', 0, 'research')).toBe(defaultNavigationShortcuts)
  expect(replaceNavigationShortcut(defaultNavigationShortcuts, 'top', 1, 'research').top).toEqual(['note', 'research', 'spreadsheet', null])
  expect(replaceNavigationShortcut(defaultNavigationShortcuts, 'top', 3, 'browser').top[3]).toBe('browser')
  expect(normalizeNavigationShortcuts({ side: ['browser', null, 'knowledge', 'image-factory'] }).side)
    .toEqual(['browser', 'knowledge', 'image-factory', null, null, null])
  expect(normalizeNavigationShortcuts({ top: ['new-chat'], side: ['new-chat', 'new-workspace', 'research'] })).toEqual({
    top: [null, null, null, null], side: ['research', null, null, null, null, null]
  })
})

it('packs the top bar to the left and moves other apps when a label is inserted', () => {
  const legacy = normalizeNavigationShortcuts({ top: [null, 'note', null, 'browser'] })
  const appended = replaceNavigationShortcut(legacy, 'top', 3, 'research')
  expect(appended.top).toEqual(['note', 'browser', 'research', null])
  const inserted = replaceNavigationShortcut(appended, 'top', 1, 'knowledge')
  expect(inserted.top).toEqual(['note', 'knowledge', 'browser', 'research'])
  const full = replaceNavigationShortcut(inserted, 'top', 1, 'spreadsheet')
  expect(full.top).toEqual(['note', 'spreadsheet', 'knowledge', 'browser'])
  expect(replaceNavigationShortcut(full, 'top', 3, 'note').top)
    .toEqual(['spreadsheet', 'knowledge', 'browser', 'note'])
  expect(replaceNavigationShortcut(full, 'top', 1, null).top).toEqual(['note', 'knowledge', 'browser', null])
  expect(replaceNavigationShortcut(full, 'top', 1, 'spreadsheet')).toBe(full)
})

it('puts published apps into each requested top slot, including gaps and later moves', () => {
  const first: FactoryAppId = 'factory-app-12345678-0000-4000-8000-000000000001'
  const second: FactoryAppId = 'factory-app-12345678-0000-4000-8000-000000000002'
  const empty = normalizeNavigationShortcuts({top: []})
  for (const index of [0, 1, 2, 3]) {
    const assigned = replaceNavigationShortcut(empty, 'top', index, first)
    expect(assigned.top[index]).toBe(first)
    expect(normalizeNavigationShortcuts(JSON.parse(JSON.stringify(assigned)))).toEqual(assigned)
  }
  const last = replaceNavigationShortcut(empty, 'top', 3, first)
  const pair = replaceNavigationShortcut(last, 'top', 1, second)
  expect(pair.top).toEqual([null, second, null, first])
  expect(replaceNavigationShortcut(pair, 'top', 0, first).top).toEqual([first, second, null, null])
  expect(filterFactoryShortcuts(pair, app => app === first).top).toEqual(last.top)
  expect(replaceNavigationShortcut(pair, 'top', 1, null).top).toEqual(last.top)
  expect(replaceNavigationShortcut(pair, 'top', 1, 'research').top).toEqual([null, 'research', second, first])
})

it('renders six editable sidebar positions and retains hidden top preferences', async () => {
  const win = new Window()
  const doc = win.document as unknown as Document
  const open = vi.fn()
  const native = vi.fn()
  const save = vi.fn(() => true)
  doc.body.innerHTML = `
    <aside data-dsh-sidebar-root data-dsh-sidebar-wide="false"><div class="hHd-Xa_newSessionGroup"><button data-sidebar-home>主页</button><span class="st-more-zone"><button class="st-more"></button></span></div></aside>
    <main class="pI_x6G_centerCol"><article class="wSkVaW_root" data-odyssey-page="home"><div data-srb-tabs role="tablist"><button data-conversation-view-id="chat" aria-selected="true">对话</button><button data-conversation-view-id="research">研究</button><button data-conversation-view-id="notes">笔记</button><button data-conversation-view-id="spreadsheet">表格</button></div></article></main>
    <nav class="eb-workspace-tabs"><button data-workspace-native-view="chat">对话</button><button data-workspace-native-view="research">研究</button><button data-workspace-native-view="notes">笔记</button><button data-workspace-native-view="spreadsheet">表格</button></nav>
    <nav data-home-app-shortcuts><button data-home-app="browser">浏览器</button><button data-home-app="image-factory">图像</button></nav>`
  doc.querySelector('[data-workspace-native-view=notes]')!.addEventListener('click', native)
  let persisted = normalizeNavigationShortcuts({ side: ['browser', 'image-factory', 'knowledge'] })
  const manager = mountNavigationShortcuts(doc, { read: () => persisted, save, open })
  const pick = (selector: string) => doc.querySelector<HTMLButtonElement>(selector)!
  const event = (target: Element, type: string) => target.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true }) as unknown as Event)
  try {
    const top = pick('[data-srb-tabs]')
    const app = pick('.eb-workspace-tabs')
    expect(doc.documentElement.hasAttribute('data-navigation-sidebar-only')).toBe(true)
    expect(top.querySelectorAll('[data-navigation-slot]')).toHaveLength(0)
    expect(app.querySelectorAll('[data-navigation-slot]')).toHaveLength(0)
    expect(app.querySelector('[data-workspace-native-view=chat]')?.textContent).toBe('对话')
    app.querySelector<HTMLButtonElement>('[data-workspace-native-view=notes]')!.click()
    expect(native).toHaveBeenCalledOnce()

    for (const hit of ['[data-home-app=browser]', '[data-home-app-shortcuts]']) {
      expect(event(pick(hit), 'contextmenu')).toBe(false)
      expect([...doc.querySelectorAll('[data-navigation-menu] [role=menuitem]')].map(item => item.textContent)).toEqual(['快捷管理'])
    }
    pick('[data-navigation-menu] [data-action=manage]').click()
    expect(doc.body.hasAttribute('data-navigation-editing')).toBe(true)
    expect(doc.body.hasAttribute('data-navigation-picking')).toBe(false)
    expect(save).not.toHaveBeenCalled()
    persisted = replaceNavigationShortcut(persisted, 'top', 3, 'browser')
    manager.reload()
    const side = pick('[data-navigation-rail]')
    expect(side.querySelectorAll('[data-navigation-slot]')).toHaveLength(6)
    pick('[data-navigation-app=browser]').click()
    expect(open).toHaveBeenCalledWith('browser', expect.anything(), 'side')

    event(side.querySelector('[data-navigation-slot="1"]')!, 'contextmenu')
    pick('[data-navigation-menu] [data-action=remove]').click()
    expect(save).toHaveBeenLastCalledWith({ top: persisted.top, side: ['browser', 'knowledge', null, null, null, null] })
    expect(side.querySelector('[data-navigation-slot="1"]')?.getAttribute('data-navigation-app')).toBe('knowledge')
    expect(side.querySelector('[data-navigation-slot="2"]')?.hasAttribute('data-empty')).toBe(true)

    manager.pinSidebar('note')
    expect(side.querySelector<HTMLButtonElement>('[data-navigation-app=note]')?.style.getPropertyValue('--navigation-glyph')).toBe(navigationAppIcon('note'))
    manager.pinSidebar('new-chat')
    expect(side.querySelector('[data-navigation-app=new-chat]')).toBeNull()
    manager.pinSidebar('scheduled')
    manager.pinSidebar('research')
    manager.pinSidebar('spreadsheet')
    expect(doc.body.hasAttribute('data-navigation-editing')).toBe(false)
    expect(manager.sidebar()).toEqual(['browser', 'knowledge', 'note', 'scheduled', 'research', 'spreadsheet'])
    const resident = pick('[data-odyssey-page]')
    const selected = () => [...side.querySelectorAll('[aria-pressed=true]')].map(slot => slot.getAttribute('data-navigation-app'))
    expect(pick('[data-sidebar-home]').getAttribute('aria-pressed')).toBe('true')
    resident.dataset.odysseyPage = 'conversation'
    await vi.waitFor(() => expect(pick('[data-sidebar-home]').getAttribute('aria-pressed')).toBe('true'))
    expect(selected()).toEqual([])
    expect(side.querySelector('[data-navigation-app=new-chat]')).toBeNull()
    doc.documentElement.setAttribute('data-workspace-mode-navigation','')
    resident.dataset.odysseyPage = 'research'
    await vi.waitFor(() => expect(selected()).toEqual(['research']))
    expect(doc.documentElement.dataset.sidebarFilter).toBe('research')
    doc.body.dataset.workspaceSurface = 'integrations'
    await vi.waitFor(() => expect(pick('.st-more').hasAttribute('data-navigation-overflow-active')).toBe(true))
    expect(selected()).toEqual([])
    doc.body.dataset.workspaceSurface = 'browser'
    await vi.waitFor(() => expect(selected()).toEqual(['browser']))
    expect(pick('.st-more').hasAttribute('data-navigation-overflow-active')).toBe(false)
    delete doc.body.dataset.workspaceSurface
    resident.dataset.odysseyPage = 'spreadsheet'
    event(side.querySelector('[data-navigation-app=scheduled]')!, 'contextmenu')
    pick('[data-navigation-menu] [data-action=remove]').click()
    manager.pinSidebar('spreadsheet')
    expect(selected()).toEqual(['spreadsheet'])
  } finally {
    manager.dispose()
    await win.happyDOM.abort()
  }
})

it('persists an empty or occupied slot across starts and keeps account configurations separate', () => {
  const directory = mkdtempSync(join(tmpdir(), 'navigation-shortcuts-'))
  const webContents = { mainFrame: { processId: 4, routingId: 7 } }
  const window = { webContents, isDestroyed: () => false }
  type Event = TrustedWindowEvent & { returnValue: unknown }
  const listeners = new Map<string, (event: Event, value?: unknown) => void>()
  let owner: string | null = 'first'
  const register = () => registerNavigationShortcutPreferences({ on: (name, listener) => listeners.set(name, listener) },
    () => window, directory, () => owner)
  const request = (action: 'get' | 'set', value?: unknown, sender: unknown = webContents) => {
    const event: Event = { sender, senderFrame: webContents.mainFrame, returnValue: undefined }
    listeners.get('navigation-shortcuts:' + action)!(event, value)
    return event.returnValue
  }
  const read = () => request('get') as { key: string; config: typeof defaultNavigationShortcuts }
  try {
    register()
    const first = read()
    const saved = replaceNavigationShortcut(first.config, 'top', 3, 'browser')
    const config = replaceNavigationShortcut(replaceNavigationShortcut(saved, 'side', 5, 'spreadsheet'), 'top', 2, troyAppId)
    expect(request('set', { key: first.key, config }, {})).toBe(false)
    expect(request('set', { key: first.key, config })).toBe(true)
    register()
    expect(read().config).toEqual(config)
    owner = 'second'
    expect(read().config).toEqual(defaultNavigationShortcuts)
    expect(request('set', { key: first.key, config })).toBe(false)
    owner = null
    expect(request('get')).toBeNull()
    owner = 'first'
    expect(read().config).toEqual(config)
    // Legacy accounts can have Chat in the middle of either file format.
    // Upgrade its neighbour once, then honour moving or unpinning it.
    for (const combined of [false, true]) {
      owner = combined ? 'catalog' : 'standalone'
      const { key } = read()
      const saved = { top: ['note'], side: combined ? [digitalEfundAppId, 'note', 'browser'] : ['note', 'browser'],
        messagingIndex: combined ? 2 : 1 }
      const folder = join(directory, combined ? 'app-factory-catalog' : 'navigation-shortcuts')
      mkdirSync(folder, { recursive: true })
      writeFileSync(join(folder, key + '.json'), JSON.stringify(combined ? { version: 3, apps: [], shortcuts: saved } : saved))
      const upgraded = read().config
      expect(orderedSidebar(upgraded)).toEqual(['note', 'messaging', digitalEfundAppId, 'browser'])
      expect(upgraded.top[0]).toBe('note')
      const moved = moveSidebarShortcut(upgraded, digitalEfundAppId, 'note')
      expect(request('set', { key, config: moved })).toBe(true)
      register()
      expect(orderedSidebar(read().config)).toEqual([digitalEfundAppId, 'note', 'messaging', 'browser'])
      expect(request('set', { key, config: replaceNavigationShortcut(moved, 'side', 0, null) })).toBe(true)
      register()
      expect(orderedSidebar(read().config)).toEqual(['note', 'messaging', 'browser'])
    }
  } finally { rmSync(directory, { force: true, recursive: true }) }
})

it('restores the presentation shortcut independently in the sidebar and four configurable top slots', () => {
  const top = replaceNavigationShortcut(defaultNavigationShortcuts, 'top', 3, 'presentation')
  const chosen = replaceNavigationShortcut(top, 'side', 1, 'presentation')
  const restored = normalizeNavigationShortcuts(JSON.parse(JSON.stringify(chosen)))
  expect(restored.top).toEqual(['research', 'note', 'spreadsheet', 'presentation'])
  expect(restored.side[1]).toBe('presentation')
  expect(navigationAppIcon('presentation')).not.toBe(navigationAppIcon('spreadsheet'))
})

it('offers Messaging in the top editor and keeps the owning chat when switching back', async () => {
  const win = new Window()
  const doc = win.document as unknown as Document
  doc.body.innerHTML = `<aside data-dsh-sidebar-root><div class="hHd-Xa_newSessionGroup"></div></aside>
    <main class="pI_x6G_centerCol"><article class="wSkVaW_root" data-odyssey-page="conversation">
      <header data-srb-session-header data-ework-notes-session="original">
        <div data-srb-tabs><button data-conversation-view-id="chat" aria-selected="true"></button></div>
      </header>
    </article></main>
    <section data-workspace-surface="messaging" hidden>
      <header class="im-header workspace-app-topbar"><span class="workspace-app-title">聊天</span>
        <span data-odyssey-window-move></span><div class="im-header-tabs">沟通与文件</div>
      </header>
    </section>`
  const button = (selector: string) => doc.querySelector<HTMLButtonElement>(selector)!
  const mode = (id: string) => button(`[data-workspace-native-view="${id}"]`)
  const chat = vi.fn()
  button('[data-conversation-view-id=chat]').addEventListener('click', chat)
  const notice = () => doc.dispatchEvent(new win.Event('sherlock:workspace-surface-change') as unknown as Event)
  const scope = doc.querySelector<HTMLElement>('section[data-workspace-surface=messaging]')!
  const reveal = () => {
    scope.hidden = true
    delete doc.body.dataset.workspaceSurface
    notice()
  }
  const open = vi.fn((app: string, _signal: AbortSignal, id?: string) => {
    if (app !== 'messaging') return
    scope.hidden = false
    doc.body.dataset.workspaceSurface = app
    if (id) doc.body.dataset.sessionWorkspaceSwitch = id
    notice()
  })
  let config = normalizeNavigationShortcuts({ top: [], side: ['messaging', 'browser'] })
  const rail = mountNavigationShortcuts(doc, {
    read: () => config, save: next => { config = normalizeNavigationShortcuts(next); return true }, open
  })
  const controls = mountSessionWorkspaceViewShortcuts(doc, reveal, open)
  const editor = mountWorkspaceViewCustomization(doc)
  const bounds = vi.spyOn(doc.defaultView!.HTMLElement.prototype, 'getBoundingClientRect')
    .mockReturnValue(new doc.defaultView!.DOMRect(0, 0, 560, 32))
  try {
    button('.eb-workspace-toggle').click()
    button('[data-workspace-view-customize]').click()
    const add = button('.workspace-view-palette [data-workspace-editor-app=messaging]')
    expect(add?.textContent).toBe('聊天')
    add.click()
    button('[data-workspace-editor-slot="0"] > button').click()
    expect(config.top).toEqual(['messaging', null, null, null])
    expect(config.side).toEqual(['browser', null, null, null, null, null])
    expect(doc.querySelectorAll('[data-messaging-entry]')).toHaveLength(1)
    button('[data-workspace-view-customize]').click()
    await vi.waitFor(() => expect(mode('messaging')?.disabled).toBe(false))
    mode('messaging').click()
    await vi.waitFor(() => expect(scope.contains(mode('messaging'))).toBe(true))
    expect(open).toHaveBeenLastCalledWith('messaging', expect.anything(), 'original')
    expect(mode('messaging').getAttribute('aria-current')).toBe('true')
    expect(button('.eb-workspace-toggle').getAttribute('aria-expanded')).toBe('true')
    expect(scope.querySelector('.workspace-app-title')?.nextElementSibling).toBe(mode('messaging').closest('[data-session-workspace-controls]'))
    mode('chat').click()
    await vi.waitFor(() => expect(mode('chat').getAttribute('aria-current')).toBe('true'))
    expect(chat).toHaveBeenCalledOnce()
    expect(doc.body.dataset.workspaceSurface).toBeUndefined()
    expect(mode('chat').closest('header')?.dataset.eworkNotesSession).toBe('original')
    button('[data-workspace-view-customize]').click()
    button('[aria-label="移除聊天"]').click()
    await vi.waitFor(() => expect(config.top).toEqual([null, null, null, null]))
  } finally {
    bounds.mockRestore()
    editor()
    controls()
    rail.dispose()
    await win.happyDOM.abort()
  }
})

it('publishes into the home tray, both slot pickers and account-scoped storage', async () => {
  const win = new Window({url: 'https://odyssey.test/'})
  const doc = win.document as unknown as Document
  const owner = doc.defaultView!
  // The top bar editor places its chooser below the rendered slot strip.
  const bounds = vi.spyOn(owner.HTMLElement.prototype, 'getBoundingClientRect')
    .mockReturnValue(new owner.DOMRect(0, 0, 600, 32))
  doc.body.innerHTML = `<div class="pI_x6G_centerCol"><main class="wSkVaW_root" data-odyssey-page="home">
    <div class="wSkVaW_composerHero"><div class="uV2eYG_card"></div></div></main></div>
    <aside data-dsh-sidebar-root data-dsh-sidebar-wide="false"><div class="hHd-Xa_newSessionGroup"></div></aside>`
  const id = 'factory-app-45dd3841-6402-42e5-b35c-01868e8c34ce'
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M4 4h16v16H4z"/></svg>'
  const published = { id, name: '投资研究资料整理', description: '本地测试', icon: 'data:image/svg+xml,' + encodeURIComponent(svg) }
  const open = vi.fn()
  let saved = normalizeNavigationShortcuts({ side: [], top: [] })
  setFactoryProfile('account-one', owner)
  const home = mountHomeAppShortcuts(doc, open)
  const nav = mountNavigationShortcuts(doc, { read: () => saved, save: next => { saved = next; return true }, open })
  const top = mountSessionWorkspaceViewShortcuts(doc, () => {}, open)
  const editor = mountWorkspaceViewCustomization(doc)
  const factoryButton = () => doc.querySelector<HTMLButtonElement>(`[data-home-app="${id}"]`)!
  try {
    expect(doc.querySelector('[data-home-app-shortcuts] > [data-home-app=app-factory]')?.getAttribute('aria-label')).toBe('创建新应用')
    writeFactoryApp(published)
    await vi.waitFor(() => expect(factoryButton()).not.toBeNull())
    const homeButton = factoryButton()
    expect(homeButton.getAttribute('aria-label')).toBe(published.name)
    expect(homeButton.closest('.home-app-page')?.parentElement?.nextElementSibling?.getAttribute('data-home-app-page')).toBe('next')
    const nextPage = doc.querySelector<HTMLButtonElement>('[data-home-app-page=next]')!
    while (homeButton.closest('[inert]') && !nextPage.disabled) nextPage.click()
    expect(homeButton.closest('[inert]')).toBeNull()
    expect(homeButton.style.getPropertyValue('--home-app-icon')).toContain('data:image/svg+xml,')
    homeButton.click()
    await Promise.resolve()
    expect(open).toHaveBeenCalledWith(id, expect.anything())

    nav.pinSidebar(id)
    expect(doc.querySelector(`[data-navigation-app="${id}"]`)?.getAttribute('aria-label')).toBe(published.name)
    doc.querySelector<HTMLButtonElement>('.eb-workspace-toggle')!.click()
    doc.querySelector<HTMLButtonElement>('[data-workspace-view-customize]')!.click()
    doc.querySelector<HTMLButtonElement>(`.workspace-view-palette [data-workspace-editor-app="${id}"]`)!.click()
    doc.querySelector<HTMLButtonElement>('[data-workspace-editor-slot="0"] > button')!.click()
    expect(saved.top[0]).toBe(id)
    expect(normalizeNavigationShortcuts(saved).side[0]).toBe(id)
    await vi.waitFor(() => expect(doc.querySelector(`[data-workspace-native-view="${id}"]`)?.textContent).toBe(published.name))
    writeFactoryApp({ ...published, name: '更新名称' })
    expect(listFactoryApps()).toHaveLength(1)
    expect(factoryButton().getAttribute('aria-label')).toBe('更新名称')
    doc.querySelector<HTMLButtonElement>(`[data-workspace-native-view="${id}"]`)!.click()
    await Promise.resolve()
    expect(open.mock.calls.filter(([app]) => app === id)).toHaveLength(2)

    const malformed = { ...published, id: 'factory-app-invalid' }
    expect(() => writeFactoryApp(malformed)).toThrow()
    expect(normalizeNavigationShortcuts({ top: [malformed.id], side: [malformed.id] }).top[0]).toBeNull()
    expect(() => writeFactoryApp({ ...published, icon: 'data:image/svg+xml,' + encodeURIComponent(svg.replace('<path', '<path onload="alert(1)"')) })).toThrow()
    setFactoryProfile('account-two', owner)
    expect(factoryButton()).toBeNull()
    setFactoryProfile('account-one', owner)
    expect(factoryButton().getAttribute('aria-label')).toBe('更新名称')
  } finally {
    editor(); top(); nav.dispose(); home()
    bounds.mockRestore()
    setFactoryProfile(null, owner)
    await win.happyDOM.abort()
  }
})

it('reuses one native mode switcher on published apps and preserves the owning conversation', async () => {
  const win = new Window({url: 'https://odyssey.test/'})
  const doc = win.document as unknown as Document
  const w = doc.defaultView!
  const first = 'factory-app-12345678-0000-4000-8000-000000000001'
  const second = 'factory-app-12345678-0000-4000-8000-000000000002'
  const icon = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><circle cx="8" cy="8" r="5"/></svg>')
  doc.body.innerHTML = `<aside data-dsh-sidebar-root><div class="hHd-Xa_newSessionGroup"></div></aside>
    <main class="pI_x6G_centerCol"><div class="wSkVaW_root" hidden><header data-srb-session-header data-ework-notes-session="old"><div data-srb-tabs></div></header></div>
    <article class="wSkVaW_root" data-odyssey-page="home"></article></main>
    <section><header class="workspace-app-topbar" id="published"><div class="workspace-app-title"></div><button id="manage">管理</button></header></section>`
  const header = doc.querySelector<HTMLElement>('#published')!
  const resident = doc.querySelector<HTMLElement>('article')!
  const button = (selector: string) => doc.querySelector<HTMLButtonElement>(selector)!
  const mode = (id: string) => button(`[data-workspace-native-view="${id}"]`)
  const notifySurface = () => doc.dispatchEvent(new w.Event('sherlock:workspace-surface-change'))
  const enter = (id: string) => {
    doc.body.dataset.workspaceSurface = 'app-factory'
    doc.body.dataset.appFactoryAppId = id
    header.dataset.workspaceAppView = id
    notifySurface()
  }
  const reveal = () => {
    delete doc.body.dataset.workspaceSurface
    delete doc.body.dataset.appFactoryAppId
    delete header.dataset.workspaceAppView
    notifySurface()
  }
  const open = vi.fn((app: string, _signal: AbortSignal, _sessionId?: string) => {
    if (app === first || app === second) enter(app)
    else reveal()
  })
  setFactoryProfile('published-modes', w)
  writeFactoryApp({id:first, name:'报价', icon, description:''})
  writeFactoryApp({id:second, name:'清单', icon, description:''})
  let prefs = normalizeNavigationShortcuts({top:[first, null, 'research', second]})
  const nav = mountNavigationShortcuts(doc, {read:() => prefs, save: next => {prefs = next; return true}, open})
  const top = mountSessionWorkspaceViewShortcuts(doc, reveal, open)
  const editor = mountWorkspaceViewCustomization(doc)
  const bounds = vi.spyOn(w.HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new w.DOMRect(0, 0, 560, 32))
  try {
    const controls = doc.querySelector<HTMLElement>('[data-session-workspace-controls]')!
    const toggle = button('.eb-workspace-toggle')
    toggle.click()
    mode(first).click()
    await vi.waitFor(() => expect(header.querySelector('.eb-workspace-controls')).toBe(controls))
    expect(header.firstElementChild?.nextElementSibling).toBe(controls)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(mode(first).getAttribute('aria-current')).toBe('true')
    expect(open).toHaveBeenLastCalledWith(first, expect.anything(), undefined)
    mode(first).click()
    expect(open).toHaveBeenCalledTimes(1)
    mode(second).click()
    await vi.waitFor(() => expect(mode(second).getAttribute('aria-current')).toBe('true'))
    expect(toggle.getAttribute('aria-expanded')).toBe('true')

    const edit = button('[data-workspace-view-customize]')
    edit.click()
    const storedSlot = button('[data-workspace-editor-slot="3"] > button')
    expect(storedSlot.dataset.workspaceEditorApp).toBe(second)
    storedSlot.click()
    button('[data-workspace-editor-slot="1"] > button').click()
    expect(prefs.top).toEqual([first, second, 'research', null])
    edit.click()
    writeFactoryApp({id:second, name:'更新后的清单', icon, description:''})
    await vi.waitFor(() => expect(mode(second).getAttribute('aria-label')).toBe('切换到更新后的清单'))
    controls.dispatchEvent(new w.KeyboardEvent('keydown', {key:'Escape', bubbles:true}))
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(controls.querySelector<HTMLElement>('nav')?.inert).toBe(true)
    expect(doc.activeElement).toBe(toggle)
    toggle.click()
    mode('chat').click()
    await vi.waitFor(() => expect(controls.parentElement?.classList.contains('workspace-home-topbar')).toBe(true))
    expect(open).toHaveBeenLastCalledWith('new-chat', expect.anything(), undefined)

    // Published apps keep their owning conversation. Project shortcuts open a launcher.
    resident.dataset.odysseyPage = 'conversation'
    resident.innerHTML = `<header data-srb-session-header data-ework-notes-session="session-a"><div data-srb-tabs>
      <button data-conversation-view-id="chat" aria-selected="true"></button><button data-conversation-view-id="research"></button></div></header>`
    const research = vi.fn()
    button('[data-conversation-view-id=research]').addEventListener('click', research)
    await vi.waitFor(() => expect(controls.parentElement?.dataset.eworkNotesSession).toBe('session-a'))
    if (toggle.getAttribute('aria-expanded') === 'false') toggle.click()
    mode(first).click()
    await vi.waitFor(() => expect(controls.parentElement).toBe(header))
    expect(open).toHaveBeenLastCalledWith(first, expect.anything(), 'session-a')
    mode(second).click()
    await vi.waitFor(() => expect(mode(second).getAttribute('aria-current')).toBe('true'))
    expect(open).toHaveBeenLastCalledWith(second, expect.anything(), 'session-a')
    mode('research').click()
    await vi.waitFor(() => expect(open).toHaveBeenLastCalledWith('research', expect.anything(), 'session-a'))
    expect(research).not.toHaveBeenCalled()
  } finally {
    bounds.mockRestore()
    editor(); top(); nav.dispose()
    setFactoryProfile(null, w)
    await win.happyDOM.abort()
  }
})

it('uses only the visible management conversation for the app title after switching or starting over', async () => {
  const win = new Window({ url: 'https://odyssey.test/' })
  const doc = win.document as unknown as Document
  doc.body.innerHTML = `<main class="pI_x6G_centerCol"><article class="wSkVaW_root">
    <header data-srb-session-header data-ework-notes-session="old">
      <button class="wSkVaW_crumbCurrent">之前打开的插件会话</button>
    </header></article></main>
    <section data-workspace-surface="scheduled"><header class="workspace-app-topbar">定时任务</header></section>
    <section data-workspace-surface="integrations"><header class="workspace-app-topbar">插件</header></section>
    <section data-workspace-surface="knowledge"><header class="workspace-app-topbar">知识库</header></section>
    <section data-workspace-surface="browser"><header class="workspace-app-topbar">浏览器</header></section>`
  const { dataset } = doc.body
  Object.assign(dataset, { sessionWorkspaceSwitch: 'old', workspaceSurface: 'scheduled',
    eworkResidentChatMode: 'integrations', eworkManagedChatTitle: '之前打开的插件会话' })
  const dispose = mountSessionWorkspaceViewShortcuts(doc, () => {})
  const title = () => doc.querySelector('[data-workspace-session-title]')?.textContent
  try {
    expect(title()).toBeUndefined()
    dataset.eworkResidentChatMode = 'scheduled'
    dataset.eworkManagedChatTitle = '检查计划'
    await vi.waitFor(() => expect(title()).toBe('检查计划'))
    delete dataset.eworkManagedChatTitle
    await vi.waitFor(() => expect(title()).toBeUndefined())
    dataset.workspaceSurface = dataset.eworkResidentChatMode = 'integrations'
    dataset.eworkManagedChatTitle = '检查插件'
    await vi.waitFor(() => expect(title()).toBe('检查插件'))
    expect(doc.querySelector('[data-workspace-surface=scheduled] [data-workspace-session-title]')).toBeNull()
    for (const surface of ['knowledge', 'browser']) {
      dataset.workspaceSurface = dataset.eworkResidentChatMode = surface
      dataset.eworkManagedChatTitle = '当前会话 ' + surface
      await vi.waitFor(() => expect(title()).toBe('当前会话 ' + surface))
      delete dataset.eworkManagedChatTitle
      await vi.waitFor(() => expect(title()).toBeUndefined())
    }
  } finally {
    dispose()
    await win.happyDOM.abort()
  }
})

it('opens each project welcome from the top bar and keeps switching without creating a session', async () => {
  const win = new Window({ url: 'https://odyssey.test/' })
  const doc = win.document as unknown as Document
  doc.body.innerHTML = `<main class="pI_x6G_centerCol"><article class="wSkVaW_root" data-odyssey-page="conversation">
    <header data-srb-session-header data-ework-notes-session="existing"><button class="wSkVaW_crumbCurrent">原有会话 · 行业研究</button><div data-srb-tabs>
      <button data-conversation-view-id="chat" aria-selected="true">对话</button><button data-conversation-view-id="notes">笔记</button>
    </div></header></article></main>`
  const resident = doc.querySelector<HTMLElement>('article')!
  const nativeNote = vi.fn(), chat = vi.fn(), create = vi.fn(async () => {})
  resident.querySelector('[data-conversation-view-id=notes]')!.addEventListener('click', nativeNote)
  resident.querySelector('[data-conversation-view-id=chat]')!.addEventListener('click', chat)
  const host = new WorkspaceSurfaceHost(doc)
  const welcome = mountWorkspaceAppWelcome(doc, host, { create, flush: async () => {} })
  const open = vi.fn((app: string, _signal: AbortSignal, sessionId?: string) => welcome.open(app as WorkspaceWelcomeApp, sessionId))
  const shortcuts = mountNavigationShortcuts(doc, {
    read: () => ({ top: ['note', 'spreadsheet', 'presentation', 'research'] }), save: () => true, open
  })
  const top = mountSessionWorkspaceViewShortcuts(doc, () => host.revealConversation(), open)
  const button = (selector: string) => doc.querySelector<HTMLButtonElement>(selector)!
  const mode = (view: string) => button(`[data-workspace-native-view="${view}"]`)
  try {
    button('.eb-workspace-toggle').click()
    for (const [view, app] of [['notes', 'note'], ['spreadsheet', 'spreadsheet'], ['presentation', 'presentation'], ['research', 'research']] as const) {
      mode(view).click()
      await vi.waitFor(() => expect(mode(view).getAttribute('aria-current')).toBe('true'))
      expect(mode(view).closest('[data-workspace-welcome-view]')?.getAttribute('data-workspace-welcome-view')).toBe(view)
      const heading = doc.querySelector('[data-workspace-welcome-view] [data-workspace-session-title]')
      expect(heading?.textContent).toBe('原有会话 · 行业研究')
      expect(doc.querySelector('#ew-app-welcome-title')?.textContent).toContain('在「原有会话 · 行业研究」中添加')
      expect(heading?.querySelector('i[aria-hidden=true]')).not.toBeNull()
      expect(heading?.closest<HTMLElement>('.ew-app-welcome')?.style.getPropertyValue('--ew-app-welcome-glyph')).toBe(navigationAppIcon(app))
      expect(button('.eb-workspace-toggle').getAttribute('aria-expanded')).toBe('true')
      expect(host.current()).toEqual({ surface: 'app-welcome', route: app })
      expect(open).toHaveBeenLastCalledWith(app, expect.anything(), 'existing')
    }
    resident.querySelector('.wSkVaW_crumbCurrent')!.firstChild!.nodeValue = '重命名后的会话'
    await vi.waitFor(() => expect(doc.querySelector('[data-workspace-session-title]')?.textContent).toBe('重命名后的会话'))
    button('[data-workspace-app-recent]').click()
    await vi.waitFor(() => expect(doc.querySelector('#ew-app-welcome-recent header [data-workspace-session-title]')?.textContent).toBe('重命名后的会话'))
    button('[data-workspace-app-back]').click()
    await vi.waitFor(() => expect(doc.querySelector('[data-workspace-welcome-view] [data-workspace-session-title]')?.textContent).toBe('重命名后的会话'))
    mode('research').click()
    expect(open).toHaveBeenCalledTimes(4)
    expect(nativeNote).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
    mode('chat').click()
    expect(chat).toHaveBeenCalledOnce()
    expect(host.current()).toBeUndefined()

    welcome.open('note')
    await vi.waitFor(() => expect(mode('notes').getAttribute('aria-current')).toBe('true'))
    expect(doc.querySelector('[data-workspace-session-title]')).toBeNull()
    expect(doc.querySelector('#ew-app-welcome-title')?.textContent).toBe('开始撰写笔记')
    mode('spreadsheet').click()
    await vi.waitFor(() => expect(mode('spreadsheet').getAttribute('aria-current')).toBe('true'))
    expect(open).toHaveBeenLastCalledWith('spreadsheet', expect.anything(), undefined)
    expect(mode('chat').textContent).toBe('工作')
    mode('chat').click()
    expect(host.current()).toBeUndefined()

    resident.dataset.odysseyPage = 'home'
    resident.replaceChildren()
    await vi.waitFor(() => expect(resident.contains(mode('notes'))).toBe(true))
    mode('notes').click()
    await vi.waitFor(() => expect(host.current()?.route).toBe('note'))
    await vi.waitFor(() => expect(mode('notes').getAttribute('aria-current')).toBe('true'))
    expect(doc.querySelector('[data-workspace-session-title]')?.textContent).toBe('新工作')
    win.dispatchEvent(new win.CustomEvent('sherlock:pending-conversation-created', { detail: { sessionId: 'first-chat' } }))
    expect(doc.body.dataset.workspaceWelcomeSession).toBe('first-chat')
    expect(host.current()?.route).toBe('note')
    mode('chat').click()
    expect(host.current()).toBeUndefined()
    expect(open).toHaveBeenCalledTimes(6)
    expect(open).toHaveBeenLastCalledWith('note', expect.anything(), undefined)
    expect(create).not.toHaveBeenCalled()
  } finally {
    top(); shortcuts.dispose(); welcome.dispose(); host.dispose()
    await win.happyDOM.abort()
  }
})

it('leaves shortcut geometry alone while conversation content streams', async () => {
  const win = new Window()
  const doc = win.document as unknown as Document
  doc.body.innerHTML = '<aside data-dsh-sidebar-root data-dsh-sidebar-wide="true"><div class="hHd-Xa_newSessionGroup"></div></aside><main id="chat-flow"></main>'
  const manager = mountNavigationShortcuts(doc, { read: () => defaultNavigationShortcuts, save: () => true, open: () => {} })
  const rail = doc.querySelector('[data-navigation-rail]')!
  const reads = vi.spyOn(doc.defaultView!, 'getComputedStyle')
  try {
    await win.happyDOM.waitUntilComplete()
    reads.mockClear()
    const turn = doc.createElement('div'); turn.textContent = '正在恢复会话'
    doc.getElementById('chat-flow')!.append(turn)
    turn.setAttribute('aria-hidden', 'false')
    await win.happyDOM.waitUntilComplete()
    expect(reads.mock.calls.filter(([element]) => element === rail)).toHaveLength(0)
    expect(rail.isConnected).toBe(true)
  } finally { manager.dispose(); reads.mockRestore(); await win.happyDOM.abort() }
})

it('keeps the Cyclops launcher out of both customizable navigation regions', () => {
  const config = normalizeNavigationShortcuts({
    side: ['odyssey-cyclops', 'browser'], top: ['odyssey-cyclops', 'messaging']
  })
  expect(config.side).not.toContain('odyssey-cyclops')
  expect(config.top).not.toContain('odyssey-cyclops')
})

it('uses Home in both layouts even if a legacy chat or workspace shortcut was pinned', async () => {
  const win = new Window()
  const doc = win.document as unknown as Document
  const open = vi.fn()
  doc.body.innerHTML = `<aside data-dsh-sidebar-root data-dsh-sidebar-wide="true">
    <header><button data-sidebar-session-view></button><button data-sidebar-session-search></button></header>
    <div class="hHd-Xa_newSessionGroup"><button data-sidebar-home></button><span class="st-more-zone"><button class="st-more"></button></span></div>
    </aside><main class="pI_x6G_centerCol"><div class="wSkVaW_root" data-odyssey-page="home"></div></main>`
  const manager = mountNavigationShortcuts(doc, {
    read:()=>({side:['browser','new-workspace','new-chat','research']}),save:()=>true,open
  })
  try {
    const home = doc.querySelector('[data-sidebar-home]')!
    expect(home.getAttribute('aria-pressed')).toBe('true')
    const removed = '[data-sidebar-creation],[data-sidebar-create],[data-navigation-app=new-workspace],[data-navigation-app=new-chat]'
    expect(doc.querySelector(removed)).toBeNull()
    doc.querySelector('aside')!.setAttribute('data-dsh-sidebar-wide','false')
    await vi.waitFor(() => expect(manager.visibleSidebar()).toEqual(['browser','research']))
    manager.pinSidebar('new-chat')
    expect(doc.querySelector(removed)).toBeNull()
    doc.body.dataset.workspaceSurface = 'browser'
    await vi.waitFor(() => expect(doc.documentElement.dataset.sidebarFilter).toBe('browser'))
    expect(doc.querySelector(removed)).toBeNull()
    doc.querySelector('aside')!.setAttribute('data-dsh-sidebar-wide','true')
    await vi.waitFor(() => expect(manager.visibleSidebar()).toEqual([]))
    expect(doc.querySelector(removed)).toBeNull()
    expect(open).not.toHaveBeenCalled()
  } finally { manager.dispose(); await win.happyDOM.close() }
  expect(doc.querySelector('[data-sidebar-creation]')).toBeNull()
})

it('opens a fresh app home from the current document toolbar without inheriting or changing its session', async () => {
  const win = new Window({ url: 'https://odyssey.test/' })
  const doc = win.document as unknown as Document
  doc.body.innerHTML = `<main class="pI_x6G_centerCol"><article class="wSkVaW_root" data-odyssey-page="conversation">
    <header data-srb-session-header data-ework-notes-session="original"><button class="wSkVaW_crumbCurrent">保留原稿</button>
      <div data-srb-utilities><button>锁定</button></div><div data-srb-tabs><button aria-selected="true" data-conversation-view-id="chat"></button></div>
    </header></article></main><aside id="odyssey-right-workspace-panel"><button>新建标签页</button></aside>`
  const host = new WorkspaceSurfaceHost(doc)
  const create = vi.fn(async () => {})
  const welcome = mountWorkspaceAppWelcome(doc, host, { create, flush: async () => {} })
  const open = vi.fn((app: string) => welcome.open(app as WorkspaceWelcomeApp))
  const shortcuts = mountNavigationShortcuts(doc, { read: () => ({}), save: () => true, open })
  const dispose = mountSessionWorkspaceViewShortcuts(doc, () => host.revealConversation(), vi.fn(),
    app => shortcuts.openSidebar(app as WorkspaceWelcomeApp))
  const tab = doc.querySelector<HTMLElement>('[data-conversation-view-id]')!
  const current = () => doc.querySelector<HTMLButtonElement>('[data-workspace-new-session]')
  try {
    expect(current()).toBeNull()
    for (const app of ['research', 'note', 'spreadsheet', 'presentation'] as const) {
      tab.dataset.conversationViewId = app === 'note' ? 'notes' : app
      tab.setAttribute('aria-selected', 'true')
      await vi.waitFor(() => expect(current()?.dataset.workspaceNewSession).toBe(app))
      expect(current()?.parentElement?.hasAttribute('data-srb-utilities')).toBe(true)
      expect(doc.querySelectorAll('[data-workspace-new-session]')).toHaveLength(1)
      current()!.click()
      await vi.waitFor(() => expect(current()).toBeNull())
      expect(open).toHaveBeenLastCalledWith(app, expect.anything(), 'side')
      expect(doc.body.dataset.workspaceWelcomeApp).toBe(app)
      expect(doc.body.dataset.workspaceWelcomeSession).toBeUndefined()
      expect(doc.querySelector('[data-workspace-session-title]')).toBeNull()
      expect(doc.querySelector('.wSkVaW_crumbCurrent')?.textContent).toBe('保留原稿')
      tab.dataset.conversationViewId = 'chat'
      welcome.reset()
    }
    expect(create).not.toHaveBeenCalled()
    expect(doc.querySelectorAll('aside button')).toHaveLength(1)
  } finally {
    dispose()
    shortcuts.dispose()
    welcome.dispose()
    await win.happyDOM.abort()
  }
})

it('shows one center New button on a detail or a real app chat, never on an empty home', async () => {
  const win = new Window()
  const doc = win.document as unknown as Document
  const start = vi.fn()
  const dispose = mountSessionWorkspaceViewShortcuts(doc, vi.fn(), undefined, start)
  const { dataset } = doc.body
  const button = () => doc.querySelector<HTMLButtonElement>('header [data-workspace-new-session]')
  try {
    for (const surface of ['integrations', 'scheduled', 'knowledge', 'messaging']) {
      dataset.workspaceSurface = surface
      doc.body.innerHTML = `<section data-workspace-surface="${surface}"><header class="workspace-app-topbar"></header></section>`
      expect(button()).toBeNull()
      dataset.eworkActiveConversationMode = surface
      await vi.waitFor(() => expect(button()?.dataset.workspaceNewSession).toBe(surface))
      button()?.click()
      expect(start).toHaveBeenLastCalledWith(surface)
      delete dataset.eworkActiveConversationMode
      await vi.waitFor(() => expect(button()).toBeNull())
      if (surface === 'integrations' || surface === 'scheduled') {
        doc.querySelector('header')!.innerHTML = '<button data-workspace-origin-back></button>'
        await vi.waitFor(() => expect(button()).not.toBeNull())
        doc.querySelector('[data-workspace-origin-back]')!.remove()
        await vi.waitFor(() => expect(button()).toBeNull())
      }
    }
  } finally {
    dispose()
    await win.happyDOM.abort()
  }
})

it.each(['recent', 'directory', 'board'])('keeps Home selected through successive %s opens until deliberate app navigation', async origin => {
  const win = new Window()
  const doc = win.document as unknown as Document
  doc.body.innerHTML = `<aside data-dsh-sidebar-root data-dsh-sidebar-wide="false">
    <div class="hHd-Xa_newSessionGroup"><button data-sidebar-home></button><span class="st-more-zone"><button class="st-more"></button></span></div>
    <button data-recent-key="session:one"><span>Note</span></button><button class="srb-board-title">Board</button>
  </aside><main class="pI_x6G_centerCol"><div class="wSkVaW_root" data-odyssey-page="home"></div></main>`
  const manager = mountNavigationShortcuts(doc, {read: () => ({side:['research', 'spreadsheet']}), save: () => true, open: vi.fn()})
  const resident = doc.querySelector<HTMLElement>('[data-odyssey-page]')!
  const select = () => {
    if (origin === 'directory') doc.dispatchEvent(new win.Event('sherlock:history-session-selected') as unknown as Event)
    else doc.querySelector<HTMLElement>(origin === 'recent' ? '[data-recent-key] span' : '.srb-board-title')!.click()
  }
  const home = doc.querySelector('[data-sidebar-home]')!
  const changes: string[] = []
  doc.addEventListener('sherlock:sidebar-filter', () => changes.push(doc.documentElement.dataset.sidebarFilter ?? ''))
  try {
    doc.documentElement.setAttribute('data-workspace-mode-navigation', '')
    select()
    resident.dataset.odysseyPage = 'research'
    await win.happyDOM.waitUntilComplete()
    select()
    doc.body.dataset.workspaceSurface = 'image-factory'
    await win.happyDOM.waitUntilComplete()
    select()
    delete doc.body.dataset.workspaceSurface
    resident.dataset.odysseyPage = 'spreadsheet'
    await win.happyDOM.waitUntilComplete()
    expect(changes).toEqual([])
    expect(home.getAttribute('aria-pressed')).toBe('true')
    expect(doc.querySelector('[data-navigation-overflow-active],[data-navigation-rail] [aria-pressed=true]')).toBeNull()
    doc.querySelector<HTMLButtonElement>('[data-navigation-app=research]')!.click()
    resident.dataset.odysseyPage = 'research'
    await vi.waitFor(() => expect(doc.documentElement.dataset.sidebarFilter).toBe('research'))
    select()
    await win.happyDOM.waitUntilComplete()
    expect(home.getAttribute('aria-pressed')).toBe('false')
    expect(doc.documentElement.dataset.sidebarFilter).toBe('research')
    resident.dataset.odysseyPage = 'home'
    await vi.waitFor(() => expect(doc.documentElement.dataset.sidebarFilter).toBeUndefined())
    select()
    resident.dataset.odysseyPage = 'spreadsheet'
    await win.happyDOM.waitUntilComplete()
    expect(doc.documentElement.dataset.sidebarFilter).toBeUndefined()
    doc.documentElement.setAttribute('data-workspace-mode-navigation', '')
    await vi.waitFor(() => expect(doc.documentElement.dataset.sidebarFilter).toBe('spreadsheet'))
  } finally { manager.dispose(); await win.happyDOM.close() }
})

it('shows Troy once without adding it to the personal catalog or overwriting a legacy listing',()=>{
  const win = new Window({url:'https://odyssey.test/'})
  const owner = (win.document as unknown as Document).defaultView!
  try {
    setFactoryProfile('original',owner)
    expect(listFactoryApps()).toEqual([])
    const builtin=listWorkspaceApps().find(app=>app.id===troyAppId)!
    expect(builtin.name).toBe('保卫特洛伊')
    writeFactoryApp({...builtin,name:'旧版特洛伊',icon:'data:image/svg+xml,'+encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M4 4h16v16H4z"/></svg>')})
    expect(listWorkspaceApps().filter(app=>app.id===troyAppId)).toEqual([builtin])
    expect(listFactoryApps().map(app=>app.name)).toEqual(['旧版特洛伊'])
    setFactoryProfile('fresh',owner)
    const office = listWorkspaceApps().find(app => app.id === digitalEfundAppId)!
    expect(office.name).toBe('易方达小镇')
    expect(listWorkspaceApps()).toEqual([builtin,office])
    expect(listFactoryApps()).toEqual([])
  } finally {
    setFactoryProfile(null,owner)
    win.close()
  }
})
