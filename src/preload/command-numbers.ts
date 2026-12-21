import { navigationApps, isPanelGame, isFactoryAppId } from '../shared/navigation-shortcuts'
import type { ClientTarget } from '../shared/command-navigation'
import { interfaceFields, type InterfaceChange } from '../shared/command-interface'

type Target = Exclude<ClientTarget, { kind: 'numbers' | 'visible' }> |
  { kind: 'choice'; change: Extract<InterfaceChange, { field: 'status' | 'category' | 'library' }> }
type Badge = {
  node: HTMLElement; action: Target; label: string; x: number; y: number
  parent: ParentNode | null; handler: HTMLElement['onclick']
}

// Resolve only first-party navigation. Never hand a spoken label to a CSS
// selector, click an arbitrary button, or descend into user pages and iframes.
export const commandCandidates = [
  '[data-dsh-sidebar-root] :is([data-sidebar-home],[data-messaging-entry],[data-sidebar-session-search],[data-sidebar-session-view],.hHd-Xa_toggle,[data-explore-trigger])',
  '[data-navigation-rail] [data-navigation-slot][data-navigation-app]',
  '[data-dsh-sidebar-root] [data-sidebar-recent-list] [data-sidebar-recent-row] > button[data-recent-key]:not([data-project-folder])',
  '[data-home-app-shortcuts] button[data-home-app]',
  '.st-center button[role=tab][data-filter]', '.ig-root .ig-tabs button[role=tab][data-tab]',
  '.knowledge-workspace button[data-knowledge-section]',
  'button[data-odyssey-panel-entry]', 'button[data-workspace-app-recent]', 'button[data-workspace-app-back]',
  '#ew-app-welcome-recent button[data-workspace-app-project]',
  'dialog.srb-session-search[open] button[data-session-result]',
  'dialog[data-explore-menu][open] :is(.odyssey-explore-tabs button,[data-explore-close])',
  '.t8lSSG_panel :is([data-odyssey-resident-conversation-tab],[data-odyssey-resident-files-tab],[data-odyssey-panel-tab-id="sherlock-knowledge-library"])'
].join(',')

export function actionFor(node: HTMLElement): Target | undefined {
  const data = node.dataset
  if (data.filter && Object.hasOwn(interfaceFields.status, data.filter) && node.matches('.st-center button[role=tab][data-filter]'))
    return { kind: 'choice', change: { field: 'status', value: data.filter as keyof typeof interfaceFields.status } }
  if (data.tab && Object.hasOwn(interfaceFields.category, data.tab) && node.matches('.ig-root .ig-tabs button[role=tab][data-tab]'))
    return { kind: 'choice', change: { field: 'category', value: data.tab as keyof typeof interfaceFields.category } }
  if (data.knowledgeSection && Object.hasOwn(interfaceFields.library, data.knowledgeSection) && node.matches('.knowledge-workspace button[data-knowledge-section]'))
    return { kind: 'choice', change: { field: 'library', value: data.knowledgeSection as keyof typeof interfaceFields.library } }
  const rail = node.closest<HTMLElement>('[data-dsh-sidebar-root]')
  if (rail) {
    if (data.recentKey) return {kind:'sidebar-row',key:data.recentKey}
    if (node.hasAttribute('data-sidebar-home')) return 'home'
    if (node.hasAttribute('data-messaging-entry')) return 'messaging'
    if (node.hasAttribute('data-sidebar-session-search')) return {kind:'search',query:''}
    if (node.hasAttribute('data-sidebar-session-view')) return {kind:'order',recent:node.getAttribute('aria-pressed') !== 'true'}
    if (node.classList.contains('hHd-Xa_toggle')) return {kind:'panel',panel:'left',open:rail.dataset.dshSidebarWide !== 'true'}
    if (node.hasAttribute('data-explore-trigger')) return {kind:'explore',page:'quick'}
  }
  const app = data.navigationApp ?? data.homeApp
  if (isFactoryAppId(app)) return {kind:'catalog',appId:app}
  if (app === 'messaging' || isPanelGame(app)) return app
  if (app === 'manage-apps') return {kind:'factory',page:app}
  if (app) return navigationApps.find(name => name === app)
  const panel = data.odysseyPanelEntry
  if (panel === 'bottom' || panel === 'right') return {kind:'panel',panel,open:node.getAttribute('aria-expanded') !== 'true'}
  if (node.hasAttribute('data-odyssey-resident-files-tab')) return {kind:'tab',tab:'files'}
  if (node.hasAttribute('data-odyssey-resident-conversation-tab')) return {kind:'tab',tab:'work'}
  if (data.odysseyPanelTabId === 'sherlock-knowledge-library') return {kind:'tab',tab:'knowledge'}
  if (node.hasAttribute('data-workspace-app-recent')) return {kind:'recent-projects'}
  if (node.hasAttribute('data-workspace-app-back')) return {kind:'back-to-welcome'}
  if (node.hasAttribute('data-explore-close')) return {kind:'explore',page:'close'}
  for (const page of ['apps','quick','recent','usage','wallpapers'] as const)
    if (node.id === 'odyssey-explore-'+page+'-tab') return {kind:'explore',page}
  if (data.sessionResult) {
    const list = node.closest('.srb-session-search-results')
    if (!list || list.getAttribute('aria-busy') === 'true') return
    const position = [...list.querySelectorAll('button[data-session-result]')].indexOf(node)+1
    const query = node.closest('dialog')?.querySelector<HTMLInputElement>('input[type=search]')?.value
    if (position) return {kind:'pick',list:'search',position,query}
  }
  if (data.workspaceAppProject) {
    const position = [...node.ownerDocument.querySelectorAll('#ew-app-welcome-recent button[data-workspace-app-project]')].indexOf(node)+1
    if (position) return {kind:'pick',list:'projects',position}
  }
}

function inspect(node: HTMLElement): Badge | undefined {
  if (!node.isConnected || !node.matches(commandCandidates) ||
      !node.checkVisibility({opacityProperty:true, visibilityProperty:true}) ||
      node.closest('[hidden],[inert],[aria-hidden=true],[aria-disabled=true],:disabled')) return
  const action = actionFor(node)
  if (!action) return
  const doc = node.ownerDocument
  const rect = node.getBoundingClientRect()
  if (rect.width < 10 || rect.height < 10) return
  const center = doc.elementFromPoint(rect.left + rect.width/2,rect.top + rect.height/2)
  if (!center || !node.contains(center)) return
  const label = JSON.stringify([node.getAttribute('aria-label'), node.dataset.sessionResult, node.dataset.workspaceAppProject,
    node.textContent, ...['selected','current','expanded','pressed'].map(attr => node.getAttribute('aria-'+attr)),
    rect.width, rect.height])
  return {node,action,label,x:Math.round(rect.right-13),y:Math.round(rect.top-6),parent:node.parentNode,handler:node.onclick}
}

function recheck(entry: Badge) {
  const next = inspect(entry.node)
  if (next && next.parent === entry.parent && next.handler === entry.handler && next.label === entry.label &&
      next.x === entry.x && next.y === entry.y && JSON.stringify(next.action) === JSON.stringify(entry.action)) return next
}

export function commandNumbers(doc: Document) {
  const win = doc.defaultView!
  const owner = () => [doc.body.dataset.workspaceSurface,doc.body.dataset.workspaceWelcomeApp,
    doc.querySelector('[data-srb-session-header]:not([hidden] *)')?.getAttribute('data-ework-notes-session'),
    doc.querySelector('dialog[open]')?.className, doc.documentElement.dataset.sidebarFilter].join('|')
  let current: { entries: Badge[]; layer: HTMLElement; timer: number; expires: number; owner: string; valid: () => boolean } | undefined
  function clear() {
    if (!current) return
    win.clearTimeout(current.timer)
    current.layer.remove()
    current = undefined
    for (const event of ['scroll','resize','pointerdown','keydown','pagehide']) win.removeEventListener(event,clear,true)
  }
  function hold(node: HTMLElement) {
    const entry = inspect(node)
    if (!entry) return
    const page = owner(), expires = Date.now()+2500
    return () => page === owner() && expires > Date.now() ? recheck(entry) : undefined
  }
  function show(only?: readonly HTMLElement[], valid = () => true, allowed = (_entry: Badge) => true) {
    clear()
    const entries: Badge[] = []
    const layer = doc.createElement('div')
    layer.setAttribute('aria-hidden','true')
    layer.dataset.sirenNumbers = ''
    layer.style.cssText = 'position:fixed;inset:0;margin:0;padding:0;background:transparent;border:0;pointer-events:none;z-index:2147483647;overflow:hidden;width:100%;height:100%'
    const root = doc.querySelector('dialog[open]') ?? doc
    if (root === doc && doc.querySelector('.VOzbGW_overlay')) return false
    for (const node of only ?? root.querySelectorAll<HTMLElement>(commandCandidates)) {
      const entry = root.contains(node) && inspect(node)
      if (!entry || !allowed(entry) || entries.some(e=>Math.abs(e.x-entry.x)<24 && Math.abs(e.y-entry.y)<21)) continue
      entries.push(entry)
      const mark = doc.createElement('span')
      mark.style.cssText = 'position:absolute;display:grid;place-items:center;box-sizing:border-box;min-width:19px;height:19px;padding:0 4px;border-radius:6px;font:650 12px/1 system-ui;background:#145ac9;color:white;box-shadow:0 0 0 1px #ffffffdb,0 2px 6px #0011344d'
      mark.style.left = Math.max(2,Math.min(win.innerWidth-25,entry.x))+'px'
      mark.style.top = Math.max(2,Math.min(win.innerHeight-22,entry.y))+'px'
      mark.textContent = String(entries.length)
      layer.append(mark)
      if (entries.length === 48) break
    }
    if (!entries.length || (only && entries.length !== only.length)) return false
    layer.popover = 'manual'
    doc.body.append(layer)
    layer.showPopover?.()
    current = {entries,layer,timer:win.setTimeout(clear,20_000),expires:Date.now()+20_000,owner:owner(),valid}
    for (const event of ['scroll','resize','pointerdown','keydown','pagehide']) win.addEventListener(event,clear,true)
    return true
  }
  function takeEntry(number: number) {
    const batch = current?.layer.isConnected ? current : undefined
    clear()
    const entry = batch && batch.owner === owner() && batch.expires > Date.now() && batch.valid() && batch.entries[number-1]
    if (entry) return recheck(entry)
  }
  return { show, hold, takeEntry, take: (number: number) => takeEntry(number)?.action, clear }
}
