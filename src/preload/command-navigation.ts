import type { ClientControl, ClientTarget, ProjectApp } from '../shared/command-navigation'
import { ownsCommandPreview, pointAtCommand } from './command-pointer'
import { openSidebarAppSession } from './sidebar-app-sessions'
import { findWorkspaceSession } from './workspace-view-shortcuts'
import { requestWorkspaceProjects } from './workspace-welcome'

type Control = Exclude<ClientControl,{kind:'factory'|'numbers'|'visible'|'catalog'}> | ProjectApp | 'home'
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

// A spoken query can miss. Leave it visible for a correction, but do not let
// an empty dialog block every subsequent app switch or hide its result.
// Ownership ends on the first edit, even if the original text is restored.
const commandQueries = new WeakMap<HTMLInputElement, string>()

// An ordinal belongs to the results shown for that utterance. Live sync can
// reorder two identically titled sessions or recycle the same button.
const shownResults = new WeakMap<Element, (string | undefined)[]>()
const resultKeys = (list:Element) => Array.from(
  list.querySelectorAll<HTMLButtonElement>('button[data-session-result],button[data-workspace-app-project]'),
  row => row.dataset.sessionResult ?? row.dataset.workspaceAppProject
)
// Bind subsequent ordinal navigation to the exact filter result we read
// back. A later sync may change the order without changing visible names.
export function rememberCommandResults(list: Element) {
  shownResults.set(list, resultKeys(list))
}
function unchangedResult(list:Element, index:number, key:string, last:boolean) {
  const shown = shownResults.get(list)
  const current = resultKeys(list)
  if (last && (index !== current.length-1 || shown && shown.length !== current.length)) return false
  return (!shown || shown[index] === key) && current[index] === key
}
// Changing applications after a spoken Explore preview should not require
// a separate close command. A manually opened or touched preview stays put.
// Never dismiss an overlay to reach a relative target underneath it.
export async function prepareClientNavigation(doc: Document, action: ClientTarget, signal: AbortSignal) {
  if (!prepareSearchNavigation(doc, action, signal)) return false
  const preview = doc.querySelector<HTMLDialogElement>('dialog[data-explore-menu][open]')
  if (!preview || typeof action === 'object' && action.kind === 'explore') return true
  if (!ownsCommandPreview(preview) || doc.querySelector('.VOzbGW_overlay,dialog[open]:not([data-explore-menu])')) return false
  if (typeof action !== 'string' && !['knowledge','plugin','factory','catalog','search','settings'].includes(action.kind)) return false
  if (!pointAtCommand(preview.querySelector<HTMLElement>('[data-explore-close]'),true)) return false
  const until = Date.now()+800
  while (!signal.aborted && preview.open && Date.now()<until)
    await new Promise(resolve=>doc.defaultView!.setTimeout(resolve,20))
  return !signal.aborted && !preview.open && !doc.querySelector('dialog[open],.VOzbGW_overlay')
}

export function prepareSearchNavigation(doc: Document, action: ClientTarget, signal: AbortSignal) {
  if (signal.aborted) return false
  const dialog = doc.querySelector<HTMLDialogElement>('dialog.srb-session-search[open]')
  if (!dialog) return true
  if (typeof action === 'object') {
    if (action.kind === 'search' || action.kind === 'close-search') return true
    if (action.kind === 'pick') return action.list === 'search'
    if (action.kind === 'blank' && action.app === 'current') return false
    if (action.kind === 'numbers' || action.kind === 'sidebar-row') return false
  }
  const field = dialog.querySelector<HTMLInputElement>('input[type=search]')
  if (!field || !field.value || commandQueries.get(field) !== field.value ||
      !dialog.querySelector('.srb-session-search-results[data-search-empty]') ||
      doc.querySelector('.VOzbGW_overlay, dialog[open]:not(.srb-session-search)')) return false
  dialog.close()
  return !dialog.open
}

// An omitted document type can only refer to a live app welcome screen.
// Do not navigate to a default app, dismiss a list, or create behind a
// modal. Hit-test the actual button as arbitrary overlays may cover it.
function visibleWelcomeApp(doc: Document): ProjectApp | undefined {
  const {workspaceSurface, workspaceWelcomeApp:app, workspaceWelcomeSession} = doc.body.dataset
  if (workspaceSurface !== 'app-welcome' || workspaceWelcomeSession ||
      !(app === 'note' || app === 'research' || app === 'spreadsheet' || app === 'presentation')) return
  if (doc.querySelector(projectList+', dialog[open], .VOzbGW_overlay')) return
  const root = doc.querySelector<HTMLElement>('.ew-app-welcome[data-workspace-surface="app-welcome"]')
  const mode = app === 'note' ? 'notes' : app
  if (!root || root.matches('[data-project-list],[aria-busy=true]') ||
      root.querySelector<HTMLElement>('[data-workspace-welcome-view]')?.dataset.workspaceWelcomeView !== mode) return
  const button = root.querySelector<HTMLButtonElement>('button[data-workspace-app-create]')
  if (!button || button.disabled || button.closest('[hidden],[inert],[aria-disabled=true],[aria-hidden=true]') ||
      !button.checkVisibility({opacityProperty:true, visibilityProperty:true})) return
  const rect = button.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  const hit = doc.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)
  if (hit && button.contains(hit)) return app
}

// Each step acknowledges a specific UI state. Never retry a toggle or choose
// a similarly named control when its owner is not mounted.
export async function runClientControl(doc: Document, action: Control, signal: AbortSignal, open: Open,
  create?: (app: ProjectApp, signal: AbortSignal) => Promise<string>) {
  const win = doc.defaultView!
  const body = doc.body.dataset
  const rail = () => doc.querySelector<HTMLElement>('[data-dsh-sidebar-root]')
  const home = () => !body.workspaceSurface && !!doc.querySelector('.wSkVaW_root[data-odyssey-page=home] [data-home-app-shortcuts]')
  const search = () => doc.querySelector<HTMLInputElement>(searchInput)
  const kind = typeof action === 'string' ? undefined : action.kind
  const explore = () => doc.querySelector<HTMLDialogElement>('dialog[data-explore-menu][open]')
  const settings = () => doc.querySelector<HTMLElement>('.VOzbGW_panel')
  const blocked = () => signal.aborted || !!doc.querySelector('dialog[open]:not(.srb-session-search,[data-explore-menu])') ||
    (kind !== 'settings' && !!doc.querySelector('.VOzbGW_overlay')) ||
    (kind !== 'explore' && kind !== 'settings' && !!explore()) ||
    (!!search() && !(kind === 'search' || kind === 'close-search' ||
      typeof action === 'object' && action.kind === 'pick' && action.list === 'search'))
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
    return !blocked() && pointAtCommand(node,true)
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
  const projectReady = (app: ProjectApp, id: string) => {
    const header = findWorkspaceSession(doc)
    if (!id || header?.dataset.eworkNotesSession !== id) return false
    if (app === 'note' && body.workspaceSurface === 'notes') return true
    const mode = app === 'note' ? 'notes' : app
    return !body.workspaceSurface && (header.querySelector<HTMLElement>('[data-conversation-view-id][aria-selected=true]')?.dataset.conversationViewId === mode ||
      header.closest<HTMLElement>('[data-odyssey-page]')?.dataset.odysseyPage === mode)
  }
  const closeExplore = () => !explore() ||
    (click(explore()?.querySelector('[data-explore-close]')) && wait(() => !explore()))
  if (blocked()) return false
  if (action === 'home') {
    await open('home')
    return wait(() => !body.workspaceSurface && !!rail()?.querySelector('[data-sidebar-home][aria-pressed=true]'))
  }
  if (typeof action === 'string') return showWelcome(action)
  switch (action.kind) {
    case 'sidebar-row': {
      const find = () => [...rail()?.querySelectorAll<HTMLButtonElement>(
        '[data-sidebar-recent-list] [data-sidebar-recent-row] > button[data-recent-key]:not([data-project-folder])'
      ) ?? []].find(row => row.dataset.recentKey === action.key)
      const ready = () => find()?.getAttribute('aria-current') === 'true'
      const row = find()
      return ready() || (pointAtCommand(row,true,()=>!blocked() && find() === row) && wait(ready))
    }
    case 'settings': {
      if (!await closeExplore() || blocked()) return false
      if (action.open) {
        if (!settings()) win.dispatchEvent(new win.Event('sherlock:settings-open'))
        return wait(() => !!settings())
      }
      const panel = settings()
      if (!panel) return true
      if (panel.contains(doc.activeElement) && doc.activeElement?.matches('input,textarea,select,[contenteditable]')) return false
      // The stock close button is hidden once the Odyssey navigation mounts.
      return click(panel.querySelector<HTMLElement>('.sherlock-settings-back') ?? panel.querySelector<HTMLElement>('.VOzbGW_close')) &&
        wait(() => !settings())
    }
    case 'explore': {
      if (action.page === 'close') return closeExplore()
      if (!explore() && !click(rail()?.querySelector('button[data-explore-trigger]'))) return false
      // Opening the dialog and changing its panes both fade from zero
      // opacity. Wait for the owned tab before a single virtual click, then
      // for its pane before the next command can inspect the page.
      if (!(await wait(() => !!explore()))) return false
      const dialog = explore()!
      const key = 'odyssey-explore-' + action.page
      const tab = dialog.querySelector<HTMLButtonElement>('#' + key + '-tab')
      if (!tab) return false
      const visible = (node: HTMLElement | null) =>
        !!node &&
        dialog === explore() &&
        dialog.contains(node) &&
        !node.closest('[hidden],[inert],[aria-hidden=true]') &&
        node.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      if (!(await wait(() => visible(tab)))) return false
      const selected = () => tab.getAttribute('aria-selected') === 'true'
      if (!selected() && !click(tab)) return false
      return wait(() => selected() && visible(tab) && visible(dialog.querySelector<HTMLElement>('#' + key)))
    }
    case 'blank': {
      if (!create) return false
      const app = action.app === 'current' ? visibleWelcomeApp(doc) : action.app
      if (!app || (action.app !== 'current' && !await showWelcome(app)) || blocked() || !onWelcome(app)) return false
      const createButton = doc.querySelector<HTMLElement>('button[data-workspace-app-create]')
      if (createButton && !pointAtCommand(createButton)) return false
      const id = await create(app,signal)
      return wait(() => projectReady(app,id))
    }
    case 'pick': {
      if (action.list === 'projects') {
        const app = body.workspaceWelcomeApp
        if (body.workspaceSurface !== 'app-welcome' || !app ||
          !(app === 'research' || app === 'note' || app === 'spreadsheet' || app === 'presentation')) return false
        const list = doc.querySelector(projectList)
        if (!list || !await wait(() => !!list.querySelector('button[data-workspace-app-project]'))) return false
        if (list !== doc.querySelector(projectList) || body.workspaceWelcomeApp !== app || body.workspaceSurface !== 'app-welcome') return false
        const rows = list.querySelectorAll<HTMLButtonElement>('button[data-workspace-app-project]')
        const index = action.position < 0 ? rows.length - 1 : action.position - 1
        const row = rows[index]
        const id = row?.dataset.workspaceAppProject
        return !!id && pointAtCommand(row,true,()=>!blocked() && row.dataset.workspaceAppProject === id &&
          unchangedResult(list,index,id,action.position<0)) && wait(() => projectReady(app,id))
      }
      const field = search()
      const list = field?.closest('dialog')?.querySelector<HTMLElement>('.srb-session-search-results')
      if (!field || !list || !await wait(() => list.getAttribute('aria-busy') !== 'true')) return false
      if (field !== search() || !list.isConnected || (action.query !== undefined && action.query !== field.value)) return false
      const rows = list.querySelectorAll<HTMLButtonElement>('button[data-session-result]')
      const index = action.position < 0 ? Number(list.dataset.resultCount) - 1 : action.position - 1
      const row = rows[index]
      const key = row?.dataset.sessionResult
      if (!key) return false
      let opened = false
      const accept = (event: Event) => { if ((event as CustomEvent).detail?.key === key) opened = true }
      doc.addEventListener('sherlock:search-session-opened',accept)
      try {
        return pointAtCommand(row,true,()=>!blocked() && field === search() &&
          (action.query === undefined || action.query === field.value) && row.dataset.sessionResult === key &&
          list.getAttribute('aria-busy') !== 'true' && unchangedResult(list,index,key,action.position<0)) &&
          await wait(() => opened && !search())
      } finally {
        doc.removeEventListener('sherlock:search-session-opened',accept)
      }
    }
    case 'panel':
      if (action.panel === 'bottom' && (home() || body.workspaceSurface === 'app-welcome') &&
          !doc.querySelector('[data-odyssey-panel-entry=bottom]')) return !action.open
      return panel(action.panel, action.open)
    case 'order': {
      if (!await panel('left', true)) return false
      const toggle = () => rail()?.querySelector<HTMLButtonElement>('[data-sidebar-session-view]')
      if (!await wait(() => !!toggle())) return false
      const ready = () => toggle()?.getAttribute('aria-pressed') === String(action.recent)
      return ready() || (click(toggle()) && wait(ready))
    }
    case 'tab': {
      if (action.tab === 'work' && home() && !doc.querySelector(tabSelectors.work)) return false
      if (!await panel('right', true)) return false
      const tab = () => doc.querySelector<HTMLElement>('.t8lSSG_panel:not(.t8lSSG_panelHidden) ' + tabSelectors[action.tab])
      const ready = () => tab()?.getAttribute('aria-selected') === 'true'
      if (!await wait(() => !!tab())) return false
      if (!ready()) {
        const target = tab()
        if (!pointAtCommand(target)) return false
        target?.dispatchEvent(new win.Event('sherlock:command-panel-tab', { bubbles: true }))
      }
      return wait(ready)
    }
    case 'close-search':
      search()?.closest('dialog')?.close()
      return !search()
    case 'search': {
      const current = search()
      if (!current && !click(rail()?.querySelector('[data-sidebar-session-search]'))) return false
      if (!await wait(() => !!search())) return false
      const field = search()!
      const owned = !current || (current === field && commandQueries.get(field) === field.value)
      if (action.query) {
        if ((current && field !== current) || (!owned && field.value && field.value !== action.query)) return false
        if (!owned && field.value === action.query) return true
        field.value = action.query
        field.dispatchEvent(new win.Event('input', { bubbles: true }))
      }
      if (owned && (!current || action.query)) {
        commandQueries.set(field, field.value)
        field.addEventListener('input', () => commandQueries.delete(field), { once: true })
        const list = field.closest('dialog')?.querySelector('.srb-session-search-results')
        if (list) {
          if (!await wait(() => list.getAttribute('aria-busy') !== 'true') || !list.isConnected ||
              field !== search() || commandQueries.get(field) !== field.value) return false
          rememberCommandResults(list)
        }
      }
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
    case 'recent-projects': {
      if (body.workspaceSurface !== 'app-welcome') return false
      if (!doc.querySelector(projectList) && (!click(doc.querySelector<HTMLElement>('[data-workspace-app-recent]')) ||
          !await wait(() => !!doc.querySelector(projectList)))) return false
      const list = doc.querySelector(projectList)
      if (!list) return false
      const keys = resultKeys(list)
      if (keys.length) shownResults.set(list,keys)
      else shownResults.delete(list)
      return true
    }
    case 'project': {
      if (!await showWelcome(action.app)) return false
      let catalog = requestWorkspaceProjects(doc, action.app)
      if (catalog?.loading && !await wait(() => {
        catalog = requestWorkspaceProjects(doc, action.app)
        return !catalog?.loading
      })) return false
      if (!catalog || catalog.loading || blocked() || !onWelcome(action.app)) return false
      const matches = catalog.projects.filter(row => row.title && titleKey(row.title) === titleKey(action.title))
      const id = matches[0]?.id
      if (!id || matches.length !== 1) {
        click(doc.querySelector<HTMLElement>('[data-workspace-app-recent]'))
        return false
      }
      await openSidebarAppSession(doc, action.app, id)
      return wait(() => projectReady(action.app,id))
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
