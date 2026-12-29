import { preferredVenue } from '../../../packages/digital-efund/src/venue-switch'
import { mountDigitalOffice, OfficeSessions, type OfficeControls } from './digital-office'
import { mountTownComputers } from './town-computer'
import { enterOfficeSidebar } from './office-sidebar'
import { clientTheaterCollection } from './theater-client'
import { ipcRenderer } from 'electron'
import { mountLibraryCatalog } from './library-catalog'
import { openTheaterBook } from './theater-render'
import type { OfficePages } from '../../shared/digital-office'
import { digitalEfundAppId, troyAppId } from '../../shared/builtin-workspace-apps'
import type { TroyService } from '../../shared/troy-night'
import type {FactoryGoalScope} from './goal'
import type { WorkspaceSurfaceHost } from '../workspace-surface-host'
import type { HomeOperationActionContext } from '../home-operations'
import type { FactoryConversationLocation, FactoryConversationScope } from '../../shared/app-factory-projects'
import { workspaceBackButton } from '../workspace-topbar'
import { mountWorkspaceWelcomeStyles, workspaceWelcomeDots } from '../workspace-welcome'
import { bindAppFactoryAgent, requestFactoryIcon, type AppFactoryArtifact, type AppFactoryContext, type AppFactoryPrototypeTurn } from './agent'
import {
  compareDemoDescription, compareDemoName, compareDemoTurns, compareDraftDescription, compareDraftTitle, compareReviewControls,
} from '../../../packages/dsh-research-task-runtime/document-compare-guide-copy.js'
import { documentCompareDemoIcon, documentCompareDemoIconSvg, documentComparePrototype, playDocumentCompareDemo } from './document-compare-demo'
import { recordSidebarSessionUse } from '../../../scripts/lib/sidebar-session-recency.mjs'
import { emptyFactoryBoard, describeFactoryBoard, mountFactoryBoard } from './board'
import { requestsFactoryAppFromPrototype, requestsFactoryPrototype } from './prototype-intent'
import { readFactoryDocument } from './attachments'
import { factoryPlusIcon, factoryManagementIcon, factoryCatalogChanged, getFactoryProfile, getFactoryApp, getFactoryAppListing, readFactoryReleaseListing, saveFactoryAppListing, removeFactoryAppListing, publishFactoryRelease, unpublishFactoryApp, normalizeFactoryIcon } from './catalog'
import { isFactoryAppId } from '../../shared/navigation-shortcuts'
import { factoryProjects as projects, type ProjectDraft, type ProjectVersion } from './projects'
import { factoryDraftIconReady, showFactoryDraftDetails, showFactoryManagement, showFactoryPublish } from './publish-dialog'
import { displayFactoryIcon } from './display-icon'
import { createFactoryInspirationPicker } from './inspiration'
import { factoryProjectSummary, mountFactoryProjectDirectory, type FactoryDirectoryTarget } from './project-directory'
import { mountProjectDirectoryTopbar } from '../project-directory-topbar'
import { completeFactoryAppAi } from './ai'
import type { FactoryAiResult } from '../../shared/app-factory-ai'
import { buildDocumentCompareDraft, documentCompareDraftSource, documentCompareRevision, reviseDocumentCompareDraft } from './document-compare/demo-draft'
import { ensureDocumentCompareDemoFiles, readCompareKnowledgeFile, readDocumentCompareTemplate } from './document-compare/knowledge'
import { documentCompareDraftIcon, documentComparePreviewLayout } from './document-compare/preview-layout'
import { appFactoryOpening, mountAppFactoryPreview, openAppFactoryVerificationPreview } from './runtime'
import { factoryMarkButton, mountFactoryPreviewMarks } from './preview-marks'
import { factoryPreviewKey, type FactoryPreviewMarkSubmission } from '../../shared/app-factory-preview-marks'
import previewMarkStyles from './preview-marks.css?raw'
import { deployFactoryRepository, importFactoryAsset, listFactoryPreviewLibraries, openFactoryBundle, readFactoryPreviewLibrary } from './deployment'
import { mountFactoryEditorTabs, type FactoryEditorView } from './editor-tabs'
import { mountFactoryGeneration, setFactoryChatActivity, type FactoryGenerationTurn } from './generation'
import { factoryConversationMenu } from './conversation-menu'
import generationStyles from './generation.css?raw'
import { sheetIcon } from '../spreadsheet/icons'
import historyIcon from '../browser/assets/history.svg?inline'
import { configureFactoryMenuButton, factoryMenuItem, showFactoryEditorMenu, type FactoryEditorMenuOptions } from './editor-menu'
import editorMenuStyles from './editor-menu.css?raw'
import workspaceSettingsIcon from '../browser/assets/settings.svg?inline'
import townLogo from './efund-town.svg?raw'
import styles from './workspace.css?raw'

type EditorView = 'home' | 'directory' | 'board' | 'preview' | 'run'
type EditorPage = {view:EditorView;project?:ProjectDraft}
const createAppLabel = '创建新应用'
const manageAppsRoute = 'manage-apps'
const previousDocumentCompareTemplates = new Set([
  '48f8a1e1177efd1b4d50339be446dcf570d977b2d56a65a267300857f879fb40',
  '87ef3a0698255b9faf9d00eef178178650b453ea72150ba341d53659643d0984',
  '5c414ad8659d51853c37fb76170094637d4ca7bcb4eb81782dbac739e00a689e',
  'c48aacea018ac9f3d22331ab083839495e21e1e7b03c0f62999f740fbac41dd6',
  '3730fabe82d3b2cb8960be60abfc684c936fb350e4df039219e1c5b7dc2cd792',
  '49e7d646259bbcefa8ffd22734f5375522962dcb51f8ced33610794433a6c86c'
])

export function mountAppFactory(doc: Document, host: WorkspaceSurfaceHost, filePath: (file: File) => string, officeSettings?: OfficeControls, openTown?: (signal: AbortSignal) => Promise<void>) {
  mountWorkspaceWelcomeStyles(doc)
  const win = doc.defaultView!
  const computers = openTown && mountTownComputers(doc, getFactoryProfile, openTown)
  const nextInspiration = createFactoryInspirationPicker()
  const el = (tag: string, className = '', text = '') => {
    const node = doc.createElement(tag)
    node.className = className
    node.textContent = text
    return node
  }
  const style = el('style', '', [styles,editorMenuStyles,generationStyles,previewMarkStyles].join('\n'))
  doc.head.append(style)
  const root = el('section', 'od-app-factory')
  root.setAttribute('aria-label', createAppLabel)
  const header = el('header', 'af-header'), content = el('div', 'af-content'), status = el('div', 'af-status')
  header.dataset.odysseyWindowMove = ''
  status.setAttribute('role', 'status')
  root.append(header, content, status)
  const generation = mountFactoryGeneration(root,header,content)
  host.register('app-factory', root)
  let project: ProjectDraft | undefined
  let documentCompareDemo: { draft: ProjectDraft; dispose(): void; analysis?: (signal: AbortSignal) => Promise<FactoryAiResult> } | undefined
  function stopDocumentCompareDemo() {
    const previous = documentCompareDemo
    documentCompareDemo = undefined
    previous?.dispose()
  }
  let chatScope: {projectId:string|null;scope:FactoryConversationScope}|undefined
  let profile = getFactoryProfile()
  let view: EditorView = 'home'
  const returnPages = new WeakMap<NonNullable<ReturnType<WorkspaceSurfaceHost['current']>>,EditorPage & {directoryOrigin?:EditorPage;managedDirectory?:boolean}>()
  function rememberPage(directoryOrigin?:EditorPage,managedDirectory?:boolean) {
    const location=host.current()
    if(location?.surface==='app-factory')returnPages.set(location,{view,project,directoryOrigin,managedDirectory})
  }
  function mountRunBack() {
    header.insertAdjacentHTML('afterbegin',workspaceBackButton('','previous-page'))
    header.querySelector<HTMLButtonElement>('[data-workspace-origin-back]')!.onclick=()=>host.back()
  }
  let epoch = 0
  let queue: Promise<void> = Promise.resolve()
  let storageQueue: Promise<void> = Promise.resolve()
  let pendingPreview: Promise<void> = Promise.resolve()
  const iconRequests = new Set<AbortController>()
  let clearBoard: ReturnType<typeof mountFactoryBoard> | undefined
  const officeSessions = new OfficeSessions(() => {
    doc.dispatchEvent(new win.Event('sherlock:digital-office-sessions'))
  }, (officeSession, version, draft) => {
    const owner = profile
    if (!owner || owner !== getFactoryProfile()) return
    void projects.office(owner,{action:'save-draft',officeSession,version,draft}).then(reply => {
      if (owner === profile && reply.status >= 500) report('草稿保存失败，请检查磁盘空间。')
    }).catch(() => { if (owner === profile) report('草稿保存失败，请检查磁盘空间。') })
  })
  let listRequest = 0
  const loadOfficeRows = () => {
    const owner = profile, ticket = ++listRequest
    if (!owner) return
    const venue = preferredVenue(win)
    void projects.office(owner, {action:'sidebar',venue,nativeSidebar:true}).then(({body}) => {
      if (ticket === listRequest && owner === profile && owner === getFactoryProfile() && Array.isArray(body.rows))
        officeSessions.list(body.rows,venue)
    }).catch(() => { /* A verified attach also supplies this account's row metadata. */ })
  }
  loadOfficeRows()
  let officePreview: ReturnType<typeof mountDigitalOffice> | undefined
  let leaveOfficeSidebar: (() => void) | undefined
  let preview: ReturnType<typeof mountAppFactoryPreview> | undefined
  let previewMarks:ReturnType<typeof mountFactoryPreviewMarks>|undefined
  let dismiss: (() => void) | undefined
  const active = () => getFactoryProfile() === profile && !!profile && host.current()?.surface === 'app-factory'
  const current = (p: ProjectDraft) => active() && project === p
  const untitled = (prototype=false) => doc.documentElement.dataset.odysseyLocale === 'en'
    ? (prototype ? 'Untitled prototype' : 'Untitled app')
    : (prototype ? '未命名原型' : '未命名应用')
  const residentDrafts = new Map<string,{draft:ProjectDraft;turns:number;size:{width:number;height:number}}>()
  const residentDraft = (id:string) => {
    const resident=residentDrafts.get(id)
    return resident?.draft.owner===getFactoryProfile()?resident:undefined
  }
  const workDraft = (id:string) => residentDraft(id)?.draft ??
    (project?.id===id && current(project) && view!=='run'?project:undefined)
  let generationSession=doc.body.dataset.appFactoryChatSession
  const syncGeneration=()=>generation.setScope(active() && view!=='run'?project?.id:undefined,generationSession)
  const generationSessionChanged=(event:Event)=>{
    const sessionId=(event as CustomEvent<{sessionId?:string}>).detail?.sessionId
    const inspiration=content.querySelector<HTMLButtonElement>('[data-factory-welcome-inspiration]')
    if(inspiration)inspiration.disabled=!!project && !sessionId
    // The right pane briefly clears its binding while restoring the same session.
    if(!sessionId)return
    generationSession=sessionId
    if (doc.body.dataset.appFactoryProject === digitalEfundAppId) officePreview?.switchSession(sessionId)
    syncGeneration()
    rememberConversationView()
  }
  function report(error: unknown) {
    if (host.current()?.surface === 'app-factory') status.textContent = error instanceof Error ? error.message : String(error)
  }
  function button(label: string, action: () => unknown, cls = '') {
    const b = doc.createElement('button')
    b.type = 'button'; b.className = cls; b.textContent = label
    b.onclick = () => { try { Promise.resolve(action()).catch(report) } catch (error) { report(error) } }
    return b
  }
  function blank(name: string): ProjectDraft {
    if (!profile || profile !== getFactoryProfile()) throw Error('当前账户尚未就绪。')
    return {owner:profile, id:'factory-app-' + win.crypto.randomUUID(), name, description:'', icon:'',
      board:emptyFactoryBoard(), html:'', revision:0, updatedAt:Date.now()}
  }
  function editSession(p: ProjectDraft) {
    return p.id === doc.body.dataset.appFactoryProject ? doc.body.dataset.appFactoryChatSession : undefined
  }
  // Capture edits before queuing the write. Each transaction checks the previous revision.
  function persist(p: ProjectDraft, label?: string, sessionId?: string) {
    p.updatedAt = Date.now()
    const edit = {...p}
    const snapshot: ProjectVersion | undefined = label ? {...edit, versionId:win.crypto.randomUUID(), createdAt:p.updatedAt, label} : undefined
    const done = queue.then(async () => {
      p.revision = await projects.save(edit, p.revision, snapshot)
      if (p.owner === profile) projectsChanged()
      if (sessionId) recordSidebarSessionUse(sessionId)
      return snapshot
    })
    queue = done.then(()=>{},()=>{})
    return done
  }
  function closeDialog() { const hide = dismiss; dismiss = undefined; hide?.() }
  function clearWorkspace(keepTownOpening = false) {
    directory = undefined
    projectList = undefined
    win.clearTimeout(projectRefresh)
    delete doc.body.dataset.appFactoryEntry
    closeDialog()
    clearBoard?.(); clearBoard = undefined
    previewMarks?.dispose(); previewMarks=undefined
    officePreview?.dispose(); officePreview = undefined
    preview?.dispose(); preview = undefined
    pendingPreview=Promise.resolve()
    root.removeAttribute('aria-labelledby')
    root.setAttribute('aria-label',createAppLabel)
    delete header.dataset.officeSessions
    header.replaceChildren(); header.classList.remove('workspace-app-topbar','af-editor-header','af-directory-topbar'); delete header.dataset.workspaceAppView
    if (!keepTownOpening) content.replaceChildren()
    status.textContent = ''
  }
  const conversationScope=():FactoryConversationScope=>view==='run'?'published':'draft'
  function rememberConversationView() {
    const p=project, sessionId=doc.body.dataset.appFactoryChatSession
    if(p && sessionId && p.id===doc.body.dataset.appFactoryProject && p.owner===getFactoryProfile() &&
        doc.body.dataset.appFactoryConversationScope===conversationScope() && view!=='directory')
      void projects.rememberConversationView(p.owner,p.id,sessionId,view).catch(()=>{})
  }
  function setChatScope(keepCurrent = false, createSession = false, restoreSession?:string) {
    const projectId = project?.id ?? null, scope=conversationScope()
    if (!restoreSession && chatScope?.projectId===projectId && chatScope.scope===scope && (!createSession || doc.body.dataset.appFactoryNewProject !== projectId)) return
    chatScope = {projectId,scope}
    if (projectId) {
      doc.body.dataset.appFactoryProject=projectId
      doc.body.dataset.appFactoryConversationScope=scope
    } else {
      delete doc.body.dataset.appFactoryProject
      delete doc.body.dataset.appFactoryConversationScope
    }
    if (createSession && projectId) doc.body.dataset.appFactoryNewProject = projectId
    else delete doc.body.dataset.appFactoryNewProject
    doc.dispatchEvent(new win.CustomEvent('sherlock:app-factory-chat-scope', {
      detail: {projectId, scope, existing: !!project && (project.revision > 0 || view === 'run'), keepCurrent, createSession,restoreSession}
    }))
  }
  async function conversations(projectId: string, visibleIds: string[]) {
    const p = project, scope=conversationScope()
    if (!p || p.id !== projectId || !current(p)) return []
    await queue
    if (!current(p) || scope!==conversationScope() || (!p.revision && scope!=='published')) return []
    const result = await projects.conversations(p.owner, p.id, visibleIds, scope)
    return current(p) && scope===conversationScope() ? result : []
  }
  async function bindConversation(projectId: string, sessionId: string) {
    const p = project, scope=conversationScope()
    if (!p || p.id !== projectId || !current(p)) throw Error('当前应用已切换。')
    await queue
    if (!current(p) || scope!==conversationScope()) throw Error('当前应用已切换。')
    if (p.revision || scope==='published') {
      await projects.bindConversation(p.owner, p.id, sessionId, scope)
      if (scope === 'draft' && current(p)) projectsChanged()
    }
  }
  function showProjectConversations(anchor: HTMLButtonElement, p: ProjectDraft) {
    return factoryConversationMenu(doc, anchor, {
      projectId:p.id, current:()=>current(p), editorMenu, close:closeDialog,
      conversations:ids=>conversations(p.id,ids), bind:id=>bindConversation(p.id,id), report
    })
  }
  function dialog(title: string, returnTo?: HTMLElement, canDismiss = () => true) {
    closeDialog()
    previewMarks?.dismissComment()
    const requestClose = () => { if (canDismiss()) closeDialog() }
    const before = returnTo ?? doc.activeElement as HTMLElement | null
    const layer = el('div','af-shade'), box = el('section','af-dialog')
    box.setAttribute('role','dialog'); box.setAttribute('aria-label', title); box.setAttribute('aria-modal','false')
    const previousInert=[header.inert,content.inert] as const
    header.inert=true;content.inert=true
    const row = el('div','af-dialog-title')
    const close = button('关闭',requestClose)
    row.append(el('h2','',title),close); box.append(row); layer.append(box); root.append(layer)
    layer.onclick = e => {if (e.target === layer) requestClose()}
    const key = (e: KeyboardEvent) => { if(e.key==='Escape') {e.preventDefault();requestClose()} }
    layer.addEventListener('keydown',key)
    dismiss = () => { layer.remove(); [header.inert,content.inert]=previousInert; if(before?.isConnected)before.focus() }
    close.focus()
    return box
  }
  function managementButton(p: ProjectDraft) {
    const control=button('',()=>manage(p),'af-manage-button')
    const label='应用管理'
    control.setAttribute('aria-label',label)
    control.setAttribute('aria-haspopup','dialog')
    control.title=label
    const glyph=el('i')
    glyph.setAttribute('aria-hidden','true')
    glyph.style.maskImage=`url('${workspaceSettingsIcon.replaceAll("'", '%27')}')`
    control.append(glyph)
    return control
  }
  function listingFor(id:string) {
    return isFactoryAppId(id) ? getFactoryAppListing(id) : undefined
  }
  // Both entry points and the directory use the same ordered project snapshot.
  // Do not look up or create a conversation until a project is actually opened.
  let directory: ReturnType<typeof mountFactoryProjectDirectory> | undefined
  let projectList: Promise<ReturnType<typeof factoryProjectSummary>[]> | undefined
  let projectRefresh: number | undefined
  function readProjectList() {
    const owner = profile
    if (!owner || !active() || view === 'run') return Promise.resolve([])
    if (!projectList) {
      const request = queue.then(async () => {
        if (!active() || owner !== profile) return []
        const rows = await projects.list(owner)
        if (!active() || owner !== profile) return []
        return rows.map(entry => factoryProjectSummary(entry, listingFor(entry.id)))
      })
      projectList = request
      void request.catch(() => { if (projectList === request) projectList = undefined })
    }
    return projectList
  }
  function projectsChanged() {
    projectList = undefined
    if (!active() || view === 'run') return
    win.clearTimeout(projectRefresh)
    projectRefresh = win.setTimeout(() => {
      void directory?.refresh().catch(report)
      doc.dispatchEvent(new win.Event('sherlock:app-factory-projects-change'))
    }, 100)
  }
  async function sidebarProjects() {
    const owner = profile
    const rows = await readProjectList()
    if (!active() || owner !== profile || view === 'run') return []
    return rows.map(({id, name, updatedAt, draftSessionIds}) => ({id, name, updatedAt, draftSessionIds}))
  }
  let projectSelection = 0
  async function openSidebarProject(id: string) {
    if (!isFactoryAppId(id) || !active() || view === 'run' || !profile) return
    if (directory) return directory.open(id)
    // Switching projects opens Work once the target session is known.
    if (project?.id === id && view !== 'home')
      doc.dispatchEvent(new win.CustomEvent('sherlock:app-factory-show-chat', {detail:{ensureTab:true}}))
    closeDialog()
    return selectDraft(profile, id)
  }
  async function selectDraft(owner: string, id: string, menu?: HTMLElement) {
    const ticket = ++projectSelection, mark = epoch
    if (project?.id === id && view !== 'home') { closeDialog(); return }
    const valid = () => ticket === projectSelection && mark === epoch && owner === profile && active() && (!menu || menu.isConnected)
    await queue
    if (!valid()) return
    const draft = await projects.load(owner, id)
    if (!valid()) return
    if (!draft) { projectsChanged(); return }
    change(draft.html ? 'preview' : 'board', draft)
  }
  function updateDraftTitle(name: string) {
    const switcher=header.querySelector<HTMLButtonElement>('.af-project-switch')
    const title=switcher?.querySelector<HTMLElement>('.af-project-name')
    if(!switcher || !title)return
    title.textContent=name
    switcher.title='切换项目 · '+name
    switcher.setAttribute('aria-label','切换项目，'+name)
  }
  function plus(icon=factoryPlusIcon) {
    const glyph=el('span','af-plus')
    glyph.setAttribute('aria-hidden','true')
    glyph.style.maskImage='url("'+icon+'")'
    return glyph
  }
  function startNewApp(draft = blank(untitled())) {
    change('home',draft,false,true)
    doc.dispatchEvent(new win.CustomEvent('sherlock:app-factory-show-chat'))
    win.requestAnimationFrame(()=>{
      if(current(draft))doc.querySelector<HTMLTextAreaElement>('#odyssey-right-workspace-panel textarea, .sRp_composer textarea')?.focus({preventScroll:true})
    })
  }
  async function startDraft() {
    const draft=view==='home' && project ? project : blank(untitled(true))
    change('board',draft,false,draft!==project)
    await persist(draft)
    const sessionId = doc.body.dataset.appFactoryChatSession
    if (sessionId && current(draft)) await bindConversation(draft.id,sessionId)
  }
  function assetReader(p:ProjectDraft,scope:'draft'|'published') {
    const releaseId=scope==='published'?(p as Partial<ProjectVersion>).versionId:undefined
    return async(assetId:string)=>{
      if(!current(p)||scope==='published'&&!releaseId)throw Error('当前应用或版本已切换。')
      const bytes=await projects.readAsset(p.owner,p.id,assetId,releaseId)
      if(!current(p))throw Error('当前应用已切换。')
      return bytes
    }
  }
  // ID alone is insufficient. Only the exact HTML read from the installed
  // built-in can obtain this capability, never an edited draft or import.
  const installedOffices = new WeakMap<ProjectDraft, OfficePages>()
  const builtInTroy=new WeakMap<ProjectDraft,string>()
  function showOpening(host: HTMLElement, town: boolean) {
    // Keep one running animation across the local snapshot read and the frame mount.
    if (town) {
      const existing = host.querySelector<HTMLElement>(':scope > [data-town-opening]:only-child')
      if (existing) return existing
      const opening = el('div', 'af-town-opening')
      opening.dataset.townOpening = ''
      opening.setAttribute('role', 'status')
      opening.setAttribute('aria-label', '正在加载易方达小镇')
      opening.innerHTML = townLogo
      host.replaceChildren(opening)
      return opening
    }
    const opening = appFactoryOpening(doc)
    host.replaceChildren(opening)
    return opening
  }
  function mountPreview(p: ProjectDraft, pane: HTMLElement, scope: 'draft'|'published',markButton?:HTMLButtonElement) {
    const mark=epoch
    const stage=markButton?el('div','af-preview-stage'):undefined
    const frameHost=stage?el('div','af-preview-frame'):pane
    const office = scope === 'published' && p.id === digitalEfundAppId ? installedOffices.get(p) : undefined
    const opening = showOpening(frameHost, !!office)
    if(stage){pane.classList.add('af-author-preview');stage.append(frameHost);pane.replaceChildren(stage)}
    pendingPreview=storageQueue.then(async()=>{
      if (office && p.html === office.html) {
        const valid = () => mark === epoch && current(p) && getFactoryProfile() === p.owner && p.html === office.html
        if (valid()) officePreview = mountDigitalOffice(frameHost, office, valid, data => projects.office(p.owner, data),
          officeSessions, officeSettings ? { topbar: header, ...officeSettings } : undefined, {
            collection: session => clientTheaterCollection(doc, p.owner, session),
            connect(session) {
              const {port1,port2} = new MessageChannel()
              ipcRenderer.postMessage('digital-office:theater', {owner:p.owner, session}, [port2])
              return port1
            },
            open: openTheaterBook
          }, (host, active) => mountLibraryCatalog(host, active, {
            received: refresh => ipcRenderer.invoke('knowledge:request', 'public-catalog', { refresh }),
            receipts: () => ipcRenderer.invoke('knowledge:request', 'library-receipts'),
            withdraw: async (id, shareId) => {
              await ipcRenderer.invoke('knowledge:request', 'unshare', { id, shareId })
            },
            add: file => ipcRenderer.invoke('knowledge:request', 'import-file', {
              transferId: crypto.randomUUID(), path: filePath(file),
            }),
            publish: async (id, category) => {
              await ipcRenderer.invoke('knowledge:request', 'share', { id, category })
            },
          }), computers)
        return
      }
      const initial=await projects.readData(p.owner,p.id,scope)
      if(mark!==epoch || !current(p))return
      let html = p.html
      if (scope === 'draft' && html.includes('<title>文档比对 · Odyssey</title>') &&
          previousDocumentCompareTemplates.has(await factoryPreviewKey(html))) {
        const updated = await readDocumentCompareTemplate()
        if (mark !== epoch || !current(p) || p.html !== html) return
        p.html = updated
        try { await persist(p, '更新文档比对模板') }
        catch (error) {
          if (p.html === updated) p.html = html
          throw error
        }
        if (mark !== epoch || !current(p)) return
        html = p.html
      }
      if (mark !== epoch || !current(p)) return
      let troyNight:TroyService|undefined
      if(scope==='published'&&p.id===troyAppId&&builtInTroy.get(p)===html){
        const ready=await projects.troyNight(p.owner,{kind:'ready'}).catch(()=>null)
        if(mark!==epoch||!current(p)||p.html!==html)return
        if(ready?.status===200)troyNight=job=>{
          if(job.kind!=='cancel'&&job.kind!=='release'&&(mark!==epoch||!current(p)||getFactoryProfile()!==p.owner))
            return Promise.resolve({status:403})
          return projects.troyNight(p.owner,job)
        }
      }
      const displayHtml = documentComparePreviewLayout(html)
      preview=mountAppFactoryPreview(frameHost,displayHtml,{initial,apply:change=>{
        const write=storageQueue.then(()=>projects.updateData(p.owner,p.id,scope,change))
        storageQueue=write.catch(e=>{if(current(p))report(e)})
        return write
      }}, {owner:p.owner,projectId:p.id,scope,open:openFactoryBundle}, assetReader(p,scope), readFactoryPreviewLibrary, true,
        { readCompareKnowledgeFile,troyNight,
          takeDemoAnalysis() {
            const demo = documentCompareDemo
            if (scope !== 'draft' || demo?.draft !== p || !current(p)) return
            const analysis = demo.analysis
            delete demo.analysis
            return analysis
          },
          completeAi(prompt, signal) {
            const releaseId = scope === 'published' ? (p as Partial<ProjectVersion>).versionId : undefined
            if (!current(p) || (scope === 'published' && !releaseId)) throw Error('当前应用或版本已切换。')
            return completeFactoryAppAi({ owner: p.owner, projectId: p.id, releaseId }, prompt, signal)
          } })
      if(stage && markButton) {
        const previewKey=await factoryPreviewKey(html)
        if(mark!==epoch || !current(p))return
        previewMarks=mountFactoryPreviewMarks(stage,markButton,preview.marks,{projectId:p.id,previewKey,current:()=>mark===epoch && current(p),
          showPreview:()=>header.querySelector<HTMLButtonElement>('.af-tabs [aria-controls$="-preview-panel"]')?.click(),report:message=>report(Error(message))})
        previewMarks.show(view==='preview')
      }
    })
    void pendingPreview.catch(()=>opening.remove())
    return pendingPreview
  }
  function draftHeader(p: ProjectDraft, next: FactoryEditorView) {
    header.classList.add('af-editor-header')
    const switcher=button('',()=>recent(switcher),'af-project-switch')
    const title=el('span','af-project-name',p.name)
    title.setAttribute('data-ui-preserve','')
    const chevron=el('i','af-project-chevron')
    chevron.innerHTML=sheetIcon('down',12)
    switcher.append(plus(p.icon ? displayFactoryIcon(p.icon) : undefined),title,chevron)
    configureFactoryMenuButton(switcher)
    const tabs=el('div','af-tabs'), tools=el('div','af-tools')
    const versions=button('',()=>history(p,versions),'af-history-button')
    versions.title='版本管理'
    versions.setAttribute('aria-label',versions.title)
    const clock=el('i','af-header-glyph')
    clock.setAttribute('aria-hidden','true')
    clock.style.maskImage='url("'+historyIcon+'")'
    versions.append(clock)
    configureFactoryMenuButton(versions)
    const publish=button('',()=>publication(p,publish),'af-publish-action')
    const caption=el('span','af-action-label','发布')
    publish.innerHTML=sheetIcon('upload',15)
    publish.append(caption)
    publish.setAttribute('aria-label','发布应用')
    publish.title=p.html?'发布应用':'生成应用后可发布'
    publish.disabled=!p.html
    const markButton=factoryMarkButton(doc)
    tools.append(markButton,versions,publish)
    header.append(switcher,tabs,tools)
    updateDraftTitle(p.name)
    function showExistingActions(name: string) {
      if(!current(p)||!tools.isConnected)return
      updateDraftTitle(name)
      publish.setAttribute('aria-label','发布新版本')
      publish.title='发布新版本'
      caption.textContent='发布新版本'
      tools.insertBefore(managementButton(p),publish)
    }
    const listing=listingFor(p.id)
    if(listing)showExistingActions(listing.name)
    else if(p.revision>0) {
      void projects.release(p.owner,p.id).then(release=>{if(release)showExistingActions(listingFor(p.id)?.name??release.name)}).catch(error=>{if(current(p))report(error)})
    }
    let opening=false
    mountFactoryEditorTabs(tabs,content,next,!!p.html,(mode,pane)=>{
      const switched=view!==mode
      view=mode
      if(switched){rememberConversationView();agent.releaseInactive()}
      rememberPage()
      markButton.hidden=mode!=='preview'
      previewMarks?.show(mode==='preview')
      if(mode==='preview')clearBoard?.finishDrawing()
      if(mode==='board' && !clearBoard) {
        clearBoard=mountFactoryBoard(pane,p.board,(board, contentEdited, rolledBack)=>{
          // The host changes surfaces before disposing the old board. Its final
          // visible stroke still belongs to this draft and account.
          if(project!==p || getFactoryProfile()!==p.owner)return
          p.board=board
          if(rolledBack)return
          const saving=persist(p, undefined, contentEdited ? editSession(p) : undefined)
          void saving.catch(e=>{if(current(p))report(e)})
          return saving
        },{filePath,readDocument:readFactoryDocument})
      } else if(mode==='preview' && !preview && !opening) {
        opening=true
        void mountPreview(p,pane,'draft',markButton).catch(e=>{if(current(p))report(e)}).finally(()=>{opening=false})
      }
    })
  }
  function change(next: EditorView, p?: ProjectDraft, keepCurrent = false, createSession = false, restoreSession?:string) {
    if (documentCompareDemo && p !== documentCompareDemo.draft) stopDocumentCompareDemo()
    if(project!==p || view!==next)rememberConversationView()
    if(p && next!=='run')p=residentDraft(p.id)?.draft??p
    epoch++; clearWorkspace(next === 'run' && !!p && installedOffices.has(p)); project=p; view=next
    if (next !== 'run') doc.body.dataset.appFactoryEntry =
      host.current()?.route === manageAppsRoute ? manageAppsRoute : 'app-factory'
    rememberPage()
    setChatScope(keepCurrent,createSession,restoreSession)
    syncGeneration()
    agent.releaseInactive()
    delete doc.body.dataset.appFactoryAppId
    doc.dispatchEvent(new win.Event('sherlock:app-factory-projects-change'))
    if(next==='home'){
      const brand=el('span','af-factory-title',createAppLabel)
      brand.prepend(plus());header.append(brand)
      const welcome=el('div','af-welcome')
      welcome.insertAdjacentHTML('afterbegin',workspaceWelcomeDots)
      const glyph=el('div','af-welcome-icon');glyph.append(plus())
      welcome.append(glyph,el('h1','',createAppLabel),
        el('p','','在右侧对话中描述你想创建的应用。'))
      const actions=el('div','ew-workspace-empty-actions')
      const inspiration=button('生成随机灵感',()=>{
        doc.dispatchEvent(new win.CustomEvent('sherlock:app-factory-show-chat',{detail:{ensureTab:true}}))
        const sessionId=doc.body.dataset.appFactoryChatSession
        win.dispatchEvent(new win.CustomEvent('sherlock:mode-quick-prompt',{
          detail:{mode:'app-factory',action:'random-inspiration',sessionId,pending:!sessionId,
            prompt:nextInspiration(doc.documentElement.dataset.odysseyLocale==='en')}
        }))
      },'af-welcome-primary')
      inspiration.dataset.factoryWelcomeInspiration=''
      inspiration.disabled=!!project && !doc.body.dataset.appFactoryChatSession
      const sketch=button('绘制参考原型',startDraft,'af-welcome-primary')
      inspiration.insertAdjacentHTML('afterbegin',sheetIcon('dice',16))
      sketch.insertAdjacentHTML('afterbegin',sheetIcon('palette',16))
      actions.append(inspiration,sketch,button('最近项目',openDirectory))
      welcome.append(actions);content.append(welcome)
    } else if(next==='run' && p) {
      doc.body.dataset.appFactoryAppId=p.id
      header.classList.add('workspace-app-topbar')
      header.dataset.workspaceAppView=p.id
      const office = installedOffices.has(p)
      const heading = button('', () => office ? officePreview?.show() : showProjectConversations(heading,p),
        'workspace-app-title' + (office ? '' : ' af-run-conversations'))
      heading.setAttribute('aria-label',(office ? '打开右侧对话，' : '项目对话，')+p.name)
      heading.title = office ? '打开右侧对话' : '项目对话'
      if (!office) configureFactoryMenuButton(heading)
      const icon=el('i','af-app-glyph')
      icon.setAttribute('aria-hidden','true')
      icon.style.maskImage='url("'+displayFactoryIcon(p.icon)+'")'
      const title=el('span','af-project-name',p.name)
      title.setAttribute('data-ui-preserve','')
      title.id='af-running-app-title'
      root.setAttribute('aria-labelledby',title.id)
      heading.append(icon,title)
      if(p.hideBackButton!==true)mountRunBack()
      header.append(heading)
      if (office) header.dataset.officeSessions = p.id
      else if (p.id !== troyAppId) header.append(managementButton(p))
      if(p.html)void mountPreview(p,content,'published').catch(e=>{if(current(p))report(e)})
    } else if(p && (next==='board' || next==='preview')) {
      draftHeader(p,next)
    }
  }
  function editorMenu(anchor: HTMLButtonElement, options: FactoryEditorMenuOptions) {
    const wasOpen = anchor.getAttribute('aria-expanded') === 'true'
    closeDialog()
    if (wasOpen) return
    const menu = showFactoryEditorMenu(root, anchor, options, closeDialog)
    dismiss = menu.dispose
    return menu
  }

  function openDirectory(origin:EditorPage={project,view},managedDirectory=false) {
    if (!profile) throw Error('当前账户尚未就绪。')
    const owner = profile, previous = origin.project, previousView = origin.view
    change('directory')
    rememberPage(origin,managedDirectory)
    const mark = epoch
    const isOpen = () => mark === epoch && active() && profile === owner
    const back = managedDirectory ? undefined : button('', async () => {
      await queue
      if (!isOpen()) return
      const draft = previous?.revision ? await projects.load(owner, previous.id) : previous
      if (isOpen()) change(draft ? previousView : 'home', draft)
    })
    const backLabel = managedDirectory ? undefined :
      previousView === 'board' || previousView === 'preview' ? '返回编辑器' : `返回「${createAppLabel}」`
    const title=managedDirectory ? '管理我的应用' : createAppLabel
    if(managedDirectory)root.setAttribute('aria-label',title)
    const updateTopbar = mountProjectDirectoryTopbar(header, back)
    updateTopbar(title, `url("${managedDirectory ? factoryManagementIcon : factoryPlusIcon}")`, backLabel)
    directory = mountFactoryProjectDirectory(content, {
      read: readProjectList,
      async select(action, entry, anchor, target) {
        await queue
        if (!isOpen() || !target.active()) return
        const draft = await projects.load(owner, entry.id)
        if (!isOpen() || !target.active()) return
        if (!draft) { projectsChanged(); return }
        if (action === 'edit') change(draft.html ? 'preview' : 'board', draft)
        else if (action === 'manage') await manage(draft, target)
        else confirmDelete(draft, anchor, target)
      },
      create: startDraft, report
    })
  }

  async function recent(anchor: HTMLButtonElement) {
    if(!profile)throw Error('当前账户尚未就绪。')
    const owner = profile
    const menu = editorMenu(anchor, {
      title: '项目切换', section: '最近项目', align: 'start',
      actions: [
        factoryMenuItem(button(createAppLabel, startNewApp), 'add'),
        factoryMenuItem(button('新建原型', startDraft), 'prototype')
      ],
      footer: factoryMenuItem(button('查看全部项目', openDirectory), 'project')
    })
    if (!menu) return
    const list = menu.list
    const records = await readProjectList()
    if (!list.isConnected || !active() || profile !== owner) return
    if (!records.length) list.append(el('p', 'af-menu-empty', '还没有项目。'))
    for (const entry of records) {
      const selected = project?.id === entry.id
      const {name, state} = entry
      const row = button(name, () => selectDraft(owner, entry.id, list))
      factoryMenuItem(row, 'project', {status: state, checked: selected})
      row.title = name + ' · ' + state
      list.append(row)
    }
  }

  async function history(p: ProjectDraft, anchor?: HTMLButtonElement) {
    const trigger = anchor ?? header.querySelector<HTMLButtonElement>('.af-history-button')
    if (!trigger || !current(p)) return
    let saving = false, request = 0, selection = 0
    const save = button('保存当前版本', async () => {
      if (saving || !current(p)) return
      saving = true
      try {
        await persist(p, '手动保存')
        await refresh()
        if (list.isConnected) list.scrollTop = 0
      } finally { saving = false }
    })
    const menu = editorMenu(trigger, {
      title: '版本管理', section: '历史版本', align: 'end',
      actions: [factoryMenuItem(save, 'save')],
      footer: factoryMenuItem(button('删除项目', () => confirmDelete(p, trigger)), 'delete')
    })
    if (!menu) return
    const list = menu.list
    const refresh = async () => {
      const mark = ++request
      await queue
      if (!current(p) || !list.isConnected) return
      const versions = await projects.versions(p.owner, p.id)
      if (mark !== request || !current(p) || !list.isConnected) return
      const rows = versions.map(entry => {
        const label = (entry.releaseNumber ? 'v' + entry.releaseNumber + ' · ' : '') + entry.label
        const row = button(label, async () => {
          const chosen = ++selection
          const snapshot = await projects.version(p.owner, p.id, entry.versionId)
          if (chosen !== selection || !snapshot || !current(p) || !list.isConnected) return
          confirmRestore(p, snapshot, label, trigger)
        })
        return factoryMenuItem(row, 'version', {timestamp: entry.createdAt})
      })
      list.replaceChildren(...(rows.length ? rows : [el('p', 'af-menu-empty', '保存版本后，可以在这里恢复。')]))
    }
    await refresh()
  }

  function confirmRestore(p: ProjectDraft, snapshot: ProjectVersion, label: string, anchor: HTMLButtonElement) {
    const box = dialog('恢复为草稿', anchor)
    const restore = button('恢复此版本', async () => {
      restore.disabled = true
      const sessionId = editSession(p)
      try {
        await persist(p, '恢复前的草稿')
        if (!current(p) || !box.isConnected) return
        const {name,description,icon,board,html} = snapshot
        const restored = {...p,name,description,icon,board,html}
        const changed = name !== p.name || description !== p.description || icon !== p.icon ||
          html !== p.html || JSON.stringify(board.items) !== JSON.stringify(p.board.items)
        await persist(restored, '已恢复的版本', changed ? sessionId : undefined)
        if (current(p)) change(html ? 'preview' : 'board', restored)
      } finally { restore.disabled = false }
    }, 'af-primary')
    const actions = el('div', 'af-buttons')
    actions.append(button('取消', () => history(p, anchor)), restore)
    const versionLabel=el('h3', '', label)
    versionLabel.setAttribute('data-factory-version-label','')
    box.append(versionLabel, el('p', '', '恢复此版本前会保存当前草稿。已发布的应用继续使用发布版本。'), actions)
  }

  async function manage(p: ProjectDraft, directory?: FactoryDirectoryTarget) {
    const id=p.id, mark=epoch
    const selected = () => mark === epoch && active() && profile === p.owner && (directory ? directory.active() : current(p))
    if(!isFactoryAppId(id)||!selected())return
    await queue
    if(!selected())return
    const expected=readFactoryReleaseListing(id,p.owner)
    const release=await projects.release(p.owner,id,expected?.releaseId)
    if(!selected())return
    closeDialog()
    const generateIcon = (description: string, signal: AbortSignal) => requestFactoryIcon(doc,description,signal)
    if(!release) {
      if(!directory || expected)throw Error('未找到这个应用的发布版本。')
      dismiss=showFactoryDraftDetails(root,p,async details=>{
        if(!selected())throw Error('当前项目已切换。')
        await persist({...p,...details})
        if(selected())void directory.refresh().catch(report)
      },generateIcon)
      return
    }
    const initial=expected??{...release,id}
    dismiss=showFactoryManagement(root,initial,{releaseNumber:release.releaseNumber,listed:expected?.listed??false},async(details,listed)=>{
      if(!selected())throw Error('当前应用已切换。')
      const draft=view==='run' && !listed ? await projects.load(p.owner,id) : undefined
      if(view==='run' && !listed && !draft)throw Error('未找到这个应用的项目。')
      if(!expected) {
        const latest=await projects.release(p.owner,id)
        if(latest?.versionId!==release.versionId)throw Error('发布版本已更新，请重新打开应用管理。')
      }
      if(!selected())throw Error('当前应用已切换。')
      saveFactoryAppListing({id,releaseId:release.versionId,...details},listed,expected,p.owner)
      if(directory) { void directory.refresh().catch(report); return }
      if(draft) {
        change(draft.html?'preview':'board',draft)
        return
      }
      // Keep the running frame and its unsaved inputs when editing listing details.
      if(view!=='run'){updateDraftTitle(details.name);return}
      Object.assign(p,details)
      const name=header.querySelector<HTMLElement>('.af-project-name')
      const icon=header.querySelector<HTMLElement>('.af-app-glyph')
      if(name)name.textContent=details.name
      if(icon)icon.style.maskImage='url("'+displayFactoryIcon(details.icon)+'")'
    },generateIcon)
  }

  function confirmDelete(p:ProjectDraft, anchor:HTMLButtonElement, directory?:FactoryDirectoryTarget) {
    let deleting=false
    const box=dialog('删除项目', anchor, ()=>!deleting)
    const selected=()=>active() && profile===p.owner && box.isConnected && (directory ? directory.active() : current(p))
    const revision=p.revision
    const name=el('h3','',listingFor(p.id)?.name??p.name)
    name.setAttribute('data-ui-preserve','')
    box.append(name,
      el('p','','将永久删除这个项目的草稿、全部版本、专属附件和运行数据，同时移除所有应用入口。'))
    const actions=el('div','af-buttons')
    const errorMessage=el('p','af-delete-error')
    errorMessage.setAttribute('role','alert')
    errorMessage.hidden=true
    const submit=button('永久删除',async()=>{
      if(deleting || !selected()) return
      deleting=true
      for(const control of box.querySelectorAll('button'))control.disabled=true
      errorMessage.hidden=true
      try {
        await queue; await storageQueue
        if(!selected())return
        const latest=await projects.load(p.owner,p.id)
        if(!selected())return
        if(latest && latest.revision!==revision)throw Error('项目已更新，请重新打开后删除。')
        unpublishFactoryApp(p.id,p.owner)
        await projects.remove(p.owner,p.id,revision)
        if (profile === p.owner) projectsChanged()
        residentDrafts.delete(p.id)
        agent.releaseInactive()
        removeFactoryAppListing(p.id,p.owner)
        if(!selected())return
        if(directory) { closeDialog(); await directory.refresh() }
        else change('home')
      } catch(error) {
        if(!selected())return
        errorMessage.textContent=error instanceof Error?error.message:String(error)
        errorMessage.hidden=false
      } finally {
        deleting=false
        for(const control of box.querySelectorAll('button'))control.disabled=false
      }
    },'af-destructive')
    actions.append(button('取消',directory ? closeDialog : ()=>history(p,anchor)),submit)
    box.append(errorMessage,actions)
  }
  async function publication(p: ProjectDraft, anchor: HTMLButtonElement) {
    if (anchor.disabled || !current(p) || !p.html) return
    const mark = epoch
    const sameProject = () => current(p) && epoch === mark && anchor.isConnected
    closeDialog()
    anchor.disabled = true
    let expected: ReturnType<typeof listingFor>, release: Awaited<ReturnType<typeof projects.release>>
    try {
      await queue
      if (!sameProject()) return
      expected = readFactoryReleaseListing(p.id, p.owner)
      release = await projects.release(p.owner, p.id, expected?.releaseId)
    } finally { anchor.disabled = false }
    if (!sameProject() || dismiss) return
    const existing = expected ?? release
    const listed = expected?.listed ?? !existing
    let confirmation: HTMLElement | undefined, pendingId: string | undefined, committedId: string | undefined
    const stillOpen = () => sameProject() && (!confirmation || confirmation.isConnected)

    // If the native reply was lost, consult the persisted pointer before discarding
    // its snapshot. An unavailable catalog leaves the candidate intact for retry.
    async function recoverAttempt() {
      if (!pendingId) return
      if (readFactoryReleaseListing(p.id, p.owner)?.releaseId === pendingId) committedId = pendingId
      else await projects.discardRelease(p.owner, p.id, pendingId)
      pendingId = undefined
    }
    function publish(details: Pick<ProjectDraft, 'name' | 'description' | 'icon'>) {
      const done = queue.then(async () => {
        if (pendingId) await recoverAttempt()
        if (!stillOpen()) return
        if (!committedId) {
          const icon = normalizeFactoryIcon(details.icon)
          if (!icon) throw Error('请选择有效的应用图标。')
          const identity = {name: details.name, description: details.description, icon}
          const originalName = p.name
          const edit = {...p, ...(!existing && identity), updatedAt: Date.now()}
          const versionId = win.crypto.randomUUID()
          p.revision = await projects.stageRelease(edit, p.revision, versionId, identity)
          p.updatedAt = edit.updatedAt
          if (!existing && p.name === originalName && p.html === edit.html) Object.assign(p, identity)
          if (!stillOpen()) {
            await projects.discardRelease(p.owner, p.id, versionId)
            return
          }
          pendingId = versionId
          try {
            publishFactoryRelease({id: p.id, ...identity, releaseId: versionId}, listed, expected, p.owner)
            committedId = versionId
            pendingId = undefined
          } catch (reason) {
            await recoverAttempt()
            if (!committedId) throw reason
          }
        }
        // Retrying this dialog after a failed acknowledgement finishes the same release.
        await projects.confirmRelease(p.owner, p.id, committedId)
        if (!stillOpen()) return
        const published = listingFor(p.id)
        change('preview', p)
        const trigger = header.querySelector<HTMLButtonElement>('.af-publish-action') ?? undefined
        const box = dialog(existing ? '新版本已发布' : '应用已发布', trigger)
        const onShelf = published?.listed ?? listed
        const message = existing
          ? (onShelf ? '应用保持上架，原有入口现已运行新版本。' : '应用保持下架，可在应用管理中重新上架。')
          : '应用已添加到首页输入框下方的应用栏，也可以加入顶栏和左侧快捷入口。'
        const name=el('h3', '', published?.name ?? details.name)
        name.setAttribute('data-ui-preserve','')
        box.append(name, el('p', '', message))
        const actions = el('div', 'af-buttons')
        actions.append(onShelf ? button('打开应用', () => open(p.id), 'af-primary') : button('完成', closeDialog, 'af-primary'))
        box.append(actions)
      })
      queue = done.then(() => {}, () => {})
      return done
    }

    if (!existing) {
      const replaying = p === documentCompareDemo?.draft
      dismiss = showFactoryPublish(root, p, publish, (description, signal) => requestFactoryIcon(doc, description, signal),
        replaying ? documentCompareDemoIcon : undefined)
      return
    }
    confirmation = dialog('发布新版本', anchor)
    const summary = listed ? '发布后应用保持上架，原有入口将运行当前草稿。' : '发布后应用保持下架，重新上架时将运行当前草稿。'
    const error = el('p')
    error.setAttribute('role','alert')
    error.hidden = true
    const actions = el('div', 'af-buttons')
    const submit = button('发布新版本', async () => {
      if (submit.disabled) return
      submit.disabled = true
      error.hidden = true
      try { await publish(existing) }
      catch (reason) { error.textContent = reason instanceof Error ? reason.message : String(reason); error.hidden = false }
      finally { submit.disabled = false }
    }, 'af-primary')
    actions.append(button('取消', closeDialog), submit)
    const name=el('h3', '', existing.name)
    name.setAttribute('data-ui-preserve','')
    confirmation.append(name, el('p', '', summary), error, actions)
  }
  function openManagedProjects() {
    profile=getFactoryProfile()
    host.open('app-factory',manageAppsRoute,'visit')
    if(host.current()?.route!==manageAppsRoute)return
    openDirectory({view:'home'},true)
    doc.dispatchEvent(new win.CustomEvent('sherlock:app-factory-show-chat'))
  }

  async function open(appId?: string, create = false, fromIcon = false) {
    stopDocumentCompareDemo()
    if (!appId && create && view === 'home' && project && current(project)) {
      setChatScope(false,true)
      doc.dispatchEvent(new win.CustomEvent('sherlock:app-factory-show-chat'))
      return
    }
    rememberConversationView()
    const mark=++epoch
    clearWorkspace(); project=undefined; view='home'; delete doc.body.dataset.appFactoryAppId
    syncGeneration()
    agent.releaseInactive()
    profile=getFactoryProfile()
    const draft = !appId && create ? blank(untitled()) : undefined
    if (draft) doc.body.dataset.appFactoryNewProject = draft.id
    else delete doc.body.dataset.appFactoryNewProject
    const enteringOffice = fromIcon && appId === digitalEfundAppId && host.current()?.route !== appId
    host.open('app-factory',appId,appId?'visit':'switch')
    if (enteringOffice && profile && host.current()?.route === digitalEfundAppId)
      leaveOfficeSidebar = enterOfficeSidebar(doc, profile)
    if(appId && chatScope?.projectId!==appId)setChatScope()
    if(draft){startNewApp(draft);return}
    if(appId !== digitalEfundAppId) doc.dispatchEvent(new win.CustomEvent('sherlock:app-factory-show-chat'))
    if(!appId){change('home');return}
    if(!profile || !isFactoryAppId(appId))throw Error('此应用无法打开。')
    const opening = showOpening(content, appId === digitalEfundAppId)
    try {
      await queue
      const snapshot=await loadPublished(profile,appId,getFactoryApp(appId))
      if(mark!==epoch || !active())return
      if(!snapshot)throw Error('此应用的发布版本无法读取。')
      change('run',snapshot)
    } catch(error) {
      // The published snapshot owns navigation. Avoid flashing a back button
      // while it loads, but keep a way out when the snapshot cannot open.
      if(mark===epoch && active())mountRunBack()
      throw error
    } finally { if (mark === epoch) opening.remove() }
  }
  async function loadPublished(owner:string,id:string,listing?:ReturnType<typeof getFactoryApp>) {
    if (id === digitalEfundAppId) {
      const app = getFactoryApp(digitalEfundAppId)!
      const pages = computers?.installedPages ?? await projects.readOffice()
      const office = { ...app, owner, html: pages.html, hideBackButton: true, board: emptyFactoryBoard(), revision: 0, updatedAt: 0 }
      installedOffices.set(office, pages)
      return office
    }
    if (id === troyAppId) {
      const app = getFactoryApp(troyAppId)!
      const html = await projects.readTroy()
      const game = { ...app, owner, html, hideBackButton: true, board: emptyFactoryBoard(), revision: 0, updatedAt: 0 }
      builtInTroy.set(game,html)
      return game
    }
    if(!listing?.releaseId)return
    const snapshot=await projects.version(owner,id,listing.releaseId)
    if(snapshot)return {...snapshot,name:listing.name,description:listing.description,icon:listing.icon,revision:0,updatedAt:snapshot.createdAt}
  }
  let historySelection=0
  const selectionEvents=['sherlock:history-session-selected','sherlock:search-session-opened']
  const invalidateHistory=()=>{historySelection++}
  async function restoreConversation(sessionId:string,location:FactoryConversationLocation) {
    const owner=getFactoryProfile(), request=historySelection, mark=epoch
    if(!owner || !isFactoryAppId(location?.projectId) || !['home','run','board','preview'].includes(location.view))return false
    const {projectId}=location
    await queue
    const p=location.view==='run'?await loadPublished(owner,projectId,getFactoryAppListing(projectId)):
      residentDraft(projectId)?.draft??await projects.load(owner,projectId)
    if(!p || mark!==epoch || request!==historySelection || getFactoryProfile()!==owner)return false
    profile=owner
    let next=location.view
    if(next==='home' && p.html)next='preview'
    if(next==='preview' && !p.html)next='board'
    host.open('app-factory',next==='run'?projectId:undefined,'visit')
    if(!active())return false
    change(next,p,false,false,sessionId)
    return true
  }
  const workspaceGeneration=(p:ProjectDraft,sessionId:string,overWorkspace:boolean,fromRightComposer:boolean)=>(context:AppFactoryContext):FactoryGenerationTurn=>{
    const {width,height}=content.getBoundingClientRect()
    const resident=residentDraft(p.id)??{draft:p,turns:0,size:{width,height}}
    resident.turns++
    residentDrafts.set(p.id,resident)
    generationSession=doc.body.dataset.appFactoryChatSession??sessionId
    syncGeneration()
    const turn=generation.begin(overWorkspace || !!context.html,overWorkspace,{projectId:p.id,sessionId},fromRightComposer)
    let mutating=false
    return {update:turn.update,activate(update){
      if(!mutating && current(p) && view!=='run' && generationSession===sessionId){
        closeDialog()
        clearBoard?.prepareGeneration()
      }
      mutating=true
      turn.activate(update)
    },end(){
      const finish=()=>{
        turn.end()
        if(!--resident.turns && residentDrafts.get(p.id)===resident)residentDrafts.delete(p.id)
      }
      if(mutating && current(p) && view==='preview') {
        void pendingPreview.then(()=>current(p) ? preview?.displayReady : undefined).then(finish,finish)
      } else finish()
    }}
  }
  function prototypeTurn(p:ProjectDraft,sessionId:string,board:NonNullable<typeof clearBoard>): AppFactoryPrototypeTurn {
    board.prepareGeneration()
    let revision=board.prototypeRevision()
    return {
      current:()=>current(p) && view==='board' && clearBoard===board &&
        doc.body.dataset.appFactoryChatSession===sessionId,
      read(offset=0){
        const observed=board.prototypeRevision()
        if(offset>0 && observed!==revision)throw Error('原型画板已变化，请从第一页重新读取。')
        const snapshot=board.readPrototype(offset)
        revision=observed
        return snapshot
      },
      async edit(changes){
        const {revision:committed,...receipt}=await board.editPrototype(changes,revision)
        revision=committed
        return receipt
      }
    }
  }
  function updateDraftIcon(p: ProjectDraft) {
    const glyph = header.querySelector<HTMLElement>('.af-project-switch .af-plus')
    if (glyph) glyph.style.maskImage = 'url("' + (p.icon ? displayFactoryIcon(p.icon) : factoryPlusIcon) + '")'
  }

  async function completeMissingDraftIcon(p: ProjectDraft) {
    if (p.owner !== getFactoryProfile()) return
    const request = new win.AbortController()
    iconRequests.add(request)
    try {
      const svg = await requestFactoryIcon(doc, p.name + '应用的图标，体现应用的主要用途', request.signal)
      const icon = normalizeFactoryIcon('data:image/svg+xml,' + encodeURIComponent(svg), win)
      if (!icon) return
      const done = queue.then(async () => {
        if (request.signal.aborted) return
        const latest = workDraft(p.id) ?? await projects.load(p.owner, p.id)
        if (request.signal.aborted || !latest?.html || latest.icon || listingFor(p.id)) return
        latest.icon = icon
        try { latest.revision = await projects.save({ ...latest }, latest.revision) }
        catch (error) { latest.icon = ''; throw error }
        if (current(latest) && view !== 'run') {
          updateDraftIcon(latest)
          root.dispatchEvent(new win.CustomEvent(factoryDraftIconReady, { detail: { id: p.id, icon } }))
        }
      })
      queue = done.then(() => {}, () => {})
      await done
    } finally { iconRequests.delete(request) }
  }

  async function saveArtifact(p: ProjectDraft, artifact: AppFactoryArtifact) {
    if(current(p))clearBoard?.finishDrawing()
    const updated={...p, html:artifact.html, name:artifact.title?.trim() || p.name}
    if (artifact.iconSvg && (!p.icon || (p === documentCompareDemo?.draft && p.icon === documentCompareDraftIcon)))
      updated.icon = normalizeFactoryIcon('data:image/svg+xml,' + encodeURIComponent(artifact.iconSvg), win) ?? p.icon
    const previous={html:p.html,name:p.name,icon:p.icon}
    Object.assign(p,{html:updated.html,name:updated.name,icon:updated.icon})
    try { await persist(p,'对话修改 · '+p.name) }
    catch(e){Object.assign(p,previous);throw e}
    if(!current(p))return
    if(previous.html!==p.html){
      generation.coverPreviewSwap()
      change('preview',p)
    }
    else {
      updateDraftTitle(listingFor(p.id)?.name??p.name)
      updateDraftIcon(p)
      header.querySelector<HTMLButtonElement>('.af-tabs [aria-controls$="-preview-panel"]')?.click()
    }
  }

  function runDocumentCompareDemo(entry: HomeOperationActionContext, home: (signal: AbortSignal) => Promise<void>) {
    return playDocumentCompareDemo(doc, {
      entry, home,
      bind(stop) {
        const draft = project
        if (!draft || !current(draft) || view !== 'home' || draft.revision)
          throw Error('请从首页的加号创建新的应用演示。')
        draft.icon = documentCompareDraftIcon
        let prototypePart = 0
        const clearActivity = () => { delete root.dataset.eworkDemoAgent; setFactoryChatActivity(root) }
        documentCompareDemo = { draft, dispose() { clearActivity(); stop() } }
        const ensure = () => {
          if (!current(draft) || documentCompareDemo?.draft !== draft)
            throw new DOMException('应用项目已切换。', 'AbortError')
        }
        return {
          current: () => current(draft) && documentCompareDemo?.draft === draft,
          async apply(turn, wait, reportProgress) {
            ensure()
            root.dataset.eworkDemoAgent = 'active'
            let progress: FactoryGenerationTurn | undefined
            try {
              const sessionId = doc.body.dataset.appFactoryChatSession
              if (!sessionId) throw Error('右侧应用对话尚未就绪。')
              if (turn === 'prototype') {
                const board = clearBoard
                if (!board || view !== 'board') throw Error('应用原型画板尚未打开。')
                setFactoryChatActivity(root, sessionId, '正在绘制应用原型')
                const changes = documentComparePrototype(content.clientWidth).items.map(({ id: _id, ...item }) => ({
                  action: 'add', ...item,
                }))
                if (prototypePart < 1) {
                  await board.editPrototype(changes.slice(0, 4), board.prototypeRevision())
                  prototypePart = 1
                  await wait(1900)
                }
                await reportProgress()
                if (prototypePart < 2) {
                  await board.editPrototype(changes.slice(4, 7), board.prototypeRevision())
                  prototypePart = 2
                  await wait(2600)
                }
                await board.editPrototype(changes.slice(7), board.prototypeRevision())
                return
              }
              const editing = turn === 'revision'
              progress = generation.begin(editing, editing, { projectId: draft.id, sessionId }, true)
              let html = draft.html
              if (editing) {
                progress.activate({ phase: 'reading' })
                await wait(1300)
                for (const [index, step] of documentCompareRevision.entries()) {
                  html = reviseDocumentCompareDraft(html, step)
                  for (let end = 18; end < step.source.length + 18; end += 18) {
                    progress.update({ phase: 'patching', kind: 'patch', source: step.source.slice(0, end) })
                    await wait(590)
                  }
                  if (index === 0) await reportProgress()
                }
              } else {
                const hasSearch = draft.board.items.some(item => item.kind === 'input' && item.text === compareReviewControls.search)
                const hasFilter = draft.board.items.some(item => item.kind === 'button' && item.text === compareReviewControls.filter)
                if (!hasSearch || !hasFilter)
                  throw Error('请先完成原型画板上的调整。')
                html = buildDocumentCompareDraft(await readDocumentCompareTemplate())
                ensure()
                const lines = documentCompareDraftSource(html)
                const frames = 51
                for (let index = 1; index <= frames; index++) {
                  const written = lines.slice(0, Math.ceil(lines.length * index / frames)).join('\n')
                  const update = { phase: 'writing', kind: 'html', source: written } as const
                  if (index === 1) progress.activate(update)
                  else progress.update(update)
                  if (index === 10) await reportProgress()
                  await wait(540)
                }
              }
              ensure()
              draft.description = editing ? compareDemoDescription : compareDraftDescription
              if (!editing) {
                progress.update({ phase: 'icon' })
                await wait(900)
                ensure()
              }
              progress.update({ phase: 'saving' })
              await Promise.all([saveArtifact(draft, { html, title: compareDemoName,
                ...(!editing && { iconSvg: documentCompareDemoIconSvg }) }), wait(500)])
              progress.update({ phase: 'observing' })
              await pendingPreview
              const observation = await preview?.observe()
              if (!observation?.controls.some(control => control.label.includes('选择旧稿')))
                throw Error('应用预览尚未显示文件导入控件。')
              await wait(500)
            } finally {
              progress?.end()
              if (documentCompareDemo?.draft === draft) clearActivity()
            }
          },
          async observe(includeControlPoints) {
            ensure()
            if (view === 'board' && draft.html)
              header.querySelector<HTMLButtonElement>('.af-tabs [aria-controls$="-preview-panel"]')?.click()
            await pendingPreview
            ensure()
            return preview?.observe(includeControlPoints)
          },
          async clickPreview(ref, analysis) {
            await pendingPreview
            ensure()
            if (!preview) throw Error('应用预览尚未打开。')
            const demo = documentCompareDemo!
            if (analysis) demo.analysis = analysis
            try { await preview.control({ kind: 'click', ref }, !!analysis) }
            catch (error) { if (demo.analysis === analysis) delete demo.analysis; throw error }
          },
          sampleFiles: ensureDocumentCompareDemoFiles,
          published: () => !!readFactoryReleaseListing(draft.id, draft.owner)?.releaseId,
          close() { if (documentCompareDemo?.draft === draft) documentCompareDemo = undefined },
        }
      },
    }).catch(error => {
      if (error?.name === 'AbortError') return
      if (!active()) throw error
      report(error)
    })
  }

  const agent=bindAppFactoryAgent(doc,{
    getContext:(draftOnly,backgroundProject)=>{
      const p=backgroundProject?residentDraft(backgroundProject)?.draft:active()?project:undefined
      if(!p)return
      const running=!backgroundProject && view==='run'
      return {id:p.id,title:p.name,html:p.html,mode:running?'run':'author',
        description:running || draftOnly?p.description:[p.description,describeFactoryBoard(p.board)].filter(Boolean).join('\n')}
    },
    getBoard:()=>active() && view!=='run'?project?.board:undefined,
    listLibraries:listFactoryPreviewLibraries,
    listAssets:async id=>{
      const p=project
      if(!p||p.id!==id||!current(p)||view==='run')throw Error('请重新打开应用草稿。')
      return p.revision?projects.listAssets(p.owner,id):[]
    },
    importAsset:async(id,input,signal,operation)=>{
      const p=workDraft(id)
      if(!p)throw Error('请重新打开要导入素材的草稿。')
      await queue
      signal.throwIfAborted()
      if(workDraft(id)!==p)throw Error('当前应用已切换。')
      if(!p.revision)await persist(p)
      signal.throwIfAborted()
      if(workDraft(id)!==p)throw Error('当前应用已切换。')
      return importFactoryAsset(p.owner,id,input,signal,operation)
    },
    deploy:(id,repository,revision,signal,onProgress)=>{
      const p=workDraft(id)
      if (!p) throw Error('请重新打开要部署的应用草稿。')
      return deployFactoryRepository(p.owner,id,repository,revision,signal,onProgress)
    },
    onArtifact:async(id,artifact)=>{
      const p=workDraft(id)
      if(!p)throw Error('项目已切换。')
      const firstBuild = !p.html
      await saveArtifact(p, artifact)
      if (firstBuild && !p.icon) void completeMissingDraftIcon(p).catch(() => {})
    },
    openVerification:async(id,html)=>{
      const p=workDraft(id)
      if(!p)throw Error('请先打开应用草稿。')
      if(current(p))await pendingPreview
      await storageQueue
      const initial=await projects.readData(p.owner,id,'draft')
      if(workDraft(id)!==p || p.html!==html)throw Error('应用草稿已切换，请重新验证。')
      const visible=current(p)
      return openAppFactoryVerificationPreview(visible?content.querySelector<HTMLElement>('.af-preview-frame iframe')??content:content,html,initial,
        assetReader(p,'draft'),readFactoryPreviewLibrary,visible?undefined:residentDraft(id)?.size)
    },
    observe:async(id)=>{
      await pendingPreview
      return project?.id===id && current(project) && (view==='preview'||view==='run')?preview?.observe():undefined
    },
    onControl:async(id,action)=>{
      await pendingPreview
      if(project?.id!==id || !current(project) || (view!=='preview' && view!=='run') || !preview)throw Error('请先打开应用预览。')
      return preview.control(action)
    }
  })
  const activate=(event:Event)=>{
    const request=(event as CustomEvent<{appId?: string; create?: boolean; manage?: boolean}>).detail
    if(request?.manage){try{openManagedProjects()}catch(error){report(error)};return}
    void open(request?.appId,request?.create,true).catch(report)
  }
  const deactivate=(event:Event)=>{
    const location=host.current()
    if (location?.surface !== 'app-factory' || location.route !== digitalEfundAppId) {
      leaveOfficeSidebar?.()
      leaveOfficeSidebar = undefined
    }
    if(location?.surface==='app-factory'){
      if((event as CustomEvent<{back?:boolean}>).detail?.back){
        const saved=returnPages.get(location)
        if(saved?.view==='directory')openDirectory(saved.directoryOrigin,saved.managedDirectory)
        else if(saved && saved.view!=='run' && (!saved.project || saved.project.owner===getFactoryProfile()))change(saved.view,saved.project)
        else void open(location.route).catch(report)
      }
      return
    }
    stopDocumentCompareDemo()
    rememberConversationView()
    epoch++;clearWorkspace();project=undefined;view='home'
    syncGeneration()
    delete doc.body.dataset.appFactoryAppId;delete doc.body.dataset.appFactoryProject;delete doc.body.dataset.appFactoryConversationScope;delete doc.body.dataset.appFactoryNewProject
    chatScope=undefined
    agent.releaseInactive()
  }
  const cancelIconRequests = () => iconRequests.forEach(request => request.abort())
  const identity=()=>{
    if(profile===getFactoryProfile()) { projectsChanged(); return }
    cancelIconRequests()
    computers?.reset()
    officeSessions.clear()
    host.close('app-factory')
    profile=getFactoryProfile()
    loadOfficeRows()
  }
  win.addEventListener('odyssey:open-app-factory',activate)
  win.addEventListener(factoryCatalogChanged,identity)
  doc.addEventListener('sherlock:workspace-surface-change',deactivate)
  doc.addEventListener('sherlock:app-factory-session-change',generationSessionChanged)
  for(const name of selectionEvents)doc.addEventListener(name,invalidateHistory)
  return {
    conversations, bindConversation, restoreConversation, sidebarProjects, openSidebarProject,
    officeSessionRows: () => officeSessions.sidebarSnapshot,
    async unusedOfficeSession(projectId:string, officeSession:string) {
      const owner = profile
      const stillEmpty = () => owner === profile && owner === getFactoryProfile() && !officeSessions.hasLocalContent(officeSession)
      if (!owner || projectId !== digitalEfundAppId || !stillEmpty()) return false
      const reply = await projects.office(owner,{action:'session-empty',officeSession})
      return reply.status === 200 && reply.body.empty === true && stillEmpty()
    },
    playDocumentCompareDemo: runDocumentCompareDemo,
    conversationLocation:(id:string)=>{
      const owner=getFactoryProfile()
      return owner?projects.conversationLocation(owner,id):Promise.resolve(undefined)
    },
    async prepareGoal(scope:FactoryGoalScope) {
      const p=project
      const selected=()=>!!p && current(p) && p.owner===scope.owner && p.id===scope.projectId &&
        doc.body.dataset.appFactoryChatSession===scope.sessionId && doc.body.dataset.appFactoryProject===p.id
      if(!selected())return
      await queue
      if(!selected())return
      return agent.prepare(scope.sessionId,'',{goalScope:selected,generation:workspaceGeneration(p!,scope.sessionId,view==='preview'||view==='board',false)})
    },
    async prepare(sessionId:string,prompt:string,marks?:FactoryPreviewMarkSubmission){
      if(!active())throw Error(`请先打开「${createAppLabel}」。`)
      const overWorkspace=view==='preview'||view==='board'
      let saved:Promise<unknown>|undefined
      if(view==='home' || view==='directory'){
        const p=project??blank(untitled())
        if (view === 'home' && !marks && requestsFactoryPrototype(prompt)) change('board', p, true)
        else if(view!=='home'||p!==project)change('home',p,true)
        if(!p.revision)saved=persist(p)
      }
      const p=project
      if(!p)throw Error('请先打开应用项目。')
      const prototype=view==='board' && clearBoard && !marks && !requestsFactoryAppFromPrototype(prompt)
        ? prototypeTurn(p,sessionId,clearBoard) : undefined
      if (!prototype && view==='board') clearBoard?.prepareGeneration()
      const ready=Promise.resolve(saved).then(async()=>{
        await bindConversation(p.id,sessionId)
        if(current(p) && view==='home')await projects.rememberConversationView(p.owner,p.id,sessionId,'home').catch(()=>{})
      })
      // The replay edits its own local draft, which embeds the full PDF renderer.
      const omitSource = !marks && p === documentCompareDemo?.draft && view === 'preview' &&
        compareDemoTurns.some(turn => turn.id === 'revision' && turn.prompt === prompt)
      return agent.prepare(sessionId,prompt,prototype?{ready,prototype}:
        {ready,previewMarks:marks,omitSource,generation:workspaceGeneration(p,sessionId,overWorkspace,true)})
    },
    cancel:agent.cancel,
    dispose(){
      cancelIconRequests()
      computers?.dispose()
      listRequest++
      officeSessions.clear()
      stopDocumentCompareDemo()
      leaveOfficeSidebar?.()
      epoch++; clearWorkspace();agent.dispose();win.removeEventListener('odyssey:open-app-factory',activate)
      win.removeEventListener(factoryCatalogChanged,identity);doc.removeEventListener('sherlock:workspace-surface-change',deactivate)
      doc.removeEventListener('sherlock:app-factory-session-change',generationSessionChanged)
      for(const name of selectionEvents)doc.removeEventListener(name,invalidateHistory)
      delete doc.body.dataset.appFactoryAppId;delete doc.body.dataset.appFactoryProject;delete doc.body.dataset.appFactoryConversationScope;delete doc.body.dataset.appFactoryNewProject;root.remove();style.remove()
    }
  }
}
