import type { ClientControl, ProjectApp } from '../shared/command-navigation'
import { openSidebarAppSession } from './sidebar-app-sessions'
import { findWorkspaceSession } from './workspace-view-shortcuts'
import { requestWorkspaceProjects } from './workspace-welcome'

type Control = ClientControl | ProjectApp | 'home'
type Panel = Extract<ClientControl, { kind: 'panel' }>['panel']
type Open = (app: ProjectApp | 'home' | 'knowledge' | 'plugin', page?: string) => Promise<void>
const tabSelectors = {
  work: '[data-odyssey-resident-conversation-tab]',
  files: '[data-odyssey-resident-files-tab]',
  knowledge: '[data-odyssey-panel-tab-id="sherlock-knowledge-library"]'
}
const searchInput = 'dialog.srb-session-search[open] input[type=search]'
const projectList = '#ew-app-welcome-recent:not([hidden])'
const titleKey = (value: string) => value.normalize('NFKC').trim().toLowerCase()

// Each step acknowledges a specific UI state. Never retry a toggle or choose
// a similarly named control when its owner is not mounted.
export async function runClientControl(doc: Document, action: Control, signal: AbortSignal, open: Open) {
  const win = doc.defaultView!
  const body = doc.body.dataset
  const rail = () => doc.querySelector<HTMLElement>('[data-dsh-sidebar-root]')
  const search = () => doc.querySelector<HTMLInputElement>(searchInput)
  const blocked = () => signal.aborted || !!doc.querySelector('.VOzbGW_overlay,dialog[open]:not(.srb-session-search)') ||
    (!!search() && (typeof action === 'string' || action.kind !== 'search' && action.kind !== 'close-search'))
  const wait = async (ready: () => boolean) => {
    const until = Date.now() + 2800
    while (!blocked()) {
      if (ready()) return true
      if (Date.now() >= until) break
      await new Promise(resolve => win.setTimeout(resolve, 35))
    }
    return false
  }
  const click = (node?: HTMLElement | null) => {
    if (blocked() || !node?.isConnected || node.matches(':disabled,[aria-disabled=true]') || node.closest('[hidden],[inert]')) return false
    node.click()
    return true
  }
  const panel = async (id: Panel, expanded: boolean) => {
    const button = () => id === 'left' ? rail()?.querySelector<HTMLButtonElement>('.hHd-Xa_toggle')
      : doc.querySelector<HTMLButtonElement>('[data-odyssey-panel-entry="' + id + '"]')
    const state = () => id === 'left' ? rail()?.dataset.dshSidebarWide : button()?.getAttribute('aria-expanded')
    const ready = () => state() === String(expanded)
    if (!await wait(() => state() === 'true' || state() === 'false')) return false
    return ready() || (click(button()) && wait(ready))
  }
  const onWelcome = (app: string) => body.workspaceSurface === 'app-welcome' && body.workspaceWelcomeApp === app && !body.workspaceWelcomeSession
  const closeList = () => !doc.querySelector(projectList) ||
    (click(doc.querySelector<HTMLElement>('[data-workspace-app-back]')) && wait(() => !doc.querySelector(projectList)))
  const showWelcome = async (app: ProjectApp) => {
    if (!onWelcome(app)) await open(app)
    if (!await wait(() => onWelcome(app))) return false
    return closeList()
  }
  if (blocked()) return false
  if (action === 'home') {
    await open('home')
    return wait(() => !body.workspaceSurface && !!rail()?.querySelector('[data-sidebar-home][aria-pressed=true]'))
  }
  if (typeof action === 'string') return showWelcome(action)
  switch (action.kind) {
    case 'panel': return panel(action.panel, action.open)
    case 'order': {
      if (!await panel('left', true)) return false
      const toggle = () => rail()?.querySelector<HTMLButtonElement>('[data-sidebar-session-view]')
      if (!await wait(() => !!toggle())) return false
      const ready = () => toggle()?.getAttribute('aria-pressed') === String(action.recent)
      return ready() || (click(toggle()) && wait(ready))
    }
    case 'tab': {
      if (!await panel('right', true)) return false
      const tab = () => doc.querySelector<HTMLElement>('.t8lSSG_panel:not(.t8lSSG_panelHidden) ' + tabSelectors[action.tab])
      const ready = () => tab()?.getAttribute('aria-selected') === 'true'
      if (!await wait(() => !!tab())) return false
      if (!ready()) tab()?.dispatchEvent(new win.Event('sherlock:command-panel-tab', { bubbles: true }))
      return wait(ready)
    }
    case 'close-search':
      search()?.closest('dialog')?.close()
      return !search()
    case 'search': {
      if (!search() && !click(rail()?.querySelector('[data-sidebar-session-search]'))) return false
      if (!await wait(() => !!search())) return false
      const field = search()!
      if (action.query) {
        field.value = action.query
        field.dispatchEvent(new win.Event('input', { bubbles: true }))
      }
      field.focus()
      return field.isConnected && (!action.query || field.value === action.query)
    }
    case 'plugin':
      await open('plugin', action.page)
      return wait(() => body.workspaceSurface === 'integrations' &&
        doc.querySelector<HTMLElement>('.ig-root')?.dataset.integrationPage === action.page)
    case 'knowledge':
      if (body.workspaceSurface !== 'knowledge') await open('knowledge')
      if (blocked() || body.workspaceSurface !== 'knowledge') return false
      doc.dispatchEvent(new win.CustomEvent('sherlock:knowledge-show-section', { detail: action.section }))
      return wait(() => body.workspaceSurface === 'knowledge' &&
        doc.querySelector<HTMLElement>('.knowledge-header-tabs [aria-current=page]')?.dataset.knowledgeSection === action.section)
    case 'recent-projects':
      return body.workspaceSurface === 'app-welcome' && (!!doc.querySelector(projectList) ||
        (click(doc.querySelector<HTMLElement>('[data-workspace-app-recent]')) && wait(() => !!doc.querySelector(projectList))))
    case 'project': {
      if (!await showWelcome(action.app)) return false
      const catalog = requestWorkspaceProjects(doc, action.app)
      if (!catalog || catalog.loading || blocked()) return false
      const matches = catalog.projects.filter(row => row.title && titleKey(row.title) === titleKey(action.title))
      const id = matches[0]?.id
      if (!id || matches.length !== 1) {
        click(doc.querySelector<HTMLElement>('[data-workspace-app-recent]'))
        return false
      }
      await openSidebarAppSession(doc, action.app, id)
      return wait(() => {
        const header = findWorkspaceSession(doc)
        if (header?.dataset.eworkNotesSession !== id) return false
        if (action.app === 'note' && body.workspaceSurface === 'notes') return true
        const mode = action.app === 'note' ? 'notes' : action.app
        return !body.workspaceSurface && (header.querySelector<HTMLElement>('[data-conversation-view-id][aria-selected=true]')?.dataset.conversationViewId === mode ||
          header.closest<HTMLElement>('[data-odyssey-page]')?.dataset.odysseyPage === mode)
      })
    }
    case 'back-to-welcome':
    case 'new-session': {
      if (body.workspaceSurface === 'app-welcome') {
        if (action.kind === 'back-to-welcome') return closeList()
        const app = body.workspaceWelcomeApp
        if (app === 'research' || app === 'note' || app === 'presentation' || app === 'spreadsheet') return showWelcome(app)
        return false
      }
      if (body.workspaceSurface === 'browser') {
        const before = body.browserActiveTab
        return click(doc.querySelector<HTMLElement>('.eb-tabs [data-action="new"]')) &&
          wait(() => !!body.browserActiveTab && body.browserActiveTab !== before)
      }
      if (body.workspaceSurface === 'image-factory') {
        return click(doc.querySelector<HTMLElement>('.if-task-add')) && wait(() => body.workspaceSurface === 'image-factory' &&
          !!doc.querySelector('.if-gallery') && !doc.querySelector('[data-image-canvas-session]'))
      }
      const button = doc.querySelector<HTMLButtonElement>('[data-workspace-new-session]')
      const app = button?.dataset.workspaceNewSession
      if (!app || !click(button)) return false
      return wait(() => onWelcome(app) || (body.workspaceSurface === app && body.eworkActiveConversationMode !== app && !button?.isConnected))
    }
  }
}
