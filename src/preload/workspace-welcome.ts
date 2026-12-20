import { commandNavigating } from './command-pointer'
import styles from '../shared/workspace-welcome-dots.css?raw'
import emptyStyles from '../shared/workspace-empty.css?raw'
import launchStyles from './workspace-app-welcome.css?raw'
import { navigationAppIcon } from './home-app-shortcuts'
import { openKnowledgeSession } from './knowledge/session-directory'
import { mountProjectDirectoryTopbar } from './project-directory-topbar'
import { mountWorkspaceKnowledgeDrop } from './knowledge/office-drop'
import { workspaceModeNavigationAttribute, workspaceSessionTitle } from './workspace-view-shortcuts'
import { fileEditorMode } from '../shared/file-editor.mjs'
import type { KnowledgeDragFile } from '../shared/knowledge-drag'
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
  note: { mode: 'notes', zh: ['开始撰写笔记', '新建笔记，或导入 PDF、Word（.docx）、TXT 和 Markdown 文件。', '新建笔记', '导入文件'],
    en: ['Start writing a note', 'Create a note or import a PDF, Word (.docx), TXT, or Markdown file.', 'New note', 'Import file'] },
  research: { mode: 'research', zh: ['开始搭建研究看板', '添加组件搭建看板，或新建看板后描述你的研究任务。', '新建研究看板'],
    en: ['Start building a research board', 'Create a board to add components or describe your research task to AI.', 'New research board'] },
  spreadsheet: { mode: 'spreadsheet', zh: ['把分析，放进表格。', '从知识库拖入 Excel 或 CSV，或新建工作簿开始分析。', '新建空白工作簿', '导入 Excel / CSV'],
    en: ['Bring your analysis into a spreadsheet', 'Drag in an Excel or CSV file from the Knowledge Base, or create a blank workbook.', 'Create blank workbook', 'Import Excel / CSV'] },
  presentation: { mode: 'presentation', zh: ['开始制作演示文稿', '从知识库拖入 PowerPoint，或新建空白演示文稿。', '新建空白演示文稿', '导入 PowerPoint'],
    en: ['Start creating a presentation', 'Drag in a PowerPoint file from the Knowledge Base, or create a blank presentation.', 'Create blank presentation', 'Import PowerPoint'] }
} as const
const appNames = {
  note: ['笔记', 'Notes'], research: ['研究看板', 'Research board'],
  spreadsheet: ['表格', 'Spreadsheet'], presentation: ['演示', 'Presentation']
} as const
const createIcon = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>'

export type WorkspaceWelcomeApp = keyof typeof appLabels
export type WelcomeFile = { bytes: ArrayBuffer; name: string } | KnowledgeDragFile
export type OfficeWelcomeLaunch = { file?: WelcomeFile }
type Project = { id: string; title?: string; workspace?: string; updatedAt: number }
type ProjectReply = { projects: Project[]; loading: boolean }

export function requestWorkspaceProjects(doc: Document, app: WorkspaceWelcomeApp): ProjectReply | undefined {
  const win = doc.defaultView!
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

export function mountWorkspaceAppWelcome(doc: Document, host: WorkspaceSurfaceHost, actions: {
  create(app: WorkspaceWelcomeApp, signal: AbortSignal, file?: WelcomeFile, sessionId?: string): Promise<unknown>
  flush(): Promise<void>
  addResearchFile?(file: KnowledgeDragFile, signal: AbortSignal, sessionId?: string): Promise<void>
  pickNoteFile?(signal: AbortSignal, sessionId?: string): Promise<void>
  openNoteFile?(file: KnowledgeDragFile, signal: AbortSignal): Promise<void>
}) {
  const win = doc.defaultView!
  mountWorkspaceWelcomeStyles(doc)
  const style = doc.createElement('style')
  style.textContent = launchStyles
  doc.head.append(style)
  const root = doc.createElement('section')
  root.className = 'ew-workspace-empty ew-app-welcome'
  root.innerHTML = workspaceWelcomeDots + `
    <header class="workspace-app-topbar workspace-home-topbar" data-workspace-welcome-view></header>
    <div class="ew-workspace-empty-hero">
      <span class="ew-workspace-empty-icon ew-app-welcome-icon" aria-hidden="true"></span>
      <h1 id="ew-app-welcome-title"></h1>
      <p class="ew-app-welcome-copy"></p>
      <div class="ew-workspace-empty-actions">
        <button type="button" data-workspace-app-create>${createIcon}<span></span></button>
        <button type="button" data-workspace-app-import hidden></button>
        <button type="button" data-workspace-app-recent aria-controls="ew-app-welcome-recent" aria-expanded="false"></button>
        <input type="file" hidden>
      </div>
      <div class="ew-app-welcome-status" role="status"></div>
    </div>
    <div class="ew-app-projects" id="ew-app-welcome-recent" hidden>
      <header></header>
      <div class="af-directory af-directory-documents">
        <div class="af-directory-inner">
          <div class="af-directory-heading">
            <h1 id="ew-app-projects-title"></h1>
            <div class="af-directory-toolbar">
              <input type="search" autocomplete="off">
              <button type="button" class="af-directory-create">${createIcon}<span></span></button>
            </div>
          </div>
          <div class="af-directory-columns" aria-hidden="true"><span></span><span></span></div>
          <div class="ew-app-welcome-status" role="status"></div>
          <ul></ul>
          <p class="af-directory-empty" role="status" hidden></p>
        </div>
      </div>
    </div>`
  root.setAttribute('aria-labelledby', 'ew-app-welcome-title')
  const title = root.querySelector('h1')!
  const copy = root.querySelector<HTMLElement>('.ew-app-welcome-copy')!
  const hero = root.querySelector<HTMLElement>('.ew-workspace-empty-hero')!
  const welcomeTopbar = root.querySelector<HTMLElement>('[data-workspace-welcome-view]')!
  const create = root.querySelector<HTMLButtonElement>('[data-workspace-app-create]')!
  const importButton = root.querySelector<HTMLButtonElement>('[data-workspace-app-import]')!
  const fileInput = root.querySelector<HTMLInputElement>('input[type=file]')!
  const recent = root.querySelector<HTMLButtonElement>('[data-workspace-app-recent]')!
  const projects = root.querySelector<HTMLElement>('#ew-app-welcome-recent')!
  const projectTitle = projects.querySelector('h1')!
  const back = doc.createElement('button')
  back.type = 'button'
  back.dataset.workspaceAppBack = ''
  const updateTopbar = mountProjectDirectoryTopbar(projects.querySelector('header')!, back)
  const search = projects.querySelector<HTMLInputElement>('input')!
  const results = projects.querySelector('ul')!
  const empty = projects.querySelector<HTMLElement>('.af-directory-empty')!
  const columns = projects.querySelector('.af-directory-columns')!
  const projectCreate = projects.querySelector<HTMLButtonElement>('.af-directory-create')!
  const english = () => doc.documentElement.dataset.odysseyLocale === 'en'
  const label = (zh: string, en: string) => english() ? en : zh
  let app: WorkspaceWelcomeApp | undefined
  let pending: AbortController | undefined
  let retryTimer = 0
  let projectSnapshot: ProjectReply | undefined
  host.register('app-welcome', root)

  async function run(operation: (app: WorkspaceWelcomeApp, signal: AbortSignal) => Promise<unknown>) {
    if (!app || pending) return
    const controller = new AbortController()
    pending = controller
    root.setAttribute('aria-busy', 'true')
    create.disabled = importButton.disabled = recent.disabled = back.disabled = projectCreate.disabled = true
    const status = (projects.hidden ? hero : projects).querySelector<HTMLElement>('.ew-app-welcome-status')!
    status.textContent = ''
    try {
      await operation(app, controller.signal)
    } catch (error) {
      if (!controller.signal.aborted && (error as Error)?.name !== 'AbortError')
        status.textContent = label('无法打开项目，请重试。', 'Could not open the project. Try again.')
    } finally {
      if (pending === controller) {
        pending = undefined
        create.disabled = importButton.disabled = recent.disabled = back.disabled = projectCreate.disabled = false
        root.removeAttribute('aria-busy')
      }
    }
  }

  function showProjects(retry = true) {
    win.clearTimeout(retryTimer)
    projectSnapshot = app && requestWorkspaceProjects(doc, app)
    if (!projectSnapshot || projectSnapshot.loading && !projectSnapshot.projects.length) {
      if (retry) retryTimer = win.setTimeout(() => showProjects(false), 800)
    }
    renderProjects(retry)
  }

  function renderProjects(retry = true) {
    const needle = search.value.trim().toLocaleLowerCase()
    const rows = projectSnapshot?.projects.filter(row =>
      !needle || [row.title, row.workspace].some(value => value?.toLocaleLowerCase().includes(needle))) ?? []
    projects.setAttribute('aria-busy', String(!projectSnapshot || !!projectSnapshot.loading))
    results.replaceChildren()
    empty.hidden = rows.length > 0
    if (!rows.length) {
      empty.textContent = !projectSnapshot || projectSnapshot.loading && !projectSnapshot.projects.length
        ? retry ? label('正在读取最近项目…', 'Loading recent projects…')
          : label('暂时无法读取最近项目', 'Recent projects are temporarily unavailable')
        : needle ? label('没有符合搜索条件的项目', 'No matching projects') : label('暂无最近项目', 'No recent projects')
      return
    }
    const format = new Intl.DateTimeFormat(english() ? 'en' : 'zh-CN', {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
    })
    for (const row of rows) {
      const item = doc.createElement('li')
      item.className = 'af-directory-row'
      const button = doc.createElement('button')
      button.type = 'button'
      button.className = 'af-directory-open'
      button.dataset.workspaceAppProject = row.id
      const tile = doc.createElement('span')
      tile.className = 'af-directory-avatar'
      tile.setAttribute('aria-hidden', 'true')
      tile.append(doc.createElement('i'))
      const name = doc.createElement('strong')
      name.textContent = row.title || label('未命名项目', 'Untitled project')
      name.title = name.textContent
      const summary = doc.createElement('span')
      summary.className = 'af-directory-identity'
      summary.append(name)
      if (row.workspace) {
        const workspace = doc.createElement('small')
        workspace.textContent = row.workspace
        summary.append(workspace)
      }
      const identity = doc.createElement('span')
      identity.className = 'af-directory-document-name'
      identity.append(tile, summary)
      const time = doc.createElement('time')
      const updated = new Date(row.updatedAt)
      if (row.updatedAt > 0 && Number.isFinite(updated.getTime())) {
        time.dateTime = updated.toISOString()
        time.textContent = format.format(row.updatedAt)
      } else time.textContent = '—'
      button.append(identity, time)
      button.onclick = () => void run(async (active, signal) => {
        await actions.flush()
        if (signal.aborted) return
        if (!await openKnowledgeSession(doc, row.id, appLabels[active].mode, false, true)) throw Error('Project unavailable')
        if (!signal.aborted && host.current()?.surface === 'app-welcome') host.revealConversation()
      })
      item.append(button)
      results.append(item)
    }
  }

  function translate() {
    if (!app) return
    const [heading, description, newLabel, importLabel] = appLabels[app][english() ? 'en' : 'zh']
    welcomeTopbar.dataset.workspaceWelcomeView = appLabels[app].mode
    const sessionId = doc.body.dataset.workspaceWelcomeSession
    const session = sessionId && workspaceSessionTitle(doc, sessionId)
    title.textContent = !sessionId ? heading : label(
      '在' + (session ? '「' + session + '」' : '当前会话') + '中添加' + appNames[app][0],
      'Add ' + appNames[app][1] + ' to ' + (session || 'this conversation'))
    copy.textContent = description
    create.querySelector('span')!.textContent = newLabel
    importButton.hidden = !importLabel || (app === 'note' && !actions.pickNoteFile)
    importButton.textContent = importLabel ?? ''
    fileInput.accept = app === 'presentation' ? '.pptx' : '.xlsx,.csv'
    recent.textContent = label('最近项目', 'Recent projects')
    projectTitle.textContent = recent.textContent
    updateTopbar(appNames[app][english() ? 1 : 0], navigationAppIcon(app), label('返回欢迎页', 'Back to welcome'))
    projectCreate.querySelector('span')!.textContent = newLabel
    columns.children[0]!.textContent = label('项目名称', 'Project name')
    columns.children[1]!.textContent = label('最近更新', 'Last updated')
    results.setAttribute('aria-label', label('项目列表', 'Projects'))
    search.setAttribute('aria-label', label('搜索项目', 'Search projects'))
    search.placeholder = label('搜索项目…', 'Search projects…')
    if (!projects.hidden) renderProjects()
  }
  function reset() {
    pending?.abort()
    pending = undefined
    win.clearTimeout(retryTimer)
    create.disabled = importButton.disabled = recent.disabled = back.disabled = projectCreate.disabled = false
    root.removeAttribute('aria-busy')
    recent.setAttribute('aria-expanded', 'false')
    projects.hidden = true
    hero.hidden = false
    welcomeTopbar.hidden = false
    delete root.dataset.projectList
    root.setAttribute('aria-labelledby', 'ew-app-welcome-title')
    search.value = ''
    projectSnapshot = undefined
    projects.removeAttribute('aria-busy')
    results.replaceChildren()
    empty.hidden = true
    for (const notice of root.querySelectorAll<HTMLElement>('.ew-app-welcome-status')) notice.textContent = ''
  }
  const surfaceChanged = () => {
    if (host.current()?.surface !== 'app-welcome') {
      delete doc.body.dataset.workspaceWelcomeSession
      reset()
    }
  }
  create.onclick = () => void run((mode, signal) => actions.create(mode, signal, undefined, doc.body.dataset.workspaceWelcomeSession))
  projectCreate.onclick = create.onclick
  importButton.onclick = () => {
    if (app === 'note') {
      const pick = actions.pickNoteFile
      if (pick) void run((_app, signal) => pick(signal, doc.body.dataset.workspaceWelcomeSession))
      return
    }
    fileInput.value = ''
    fileInput.click()
  }
  fileInput.onchange = () => {
    const file = fileInput.files?.[0]
    if (file && host.current()?.surface === 'app-welcome') void run(async (mode, signal) => {
      const sessionId = doc.body.dataset.workspaceWelcomeSession
      const limit = (mode === 'spreadsheet' ? 12 : 64) * 1024 * 1024
      if (!file.size || file.size > limit) throw Error('File size is invalid')
      const bytes = await file.arrayBuffer()
      fileInput.value = ''
      signal.throwIfAborted()
      await actions.create(mode, signal, {bytes, name: file.name}, sessionId)
    })
  }
  const releaseDrop = mountWorkspaceKnowledgeDrop(root, {
    available: () => !!app && host.current()?.surface === 'app-welcome' && projects.hidden && !pending,
    accepts: file => {
      const mode = fileEditorMode(file.label)
      if (app === 'research') return !!actions.addResearchFile
      if (app === 'note') return mode === 'notes' && !!actions.openNoteFile
      return mode === app
    },
    instruction: () => app === 'research' ? label('松开以添加文件到研究看板', 'Drop to add the file to a research board')
      : app === 'spreadsheet' ? label('松开以导入工作簿', 'Drop to import the workbook')
      : app === 'presentation' ? label('松开以导入演示文稿', 'Drop to import the presentation')
      : label('松开以在笔记中打开', 'Drop to open in Notes'),
    open(file) {
      void run((mode, signal) => {
        const sessionId = doc.body.dataset.workspaceWelcomeSession
        if (mode === 'research' && actions.addResearchFile) return actions.addResearchFile(file, signal, sessionId)
        if (mode === 'note' && actions.openNoteFile) return actions.openNoteFile(file, signal)
        return actions.create(mode, signal, file, sessionId)
      })
    }
  })
  recent.onclick = () => {
    recent.setAttribute('aria-expanded', 'true')
    root.dataset.projectList = ''
    root.setAttribute('aria-labelledby', 'ew-app-projects-title')
    hero.hidden = true
    welcomeTopbar.hidden = true
    projects.hidden = false
    showProjects()
    if (!commandNavigating(doc)) back.focus({ preventScroll: true })
  }
  back.onclick = () => { reset(); if (!commandNavigating(doc)) recent.focus({ preventScroll: true }) }
  search.oninput = () => renderProjects()
  const observer = new win.MutationObserver(translate)
  observer.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-odyssey-locale'] })
  const adoptPendingChat = (event: Event) => {
    const sessionId = (event as CustomEvent<{ sessionId?: string }>).detail?.sessionId
    if (!sessionId || !app || host.current()?.surface !== 'app-welcome' || doc.body.dataset.workspaceWelcomeSession ||
        !doc.documentElement.hasAttribute(workspaceModeNavigationAttribute)) return
    doc.body.dataset.workspaceWelcomeSession = sessionId
    translate()
    host.open('app-welcome', app)
  }
  win.addEventListener('sherlock:pending-conversation-created', adoptPendingChat)
  doc.addEventListener('sherlock:workspace-surface-change', surfaceChanged)
  return {
    open(next: WorkspaceWelcomeApp, sessionId?: string) {
      if (app === next && host.current()?.surface === 'app-welcome' && doc.body.dataset.workspaceWelcomeSession === sessionId) return
      reset()
      app = next
      doc.body.dataset.workspaceWelcomeApp = next
      if (sessionId) doc.body.dataset.workspaceWelcomeSession = sessionId
      else delete doc.body.dataset.workspaceWelcomeSession
      root.style.setProperty('--ew-app-welcome-glyph', navigationAppIcon(next))
      translate()
      host.open('app-welcome', next)
      if (!commandNavigating(doc)) create.focus({ preventScroll: true })
    },
    reset() {
      reset()
      app = undefined
      delete doc.body.dataset.workspaceWelcomeApp
      delete doc.body.dataset.workspaceWelcomeSession
      if (host.current()?.surface === 'app-welcome') host.revealConversation()
      else host.close('app-welcome')
    },
    dispose() {
      reset()
      observer.disconnect()
      releaseDrop()
      win.removeEventListener('sherlock:pending-conversation-created', adoptPendingChat)
      doc.removeEventListener('sherlock:workspace-surface-change', surfaceChanged)
      delete doc.body.dataset.workspaceWelcomeApp
      delete doc.body.dataset.workspaceWelcomeSession
      root.remove()
      style.remove()
    }
  }
}
