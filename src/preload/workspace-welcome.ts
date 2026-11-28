import styles from '../shared/workspace-welcome-dots.css?raw'
import emptyStyles from '../shared/workspace-empty.css?raw'
import launchStyles from './workspace-app-welcome.css?raw'
import { navigationAppIcon } from './home-app-shortcuts'
import { openKnowledgeSession } from './knowledge/session-directory'
import type { WorkspaceSurfaceHost } from './workspace-surface-host'

export const workspaceWelcomeDots = '<span class="ew-welcome-dots" aria-hidden="true"></span>'

export function mountWorkspaceWelcomeStyles(doc: Document) {
  if (doc.getElementById('ew-workspace-welcome-style')) return
  const style = doc.createElement('style')
  style.id = 'ew-workspace-welcome-style'
  style.textContent = emptyStyles + styles
  doc.head.append(style)
}

const appLabels = {
  note: { mode: 'notes', zh: ['笔记', '新建笔记'], en: ['Notes', 'New note'] },
  research: { mode: 'research', zh: ['研究看板', '新建研究看板'], en: ['Research boards', 'New research board'] },
  spreadsheet: { mode: 'spreadsheet', zh: ['表格', '新建表格'], en: ['Spreadsheets', 'New spreadsheet'] },
  presentation: { mode: 'presentation', zh: ['演示', '新建演示'], en: ['Presentations', 'New presentation'] }
} as const

export type WorkspaceWelcomeApp = keyof typeof appLabels
type Project = { id: string; title?: string; workspace?: string; updatedAt: number }
type ProjectReply = { projects: Project[]; loading: boolean }

export function mountWorkspaceAppWelcome(doc: Document, host: WorkspaceSurfaceHost, actions: {
  create(app: WorkspaceWelcomeApp, signal: AbortSignal): Promise<unknown>
  flush(): Promise<void>
}) {
  const win = doc.defaultView!
  mountWorkspaceWelcomeStyles(doc)
  const style = doc.createElement('style')
  style.textContent = launchStyles
  doc.head.append(style)
  const root = doc.createElement('section')
  root.className = 'ew-workspace-empty ew-app-welcome'
  root.innerHTML = workspaceWelcomeDots + `
    <div class="ew-workspace-empty-hero">
      <span class="ew-workspace-empty-icon ew-app-welcome-icon" aria-hidden="true"></span>
      <h1 id="ew-app-welcome-title"></h1>
      <div class="ew-workspace-empty-actions">
        <button type="button" class="ew-app-welcome-create" data-workspace-app-create></button>
        <button type="button" data-workspace-app-recent aria-controls="ew-app-welcome-recent" aria-expanded="false"></button>
      </div>
      <div class="ew-app-welcome-status" role="status"></div>
    </div>
    <div class="ew-app-projects" id="ew-app-welcome-recent" hidden>
      <header class="ew-app-projects-header">
        <button type="button" class="ew-app-projects-back" data-workspace-app-back><span aria-hidden="true"></span></button>
        <h2 id="ew-app-projects-title"></h2>
        <input type="search" autocomplete="off">
      </header>
      <div class="ew-app-welcome-status" role="status"></div>
      <div class="ew-app-projects-results"></div>
    </div>`
  root.setAttribute('aria-labelledby', 'ew-app-welcome-title')
  const title = root.querySelector('h1')!
  const hero = root.querySelector<HTMLElement>('.ew-workspace-empty-hero')!
  const create = root.querySelector<HTMLButtonElement>('[data-workspace-app-create]')!
  const recent = root.querySelector<HTMLButtonElement>('[data-workspace-app-recent]')!
  const projects = root.querySelector<HTMLElement>('#ew-app-welcome-recent')!
  const projectTitle = projects.querySelector('h2')!
  const back = projects.querySelector<HTMLButtonElement>('[data-workspace-app-back]')!
  const search = projects.querySelector<HTMLInputElement>('input')!
  const results = projects.querySelector<HTMLElement>('.ew-app-projects-results')!
  const english = () => doc.documentElement.dataset.odysseyLocale === 'en'
  const label = (zh: string, en: string) => english() ? en : zh
  let app: WorkspaceWelcomeApp | undefined
  let pending: AbortController | undefined
  let retryTimer = 0
  let projectSnapshot: ProjectReply | undefined
  host.register('app-welcome', root)

  function request(): ProjectReply | undefined {
    if (!app) return
    const requestId = win.crypto.randomUUID()
    let result: ProjectReply | undefined
    const receive = (event: Event) => {
      const detail = (event as CustomEvent).detail
      if (detail?.requestId === requestId) result = detail
    }
    win.addEventListener('sherlock:workspace-app-projects-reply', receive)
    try {
      win.dispatchEvent(new win.CustomEvent('sherlock:workspace-app-projects-request', {
        detail: { requestId, mode: appLabels[app].mode }
      }))
      return result
    } finally { win.removeEventListener('sherlock:workspace-app-projects-reply', receive) }
  }

  async function run(operation: (app: WorkspaceWelcomeApp, signal: AbortSignal) => Promise<unknown>) {
    if (!app || pending) return
    const controller = new AbortController()
    pending = controller
    root.setAttribute('aria-busy', 'true')
    create.disabled = recent.disabled = back.disabled = true
    const status = (projects.hidden ? hero : projects).querySelector<HTMLElement>('[role=status]')!
    status.textContent = ''
    try {
      await operation(app, controller.signal)
    } catch (error) {
      if (!controller.signal.aborted && (error as Error)?.name !== 'AbortError')
        status.textContent = label('无法打开项目，请重试。', 'Could not open the project. Try again.')
    } finally {
      if (pending === controller) {
        pending = undefined
        create.disabled = recent.disabled = back.disabled = false
        root.removeAttribute('aria-busy')
      }
    }
  }

  function showProjects(retry = true) {
    win.clearTimeout(retryTimer)
    projectSnapshot = request()
    if (!projectSnapshot || projectSnapshot.loading && !projectSnapshot.projects.length) {
      if (retry) retryTimer = win.setTimeout(() => showProjects(false), 800)
    }
    renderProjects(retry)
  }

  function renderProjects(retry = true) {
    const needle = search.value.trim().toLocaleLowerCase()
    const rows = projectSnapshot?.projects.filter(row =>
      !needle || [row.title, row.workspace].some(value => value?.toLocaleLowerCase().includes(needle))) ?? []
    results.replaceChildren()
    if (!rows.length) {
      const empty = doc.createElement('p')
      empty.setAttribute('role', 'status')
      empty.textContent = !projectSnapshot || projectSnapshot.loading && !projectSnapshot.projects.length
        ? retry ? label('正在读取最近项目…', 'Loading recent projects…')
          : label('暂时无法读取最近项目', 'Recent projects are temporarily unavailable')
        : needle ? label('没有符合搜索条件的项目', 'No matching projects') : label('暂无最近项目', 'No recent projects')
      results.append(empty)
      return
    }
    const list = doc.createElement('ul')
    const format = new Intl.DateTimeFormat(english() ? 'en' : 'zh-CN', { year: 'numeric', month: 'short', day: 'numeric' })
    for (const row of rows) {
      const item = doc.createElement('li')
      const button = doc.createElement('button')
      button.type = 'button'
      button.dataset.workspaceAppProject = row.id
      const tile = doc.createElement('span')
      tile.className = 'ew-app-project-icon'
      tile.setAttribute('aria-hidden', 'true')
      const name = doc.createElement('span')
      name.textContent = row.title || label('未命名项目', 'Untitled project')
      name.title = name.textContent
      const summary = doc.createElement('span')
      summary.className = 'ew-app-project-title'
      summary.append(name)
      if (row.workspace) {
        const workspace = doc.createElement('small')
        workspace.textContent = row.workspace
        summary.append(workspace)
      }
      button.append(tile, summary)
      if (Number.isFinite(row.updatedAt) && row.updatedAt > 0) {
        const time = doc.createElement('time')
        time.textContent = format.format(row.updatedAt)
        button.append(time)
      }
      const arrow = doc.createElement('span')
      arrow.className = 'ew-app-project-next'
      arrow.setAttribute('aria-hidden', 'true')
      button.append(arrow)
      button.onclick = () => void run(async (active, signal) => {
        await actions.flush()
        if (signal.aborted) return
        if (!await openKnowledgeSession(doc, row.id, appLabels[active].mode)) throw Error('Project unavailable')
        if (!signal.aborted && host.current()?.surface === 'app-welcome') host.revealConversation()
      })
      item.append(button)
      list.append(item)
    }
    results.append(list)
  }

  function translate() {
    if (!app) return
    const [heading, newLabel] = appLabels[app][english() ? 'en' : 'zh']
    title.textContent = heading
    create.textContent = newLabel
    recent.textContent = label('最近项目', 'Recent projects')
    projectTitle.textContent = recent.textContent
    back.setAttribute('aria-label', label('返回' + heading, 'Back to ' + heading))
    search.setAttribute('aria-label', label('搜索项目', 'Search projects'))
    search.placeholder = label('搜索项目…', 'Search projects…')
    if (!projects.hidden) renderProjects()
  }
  function reset() {
    pending?.abort()
    pending = undefined
    win.clearTimeout(retryTimer)
    create.disabled = recent.disabled = back.disabled = false
    root.removeAttribute('aria-busy')
    recent.setAttribute('aria-expanded', 'false')
    projects.hidden = true
    hero.hidden = false
    delete root.dataset.projectList
    root.setAttribute('aria-labelledby', 'ew-app-welcome-title')
    search.value = ''
    projectSnapshot = undefined
    results.replaceChildren()
    for (const notice of root.querySelectorAll<HTMLElement>('.ew-app-welcome-status')) notice.textContent = ''
  }
  const surfaceChanged = () => {
    if (host.current()?.surface !== 'app-welcome') reset()
  }
  create.onclick = () => void run(actions.create)
  recent.onclick = () => {
    recent.setAttribute('aria-expanded', 'true')
    root.dataset.projectList = ''
    root.setAttribute('aria-labelledby', 'ew-app-projects-title')
    hero.hidden = true
    projects.hidden = false
    showProjects()
    back.focus({ preventScroll: true })
  }
  back.onclick = () => { reset(); recent.focus({ preventScroll: true }) }
  search.oninput = () => renderProjects()
  const observer = new win.MutationObserver(translate)
  observer.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-odyssey-locale'] })
  doc.addEventListener('sherlock:workspace-surface-change', surfaceChanged)
  return {
    open(next: WorkspaceWelcomeApp) {
      if (app === next && host.current()?.surface === 'app-welcome') return
      reset()
      app = next
      doc.body.dataset.workspaceWelcomeApp = next
      root.style.setProperty('--ew-app-welcome-glyph', navigationAppIcon(next))
      translate()
      host.open('app-welcome', next)
      create.focus({ preventScroll: true })
    },
    reset() {
      reset()
      app = undefined
      delete doc.body.dataset.workspaceWelcomeApp
      if (host.current()?.surface === 'app-welcome') host.revealConversation()
      else host.close('app-welcome')
    },
    dispose() {
      reset()
      observer.disconnect()
      doc.removeEventListener('sherlock:workspace-surface-change', surfaceChanged)
      delete doc.body.dataset.workspaceWelcomeApp
      root.remove()
      style.remove()
    }
  }
}
