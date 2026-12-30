import { readSidebarViewMode, sidebarViewKey } from '../shared/sidebar-session-storage.mjs'
import { digitalEfundAppId } from '../shared/builtin-workspace-apps'
import type { SidebarSearchResult } from './sidebar-session-search'

// Hovering another application uses the same view as the visible rail.
export function switcherOrder(rail: HTMLElement) {
  return rail.dataset.sidebarSessionOrder || readSidebarViewMode(rail.ownerDocument.defaultView!, sidebarViewKey())
}

export const sidebarSessionSwitcherMotionCss = `
  .ework-session-switcher > nav {
    translate: 0 0;
    opacity: 1;
    transition: translate 210ms cubic-bezier(0.2, 0.7, 0.25, 1), opacity 180ms ease-out;
  }
  .ework-session-switcher[data-switcher-closing] > nav {
    translate: -18px 0;
    opacity: 0;
    transition: translate 170ms ease-in, opacity 150ms ease-in;
  }
  @starting-style {
    .ework-session-switcher:not([data-switcher-closing]) > nav {
      translate: -18px 0;
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .ework-session-switcher > nav, .ework-session-switcher[data-switcher-closing] > nav {
      translate: none;
      transition: none;
    }
  }
`

type SwitcherRow = Pick<SidebarSearchResult, 'key' | 'title' | 'sessionId'> &
  Partial<Pick<SidebarSearchResult, 'area' | 'boardId'>> & { running?: boolean; unread?: number }
export type SwitcherGroup<Row extends SwitcherRow = SidebarSearchResult & { running?: boolean }> = { key: string; title: string; rows: Row[] }
export type SwitcherActivitySlot = { host: HTMLElement; key: string; boardSessionId?: string }
export type SwitcherRowSlot = { host: HTMLElement; key: string }
type SwitcherSource<Row extends SwitcherRow> = {
  recentRows?(english: boolean): Row[] | undefined
  navigate?(row: Row): boolean
  groups?(english: boolean): SwitcherGroup<Row>[]
  current(): string | null | undefined
  setActivitySlots?(slots: SwitcherActivitySlot[]): void
  setRowSlots?(slots: SwitcherRowSlot[]): void
  subscribe(refresh: () => void): () => void
  open(result: Row): Promise<void>
  showError?(error: unknown): void
  empty?(english: boolean): string
}

export function mountSidebarSessionSwitcher<Row extends SwitcherRow>(sidebar: HTMLElement, source: SwitcherSource<Row>, kind: 'home' | 'messaging' | import('../shared/navigation-shortcuts').NavigationApp = 'home') {
  const doc = sidebar.ownerDocument, win = doc.defaultView!
  if (!doc.getElementById('ework-session-switcher-motion')) {
    const style = doc.createElement('style')
    style.id = 'ework-session-switcher-motion'
    style.textContent = sidebarSessionSwitcherMotionCss
    doc.head.append(style)
  }
  const panel = doc.createElement('div'), list = doc.createElement('nav')
  const messaging = kind === 'messaging'
  const app = !messaging && kind !== 'home' ? kind : undefined
  panel.id = messaging ? 'ework-messaging-session-switcher' : 'ework-sidebar-session-switcher' + (app ? '-' + app : '')
  panel.className = 'ework-session-switcher'
  panel.popover = 'manual'
  panel.append(list)
  let home: HTMLButtonElement | null = null
  let openTimer = 0, closeTimer = 0, off: (() => void) | undefined, signature = ''
  let revealedSelection = ''
  let opening = false
  let exit: Promise<unknown> | undefined
  const collapsedGroups = new Set<string>()
  const showAllRows = new Set<string>()
  const english = () => doc.documentElement.dataset.odysseyLocale === 'en'
  const controls = () => [...list.querySelectorAll<HTMLButtonElement>('button')]
  const inside = (node: EventTarget | null) => node instanceof win.Node && (home?.contains(node) || panel.contains(node))
  const button = (text: string, key: string) => {
    const el = doc.createElement('button')
    el.type = 'button'; el.textContent = text; el.dataset.key = key
    return el
  }
  function cancelTimers() { win.clearTimeout(openTimer); win.clearTimeout(closeTimer) }
  function removePanel() {
    cancelTimers()
    exit = undefined
    off?.(); off = undefined
    if (panel.isConnected) {
      source.setActivitySlots?.([])
      source.setRowSlots?.([])
    }
    panel.remove()
    panel.inert = false
    delete panel.dataset.switcherClosing
    if (home?.getAttribute('aria-expanded') === 'true') home.setAttribute('aria-expanded', 'false')
    showAllRows.clear()
    signature = ''
  }
  function close() {
    cancelTimers()
    if (!panel.isConnected || panel.inert) return
    off?.(); off = undefined
    panel.inert = true
    panel.dataset.switcherClosing = ''
    showAllRows.clear()
    home?.setAttribute('aria-expanded', 'false')
    const transitions = list.getAnimations?.()
    if (!transitions?.length) { removePanel(); return }
    const closing = Promise.allSettled(transitions.map(transition => transition.finished))
    exit = closing
    void closing.then(() => { if (exit === closing) removePanel() })
  }
  function render() {
    const en = english(), current = source.current()
    const recent = source.recentRows?.(en)
    const groups: SwitcherGroup<Row>[] = recent === undefined ? source.groups?.(en) ?? [] : recent.length ? [{
      key: 'recent', title: '', rows: recent
    }] : []
    const selectedGroup = current && groups.find(group => group.rows.some(row => row.sessionId === current))
    const selection = selectedGroup ? JSON.stringify([current, selectedGroup.key]) : ''
    if (selection !== revealedSelection && selectedGroup) collapsedGroups.delete(selectedGroup.key)
    revealedSelection = selection
    const next = JSON.stringify([en, current, groups.map(group => [
      group.key, group.title, group.rows.map(row => [row.key, row.title, row.sessionId, row.boardId, row.running, row.unread])
    ]), source.empty?.(en), [...collapsedGroups], [...showAllRows]])
    if (signature === next) return
    signature = next
    const focused = list.contains(doc.activeElement) && doc.activeElement instanceof win.HTMLElement ? doc.activeElement.dataset.key : undefined
    const top = list.scrollTop, fragment = doc.createDocumentFragment()
    const activitySlots: SwitcherActivitySlot[] = []
    const rowSlots: SwitcherRowSlot[] = []
    list.setAttribute('aria-label', messaging ? (en ? 'Switch chat conversation' : '切换聊天会话') :
      (en ? 'Switch conversation' : '切换会话'))
    for (const group of groups) {
      const section = doc.createElement('section'), rows = doc.createElement('div')
      const boardGroup = group.key === 'private' || group.key === 'shared'
      if (!recent && group.title) {
        const heading = doc.createElement('h3')
        const disclosure = button(group.title, 'group:' + group.key)
        rows.id = panel.id + '-rows-' + encodeURIComponent(group.key)
        rows.hidden = collapsedGroups.has(group.key)
        disclosure.dataset.uiPreserve = ''
        if (boardGroup) disclosure.dataset.boardGroup = group.key
        disclosure.setAttribute('aria-controls', rows.id)
        disclosure.setAttribute('aria-expanded', String(!rows.hidden))
        if (current && group.rows.some(row => row.sessionId === current)) disclosure.dataset.currentGroup = ''
        disclosure.onclick = () => {
          if (rows.hidden) collapsedGroups.delete(group.key)
          else collapsedGroups.add(group.key)
          render()
        }
        heading.append(disclosure)
        section.append(heading)
      }
      section.append(rows)
      fragment.append(section)
      if (rows.hidden) continue
      let shown = group.rows
      if (!recent && !showAllRows.has(group.key) && shown.length > 5) {
        const selected = current && shown.find(row => row.sessionId === current)
        shown = shown.slice(0, 5)
        if (selected && !shown.includes(selected)) shown[shown.length - 1] = selected
      }
      for (const row of shown) {
        const item = button(source.setRowSlots ? '' : row.title, row.key)
        item.dataset.uiPreserve = ''; item.title = row.title
        if (source.setRowSlots) {
          item.setAttribute('aria-label', row.title)
          rowSlots.push({ host: item, key: row.key })
        }
        if (row.unread) {
          item.setAttribute('aria-label', en ? `${row.title}, ${row.unread} unread` : `${row.title}，${row.unread} 条未读`)
        }
        if (row.unread && !source.setRowSlots) {
          const badge = doc.createElement('span')
          badge.className = 'ework-switcher-unread'
          badge.textContent = row.unread > 99 ? '99+' : String(row.unread)
          badge.setAttribute('aria-hidden', 'true')
          item.append(badge)
        }
        if (row.sessionId && (row.area === 'boards' || row.running)) {
          const host = doc.createElement('span')
          host.className = 'ework-switcher-activity'
          item.prepend(host)
          activitySlots.push({ host, key: row.key, boardSessionId: row.area === 'boards' ? row.sessionId : undefined })
        }
        if (row.sessionId && row.sessionId === current) item.setAttribute('aria-current', 'true')
        item.onclick = async event => {
          if (opening) return
          if (source.navigate?.(row)) {
            render()
            list.scrollTop = 0
            controls()[0]?.focus({ preventScroll: true })
            return
          }
          opening = true
          close()
          if (event.detail === 0) home?.focus({ preventScroll: true })
          try {
            await source.open(row)
            if (!messaging && !app) {
              doc.dispatchEvent(new win.CustomEvent('sherlock:search-session-opened', { detail: { sessionId: row.area === 'workspaces' ? row.sessionId : undefined } }))
            }
          } catch (error) { source.showError?.(error) }
          finally { opening = false }
        }
        rows.append(item)
      }
      if (!recent && group.rows.length > 5) {
        const more = showAllRows.has(group.key)
        const remaining = group.rows.length - 5
        const expandLabel = boardGroup
          ? (en ? `Show ${remaining} more ${remaining === 1 ? 'board' : 'boards'}` : `展开其余 ${remaining} 个看板`)
          : (en ? 'Show more' : '展开显示')
        const toggle = button(more ? (en ? 'Show less' : '收起') : expandLabel, 'expand:' + group.key)
        toggle.className = 'ework-switcher-more'
        toggle.setAttribute('aria-expanded', String(more))
        toggle.onclick = () => { if (more) showAllRows.delete(group.key); else showAllRows.add(group.key); render() }
        rows.append(toggle)
      }
    }
    if (!groups.length) {
      const empty = doc.createElement('p')
      empty.textContent = source.empty?.(en) ?? (en ? 'No conversations yet' : '暂无会话')
      fragment.append(empty)
    }
    list.replaceChildren(fragment)
    source.setActivitySlots?.(activitySlots)
    source.setRowSlots?.(rowSlots)
    if (focused) (controls().find(el => el.dataset.key === focused) ?? list).focus({ preventScroll: true })
    list.scrollTop = top
  }
  function show(focus: boolean) {
    cancelTimers()
    if (!home?.isConnected || sidebar.dataset.dshSidebarWide !== 'false' || opening ||
        doc.body.hasAttribute('data-navigation-editing') || doc.querySelector('dialog:modal')) return
    if (!panel.isConnected || panel.inert) {
      doc.dispatchEvent(new win.CustomEvent('sherlock:sidebar-switcher-opening', { detail: panel }))
      const newPanel = !panel.isConnected
      exit = undefined
      panel.inert = false
      delete panel.dataset.switcherClosing
      render()
      if (newPanel) {
        doc.body.append(panel)
        panel.showPopover()
        const selected = list.querySelector<HTMLElement>('[aria-current], [data-current-group][aria-expanded=false]')
        selected?.scrollIntoView({ block: 'nearest' })
      }
      home.setAttribute('aria-expanded', 'true')
      off = source.subscribe(render)
    }
    if (focus) (list.querySelector<HTMLElement>('[aria-current]') ??
      list.querySelector<HTMLElement>('[data-current-group]') ?? controls()[0] ?? list).focus()
  }
  function scheduleClose() {
    win.clearTimeout(closeTimer)
    win.clearTimeout(openTimer)
    closeTimer = win.setTimeout(() => {
      if (!panel.contains(doc.activeElement) || !doc.activeElement?.matches(':focus-visible')) close()
    }, 160)
  }
  function leave(event: PointerEvent) {
    home?.removeEventListener('pointermove', hover)
    if (inside(event.relatedTarget) || panel.dataset.browserProjected) return
    scheduleClose()
  }
  // The native browser reports whether the physical pointer is over either
  // window. A renderer pointerleave alone also fires on entry into its popup.
  panel.addEventListener('sherlock:switcher-hover', event => {
    if ((event as CustomEvent<boolean>).detail) cancelTimers()
    else scheduleClose()
  })
  function enter(event: PointerEvent) {
    // Removing the computer film can uncover a pin under a stationary mouse.
    // A real hover also delivers pointermove, without any extra delay.
    if (!panel.isConnected && doc.body.dataset.appFactoryProject === digitalEfundAppId) {
      home?.addEventListener('pointermove', hover, { once: true })
      return
    }
    hover(event)
  }
  function hover(event: PointerEvent) {
    if (event.pointerType === 'touch' || event.buttons) return
    cancelTimers()
    if (panel.inert) show(false)
    else if (!panel.isConnected) openTimer = win.setTimeout(() => show(false), 170)
  }
  function keydown(event: KeyboardEvent) {
    if (event.target === home && event.key === 'ArrowDown') {
      event.preventDefault(); show(true); return
    }
    if (!panel.isConnected || panel.inert) return
    if (event.key === 'Escape') {
      const restore = panel.contains(doc.activeElement)
      event.preventDefault(); event.stopPropagation(); close()
      if (restore) home?.focus({ preventScroll: true })
    } else if (panel.contains(event.target as Node) && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      const buttons = controls(), index = buttons.indexOf(doc.activeElement as HTMLButtonElement)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 :
        Math.max(0, Math.min(buttons.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))
      buttons[next]?.focus(); event.preventDefault()
    }
  }
  function bind() {
    const next = sidebar.dataset.dshSidebarWide === 'false'
      ? sidebar.querySelector<HTMLButtonElement>(app ? '[data-navigation-rail] > button[data-navigation-app="' + app + '"]:not([hidden])' : messaging ? 'button[data-messaging-entry]:not([hidden])' : 'button[data-sidebar-home]')
      : null
    if (next) {
      const hint = english() ? 'Press Down Arrow to switch conversations' : '按向下方向键切换会话'
      if (next.getAttribute('aria-description') !== hint) next.setAttribute('aria-description', hint)
    }
    if (next === home) return
    detach()
    home = next
    if (!home) return
    home.setAttribute('aria-expanded', 'false')
    home.setAttribute('aria-controls', panel.id)
    home.setAttribute('aria-keyshortcuts', 'ArrowDown')
    if (app || messaging) home.addEventListener('pointerdown', close)
    home.addEventListener('pointerenter', enter)
    home.addEventListener('pointerleave', leave)
    home.addEventListener('click', close)
  }
  function detach() {
    removePanel()
    if (!home) return
    home.removeEventListener('pointerdown', close)
    home.removeEventListener('pointerenter', enter)
    home.removeEventListener('pointermove', hover)
    home.removeEventListener('pointerleave', leave)
    home.removeEventListener('click', close)
    for (const name of ['aria-controls', 'aria-expanded', 'aria-keyshortcuts', 'aria-description']) home.removeAttribute(name)
    home = null
  }
  list.tabIndex = -1
  panel.addEventListener('pointerenter', cancelTimers)
  panel.addEventListener('pointerleave', leave)
  const lifetime = new win.AbortController(), options = { capture: true, signal: lifetime.signal }
  doc.addEventListener('sherlock:sidebar-switcher-opening', event => {
    if ((event as CustomEvent<HTMLElement>).detail !== panel) close()
  }, options)
  doc.addEventListener('pointerdown', event => { if (!inside(event.target)) close() }, options)
  doc.addEventListener('focusin', event => { if (!inside(event.target)) close() }, options)
  doc.addEventListener('keydown', keydown, options)
  win.addEventListener('blur', removePanel, { signal: lifetime.signal })
  const observer = new win.MutationObserver(records => {
    bind()
    if (panel.isConnected && !panel.inert && records.some(record => record.attributeName === 'data-odyssey-locale')) render()
  })
  observer.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-odyssey-locale'] })
  observer.observe(sidebar, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-dsh-sidebar-wide', 'data-navigation-app', 'hidden'] })
  bind()
  return () => { observer.disconnect(); lifetime.abort(); detach() }
}
