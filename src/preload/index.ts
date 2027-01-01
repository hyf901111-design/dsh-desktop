import { mountIthacaTabs } from './ithaca'
import { mountSirensTabs } from './sirens'
import { mountCyclopsTabs } from './cyclops'
import { ATHENA_APPS, MESSAGING_CHANGED, MESSAGING_OPEN_CONVERSATION, MESSAGING_REQUEST, type MessagingResult } from '../shared/messaging'
import { MENU_BAR_OPEN, MENU_BAR_RECENCY, type MenuBarTarget } from '../shared/menu-bar-tasks'
import { menuBarRecency, subscribeSidebarUsage } from '../../scripts/lib/sidebar-session-recency.mjs'
import { requestBoardPageAction } from './research-board-dialogs'
import { mountMessagingWorkspace } from './messaging/workspace'
import { assistantImages } from './messaging/assistant-images'
import {bindFactoryGoalRequests} from './app-factory/goal'
import { configureFactoryAssetStorage } from './app-factory/board'
import { createNativeFactoryAssetStorage } from './app-factory/native-asset-storage'
import { factoryPanelIcon, factoryPanelTabs, mountFactoryPanelApps } from './app-factory/panel'
import { bindManagementWorkspace } from './management-workspace'
import { mountChatAppPublication } from './app-factory/chat-publication'
import { mountAppFactory } from './app-factory/workspace'
import { theaterCommands } from './app-factory/agent-theater'
import { officeTwin } from './messaging/office-twin'
import { mountKnowledgeAppDrop } from './knowledge/app-drop'
import { dropKnowledgeOnResearchCanvas, writableResearchCanvas } from './research-knowledge-drop'
import { showOfficeAccessNotice } from './office-access-notice'
import { mountSharedKnowledgeSessions } from './knowledge/shared-session'
import { mountKnowledgePanels } from './knowledge/panel'
import { knowledgeOpenEvent, mountKnowledgeWorkspace } from './knowledge/workspace'
import type { CloudKnowledgeCommand } from '../shared/cloud-knowledge'
import { mountPresentation } from './presentation/view'
import { mountSpreadsheet } from './spreadsheet/view'
import { mountCashFlowGuide } from './spreadsheet/cash-flow-guide'
import {question,subscribeQuestion,translationModel} from './browser/region-bridge'
import {BrowserAppView} from './browser/view'
import {browserRequest} from './browser/request'
import {NativeBrowserMenuProjection} from './browser/native-menus'
import {createComponentDataBridge} from './component-data-bridge'
import {createClientCapabilitiesBridge} from './client-capabilities'
import {createConversationComponentsBridge} from './conversation-components'
import { WorkspaceSurfaceHost } from './workspace-surface-host'
import { mountWorkspaceDistortionWave } from './workspace-distortion-wave'
import { mountWorkspaceTopbarStyles } from './workspace-topbar'
import { mountWorkspaceContentIndicators } from './workspace-content-indicators'
import {
  clearWorkspaceViewsExpansion, findWorkspaceSession, keepWorkspaceViewsExpanded, mountSessionWorkspaceViewShortcuts, workspaceModeNavigationAttribute,
  mountWorkspaceViewCustomization, sessionWorkspaceAppViews, sessionWorkspaceViewEvent, type SessionWorkspaceAppView
} from './workspace-view-shortcuts'
import { noteBlocksFromFile } from './notes/editor'
import { openKnowledgeSession } from './knowledge/session-directory'
import type { FileEditorMode, FileEditorSource } from '../shared/file-editor.mjs'
import { parsePresentationFile } from './presentation/import-file'
import { mountNotes } from './notes/mount'
import {createSidebarNewNoteAction} from './sidebar-new-note'
import { mountWorkspaceAppWelcome, type OfficeWelcomeLaunch, type WelcomeFile, type WorkspaceWelcomeApp } from './workspace-welcome'
import {createNoteHistoryLoader} from './notes/history-loader'
import {noteUiError} from '../../packages/dsh-research-task-runtime/notes-locale.js'
import { IntegrationView } from './integrations/view'
import { mountMemoryUi } from './memory/view'
import { createSkillUseBridge } from './integrations/skill-use'
import { installSkillCommandBridge } from './integrations/skill-command-bridge'
import { ScheduledTaskView } from './scheduled/view'
import { mountWindowResize } from './window-resize'
import { createCanvasActionsBridge } from './canvas-actions'
import { mountUiLocalization } from './ui-localization'
import { mountFloatingSurfaces } from './floating-surfaces'
import { createComposerFeedbackSubmitter } from './composer-feedback'
import commandMark from '../shared/command-mark.svg?raw'
import { createCommandButton, createCommandMarkMotion } from './command-mark'
import { mountResearchBoardNotifications } from './research-board-notifications-ui'
import { mountAccountUi } from './account-ui'
import { mountHistoryIndexProgress } from './history-index-progress'
import { createResearchBoardsBridge } from './research-boards'
import { OPEN_NOTIFICATION_CENTER } from '../shared/research-boards'
import { contextBridge, ipcRenderer, webUtils, webFrame } from 'electron'
import type { UpdateStatus } from '../shared/contracts'
import { knowledgeRequestError } from '../shared/knowledge-library'
import type { FactoryPreviewMarkSubmission, FactoryPreviewMarkStorageRequest } from '../shared/app-factory-preview-marks'
import type { PptxAnnotationBridge } from '../shared/pptx-annotations'
import { developerModeEnabledFromArguments } from '../shared/developer-mode'
import { appVersionFromArguments } from '../shared/app-info'
import { POST_UPDATE_INTRO_CLAIM_CHANNEL, POST_UPDATE_INTRO_REPLAY_EVENT, TOWN_PREVIEW_CHANNEL } from '../shared/post-update-intro'
import { digitalEfundAppId } from '../shared/builtin-workspace-apps'
import { mountPostUpdateIntro } from './post-update-intro'
import { createSherlockAboutBridge } from './about-info'
import {
  DEVELOPER_CONVERSATION_VIEW_IDS,
  DEVELOPER_SETTINGS_SECTION_IDS,
  DeveloperModeController,
  developerModeNoticeText,
  syncDeveloperConversationTabsVisibility,
  setDeveloperSettingsVisibility
} from './developer-mode'
import { installPluginBootRecovery } from './plugin-error-view'
import { mountDesktopShellStyles } from './shell-style'
import { mountDesktopMenuMaterial } from './desktop-menu-material'
import { mountDesktopWindowControls } from './desktop-window-controls'
import { mountDesktopComputerStop } from './desktop-computer-stop'
import { WINDOW_CONTROL_CHANNEL, WINDOW_CONTROL_STATE_CHANNEL, type WindowControlState } from '../shared/window-controls'
import { mountFigmaMotionController } from './figma-motion-controller'
import { setTwinVoiceStorage } from './twin-voice'
import { hostedTwinPlayer, setTwinSpeechPlayer } from './twin-speech'
import { getFactoryProfile, getFactoryApp, setFactoryCatalogStorage, setFactoryProfile } from './app-factory/catalog'
import { mountHomeAppShortcuts } from './home-app-shortcuts'
import { mountNavigationShortcuts } from './navigation-shortcuts'
import { prepareClientNavigation, runClientControl } from './command-navigation'
import { commandInterface } from './command-interface'
import { bindCatalogApp, confirmCatalogApp } from './command-apps'
import { appTitleKey } from '../shared/home-app-labels'
import { watchCommandScene } from './command-live'
import type { InterfaceRequest, InterfaceSnapshot } from '../shared/command-interface'
import { clearCommandPointer, pointAtShortcut, watchCommandInput } from './command-pointer'
import { commandNumbers } from './command-numbers'
import { onSidebarAppSession, switchActiveOfficeSession } from './sidebar-app-sessions'
import { defaultNavigationShortcuts, isFactoryAppId, isPanelGame, type HomeApp, type NavigationRegion, type NavigationShortcut } from '../shared/navigation-shortcuts'
import { mountImageGenerationFlow } from './image-generation-flow'
import { imageFactoryOpenEvent, mountImageFactory } from './image-factory/view'
import { mountImagePosterGuide } from './image-factory/poster-guide'
import { customWallpaperBridge } from './custom-wallpaper-bridge'
import { mountHomeThemes, getHomeThemeController } from './home-themes'
import {toggleHomeAppearance} from './home-theme-controls'
import {mountPowerSettings} from './power-settings'
import { mountExploreMenu } from './explore-menu'
import { playHomeGuideFromExplore } from './explore-menu-actions'
import { mountHomeGuides } from './home-guides'
import { mountHomeNotesGuide } from './home-guide-notes'
import { mountPresentationEditGuide } from './presentation/edit-guide'
import { mountHomePresentationGuide } from './home-guide-presentation'
import { mountHomeWorkbenchGuide } from './home-guide-workbench'
import { createHomeOperationsActions } from './home-operations-actions'
import { mountFigmaResizeFeedback } from './figma-resize-feedback'
import { mountFigmaScrollbars } from './figma-scrollbars'
import { mountFigmaTaskScrollbar } from './figma-task-scrollbar'
import { mountFigmaResponsiveHeader } from './figma-responsive-header'
import { mountNavigationTitlePreview } from './navigation-title-preview'
import { SidebarUpdateControl } from './sidebar-update-control'
import { requestUpdatePagePreparation } from './update-preparation'
import { mountNativeThemeSync } from './native-theme-sync'

import {
  createResearchPreviewBridge,
  safePathForFile
} from './research-file-path'
import { createResearchVoiceBridge } from './research-voice'
import { createResearchCanvasWheelBridge } from './research-canvas-wheel'
import { createResearchLinkFrameBridge } from './research-link-frame'
import { createResearchYoutubeBridge } from './research-youtube'
import { createResearchContextBridge } from './research-context'
import { createResearchWebReaderBridge } from './research-web-reader'
import { createResearchCanvasExportBridge } from './research-canvas-export'
import { createResearchClipboardBridge } from './research-canvas-clipboard'

if (process.isMainFrame) {
if (process.platform === 'darwin') {
  ipcRenderer.on('desktop-window:native-fullscreen', (_event, fullscreen: boolean) => {
    document.documentElement?.toggleAttribute('data-native-fullscreen', fullscreen)
  })
}
let messagingSearch: import('../shared/messaging').MessagingSearchBridge | undefined
let chatPublication:ReturnType<typeof mountChatAppPublication>|undefined
let appFactory:ReturnType<typeof mountAppFactory>|undefined
let presentationView:ReturnType<typeof mountPresentation>|undefined
let spreadsheetView:ReturnType<typeof mountSpreadsheet>|undefined
let flushWorkspaceEditsForUpdate: (() => Promise<void>) | undefined
let notesComponentDataAccess:{request:(method:string,input:any)=>Promise<any>;owns:(sessionId:string,owner:string)=>boolean}|undefined

const DEVELOPER_MODE_STYLE_ID = 'sherlock-developer-mode-style'
const DEVELOPER_MODE_NOTICE_ID = 'sherlock-developer-mode-notice'
const locale = navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en'

let openFileInEditor = async (_source: FileEditorSource | { pick: 'note'; sessionId?: string }, _mode: FileEditorMode, _current?: () => boolean): Promise<void> => {
  throw Error('文件导入入口尚未就绪。')
}
let openKnowledgeImageCanvas = async (_kind: 'source' | 'copy', _id: string): Promise<void> => {
  throw Error('「图像」应用尚未就绪。')
}

function requestKnowledgePreview(method: 'file-preview' | 'file-preview-status' | 'download' | 'save-markdown' | 'find-preview-by-name', args: object) {
  const id = 'id' in args && typeof args.id === 'string' ? args.id : ''
  const request = id.startsWith('cloud:') && (method === 'file-preview' || method === 'file-preview-status' || method === 'download')
    ? ipcRenderer.invoke('knowledge:cloud-request', { ...args, action: method, id: id.slice('cloud:'.length) })
    : ipcRenderer.invoke('knowledge:request', method, args)
  return request.catch((error: unknown) => {
    throw Error(knowledgeRequestError(error) || '知识库文件操作失败，请重试。')
  })
}

const initialDeveloperMode = developerModeEnabledFromArguments(process.argv)
const developerMode = new DeveloperModeController({
  getItem: () => (initialDeveloperMode ? 'true' : null),
  setItem: (_key, value) => {
    void ipcRenderer
      .invoke('developer-mode:set-enabled', value === 'true')
      .catch((error: unknown) =>
        console.warn('[developer-mode] unable to persist desktop developer mode', error)
      )
  }
})
const sidebarUpdateControl = new SidebarUpdateControl(document, locale, {
  download: () => ipcRenderer.invoke('updates:download'),
  install: () => ipcRenderer.invoke('updates:install'),
  retry: () => ipcRenderer.invoke('desktop-menu:execute', 'check-for-updates')
})

let receivedStatusEvent = false
let developerModeNoticeTimer: number | undefined
const checkBootFailureInDom = installPluginBootRecovery(message => {
  void ipcRenderer.invoke('harness:open-recovery', message)
})

const desktopMaintenanceSurfaces = [
  '[data-settings-section-id]', '[data-conversation-view-id]', '[data-srb-tabs]',
  '[data-dsh-sidebar-footer]', '[data-slot="sidebar.settings"]', '.VOzbGW_overlay',
  '.sherlock-about', '#sherlock-sidebar-update-button', '#sherlock-sidebar-update-panel'
].join(',')
let domMaintenanceFrame = 0
const domObserver = new MutationObserver(records => {
  checkBootFailureInDom()
  let surfaceChanged = false
  for (const record of records) {
    if (surfaceChanged) break
    surfaceChanged = [...record.addedNodes, ...record.removedNodes].some(node =>
      node instanceof Element && (node.matches(desktopMaintenanceSurfaces) || node.querySelector(desktopMaintenanceSurfaces)))
  }
  if (!surfaceChanged || domMaintenanceFrame) return
  domMaintenanceFrame = window.requestAnimationFrame(() => {
    domMaintenanceFrame = 0
    syncDeveloperModeVisibility()
    sidebarUpdateControl.mount()
  })
})

contextBridge.exposeInMainWorld('dshDesktopDirectoryPicker', {
  pick: (): Promise<string | null> => ipcRenderer.invoke('directory-picker:open')
})

const requestBrowser = browserRequest((method, input) => ipcRenderer.invoke('browser-app:request', method, input))

function initializeUi(): void {
  setTwinVoiceStorage((accountId, change) => ipcRenderer.sendSync('digital-office:twin-audio', accountId, change))
  setTwinSpeechPlayer(hostedTwinPlayer(
    (id, request) => ipcRenderer.invoke('digital-office:twin-speech', id, request),
    id => { void ipcRenderer.invoke('digital-office:cancel-twin-speech', id).catch(() => {}) }
  ))
  // Native window controls do not scale with the web content zoom level.
  const syncAuthNativeScale = (): void => {
    const value = String(1 / webFrame.getZoomFactor())
    if (document.documentElement.style.getPropertyValue('--auth-native-scale') !== value) document.documentElement.style.setProperty('--auth-native-scale', value)
  }
  syncAuthNativeScale()
  window.addEventListener('resize', syncAuthNativeScale)
  mountUiLocalization(document)
  mountFloatingSurfaces(document)
  const boards = createResearchBoardsBridge(ipcRenderer)
  const disposeHistoryIndexProgress = mountHistoryIndexProgress(document, ipcRenderer)
  ipcRenderer.on('account:quota-changed', () => window.dispatchEvent(new Event('sherlock:ai-quota-changed')))
  const memoryListeners = new Set<() => void>()
  ipcRenderer.on('memory:changed', () => { for (const listener of memoryListeners) listener() })
  const memoryUi = mountMemoryUi(document, {
    openDirectory:async()=>{await ipcRenderer.invoke('memory:open-directory')},
    request: command => ipcRenderer.invoke('memory:request', command),
    subscribe: listener => { memoryListeners.add(listener); return () => memoryListeners.delete(listener) },
    openSource: async source => {
      await ipcRenderer.invoke('memory:open-source', source)
      return new Promise<void>((resolve, reject) => {
        const requestId=crypto.randomUUID()
        const timeout=window.setTimeout(()=>{document.removeEventListener('sherlock:memory-source-result',result);reject(Error('SOURCE_UNAVAILABLE'))},4000)
        const result=(event:Event)=>{const detail=(event as CustomEvent).detail;if(detail?.requestId!==requestId)return;window.clearTimeout(timeout);document.removeEventListener('sherlock:memory-source-result',result);detail.ok?resolve():reject(Error('SOURCE_UNAVAILABLE'))}
        document.addEventListener('sherlock:memory-source-result',result)
        document.dispatchEvent(new CustomEvent('sherlock:memory-source-open',{detail:{requestId,source}}))
      })
    }
  })
  ipcRenderer.on('memory:save-selection',(_event,value)=>{
    if(typeof value?.content!=='string'||!value.content.trim())return
    const sessionId=value.sessionId||document.documentElement.dataset.eworkMemorySession||document.documentElement.dataset.srbSelectedSession||undefined
    const anchor=document.getSelection()?.anchorNode?.parentElement
    const inNote=!!anchor?.closest('.bn-editor,[data-note-session],.ew-note-editor')
    const block=anchor?.closest<HTMLElement>('.bn-block-outer[data-id]'),note=anchor?.closest<HTMLElement>('[data-note-source-revision]'),message=anchor?.closest<HTMLElement>('[data-event-seq],[data-message-id]')
    document.dispatchEvent(new CustomEvent('sherlock:memory-save-selection',{detail:{content:value.content,title:'选中的内容',sessionId,source:{kind:inNote?'note':'conversation',sessionId,...(inNote&&block&&note?{noteId:block.dataset.id,noteRevision:Number(note.dataset.noteSourceRevision)}:{}),...(!inNote&&message?{...(message.dataset.eventSeq?{seq:Number(message.dataset.eventSeq)}:{}),...(message.dataset.messageId?{messageId:message.dataset.messageId}:{})}:{}),title:'客户端中选中的内容',excerpt:value.content,createdAt:Date.now()}}}))
  })
  window.addEventListener('unload', mountImageGenerationFlow(document), { once: true })
  mountDeveloperModeUi()
  const useDesktopWindowControls = process.platform === 'linux' || process.platform === 'win32'
  const useOdysseyShell = process.platform === 'darwin' || useDesktopWindowControls
  if (useDesktopWindowControls) {
    window.addEventListener('unload', mountDesktopWindowControls(document, {
      invoke: control => ipcRenderer.invoke(WINDOW_CONTROL_CHANNEL, control),
      subscribe: listener => {
        const receive = (_event: unknown, state: WindowControlState) => listener(state)
        ipcRenderer.on(WINDOW_CONTROL_STATE_CHANNEL, receive)
        return () => { ipcRenderer.removeListener(WINDOW_CONTROL_STATE_CHANNEL, receive) }
      }
    }, locale), { once: true })
  }
  if (process.platform === 'win32') {
    window.addEventListener('unload', mountDesktopComputerStop(document, ipcRenderer, locale), { once: true })
  }
  window.addEventListener('unload', mountHomeThemes(document, {
    get: () => ipcRenderer.sendSync('desktop-home-theme:get'),
    set: theme => ipcRenderer.sendSync('desktop-home-theme:set', theme) === true
  }, customWallpaperBridge(ipcRenderer), { home: useOdysseyShell }), { once: true })
  if (useOdysseyShell) {
    if (process.platform === 'linux' || process.platform === 'darwin') {
      window.addEventListener('unload', mountPowerSettings(document, {
        get: () => ipcRenderer.invoke('desktop-power:get'),
        set: (key, value) => ipcRenderer.invoke('desktop-power:set', key, value)
      }, process.platform), {once: true})
    }
    mountNativeThemeSync({ document, ipcRenderer })
    mountDesktopShellStyles(document)
    window.addEventListener('unload', mountWorkspaceDistortionWave(document), { once: true })
    window.addEventListener('unload', mountFigmaMotionController(document), { once: true })
    window.addEventListener('unload', mountFigmaResizeFeedback(document), { once: true })
    if (process.platform === 'darwin') window.addEventListener('unload', mountWindowResize(document, edge => ipcRenderer.send('desktop-window:resize', edge)), { once: true })
    if (process.platform === 'linux') {
      let unmountEdges: (() => void) | undefined
      const syncEdges = (_event: unknown, enabled: boolean) => {
        if (enabled) {
          unmountEdges ??= mountWindowResize(document, edge => ipcRenderer.send('desktop-window:resize', edge), 'edges-only')
        } else {
          unmountEdges?.()
          unmountEdges = undefined
        }
      }
      ipcRenderer.on('desktop-window:resize-edges', syncEdges)
      window.addEventListener('unload', () => {
        ipcRenderer.removeListener('desktop-window:resize-edges', syncEdges)
        unmountEdges?.()
      }, { once: true })
    }
    window.addEventListener('unload', mountFigmaResponsiveHeader(document), { once: true })
    window.addEventListener('unload', mountNavigationTitlePreview(document), { once: true })
    window.addEventListener('unload', mountFigmaTaskScrollbar(document), { once: true })
    void ipcRenderer.invoke('desktop-scrollbars:always-show').then((always: boolean) => {
      window.addEventListener('unload', mountFigmaScrollbars(document, always === true), { once: true })
    }).catch(() => {
      window.addEventListener('unload', mountFigmaScrollbars(document), { once: true })
    })
  }
  mountDesktopMenuMaterial(document)
  sidebarUpdateControl.mount()
  const workspaceSurfaceHost = new WorkspaceSurfaceHost(document)
  const messaging = mountMessagingWorkspace(document, workspaceSurfaceHost, {
    request: command => ipcRenderer.invoke(MESSAGING_REQUEST, command),
    async videoSource(id) {
      const source = await ipcRenderer.invoke('knowledge:request', 'file-preview', { id: `messaging:${id}`, sessionId: 'group-video' })
      return source?.kind === 'media' && /^video\//u.test(source.contentType) ? source.url as string : undefined
    },
    filePath: file => safePathForFile(file, webUtils.getPathForFile),
    copyText: text => navigator.clipboard.writeText(text),
  })
  messagingSearch = messaging.search
  ipcRenderer.on(MESSAGING_CHANGED, messaging.changed)
  ipcRenderer.on(MESSAGING_OPEN_CONVERSATION, messaging.openConversation)
  ipcRenderer.on('messaging:ai-draft-ready', messaging.aiDraftReady)
  window.addEventListener('unload', () => {
    ipcRenderer.removeListener(MESSAGING_CHANGED, messaging.changed)
    ipcRenderer.removeListener(MESSAGING_OPEN_CONVERSATION, messaging.openConversation)
    ipcRenderer.removeListener('messaging:ai-draft-ready', messaging.aiDraftReady)
    messaging.dispose()
  }, { once: true })
  configureFactoryAssetStorage(createNativeFactoryAssetStorage(ipcRenderer, getFactoryProfile))
  appFactory = mountAppFactory(document, workspaceSurfaceHost,
    file => safePathForFile(file, webUtils.getPathForFile), officeTwin(messaging.assistant, messaging.openCommunityChat),
    signal => openNavigationApp(digitalEfundAppId, signal, 'town-return'))
  const unbindFactoryGoal=bindFactoryGoalRequests(ipcRenderer,scope=>appFactory?.prepareGoal(scope)??Promise.resolve(undefined))
  window.addEventListener('unload',()=>{unbindFactoryGoal();appFactory?.dispose()},{once:true})
  mountResearchBoardNotifications(document, boards, () => workspaceSurfaceHost.revealConversation(), undefined, messaging.announcements)
  ipcRenderer.on(OPEN_NOTIFICATION_CENTER, (_event, target) => {
    document.dispatchEvent(new CustomEvent(OPEN_NOTIFICATION_CENTER, { detail: target }))
  })
  const rememberFileUse = (source: FileEditorSource) => {
    if ('id' in source && !/^[a-f0-9-]{36}$/u.test(source.id)) return
    void ipcRenderer.invoke('knowledge:request', 'remember-file-use', source).catch(() => {})
  }
  // Track explicit opens, including reselecting an existing tab. Restoring a
  // background tab or polling file status must not reorder the recent files.
  document.addEventListener('sherlock:knowledge-preview-reopen', event => {
    const id = (event as CustomEvent).detail
    if (typeof id === 'string') rememberFileUse({ id })
  })
  document.addEventListener('sherlock:delivery-file-opened', event => {
    const { sessionId, path } = (event as CustomEvent).detail ?? {}
    if (typeof path === 'string' && typeof sessionId === 'string') rememberFileUse({ path, sessionId })
  })
  openFileInEditor = async (source, mode, current = () => true) => {
    try {
      const locale = document.documentElement.dataset.odysseyLocale
      let result = await ipcRenderer.invoke('knowledge:request', 'open-file-in-editor', { ...source, mode, locale }) as {
        session?: { id: string; mode: FileEditorMode }; token?: string; bytes?: Uint8Array; name?: string; note?: { format: 'markdown' | 'text'; text: string }
      } | null
      if (!result || !current()) return
      if (result.token && result.bytes && result.name) {
        const deck = await parsePresentationFile(document, result.bytes, result.name)
        if (!current()) return
        result = await ipcRenderer.invoke('knowledge:request', 'finish-presentation-file-import', { token: result.token, deck })
      } else if (result.token && result.note) {
        const blocks = noteBlocksFromFile(result.note)
        result = await ipcRenderer.invoke('knowledge:request', 'finish-note-file-import', { token: result.token, blocks })
      }
      if (!current()) return
      const session = result?.session
      if (!session) throw Error('文件导入失败。')
      if (!await openKnowledgeSession(document, session.id, session.mode, 'imported')) {
        throw Error('文件已导入，请从工作区打开对应会话。')
      }
      if (!('pick' in source)) rememberFileUse(source)
      if (workspaceSurfaceHost.current()) workspaceSurfaceHost.revealConversation()
    } catch (error) { throw Error(knowledgeRequestError(error)) }
  }
  const knowledgeMemory: import('../shared/memory').MemoryBridge = {
    request: command => ipcRenderer.invoke('memory:request', command),
    subscribe: listener => { memoryListeners.add(listener); return () => memoryListeners.delete(listener) }
  }
  const disposeSharedKnowledgeSessions = mountSharedKnowledgeSessions(document, workspaceSurfaceHost,
    id => ipcRenderer.invoke('knowledge:request', 'shared-session', { id }),
    (id, updatedAt) => ipcRenderer.invoke('knowledge:request', 'shared-session-status', { id, updatedAt }),
    (id, updatedAt, fromSession) => ipcRenderer.invoke('knowledge:request', 'copy-shared-session', { id, updatedAt, fromSession }))
  window.addEventListener('unload', disposeSharedKnowledgeSessions, { once: true })
  const openImageFactorySource = (id: string) => imageFactory.openSessionCanvas(id, () => openKnowledgeSession(document, id, 'chat'))
  const openImageFactoryCopy = async (id: string, current = () => true) => {
    const origin = workspaceSurfaceHost.current()
    try {
      const copy = await ipcRenderer.invoke('knowledge:request', 'copy-image-factory-file', { id }) as { id: string }
      if (workspaceSurfaceHost.current() !== origin || !current()) return
      await imageFactory.openSessionCanvas(copy.id, () => openKnowledgeSession(document, copy.id, 'chat', 'imported'))
    } catch (error) { throw Error(knowledgeRequestError(error)) }
  }
  const openImageProject = async (id: string) => {
    const origin = workspaceSurfaceHost.current()
    type Project = { id: string; canvasId: string; restored: boolean }
    const resolve = (restore = false): Promise<Project> =>
      ipcRenderer.invoke('knowledge:request', 'open-image-project', { id, restore })
    const open = async (project: Project) => {
      if (workspaceSurfaceHost.current() !== origin) return
      await imageFactory.openSessionCanvas(project.id, () =>
        openKnowledgeSession(document, project.id, 'chat', project.restored ? 'imported' : undefined), project.canvasId)
      rememberFileUse({ id })
    }
    try {
      const project = await resolve()
      try { await open(project) }
      catch (error) {
        if (project.restored || workspaceSurfaceHost.current() !== origin) throw error
        await open(await resolve(true))
      }
    } catch (error) { throw Error(knowledgeRequestError(error)) }
  }
  openKnowledgeImageCanvas = async (kind, id) => {
    if (kind === 'source') return openImageFactorySource(id)
    if (kind === 'copy') return openImageFactoryCopy(id)
    throw Error('无效的图像操作。')
  }
  const disposeKnowledge = mountKnowledgeWorkspace(document, workspaceSurfaceHost, {
    memory: knowledgeMemory,
    cloudRequest: (command: CloudKnowledgeCommand) => ipcRenderer.invoke('knowledge:cloud-request', command),
    async primaryAssistant() {
      const identity: MessagingResult<'primary-assistant-identity'> = await ipcRenderer.invoke(MESSAGING_REQUEST, { action: 'primary-assistant-identity' })
      return identity && { name: identity.name, avatar: assistantImages[identity.character] ?? assistantImages.athena }
    },
    subscribeAssistant: listener => {
      ipcRenderer.on(MESSAGING_CHANGED, listener)
      return () => ipcRenderer.removeListener(MESSAGING_CHANGED, listener)
    },
    openFileInEditor,
    openImageFactorySource,
    openImageFactoryCopy,
    openImageProject,
    request: (method, args) => ipcRenderer.invoke('knowledge:request', method, args),
    path: file => safePathForFile(file, webUtils.getPathForFile),
    subscribeImportProgress: listener => {
      const handle = (_event: unknown, value: Parameters<typeof listener>[0]) => listener(value)
      ipcRenderer.on('knowledge:import-progress', handle)
      return () => ipcRenderer.removeListener('knowledge:import-progress', handle)
    },
    subscribeAction: listener => {
      const handle = (_event: unknown, value: Parameters<typeof listener>[0]) => listener(value)
      ipcRenderer.on('knowledge:view-action', handle)
      return () => ipcRenderer.removeListener('knowledge:view-action', handle)
    },
    reply: value => { void ipcRenderer.invoke('knowledge:view-reply', value).catch(() => {}) },
    subscribe: listener => {
      ipcRenderer.on('knowledge:changed', listener)
      return () => ipcRenderer.removeListener('knowledge:changed', listener)
    }
  })
  window.addEventListener('unload', disposeKnowledge, { once: true })
  const disposeKnowledgeDrop = mountKnowledgeAppDrop(document, {
    openPresentation: (id, sessionId, current) => openFileInEditor({ id, sessionId }, 'presentation', current),
    openImage: openImageFactoryCopy
  })
  const disposeKnowledgePanels = mountKnowledgePanels(document, {
    memory: knowledgeMemory,
    revealConversation: () => workspaceSurfaceHost.revealConversation(),
    snapshot: () => ipcRenderer.invoke('knowledge:request', 'snapshot'),
    received: refresh => ipcRenderer.invoke('knowledge:request', 'received', { refresh }),
    preview: id => ipcRenderer.invoke('knowledge:request', 'preview', { id }),
    markdown: id => ipcRenderer.invoke('knowledge:request', 'markdown', { id }),
    saveMarkdown: (id, revision, text) => ipcRenderer.invoke('knowledge:request', 'save-markdown', { id, revision, text }),
    open: id => ipcRenderer.invoke('knowledge:request', 'open', { id }),
    download: id => ipcRenderer.invoke('knowledge:request', 'download', { id })
  })
  const knowledgeChanged = () => document.dispatchEvent(new Event('sherlock:knowledge-changed'))
  const knowledgeAccountChanged = () => document.dispatchEvent(new Event('sherlock:knowledge-account-changed'))
  ipcRenderer.on('knowledge:changed', knowledgeChanged)
  ipcRenderer.on('knowledge:account-changed', knowledgeAccountChanged)
  window.addEventListener('unload', () => {
    disposeKnowledgeDrop()
    disposeKnowledgePanels()
    ipcRenderer.removeListener('knowledge:changed', knowledgeChanged)
    ipcRenderer.removeListener('knowledge:account-changed', knowledgeAccountChanged)
  }, { once: true })
  const browserApp=new BrowserAppView(document,{
    question,subscribeQuestion,translationModel,
    request:requestBrowser,
    subscribe:listener=>{const handle=(_event:unknown,value:import('../shared/browser-app').BrowserSnapshot)=>listener(value);ipcRenderer.on('browser-app:state',handle);return()=>ipcRenderer.removeListener('browser-app:state',handle)},
    source:(sessionId,source)=>new Promise((resolve,reject)=>{const requestId=crypto.randomUUID();const cleanup=()=>{clearTimeout(timer);window.removeEventListener('sherlock:browser-source-reply',reply)};const reply=(event:Event)=>{const d=(event as CustomEvent).detail;if(d?.requestId!==requestId)return;cleanup();d.ok?resolve():reject(Error(d.message||'网页来源未能附加。'))};const timer=setTimeout(()=>{cleanup();reject(Error('对话输入尚未就绪。'))},5000);window.addEventListener('sherlock:browser-source-reply',reply);window.dispatchEvent(new CustomEvent('sherlock:browser-source-request',{detail:{requestId,sessionId,source:JSON.stringify(source)}}))})
  },workspaceSurfaceHost)
  ipcRenderer.on('browser-app:context-menu',(_event,value)=>browserApp.pageContextMenu(value))
  ipcRenderer.on('browser-app:context-action',(_event,value)=>browserApp.contextAction(value))
  ipcRenderer.on('browser-app:region-event',(_event,value)=>browserApp.regionEvent(value))
  ipcRenderer.on('browser-app:shortcut',(_event,value)=>window.dispatchEvent(new CustomEvent('sherlock:browser-shortcut',{detail:value})))
  const browserMenus=new NativeBrowserMenuProjection(document,{request:requestBrowser,subscribeAction:listener=>{const handle=(_event:unknown,value:any)=>listener(value);ipcRenderer.on('browser-app:menu-event',handle);return()=>ipcRenderer.removeListener('browser-app:menu-event',handle)}})
  ipcRenderer.on('browser-app:page-pointer-down',(_event,tabId:string)=>browserMenus.pagePointerDown(tabId))
  window.addEventListener('unload',()=>{browserMenus.dispose();browserApp.dispose()},{once:true})
  document.addEventListener('sherlock:office-access-notice', event => showOfficeAccessNotice(document, (event as CustomEvent).detail))
  const noteOwners = new Map<string, string>()
  let noteIdentityEpoch=0
  const noteHistory=createNoteHistoryLoader({currentEpoch:()=>noteIdentityEpoch,load:sessionId=>ipcRenderer.invoke('notes:request','conversation-load',{sessionId}),accept:(sessionId,value)=>{noteOwners.set(sessionId,value.owner);document.dispatchEvent(new CustomEvent('sherlock:notes-history',{detail:{sessionId,rows:value.rows}}))},onError:error=>console.warn('[notes-history]',noteUiError(error instanceof Error?error.message:String(error)))})
  document.addEventListener('sherlock:notes-history-request',event=>{const sessionId=(event as CustomEvent).detail?.sessionId;if(typeof sessionId==='string'&&sessionId.length>0&&sessionId.length<=256)void noteHistory.request(sessionId)})

  ipcRenderer.on('notes:capability-action',(_event,value)=>{if(value?.owner===noteOwners.get(value?.sessionId))document.dispatchEvent(new CustomEvent('sherlock:notes-capability-action',{detail:value}))})
  ipcRenderer.on('notes:progress',(_event,value)=>{if(value?.owner===noteOwners.get(value?.sessionId))document.dispatchEvent(new CustomEvent('sherlock:notes-generation-progress',{detail:value}))})
  ipcRenderer.on('notes:menu-event',(_event,value)=>{if(value?.owner&&value.owner===noteOwners.get(value?.sessionId))document.dispatchEvent(new CustomEvent('sherlock:notes-menu-event',{detail:value}))})
  ipcRenderer.on('notes:component-data-action',(_event,value)=>{if(value?.owner===noteOwners.get(value?.sessionId)||value?.cancel)document.dispatchEvent(new CustomEvent('sherlock:notes-component-data-action',{detail:value}))})
  const notesBridge: import('../shared/workspace-notes').NotesBridge = {
    filePath:file=>safePathForFile(file,webUtils.getPathForFile),
    request: async (method, input) => {
      try {
        const epoch = noteIdentityEpoch
        // Component indicators mount alongside the history reader on a cold open.
        if (method === 'component-data-status' && !noteOwners.has(input.sessionId)) {
          await noteHistory.pending(input.sessionId)
          if (epoch !== noteIdentityEpoch || !noteOwners.has(input.sessionId)) throw Error('笔记状态请求已过期。')
        }
        const result = await ipcRenderer.invoke('notes:request', method, { ...input, ...(method !== 'load' ? { owner: noteOwners.get(input.sessionId) } : {}) })
        if (method === 'load') {
          if (epoch !== noteIdentityEpoch) throw Error('账号已变化，请重新打开笔记。')
          noteOwners.set(input.sessionId, result.owner)
        }
        return result
      } catch(error) {
        if(error instanceof Error){const message=noteUiError(error.message);if(message!==error.message)error.message=message}
        throw error
      }
    },
    draft: async input => {try{await ipcRenderer.invoke('notes:request', 'draft', { ...input, owner: noteOwners.get(input.sessionId) })}catch(error){if(error instanceof Error){const message=noteUiError(error.message);if(message!==error.message)error.message=message}throw error}}
  }
  notesComponentDataAccess={request:notesBridge.request,owns:(sessionId,owner)=>owner===noteOwners.get(sessionId)}
  let officeWelcomeLaunch: { app: 'spreadsheet' | 'presentation'; sessionId: string; project: OfficeWelcomeLaunch; expires: number } | undefined
  const takeOfficeWelcome = (app: 'spreadsheet' | 'presentation', sessionId: string) => {
    const launch = officeWelcomeLaunch
    if (launch?.app !== app || launch.sessionId !== sessionId) return
    officeWelcomeLaunch = undefined
    if (Date.now() < launch.expires) return launch.project
  }
  spreadsheetView=mountSpreadsheet(document,{
    request:(method,input)=>ipcRenderer.invoke('spreadsheet:request',method,input),
    flushResult:input=>ipcRenderer.invoke('spreadsheet:flush-result',input),
    saveImage:createResearchCanvasExportBridge((channel,value)=>ipcRenderer.invoke(channel,value)).save,
    subscribe:(name,callback)=>{const channel=name==='identity'?'integrations:identity-changed':'spreadsheet:'+name;const receive=(_event:unknown,value:unknown)=>callback(value);ipcRenderer.on(channel,receive);return()=>ipcRenderer.removeListener(channel,receive)}
  }, id => takeOfficeWelcome('spreadsheet', id))
  ipcRenderer.on('spreadsheet:session-saved',(_event,detail)=>document.dispatchEvent(new CustomEvent('sherlock:spreadsheet-saved',{detail})))
  window.addEventListener('unload',()=>spreadsheetView?.dispose(),{once:true})
  const notes = mountNotes(document, notesBridge, workspaceSurfaceHost)
  const flushBeforeCreate=async()=>{
    const spreadsheetId = document.body.dataset.eworkSpreadsheetSession
    const presentationId = document.body.dataset.eworkPresentationSession
    await Promise.all([
      notes.flushCurrent(),
      spreadsheetId && spreadsheetView?.flush(spreadsheetId),
      presentationId && presentationView?.flush(presentationId)
    ])
  }
  flushWorkspaceEditsForUpdate = flushBeforeCreate
  const sidebarNewNote=createSidebarNewNoteAction(document,flushBeforeCreate)
  const sidebarNewSpreadsheet=createSidebarNewNoteAction(document,flushBeforeCreate,'spreadsheet')
  const sidebarNewPresentation=createSidebarNewNoteAction(document,flushBeforeCreate,'presentation')
  const sidebarNewResearch=createSidebarNewNoteAction(document,flushBeforeCreate,'research')
  const workspaceAppActions = { note: sidebarNewNote, spreadsheet: sidebarNewSpreadsheet, presentation: sidebarNewPresentation, research: sidebarNewResearch }
  presentationView=mountPresentation(document, ipcRenderer, id => takeOfficeWelcome('presentation', id))
  const command = createCommandButton(document, commandMark)
  const commandMotion = createCommandMarkMotion(command)
  command.onclick = () => {
    commandMotion.pulse()
    void ipcRenderer.invoke('quick-command:toggle')
  }
  ipcRenderer.on('quick-command:meter', (_, speech, level) => commandMotion.update(speech,level))
  window.addEventListener('pagehide', commandMotion.dispose, {once:true})
  const numbers = commandNumbers(document)
  const clearHints = () => {
    numbers.clear()
    clearCommandPointer(document)
  }
  ipcRenderer.on('quick-command:shown', (_, shown) => {
    if (!shown) clearHints()
    command.setAttribute('aria-pressed', String(shown))
  })
  ipcRenderer.on('quick-command:clear-numbers',clearHints)
  mountAccountUi(document, async (action, input) => {
    if (['login', 'register', 'logout', 'password'].includes(action)) {
      await flushBeforeCreate()
    }
    return ipcRenderer.invoke('account:invoke', action, input)
  }, boards, { explore: useOdysseyShell, command })
  const integrationBridge = { request: (command: import('../shared/integration-ui').IntegrationCommand) => ipcRenderer.invoke('integrations:request', command) }
  const skillUse = createSkillUseBridge(document, integrationBridge, () => { integrationView.close(); workspaceSurfaceHost.revealConversation() })
  const integrationView = new IntegrationView(document, { ...integrationBridge, getPathForFile: file => safePathForFile(file,webUtils.getPathForFile), useSkill: skillUse.useSkill, revealSource: async path => { await ipcRenderer.invoke('filesystem:show-item-in-folder', path) } }, workspaceSurfaceHost)
  const skillCommand = installSkillCommandBridge(document,{...integrationBridge,useSkill:skillUse.useSkill})
  const homeActions = createHomeOperationsActions(document, { ...integrationBridge, useSkill: skillUse.useSkill }, { beforeNavigate: () => notes.flushCurrent() })
  const flushGuideSource = async (kind: import('./home-guides').HomeGuideKind) => {
    const spreadsheetId = document.body.dataset.eworkSpreadsheetSession
    const presentationId = document.body.dataset.eworkPresentationSession
    await Promise.all([
      notes.flushCurrent(),
      spreadsheetId && (kind === 'spreadsheet' || kind === 'presentation-edit') ? spreadsheetView?.flush(spreadsheetId) : undefined,
      presentationId && kind === 'presentation-edit' ? presentationView?.flush(presentationId) : undefined
    ])
  }
  const homeGuides = mountHomeGuides(document, {
    flushEntrySource: flushGuideSource,
    beforeOpen: async (session, sourceFlushed) => {
      if (!sourceFlushed) await flushGuideSource(session.kind)
      await notes.prepareGuide(session.sessionId)
    },
    prepareHandoff: (session,signal) => session.kind==='note'?notes.finishGuide(session.sessionId,signal):undefined,
    revealConversation: () => workspaceSurfaceHost.revealConversation(),
    mountNotes: (document, host, options) => mountHomeNotesGuide(document, host, { ...options, persistence: notesBridge }),
    mountPresentation: async (doc, host, options) => {
      const librarySource = options.kind === 'ppt' && options.fresh
        ? await ipcRenderer.invoke('knowledge:presentation-guide-source') : undefined
      return mountHomePresentationGuide(doc, host, { ...options, librarySource })
    },
    mountPresentationEdit: async (doc, host, options) => {
      const adapter = await mountPresentationEditGuide(doc, host, options)
      return { ...adapter, flush: async () => { await presentationView?.flush(options.sessionId) } }
    },
    mountWorkbench: mountHomeWorkbenchGuide,
    currentImageSession: () => imageFactory.currentSession(),
    reopenImageSession: id => imageFactory.openInSession(id),
    mountImagePoster: async (doc, _host, options) => mountImagePosterGuide(doc, options, imageFactory.openPosterGuide),
    mountSpreadsheet: async (doc, _host, options) => mountCashFlowGuide(doc, options, spreadsheetView!,
      () => ipcRenderer.invoke('knowledge:spreadsheet-guide-source')) })
  const openSidebarDocument = async (app: WorkspaceWelcomeApp, signal?: AbortSignal) => {
    const previousSurface = workspaceSurfaceHost.current()?.surface
    const id = await workspaceAppActions[app].create(signal)
    // The standalone create path, like adding a board to a session, must keep
    // the empty canvas visible after the user selects another session.
    if (app === 'research') ipcRenderer.sendSync('research:canvas-storage:set', 'sherlock.research.session-engaged.v1:' + id, '1')
    if (previousSurface && workspaceSurfaceHost.current()?.surface === previousSurface &&
        !(app === 'note' && previousSurface === 'notes')) workspaceSurfaceHost.close(previousSurface)
    return id
  }
  const handoffWorkspaceChat = (sessionId: string, mode: string, conversationId?: string) =>
    document.dispatchEvent(new CustomEvent('sherlock:workspace-project-chat-handoff', { detail: { sessionId, mode, conversationId } }))
  ipcRenderer.on('client-capabilities:navigate', async (_event, value) => {
    const { sessionId, conversationId, from, mode, navigationId } = value ?? {}
    if (typeof navigationId !== 'string') return
    let ok = false
    const reply = () => ipcRenderer.invoke('client-capabilities:navigation-result', { id: navigationId, ok }).catch(() => {})
    const current = () => {
      const { dataset } = document.body
      const id = findWorkspaceSession(document)?.dataset.eworkNotesSession
      const actor = dataset.eworkResidentChatSession ?? id
      const surface = workspaceSurfaceHost.current()?.surface ?? ''
      const view = findWorkspaceSession(document)?.querySelector('[data-conversation-view-id][aria-selected="true"]')
        ?.getAttribute('data-conversation-view-id')
      return id === sessionId && actor === conversationId &&
        (surface ? surface === (from === 'image' ? 'image-factory' : from) : !view || view === (from === 'conversation' ? 'chat' : from))
    }
    try {
      if (!['conversation', 'research', 'notes', 'spreadsheet', 'presentation', 'knowledge'].includes(mode) || !current()) return
      await flushBeforeCreate()
      if (!current() || !await ipcRenderer.invoke('client-capabilities:navigation-prepare', navigationId) || !current()) return
      const target = mode === 'conversation' ? 'chat' : mode
      keepWorkspaceViewsExpanded(document, sessionId, target)
      handoffWorkspaceChat(sessionId, target, conversationId)
      if (target === 'knowledge') {
        document.body.dataset.sessionWorkspaceSwitch = sessionId
        window.dispatchEvent(new CustomEvent(knowledgeOpenEvent))
        ok = document.body.dataset.workspaceSurface === 'knowledge'
      } else {
        const origin = workspaceSurfaceHost.current()
        ok = await openKnowledgeSession(document, sessionId, target, false, true)
        if (ok && origin && workspaceSurfaceHost.current() === origin) workspaceSurfaceHost.revealConversation()
      }
    } catch (error) { console.warn('[workspace-navigation]', error) }
    finally { await reply() }
  })
  const launchWorkspaceProject = async (app: WorkspaceWelcomeApp, signal: AbortSignal, file?: WelcomeFile, sessionId?: string) => {
    signal.throwIfAborted()
    const targetView = app === 'note' ? 'notes' : app
    const stageOfficeProject = (id: string) => {
      if (app === 'spreadsheet' || app === 'presentation')
        officeWelcomeLaunch = { app, sessionId: id, project: { file }, expires: Date.now() + 15_000 }
    }
    let id: string
    if (sessionId) {
      const checkOwner = () => {
        signal.throwIfAborted()
        if (document.body.dataset.workspaceWelcomeSession !== sessionId || findWorkspaceSession(document)?.dataset.eworkNotesSession !== sessionId)
          throw new DOMException('当前会话已变化。', 'AbortError')
      }
      await flushBeforeCreate()
      checkOwner()
      id = sessionId
      if (app === 'note') {
        const note = await notesBridge.request('load', { sessionId: id })
        checkOwner()
        await notesBridge.request('engage', { sessionId: id, title: note.saved.title, locale: document.documentElement.dataset.odysseyLocale === 'en' ? 'en' : 'zh' })
        checkOwner()
      }
      handoffWorkspaceChat(id, targetView)
      stageOfficeProject(id)
      if (!await openKnowledgeSession(document, id, targetView, false, true)) {
        if (officeWelcomeLaunch?.sessionId === id) officeWelcomeLaunch = undefined
        throw Error('无法打开此会话的项目。')
      }
      if (app === 'research') ipcRenderer.sendSync('research:canvas-storage:set', 'sherlock.research.session-engaged.v1:' + id, '1')
      if (!signal.aborted && workspaceSurfaceHost.current()?.surface === 'app-welcome') workspaceSurfaceHost.revealConversation()
      else if (workspaceSurfaceHost.current()?.surface === 'notes' && app === 'note') workspaceSurfaceHost.close('app-welcome')
    } else {
      const onOpen = (event: Event) => {
        const { view, sessionId } = (event as CustomEvent).detail ?? {}
        if (view !== targetView || typeof sessionId !== 'string') return
        stageOfficeProject(sessionId)
        document.dispatchEvent(new CustomEvent('sherlock:knowledge-session-chat', { detail: { sessionId, preserveTab: true } }))
      }
      document.addEventListener('sherlock:sidebar-document-will-open', onOpen)
      try { id = await openSidebarDocument(app,signal) }
      finally { document.removeEventListener('sherlock:sidebar-document-will-open', onOpen) }
    }
    return id
  }
  const appWelcome = mountWorkspaceAppWelcome(document, workspaceSurfaceHost, {
    create: launchWorkspaceProject,
    flush: flushBeforeCreate,
    pickNoteFile: (signal, sessionId) => openFileInEditor({ pick: 'note', sessionId }, 'notes', () => !signal.aborted),
    openNoteFile: (file, signal) => openFileInEditor({ id: file.id }, 'notes', () => !signal.aborted),
    async addResearchFile(file, signal, sessionId) {
      const id = await launchWorkspaceProject('research', signal, undefined, sessionId)
      for (let attempt = 0; attempt < 80; attempt++) {
        if (workspaceSurfaceHost.current()) return
        const selected = findWorkspaceSession(document)?.dataset.eworkNotesSession
        const canvas = document.querySelector<HTMLElement>(writableResearchCanvas)
        if (canvas?.dataset.researchPreviewSession === id && selected === id) {
          const bounds = canvas.getBoundingClientRect()
          if (!dropKnowledgeOnResearchCanvas(canvas, file, { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 }))
            throw Error('未能将文件添加到研究看板。')
          return
        }
        await new Promise(resolve => setTimeout(resolve, 50))
      }
    }
  })
  const disposeHomeOperations = useOdysseyShell ? mountExploreMenu(document, {
    assistant: messaging.assistant,
    recentFiles: {
      list: () => ipcRenderer.invoke('knowledge:request', 'recent-files'),
      resolve: id => requestKnowledgePreview('file-preview-status', { id })
    },
    themeController: getHomeThemeController(document)!,
    onOpenApp: (app, signal) => openNavigationApp(app, signal),
    onBeforeOpen: () => homeGuides.pause(),
    onToggleAppearance: () => toggleHomeAppearance(document),
    onAction: (card, context) => homeActions.run(card, context),
    async onExample(kind, context) {
      if (kind !== 'document-compare') return playHomeGuideFromExplore(homeGuides, kind, context)
      context.signal.throwIfAborted()
      if (!appFactory) throw Error('应用工厂尚未就绪。')
      await appFactory.playDocumentCompareDemo(context, signal => openNavigationApp('new-chat', signal, 'top'))
    }
  }) : () => {}
  integrationView.mount()
  let navigationShortcuts: ReturnType<typeof mountNavigationShortcuts> | undefined
  const scheduledView = new ScheduledTaskView(document, {
    list: () => ipcRenderer.invoke('scheduled-tasks:request', 'list'),
    workspaces: () => ipcRenderer.invoke('scheduled-tasks:request', 'workspaces'),
    save: (input, id) => ipcRenderer.invoke('scheduled-tasks:request', 'save', { input, id }),
    action: (id, action) => ipcRenderer.invoke('scheduled-tasks:request', action, { id })
  }, workspaceSurfaceHost, { request: command => ipcRenderer.invoke('integrations:request', command) }, {newNote: () => openSidebarDocument('note'), newSpreadsheet: () => openSidebarDocument('spreadsheet'), newPresentation: () => openSidebarDocument('presentation'),
    pinnedApps: () => navigationShortcuts?.pinnedRail() ?? defaultNavigationShortcuts.side,
    visibleApps: () => navigationShortcuts?.visibleRail() ?? [],
    openMessaging: () => navigationShortcuts?.openMessaging(),
    unpinApp: app => navigationShortcuts?.unpinSidebar(app),
    openFactoryApp: app => navigationShortcuts?.openSidebar(app),
    openWorkspaceApp: app => navigationShortcuts?.openSidebar(app),
    pinApp: app => navigationShortcuts?.pinSidebar(app)})
  scheduledView.mount()
  const unbindManagement=bindManagementWorkspace(ipcRenderer,{
    active:()=>workspaceSurfaceHost.current()?.surface,
    scheduled:command=>scheduledView.workspace(command),
    integrations:command=>integrationView.workspace(command)
  })
  const refreshManagement = (_event: unknown, app: string, saved?:{id:string;draftRevision?:string}) => {
    if (app !== workspaceSurfaceHost.current()?.surface) return
    if (app === 'scheduled') void scheduledView.refresh(saved)
    if (app === 'integrations') void integrationView.refreshManaged(saved)
  }
  ipcRenderer.on('management:changed',refreshManagement)
  window.addEventListener('unload',()=>{unbindManagement();ipcRenderer.removeListener('management:changed',refreshManagement)},{once:true})
  if (process.platform === 'darwin') {
    const publishUsage = (openedId?: string) =>
      void ipcRenderer.invoke(MENU_BAR_RECENCY, menuBarRecency(openedId)).catch(() => {})
    const unsubscribeUsage = subscribeSidebarUsage(() => publishUsage())
    const openMenuBarTarget = (_event: unknown, target: MenuBarTarget) => {
      void (async () => {
        await flushBeforeCreate()
        if (target.kind === 'scheduled') await scheduledView.open(target.id)
        else if (target.kind === 'messaging') messaging.open()
        else if (target.kind === 'session') {
          await requestBoardPageAction(document, 'open-session', target.id)
          publishUsage(target.id)
          workspaceSurfaceHost.revealConversation()
        }
      })().catch(() => {})
    }
    publishUsage()
    ipcRenderer.on(MENU_BAR_OPEN, openMenuBarTarget)
    window.addEventListener('unload', () => {
      unsubscribeUsage()
      ipcRenderer.removeListener(MENU_BAR_OPEN, openMenuBarTarget)
    }, { once: true })
  }
  const imageFactory = mountImageFactory(document, workspaceSurfaceHost, {
    storage: {
      read: scope => ipcRenderer.invoke('image-factory:canvas-read', scope),
      write: value => ipcRenderer.invoke('image-factory:canvas-write', value),
      adopt: (sessionId, epoch) => ipcRenderer.invoke('image-factory:canvas-adopt', sessionId, epoch),
    },
    saveProject: value => ipcRenderer.invoke('image-factory:save-to-library', value),
    openKnowledgeImage: (id, current) => openImageFactoryCopy(id, current),
    save: value => ipcRenderer.invoke('conversation:image-action', value),
  })
  document.addEventListener('sherlock:conversation-exit-save',event=>{
    const requestId=(event as CustomEvent).detail?.requestId
    if(typeof requestId!=='string')return
    event.preventDefault()
    const complete=(ok:boolean,error?:string)=>document.dispatchEvent(new CustomEvent('sherlock:conversation-exit-saved',{detail:{requestId,ok,error}}))
    void (async()=>{
      if(workspaceSurfaceHost.current()?.surface==='image-factory')await imageFactory.flushCurrent()
      await flushBeforeCreate()
    })().then(()=>complete(true),error=>complete(false,String(error?.message??error)))
  })
  const openImageFactory = () => { void flushBeforeCreate().then(imageFactory.open).catch(() => {}) }
  window.addEventListener(imageFactoryOpenEvent, openImageFactory)
  type PlayGame = (action:import('../shared/game-command').GameAction)=>boolean
  let voiceGame:{id:string;play:PlayGame}|undefined
  ipcRenderer.on('quick-command:game',(_,id:string,action:import('../shared/game-command').GameAction)=>{
    if (voiceGame?.id===id && !voiceGame.play(action)) ipcRenderer.send('quick-command:game-rejected',id)
  })
  const disposeCyclops = mountCyclopsTabs(document,
    (hard, result) => ipcRenderer.sendSync('cyclops:record', hard, result),
    input => ipcRenderer.invoke('account:invoke', 'cyclops-chest', input),{
      focus(play,active) {
        if (active===(voiceGame?.play===play)) return
        voiceGame=active ? {id:crypto.randomUUID(),play} : undefined
        ipcRenderer.send('quick-command:game-focus',voiceGame?.id)
      }
    })
  window.addEventListener('unload', disposeCyclops, { once: true })
  const disposeSirens = mountSirensTabs(document,
    input => ipcRenderer.invoke('account:invoke', 'cyclops-chest', input))
  window.addEventListener('unload', disposeSirens, { once: true })
  window.addEventListener('unload', mountIthacaTabs(document, update => ipcRenderer.sendSync('ithaca:record', update)), { once: true })
  mountWorkspaceTopbarStyles(document)
  const disposeWorkspaceViewCustomization = mountWorkspaceViewCustomization(document)
  let workspaceViewRequest = 0
  const openSessionWorkspaceView = async (sessionId: string, view: SessionWorkspaceAppView) => {
    const request = ++workspaceViewRequest
    const origin = workspaceSurfaceHost.current()
    await flushBeforeCreate()
    if (request !== workspaceViewRequest || workspaceSurfaceHost.current() !== origin ||
        findWorkspaceSession(document)?.dataset.eworkNotesSession !== sessionId ||
        !findWorkspaceSession(document, sessionId)?.querySelector('[data-srb-tabs]')) return
    document.body.dataset.sessionWorkspaceSwitch = sessionId
    keepWorkspaceViewsExpanded(document, sessionId, view)
    if (view === 'browser') await browserApp.open(sessionId)
    if (view === 'image-factory') imageFactory.openInSession(sessionId)
    if (view === 'knowledge') window.dispatchEvent(new CustomEvent(knowledgeOpenEvent))
  }
  const onSessionWorkspaceView = (event: Event) => {
    const detail = (event as CustomEvent<{ sessionId: string; view: SessionWorkspaceAppView }>).detail
    if (!detail?.sessionId || findWorkspaceSession(document)?.dataset.eworkNotesSession !== detail.sessionId ||
        !sessionWorkspaceAppViews.some(([id]) => id === detail.view)) return
    event.preventDefault()
    void openSessionWorkspaceView(detail.sessionId, detail.view).catch(() => {})
  }
  document.addEventListener(sessionWorkspaceViewEvent, onSessionWorkspaceView)
  const openNavigationApp = async (app: NavigationShortcut | HomeApp, signal: AbortSignal, region?: NavigationRegion | 'home' | 'town-return', sessionId?: string, validListing?: () => boolean) => {
    if (isPanelGame(app)) {
      const openPanel = app.replace('odyssey-', 'odyssey:open-')
      if (!signal.aborted && document.dispatchEvent(new Event(openPanel, { cancelable: true }))) {
        throw new Error(document.documentElement.dataset.odysseyLocale === 'en' ? 'Game panel unavailable' : '游戏页签暂时不可用')
      }
      return
    }
    navigationShortcuts?.leaveHomeHistory()
    const request = ++workspaceViewRequest
    if (region !== 'top') {
      document.documentElement.removeAttribute(workspaceModeNavigationAttribute)
      clearWorkspaceViewsExpansion(document)
    }
    if (!sessionId) delete document.body.dataset.sessionWorkspaceSwitch
    const origin = workspaceSurfaceHost.current()
    const surface = origin?.surface
    if (app === 'messaging') {
      await flushBeforeCreate()
      if (signal.aborted || request !== workspaceViewRequest || workspaceSurfaceHost.current() !== origin ||
          (sessionId && findWorkspaceSession(document)?.dataset.eworkNotesSession !== sessionId)) return
      if (sessionId) document.body.dataset.sessionWorkspaceSwitch = sessionId
      messaging.open()
      return
    }
    const targetSurface = app === 'plugin' ? 'integrations' : app
    if (app === 'app-factory' || app === 'manage-apps' || isFactoryAppId(app)) {
      await flushBeforeCreate()
      if (signal.aborted || request !== workspaceViewRequest || workspaceSurfaceHost.current() !== origin ||
          (sessionId && findWorkspaceSession(document)?.dataset.eworkNotesSession !== sessionId)) {
        if (region === 'town-return') throw new DOMException('Navigation superseded', 'AbortError')
        return
      }
      if (validListing && !validListing()) return
      if (isFactoryAppId(app) && !getFactoryApp(app)) throw new Error('找不到已发布应用')
      if (sessionId) document.body.dataset.sessionWorkspaceSwitch = sessionId
      // A return owns a pending camera transition. Propagate open failures
      // to its caller so it can release the controls and keep the bookmark.
      if (region === 'town-return') {
        if (!appFactory) throw new Error('小镇暂时无法打开')
        return appFactory.returnToTown()
      }
      window.dispatchEvent(new CustomEvent('odyssey:open-app-factory', {
        detail: { appId: isFactoryAppId(app) ? app : undefined, create: app === 'app-factory', manage: app === 'manage-apps' }
      }))
      return
    }
    if (surface && surface === targetSurface && app !== 'image-factory') return
    const inheritSidebarWorkspace = () => {
      if (region === 'side' || (region === 'home' && (app === 'knowledge' || app === 'browser')))
        document.dispatchEvent(new CustomEvent('sherlock:sidebar-launch-workspace-app', { detail: app }))
    }
    if (app === 'note' || app === 'spreadsheet' || app === 'presentation' || app === 'research') {
      await flushBeforeCreate()
      const current = () => !signal.aborted && request === workspaceViewRequest && workspaceSurfaceHost.current() === origin &&
        (!sessionId || findWorkspaceSession(document)?.dataset.eworkNotesSession === sessionId)
      if (!current()) return
      if (sessionId) {
        const existing: string[] = await ipcRenderer.invoke('workspace-views:sidebar', app, [sessionId])
        if (!current()) return
        if (existing.includes(sessionId)) {
          const target = app === 'note' ? 'notes' : app
          handoffWorkspaceChat(sessionId, target)
          if (!await openKnowledgeSession(document, sessionId, target, false, true)) throw Error('无法打开此会话的项目。')
          if (origin && current()) workspaceSurfaceHost.revealConversation()
          return
        }
      }
      if (current()) {
        if (sessionId) handoffWorkspaceChat(sessionId, 'chat')
        else if (region === 'top' && surface === 'image-factory') imageFactory.restoreNewChat()
        appWelcome.open(app, sessionId)
        if (sessionId || region === 'top') document.dispatchEvent(new CustomEvent('sherlock:knowledge-session-chat', {
          detail: { sessionId, pending: !sessionId, preserveTab: true }
        }))
      }
      return
    }
    if (app === 'new-chat') {
      if (region === 'side' && !document.querySelector('[data-sidebar-home][aria-pressed=true]')) return
      if (region === 'top' && surface && !sessionId) {
        const rail = document.querySelector('[data-dsh-sidebar-root]')
        if (rail && !rail.dispatchEvent(new CustomEvent('sherlock:sidebar-show-home',{bubbles:true,cancelable:true}))) return
      }
      if (region === 'top' && surface === 'image-factory' && !sessionId) {
        imageFactory.restoreNewChat()
        workspaceSurfaceHost.revealConversation()
        return
      }
      const sidebar = document.querySelector('[data-dsh-sidebar-root]')
      sidebar?.querySelector('.hHd-Xa_newSessionGroup')?.dispatchEvent(new CustomEvent('sherlock:sidebar-new-chat', { bubbles: true }))
      return
    }
    if (app === 'image-factory') {
      await flushBeforeCreate()
      if (!signal.aborted) { inheritSidebarWorkspace(); imageFactory.open() }
      return
    }
    await notes.flushCurrent()
    if (signal.aborted) return
    if (app === 'browser' || app === 'knowledge') {
      inheritSidebarWorkspace()
      window.dispatchEvent(app === 'browser'
        ? new CustomEvent('sherlock:browser-request', { detail: { fromSidebar: region === 'side' } })
        : new CustomEvent(knowledgeOpenEvent))
    }
    else if (app === 'plugin') window.dispatchEvent(new CustomEvent('sherlock:integrations-open'))
    else await scheduledView.open()
  }
  // A click inside an app is an explicit destination, even when the session
  // was last viewed in a different workspace. Flush before changing the owner.
  const disposeSidebarAppSessions = onSidebarAppSession(document, async (app, sessionId) => {
    const request = ++workspaceViewRequest, origin = workspaceSurfaceHost.current()
    await flushBeforeCreate()
    if (request !== workspaceViewRequest || workspaceSurfaceHost.current() !== origin) return
    if (switchActiveOfficeSession(document, app, sessionId)) return
    if (app === 'image-factory') return openImageFactorySource(sessionId)
    const native = app === 'note' ? 'notes' : app === 'research' || app === 'spreadsheet' || app === 'presentation' ? app : 'chat'
    if (!await openKnowledgeSession(document, sessionId, native, false, true)) throw Error('无法打开此会话')
    if (request !== workspaceViewRequest) return
    if (isFactoryAppId(app)) {
      const location = await appFactory?.conversationLocation(sessionId)
      if (request === workspaceViewRequest && location?.projectId === app) await appFactory?.restoreConversation(sessionId,location)
      return
    }
    if (native !== 'chat') {
      if (origin && workspaceSurfaceHost.current() === origin) workspaceSurfaceHost.revealConversation()
      return
    }
    const mode = app === 'plugin' ? 'integrations' : app
    handoffWorkspaceChat(sessionId, mode, sessionId)
    document.body.dataset.sessionWorkspaceSwitch = sessionId
    await openNavigationApp(app, new AbortController().signal, 'top', sessionId)
  })
  window.addEventListener('unload', disposeSidebarAppSessions, { once:true })
  const commandUI = commandInterface(document,workspaceSurfaceHost,()=>scene?.flush(),numbers)
  ipcRenderer.on('quick-command:clear-numbers',commandUI.clearGuide)
  ipcRenderer.on('quick-command:shown',(_,shown)=>{ if(!shown)commandUI.clearGuide() })
  let commandInFlight = false
  ipcRenderer.on('quick-command:in-flight',(_,active)=>{commandInFlight=active===true})
  const commandInput = watchCommandInput(document, () => {
    commandUI.invalidate()
    if (command.getAttribute('aria-pressed') === 'true') ipcRenderer.send('quick-command:takeover')
  },()=>commandInFlight)
  window.addEventListener('unload', commandInput.dispose, {once:true})
  const commandNavigation = new Map<string, AbortController>()
  let scene: ReturnType<typeof watchCommandScene> | undefined
  ipcRenderer.on('quick-command:observe', (_, watch?: string) => {
    scene?.dispose()
    presentationView?.sirenWatch(!!watch)
    spreadsheetView?.sirenWatch(!!watch)
    scene = watch
      ? watchCommandScene(
          document,
          workspaceSurfaceHost,
          (pulse) => ipcRenderer.send('quick-command:scene', watch, pulse),
          () => {
            commandUI.invalidate()
            for (const task of commandNavigation.values()) task.abort()
          },
          commandUI.targets,
          commandUI.references,
        )
      : undefined
  })
  window.addEventListener('unload', () => scene?.dispose(), { once: true })
  // Cross-origin editor events do not bubble to the top-level document.
  // The editor bridge authenticates the source frame before forwarding them.
  document.addEventListener('sherlock:workspace-pointerdown',()=>{
    if(command.getAttribute('aria-pressed')==='true')ipcRenderer.send('quick-command:takeover')
  })
  ipcRenderer.on('quick-command:interface',async(_event,id:string,request:InterfaceRequest)=>{
    const task=new AbortController()
    commandNavigation.set(id,task)
    let result:InterfaceSnapshot|undefined
    try{
      if(!commandInput.begin(task))return
      scene?.flush()
      result=await commandUI.inspect(request,task.signal)
    }catch{ /* A stale control or unmounted surface cannot be retried by coordinates. */ }
    finally{
      commandNavigation.delete(id)
      commandInput.end(task)
      ipcRenderer.send('quick-command:interface-result',id,task.signal.aborted?'interrupted':result)
    }
  })
  ipcRenderer.on('quick-command:editor',async(_event,id:string,mode:string,session:string,generation:string,probe?:import('../shared/command-office').OfficeProbe)=>{
    const task=new AbortController()
    commandNavigation.set(id,task)
    let result:unknown
    try{
      const frame=mode==='presentation'?presentationView?.sirenFrame(session):undefined
      if(!commandInput.begin(task,frame)||document.querySelector('.VOzbGW_overlay,dialog[open]'))return
      if(mode==='presentation')result=await presentationView?.sirenPosition(session,generation,probe)
      if(mode==='spreadsheet')result=await spreadsheetView?.sirenPosition(session,generation,probe)
      if(mode==='notes')result={}
    }catch{ /* A busy or stale editor is never permission to act. */ }
    finally{
      commandNavigation.delete(id)
      commandInput.end(task)
      ipcRenderer.send('quick-command:editor-result',id,task.signal.aborted?undefined:result)
    }
  })
  let commandBrowser: {view:ReturnType<typeof workspaceSurfaceHost.current>; tab:string} | undefined
  ipcRenderer.on('quick-command:cancel-navigation', (_, id: string) => {
    commandNavigation.get(id)?.abort()
    clearCommandPointer(document)
  })
  ipcRenderer.on('quick-command:navigate', async (_, id: string, app: import('../shared/command-navigation').ClientTarget, address?:string) => {
    const task = new AbortController()
    commandNavigation.set(id, task)
    let ok: boolean | 'no-profile' | 'missing-app' | 'duplicate-app' | 'obscured' | 'changed' = false
    let endSceneNavigation:(()=>void)|undefined
    try {
      if (!commandInput.begin(task)) return
      if (typeof app === 'object' && (app.kind === 'numbers' || app.kind === 'visible')) {
        const target = commandUI.control(app, task.signal)
        if (typeof target === 'boolean' || target instanceof Promise) { ok = await target; return }
        app = target
      }
      commandUI.clearGuide()
      endSceneNavigation=scene?.navigation(app)
      if(task.signal.aborted)return
      const origin = workspaceSurfaceHost.current()
      const previous = commandBrowser
      commandBrowser = undefined
      const entry = typeof app === 'object' && app.kind === 'catalog' ? bindCatalogApp(app) : undefined
      if (typeof entry === 'string') { ok = entry; return }
      if (!await prepareClientNavigation(document, app, task.signal) || task.signal.aborted) { ok = 'obscured'; return }
      const shortcut = typeof app === 'string' ? app : app.kind === 'factory' ? app.page : entry?.id
      if (shortcut && (document.querySelector('.VOzbGW_overlay,dialog[open]') || !pointAtShortcut(document, shortcut))) {
        ok = 'obscured'
        return
      }
      if (task.signal.aborted) return
      if (typeof app === 'object' && app.kind === 'catalog') {
        if (!entry?.valid() || origin !== workspaceSurfaceHost.current()) { ok = 'changed'; return }
        if (origin?.surface !== 'app-factory' || origin.route !== entry.id || document.body.dataset.appFactoryAppId !== entry.id)
          await openNavigationApp(entry.id,task.signal,'side',undefined,entry.valid)
        ok = await confirmCatalogApp(document,workspaceSurfaceHost,entry,task.signal)
        return
      }
      if (typeof app === 'object' && app.kind === 'factory') {
        await openNavigationApp(app.page,task.signal,'side')
        const current = workspaceSurfaceHost.current()
        ok = current?.surface === 'app-factory' && (app.page === 'manage-apps'
          ? current.route === 'manage-apps'
          : current.route !== 'manage-apps' && !!document.body.dataset.appFactoryProject)
        return
      }
      if (typeof app !== 'string' || app === 'home' || app === 'research' || app === 'note' || app === 'spreadsheet' || app === 'presentation') {
        ok = await runClientControl(document, app, task.signal, async (target, page) => {
          if (target !== 'home' && target !== 'plugin') return openNavigationApp(target, task.signal, 'side')
          await flushBeforeCreate()
          if (task.signal.aborted || workspaceSurfaceHost.current() !== origin) return
          if (target === 'plugin') void integrationView.open('integrations/' + page).catch(() => {})
          else document.querySelector('[data-dsh-sidebar-root]')?.dispatchEvent(
            new CustomEvent('sherlock:sidebar-show-home', { bubbles: true, cancelable: true }))
        }, launchWorkspaceProject)
        return
      }
      const surface = app === 'plugin' ? 'integrations' : app
      if (isPanelGame(app)) {
        const panel = '[data-' + app.slice('odyssey-'.length) + '-panel="active"]'
        await openNavigationApp(app,task.signal,'home')
        // The game opens in the side panel, not the current main surface.
        for (let frame=0;frame<45 && !task.signal.aborted;frame++) {
          const game = document.querySelector(panel + ' > section')?.shadowRoot?.querySelector<HTMLElement>(app === 'odyssey-ithaca' ? '.stage' : 'canvas')
          if (game?.getClientRects().length) {
            ok=true
            break
          }
          await new Promise(resolve=>requestAnimationFrame(resolve))
        }
        return
      }
      if (address && app==='browser') {
        if (origin?.surface!=='browser' || !previous || previous.view!==origin) return
        const state:import('../shared/browser-app').BrowserSnapshot = await requestBrowser('snapshot')
        const tab = state.tabs.find(item=>item.id===state.activeId)
        if (task.signal.aborted || workspaceSurfaceHost.current()!==origin || !tab || tab.id!==previous.tab ||
            document.body.dataset.browserActiveTab!==tab.id) return
        const opened = await requestBrowser('new',{url:address,private:tab.private})
        ok = !task.signal.aborted && !!opened?.activeId && opened.activeId!==tab.id && workspaceSurfaceHost.current()===origin
        if (ok) commandBrowser = {view:origin,tab:opened.activeId}
        return
      }
      if (origin?.surface !== surface) {
        await flushBeforeCreate()
        if (task.signal.aborted || workspaceSurfaceHost.current() !== origin) return
        if (app === 'browser') await browserApp.open()
        else await openNavigationApp(app, task.signal)
      }
      const view = workspaceSurfaceHost.current()
      ok = view?.surface === surface
      const tab = document.body.dataset.browserActiveTab
      if (ok && app==='browser' && tab && !task.signal.aborted) commandBrowser = {view,tab}
    } catch { /* Report a failed navigation without retrying in another app. */ }
    finally {
      endSceneNavigation?.()
      commandNavigation.delete(id)
      commandInput.end(task)
      ipcRenderer.send('quick-command:navigated', id, task.signal.aborted ? 'interrupted' : ok)
    }
  })
  let athenaLocation: { token: string; surface: ReturnType<typeof workspaceSurfaceHost.current>; sessionId?: string; valid?: () => boolean } | undefined
  const runTheaterCommand = theaterCommands(getFactoryProfile,
    signal => openNavigationApp(digitalEfundAppId, signal, 'home'),
    result => { void ipcRenderer.invoke('athena:theater-result', result).catch(() => {}) })
  ipcRenderer.on('athena:theater', (_event, command) => { void runTheaterCommand(command) })
  const visibleWorkspaceSession = () => findWorkspaceSession(document)?.dataset.eworkNotesSession
  const athenaLocationCurrent = () => athenaLocation && workspaceSurfaceHost.current() === athenaLocation.surface &&
    (!athenaLocation.sessionId || visibleWorkspaceSession() === athenaLocation.sessionId) && (athenaLocation.valid?.() ?? true)
  const findNamedAthenaProject = (title: string) => {
    const key = title.normalize('NFKC').trim().toLowerCase()
    const requestId = crypto.randomUUID()
    let matches: string[] = []
    const read = (event: Event) => {
      const detail = (event as CustomEvent<{ requestId: string; entries: Array<{ id: string; title: string }> }>).detail
      if (detail?.requestId !== requestId || !Array.isArray(detail.entries)) return
      matches = detail.entries.filter(item => typeof item.id === 'string' && typeof item.title === 'string' &&
        item.title.normalize('NFKC').trim().toLowerCase() === key).map(item => item.id)
    }
    document.addEventListener('sherlock:knowledge-session-catalog', read)
    try { document.dispatchEvent(new CustomEvent('sherlock:knowledge-session-catalog-request', { detail: { requestId }, cancelable: true })) }
    finally { document.removeEventListener('sherlock:knowledge-session-catalog', read) }
    return matches.length === 1 ? matches[0] : undefined
  }
  const athenaObserver = new MutationObserver(() => {
    if (athenaLocation && !athenaLocationCurrent()) {
      const { token } = athenaLocation
      athenaLocation = undefined
      void ipcRenderer.invoke('athena:view-lost', token).catch(() => {})
    }
  })
  athenaObserver.observe(document.body, { subtree: true, childList: true, attributes: true,
    attributeFilter: ['data-workspace-surface', 'data-odyssey-page', 'data-ework-turn-session', 'aria-selected',
      'data-app-factory-app-id', 'data-cyclops-panel', 'data-sirens-panel', 'data-ithaca-panel', 'open'] })
  const navigateFromAthena = async (_event: unknown, value: { id?: string; app?: unknown; operation?: unknown; title?: string; groupBrowser?: true; from?: { token?: string } }) => {
    if (typeof value?.id !== 'string') return
    const authorized = () => value.from ? value.from.token === athenaLocation?.token && athenaLocationCurrent()
      : workspaceSurfaceHost.current()?.surface === 'messaging'
    let result: { ok: boolean; sessionId?: string } = { ok: false }
    let valid: (() => boolean) | undefined
    try {
      if (!ATHENA_APPS.some(app => app === value.app) || !authorized()) return
      const signal = AbortSignal.timeout(8000)
      const workspaceApp = value.app === 'note' || value.app === 'spreadsheet' || value.app === 'presentation' || value.app === 'research'
        ? value.app : undefined
      if (value.operation === 'flush') {
        const sessionId = athenaLocation?.sessionId
        if (value.app !== 'presentation' || !sessionId) return
        if (!presentationView) return
        await presentationView.flushForAthena(sessionId, AbortSignal.timeout(4500))
        if (authorized() && !signal.aborted) result = { ok: true, sessionId }
        return
      }
      const origin = workspaceSurfaceHost.current()
      if (value.operation === 'open') {
        const app = value.app as typeof ATHENA_APPS[number]
        if (app === 'settings' || app === 'explore') {
          const control = app === 'settings' ? { kind:'settings', open:true } as const : { kind:'explore', page:'quick' } as const
          const ok = await runClientControl(document, control, signal, async () => {})
          const selector = app === 'settings' ? '.VOzbGW_panel' : 'dialog[data-explore-menu][open]'
          const panel = document.querySelector(selector)
          valid = () => !!panel?.isConnected && panel === document.querySelector(selector) && !!panel.getClientRects().length
          result = { ok: ok && valid() && origin === workspaceSurfaceHost.current() }
        } else if (app === 'published') {
          if (!value.title) return
          const name = appTitleKey(value.title)
          const entry = bindCatalogApp({ kind: 'catalog', names: name === '小镇' ? [name, '易方达小镇'] : [name] })
          if (typeof entry === 'string') return
          await openNavigationApp(entry.id, signal, 'side', undefined, entry.valid)
          valid = () => entry.valid() && document.body.dataset.appFactoryAppId === entry.id
          result = { ok: await confirmCatalogApp(document, workspaceSurfaceHost, entry, signal) }
        } else if (isPanelGame(app)) {
          const panel = '[data-' + app.slice('odyssey-'.length) + '-panel="active"] > section'
          valid = () => !!document.querySelector(panel)?.shadowRoot?.querySelector(app === 'odyssey-ithaca' ? '.stage' : 'canvas')?.getClientRects().length
          await openNavigationApp(app, signal, 'home')
          while (!signal.aborted && origin === workspaceSurfaceHost.current() && !valid())
            await new Promise(resolve => setTimeout(resolve, 40))
          result = { ok: !signal.aborted && origin === workspaceSurfaceHost.current() && valid() }
        } else if (app === 'home' || app === 'new-chat') {
          await flushBeforeCreate()
          if (!authorized() || signal.aborted) return
          if (app === 'new-chat') await openNavigationApp(app, signal, 'top')
          else document.querySelector('[data-dsh-sidebar-root]')?.dispatchEvent(
            new CustomEvent('sherlock:sidebar-show-home', { bubbles: true, cancelable: true }))
          valid = () => !document.body.dataset.workspaceSurface && !!document.querySelector('.pI_x6G_centerCol .wSkVaW_root[data-odyssey-page=home]')
          while (!signal.aborted && !valid()) await new Promise(resolve => setTimeout(resolve, 40))
          result = { ok: !signal.aborted && valid() }
        } else {
          const expectedSurface = workspaceApp ? 'app-welcome' : app === 'plugin' ? 'integrations' : app === 'manage-apps' ? 'app-factory' : app
          await openNavigationApp(app, signal)
          while (!signal.aborted) {
            const surface = workspaceSurfaceHost.current()
            if (surface?.surface === expectedSurface && (!workspaceApp || surface.route === app) &&
                (app !== 'manage-apps' || surface.route === 'manage-apps') &&
                (app !== 'app-factory' || surface.route !== 'manage-apps' && !!document.body.dataset.appFactoryProject)) {
              result = { ok: true, sessionId: app === 'knowledge' || app === 'browser' && !value.groupBrowser ? visibleWorkspaceSession() : undefined }
              break
            }
            if (surface && surface !== origin && surface.surface !== expectedSurface) break
            await new Promise(resolve => setTimeout(resolve, 40))
          }
        }
      }
      if (workspaceApp && (value.operation === 'create' || value.operation === 'use')) {
        const target = workspaceApp === 'note' ? 'notes' : workspaceApp
        const originSession = visibleWorkspaceSession()
        const sessionId = value.operation === 'create' ? await openSidebarDocument(workspaceApp, signal)
          : value.title ? findNamedAthenaProject(value.title) : originSession
        if (!sessionId) return
        if (value.operation === 'use') {
          await flushBeforeCreate()
          if (signal.aborted || !authorized() || visibleWorkspaceSession() !== originSession) return
          handoffWorkspaceChat(sessionId, target)
          if (!await openKnowledgeSession(document, sessionId, target, false, true)) return
          if (origin && workspaceSurfaceHost.current() === origin) workspaceSurfaceHost.revealConversation()
        }
        const namedSpreadsheet = workspaceApp === 'spreadsheet' && value.operation === 'create' && !!value.title
        while (!signal.aborted && (visibleWorkspaceSession() !== sessionId ||
          (namedSpreadsheet && document.body.dataset.eworkSpreadsheetSession !== sessionId))) {
          await new Promise(resolve => setTimeout(resolve, 40))
        }
        if (!signal.aborted) result = { ok: true, sessionId }
      }
      if (result.ok) athenaLocation = { token: value.id, surface: workspaceSurfaceHost.current(), sessionId: result.sessionId, valid }
    } catch { result = { ok: false } }
    finally { void ipcRenderer.invoke('athena:navigation-result', value.id, result).catch(() => {}) }
  }
  ipcRenderer.on('athena:navigate', navigateFromAthena)
  window.addEventListener('unload', () => {
    athenaObserver.disconnect()
    ipcRenderer.removeListener('athena:navigate', navigateFromAthena)
  }, { once: true })
  const disposeSessionWorkspaceViews = mountSessionWorkspaceViewShortcuts(document,
    () => workspaceSurfaceHost.revealConversation(),
    (app, signal, sessionId) => openNavigationApp(app, signal, 'top', sessionId),
    app => {
      if (app === 'research' || app === 'note' || app === 'spreadsheet' || app === 'presentation') {
        // Use the sidebar's save-and-open path without the current session id.
        navigationShortcuts?.openSidebar(app)
        return
      }
      if (workspaceSurfaceHost.current()?.surface !== app) return
      ++workspaceViewRequest
      delete document.body.dataset.sessionWorkspaceSwitch
      if (app === 'integrations') void integrationView.open('integrations/plugins')
      if (app === 'scheduled') void scheduledView.open()
      if (app === 'knowledge') document.dispatchEvent(new CustomEvent('sherlock:knowledge-show-section', { detail: 'home' }))
      workspaceSurfaceHost.setRightPaneExpanded(true)
      document.dispatchEvent(new CustomEvent('sherlock:workspace-new-session', { detail: app }))
    })
  const disposeHomeAppShortcuts = mountHomeAppShortcuts(document, (app, signal) => openNavigationApp(app, signal, 'home'))
  let introDemo: AbortController | undefined
  const disposePostUpdateIntro = mountPostUpdateIntro(document,
    () => ipcRenderer.invoke(POST_UPDATE_INTRO_CLAIM_CHANNEL), origin => {
      if (introDemo || !appFactory) return
      const controller = new AbortController()
      introDemo = controller
      void appFactory.playDocumentCompareDemo({
        signal: controller.signal, origin, revealComposer: async () => {},
      }, signal => openNavigationApp('new-chat', signal, 'top')).catch(error => {
        if (!controller.signal.aborted) console.warn('[desktop] could not start the application demo', error)
      }).finally(() => { introDemo = undefined })
    }, intro => {
      document.querySelector<HTMLButtonElement>('.VOzbGW_overlay button.sherlock-settings-back')?.click()
      window.requestAnimationFrame(() => {
        void openNavigationApp(intro === 'town' ? digitalEfundAppId : 'odyssey-cyclops', new AbortController().signal, 'home')
          .catch(error => console.warn('[desktop] could not open the featured app', error))
      })
    }, theme => ipcRenderer.invoke(TOWN_PREVIEW_CHANNEL, theme))
  window.addEventListener('unload', () => { introDemo?.abort(); disposePostUpdateIntro() }, { once: true })
  const disposeWorkspaceContent = mountWorkspaceContentIndicators(document,
    (sessionId, views) => ipcRenderer.invoke('workspace-views:content', sessionId, views))
  setFactoryCatalogStorage({
    read: key => ipcRenderer.sendSync('app-factory:catalog-read', { key }),
    write: (key, app) => ipcRenderer.sendSync('app-factory:catalog-write', { key, app }) === true,
    publishRelease: (key, app, expected) => ipcRenderer.sendSync('app-factory:catalog-publish-release', { key, app, expected }),
    saveListing: (key, app, expected) => ipcRenderer.sendSync('app-factory:catalog-save-listing', { key, app, expected }),
    unpublish: (key, id) => ipcRenderer.sendSync('app-factory:catalog-unpublish', { key, id }) === true,
    remove: (key, id) => ipcRenderer.sendSync('app-factory:catalog-remove', { key, id }) === true
  })
  let shortcutProfile: string | undefined
  navigationShortcuts = mountNavigationShortcuts(document, {
    read: () => {
      const saved = ipcRenderer.sendSync('navigation-shortcuts:get')
      shortcutProfile = saved?.key
      setFactoryProfile(shortcutProfile ?? null)
      return saved?.config
    },
    save: config => Boolean(shortcutProfile &&
      ipcRenderer.sendSync('navigation-shortcuts:set', { key: shortcutProfile, config })),
    open: openNavigationApp
  })
  const disposeFactoryPanels=mountFactoryPanelApps(document)
  chatPublication = mountChatAppPublication(document, id=>navigationShortcuts?.openSidebar(id))
  const openAppWelcomeFromHome = (event: Event) => {
    const app = (event as CustomEvent<unknown>).detail
    if (app === 'note' || app === 'research' || app === 'spreadsheet' || app === 'presentation')
      navigationShortcuts?.openSidebar(app)
  }
  document.addEventListener('sherlock:workspace-app-welcome', openAppWelcomeFromHome)
  window.addEventListener('unload', () => {
    disposeHistoryIndexProgress(); disposeFactoryPanels(); chatPublication?.dispose(); navigationShortcuts?.dispose(); disposeHomeAppShortcuts(); disposeSessionWorkspaceViews(); disposeWorkspaceViewCustomization(); disposeWorkspaceContent(); imageFactory.dispose()
    document.removeEventListener(sessionWorkspaceViewEvent, onSessionWorkspaceView)
    document.removeEventListener('sherlock:workspace-app-welcome', openAppWelcomeFromHome)
    window.removeEventListener(imageFactoryOpenEvent, openImageFactory)
  }, { once: true })
  const resetIntegrationIdentity = () => { officeWelcomeLaunch = undefined; document.getElementById('ework-office-access-notice')?.remove(); navigationShortcuts?.reload(); imageFactory.reset(); document.dispatchEvent(new Event('sherlock:knowledge-identity-changed'));window.dispatchEvent(new CustomEvent('sherlock:explore-close',{detail:{restoreFocus:false}}));appWelcome.reset();Object.values(workspaceAppActions).forEach(action=>action.reset());presentationView?.reset();noteIdentityEpoch++; homeGuides.reset(false); noteHistory.reset(); notes.resetIdentity(); noteOwners.clear(); homeActions.reset(); skillCommand.reset(); skillUse.reset(); scheduledView.resetIntegrationIdentity(); integrationView.resetIdentity(); memoryUi.resetIdentity() }
  ipcRenderer.on('integrations:identity-changed', resetIntegrationIdentity)
  window.addEventListener('unload', () => ipcRenderer.removeListener('integrations:identity-changed', resetIntegrationIdentity), { once: true })
  window.addEventListener('unload', () => { appWelcome.dispose();Object.values(workspaceAppActions).forEach(action=>action.dispose());presentationView?.dispose();disposeHomeOperations(); homeGuides.dispose(); homeActions.dispose(); noteHistory.reset(); memoryUi.dispose(); memoryListeners.clear(); notes.dispose(); skillCommand.dispose(); skillUse.dispose(); scheduledView.close(); integrationView.dispose(); workspaceSurfaceHost.dispose() }, { once: true })
  checkBootFailureInDom()
  domObserver.observe(document.documentElement, {
    childList: true,
    subtree: true
  })
}

contextBridge.exposeInMainWorld(
  'sherlockDesktopInfo',
  Object.freeze({
    name: 'EWork Odyssey',
    version: appVersionFromArguments(process.argv)
  })
)

contextBridge.exposeInMainWorld('sherlockPptEditor', Object.freeze({
  open: (value: unknown) => ipcRenderer.invoke('pptx:editor:open', value),
  save: (value: unknown) => ipcRenderer.invoke('pptx:editor:save', value),
  preview: (value: unknown) => ipcRenderer.invoke('pptx:editor:preview', value)
}))

contextBridge.exposeInMainWorld('sherlockPptAnnotations', Object.freeze({
  open: value => ipcRenderer.invoke('pptx:annotation:open', value),
  mutate: value => ipcRenderer.invoke('pptx:annotation:mutate', value),
  prepare: value => ipcRenderer.invoke('pptx:annotation:prepare', value),
  bindSubmission: value => ipcRenderer.invoke('pptx:annotation:bindSubmission', value),
  complete: value => ipcRenderer.invoke('pptx:annotation:complete', value),
  lookupOutput: value => ipcRenderer.invoke('pptx:annotation:lookupOutput', value),
  messagePresentation: value => ipcRenderer.invoke('pptx:annotation:messagePresentation', value),
  resolveReference: value => ipcRenderer.invoke('pptx:annotation:resolveReference', value),
  cancel: value => ipcRenderer.invoke('pptx:annotation:cancel', value),
} satisfies PptxAnnotationBridge))

contextBridge.exposeInMainWorld(
  'dshDesktop',
  Object.freeze({
    retrySessionRead:(method:string, sessionId:string)=>ipcRenderer.invoke('conversation:retry-session-read',method,sessionId),
    appFactoryPanelTabs:factoryPanelTabs,
    appFactoryPanelIcon:factoryPanelIcon,
    publishChatApp:(sessionId:string,source:import('../shared/chat-app-publication').ChatAppSource)=>chatPublication?.publish(sessionId,source),
    appFactoryPrepare:(sessionId:string,prompt:string,previewMarks?:FactoryPreviewMarkSubmission)=>{if(!appFactory)throw Error('「创建新应用」尚未就绪。');return appFactory.prepare(sessionId,prompt,previewMarks)},
    appFactoryPreviewMarkStorage:(projectId:string,value:FactoryPreviewMarkStorageRequest)=>{
      const owner=getFactoryProfile()
      if(!owner)throw Error('当前账户尚未就绪。')
      return ipcRenderer.invoke('app-factory:project','previewMarks',owner,projectId,value)
    },
    appFactorySidebarProjects: () => appFactory?.sidebarProjects() ?? Promise.resolve([]),
    appFactoryOpenSidebarProject: async (id:string) => appFactory?.openSidebarProject(id),
    appFactoryConversations:(projectId:string, visibleIds:string[])=>appFactory?.conversations(projectId,visibleIds) ?? Promise.resolve([]),
    appFactoryConversationLocation:(sessionId:string)=>appFactory?.conversationLocation(sessionId),
    appFactoryOfficeSessions:()=>appFactory?.officeSessionRows() ?? '[]',
    appFactoryOfficeSessionUnused:(projectId:string,id:string)=>appFactory?.unusedOfficeSession(projectId,id) ?? Promise.resolve(false),
    appFactoryRestoreConversation:(sessionId:string,location:import('../shared/app-factory-projects').FactoryConversationLocation)=>appFactory?.restoreConversation(sessionId,location),
    appFactoryBindConversation:(projectId:string, sessionId:string)=>{
      if(!appFactory)throw Error('「创建新应用」尚未就绪。')
      return appFactory.bindConversation(projectId,sessionId)
    },
    appFactoryCancel:(id:string)=>appFactory?.cancel(id),
    presentationAdmission:(id:string,prompt:string,refs:unknown,useSlide:boolean)=>{if(!presentationView)throw Error('演示尚未就绪。');return presentationView.admit(id,prompt,refs,useSlide)},
    presentationInsertReply:(id:string,text:string)=>{if(!presentationView)throw Error('演示尚未就绪。');return presentationView.insertReply(id,text)},
    presentationFlush:(id:string)=>presentationView?.flush(id),
    spreadsheetAdmission:(sessionId:string,prompt:string,references:unknown,useWorkbook?:boolean)=>{if(!spreadsheetView)throw Error('表格尚未就绪。');return spreadsheetView.admit(sessionId,prompt,references,useWorkbook)},
    spreadsheetFlush:(sessionId:string)=>spreadsheetView?.flush(sessionId),
    browserApp: Object.freeze({
      context: ()=>requestBrowser('context'),
      openSource: (value:{sessionId?:string;url:string})=>new Promise((resolve,reject)=>{const requestId=crypto.randomUUID();const cleanup=()=>{clearTimeout(timer);window.removeEventListener('sherlock:browser-request-reply',reply)};const reply=(event:Event)=>{const d=(event as CustomEvent).detail;if(d?.requestId!==requestId)return;cleanup();d.ok?resolve(d):reject(Error(d.message||'浏览器未能打开。'))};const timer=setTimeout(()=>{cleanup();reject(Error('浏览器入口尚未就绪。'))},8000);window.addEventListener('sherlock:browser-request-reply',reply);window.dispatchEvent(new CustomEvent('sherlock:browser-request',{detail:{...value,requestId}}))})
    }),
    conversationBrowser: Object.freeze({
      openSource: (value: unknown) => ipcRenderer.invoke('conversation:browser:open-source',value),
      activity: (value: unknown) => ipcRenderer.invoke('conversation:browser:activity',value),
      layout: (value: unknown) => ipcRenderer.invoke('conversation:browser:layout',value),
      subscribe: (callback: (value: unknown) => void) => {
        const listener=(_event: unknown,value: unknown)=>callback(value)
        ipcRenderer.on('conversation:browser',listener)
        return ()=>ipcRenderer.removeListener('conversation:browser',listener)
      }
    }),
    researchBoards: Object.freeze({
      ...createResearchBoardsBridge(ipcRenderer),
      messagingSearch: {
        search: (query, before) => messagingSearch?.search(query, before) ?? Promise.resolve({items: []}),
        open: hit => messagingSearch?.open(hit) ?? Promise.reject(Error('暂时无法打开聊天。'))
      } satisfies import('../shared/messaging').MessagingSearchBridge
    }),
    submitSessionFeedback: createComposerFeedbackSubmitter(document, createResearchBoardsBridge(ipcRenderer)),
    homeGuideAssets: Object.freeze({ request: (input: unknown) => ipcRenderer.invoke('home-guide:assets', input) }),
    showComponentContextMenu: (input: unknown): Promise<string | null> => ipcRenderer.invoke('ui:component-context-menu',input),
    componentContextMenuKey: (menuId: string,key: string) => ipcRenderer.invoke('ui:component-context-menu-key',menuId,key),
    closeComponentContextMenu: (menuId: string) => ipcRenderer.invoke('ui:component-context-menu-close',menuId),
    openFileInEditor: (path: string, sessionId: string, mode: FileEditorMode) => openFileInEditor({ path, sessionId }, mode),
    knowledgeOptions: () => ipcRenderer.invoke('knowledge:request', 'reference-options'),
    knowledgeReference: (reference: Record<string, unknown>) => ipcRenderer.invoke('knowledge:request', 'reference', reference),
    knowledgePreviewMatches: (name: string) => requestKnowledgePreview('find-preview-by-name', { name }),
    knowledgeFilePreview: (id: string, sessionId: string) => requestKnowledgePreview('file-preview', { id, sessionId }),
    knowledgeFilePreviewStatus: (id: string, updatedAt: number) => requestKnowledgePreview('file-preview-status', { id, updatedAt }),
    knowledgeFileDownload: (id: string) => requestKnowledgePreview('download', { id }),
    knowledgeOpenImageCanvas: (kind: 'source' | 'copy', id: string) => openKnowledgeImageCanvas(kind, id),
    knowledgeFileSaveMarkdown: (id: string, revision: string, text: string) =>
      requestKnowledgePreview('save-markdown', { id, revision, text }),
    collectKnowledgeFile: (sessionId: string, path: string, saved: boolean, sessionTitle?: string): Promise<import('../shared/knowledge-library').KnowledgeDocument | undefined> =>
      ipcRenderer.invoke('knowledge:request', 'generated', { sessionId, path, saved, sessionTitle }),
    showFileContextMenu: (items: Array<{ id: string; label: string; disabled?: boolean }>): Promise<string | null> =>
      ipcRenderer.invoke('ui:file-context-menu', items),
    imageAction: (input: unknown) => ipcRenderer.invoke('conversation:image-action', input),
    officeSessions: Object.freeze({
      identity: () => ipcRenderer.sendSync('office-sessions:identity'),
      check: (rows: unknown) => ipcRenderer.sendSync('office-sessions:check', rows)
    }),
    standaloneConversationDirectory: (): Promise<string> => ipcRenderer.invoke('conversation:standalone-directory'),
    sidebarContent: (app: string, ids: string[]) => ipcRenderer.invoke('workspace-views:sidebar', app, ids),
    historyWorkspaceMode: (id: string) => ipcRenderer.sendSync('history:workspace-mode', id),
    rememberHistoryWorkspaceMode: (id: string, mode: string) => ipcRenderer.sendSync('history:workspace-mode', id, mode) === true,
    imageFactoryTasks: Object.freeze({
      read: () => ipcRenderer.invoke('image-factory:tabs-read'),
      write: (value: unknown) => ipcRenderer.invoke('image-factory:tabs-write', value),
      hasCanvas: (id: string, epoch: number) => ipcRenderer.invoke('image-factory:task-has-canvas', id, epoch),
    }),
    restartHarness: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('harness:restart'),
    showItemInFolder: (path: string): Promise<{ ok: boolean }> =>
      ipcRenderer.invoke('filesystem:show-item-in-folder', path),
    copyFilePath: (path: string): Promise<{ ok: boolean }> =>
      ipcRenderer.invoke('filesystem:copy-file-path', path),
    researchFilesAvailable: (paths: string[]): Promise<boolean[]> =>
      ipcRenderer.invoke('research:files-available', paths),
    researchCanvasStorage: Object.freeze({
      hasNodes: (key: string): boolean | null => {
        const result = ipcRenderer.sendSync('research:canvas-storage:get', key, 'has-nodes')
        return typeof result === 'boolean' ? result : null
      },
      sidebarProjections: (ids: string[]) => ipcRenderer.sendSync('research:canvas-storage:sidebar-projections', ids),
      missingSessions: (ids: string[]): string[] =>
        ipcRenderer.sendSync('research:canvas-storage:missing-sessions', ids) as string[],
      getItem: (key: string): string | null => {
        const value = ipcRenderer.sendSync('research:canvas-storage:get', key) as unknown
        return typeof value === 'string' ? value : null
      },
      setItem: (key: string, value: string): boolean =>
        ipcRenderer.sendSync('research:canvas-storage:set', key, value) === true
    }),
    researchVoice: createResearchVoiceBridge(ipcRenderer),
    researchCanvasWheel: createResearchCanvasWheelBridge(ipcRenderer),
    scheduledTasks: Object.freeze({list: () => ipcRenderer.invoke('scheduled-tasks:request', 'list')}),
    componentData: createComponentDataBridge(ipcRenderer,(method,input)=>notesComponentDataAccess?.request(method,input)??Promise.reject(Error('笔记状态接口尚未就绪。')),(sessionId,owner)=>notesComponentDataAccess?.owns(sessionId,owner)??false),
    researchCanvasActions: createCanvasActionsBridge(ipcRenderer),
    clientCapabilities:createClientCapabilitiesBridge(ipcRenderer),
    conversationComponents:createConversationComponentsBridge((channel,...args)=>ipcRenderer.invoke(channel,...args)),
    financialWidget: Object.freeze({request:(args:unknown)=>ipcRenderer.invoke('research:financial-widget',args),openExternal:(url:string)=>ipcRenderer.invoke('research:financial-open-link',url)}),
    componentLibrary: Object.freeze({request:(args:unknown)=>ipcRenderer.invoke('research:component-library',args)}),
    calendarTool: Object.freeze({request:(args:unknown)=>ipcRenderer.invoke('research:calendar:request',args),subscribe:(callback:(value:unknown)=>void)=>{const listener=(_event:unknown,value:unknown)=>callback(value);ipcRenderer.on('research:calendar:event',listener);return()=>ipcRenderer.removeListener('research:calendar:event',listener)}}),
    researchRss: Object.freeze({request:(value:unknown)=>ipcRenderer.invoke('research:rss:request',value)}),
    researchYoutube: createResearchYoutubeBridge((channel,value)=>ipcRenderer.invoke(channel,value)),
    researchContext: createResearchContextBridge(
      (channel, value) => ipcRenderer.invoke(channel, value)
    ),
    researchLinkFrame: createResearchLinkFrameBridge(
      (channel, value) => ipcRenderer.invoke(channel, value)
    ),
    researchWebReader: createResearchWebReaderBridge(
      (channel, value) => ipcRenderer.invoke(channel, value)
    ),
    researchCanvasExport: createResearchCanvasExportBridge(
      (channel, value) => ipcRenderer.invoke(channel, value)
    ),
    researchClipboard: createResearchClipboardBridge(
      (channel, value) => ipcRenderer.invoke(channel, value)
    ),
    researchPreview: createResearchPreviewBridge(
      webUtils.getPathForFile,
      (channel, value) => ipcRenderer.invoke(channel, value)
    ),
    // Compatibility for the existing attachment submission path. Preview
    // callers must use researchPreview so raw filesystem paths never become
    // preview credentials or protocol URLs.
    getPathForFile: (file: File): string => safePathForFile(file, webUtils.getPathForFile)
  })
)

contextBridge.exposeInMainWorld(
  'sherlockAbout',
  createSherlockAboutBridge(
    () => ipcRenderer.invoke('updates:status') as Promise<UpdateStatus>,
    () => sidebarUpdateControl.checkFromAbout(() => ipcRenderer.invoke('updates:check') as Promise<UpdateStatus>),
    () => document.documentElement.dataset.odysseyLocale === 'en' ? 'en' : document.documentElement.dataset.odysseyLocale === 'zh' ? 'zh' : locale,
    {
      showIntroduction: intro => { document.dispatchEvent(new CustomEvent(POST_UPDATE_INTRO_REPLAY_EVENT, { detail: intro })) },
      downloadUpdate: () => ipcRenderer.invoke('updates:download') as Promise<UpdateStatus>,
      installUpdate: () => ipcRenderer.invoke('updates:install') as Promise<void>,
      onUpdateStatusChanged: (listener) => {
        const handler = (_event: Electron.IpcRendererEvent, status: UpdateStatus) => listener(status)
        ipcRenderer.on('updates:status-changed', handler)
        return () => ipcRenderer.removeListener('updates:status-changed', handler)
      }
    }
  )
)

contextBridge.exposeInMainWorld(
  'dshRecovery',
  Object.freeze({
    action: (action: string): Promise<{ ok: boolean }> => ipcRenderer.invoke('recovery:action', action)
  })
)

contextBridge.exposeInMainWorld(
  'sherlockDeveloperMode',
  Object.freeze({
    logoClick: (): void => {
      const result = developerMode.logoClick(Date.now())
      if (result.status === 'pending') return

      const enabled = result.status === 'activated'
      document.documentElement.dataset.sherlockDeveloperMode = String(enabled)
      syncDeveloperModeVisibility()
      showDeveloperModeNotice(enabled)
    }
  })
)

function mountDeveloperModeUi(): void {
  document.documentElement.dataset.sherlockDeveloperMode = String(developerMode.isEnabled())

  if (!document.getElementById(DEVELOPER_MODE_STYLE_ID)) {
    const style = document.createElement('style')
    style.id = DEVELOPER_MODE_STYLE_ID
    style.textContent = `${[
      ...DEVELOPER_SETTINGS_SECTION_IDS.map(
        (id) =>
          `html:not([data-sherlock-developer-mode="true"]) [data-settings-section-id="${id}"]`
      ),
      ...DEVELOPER_CONVERSATION_VIEW_IDS.map(
        (id) =>
          `html:not([data-sherlock-developer-mode="true"]) [data-conversation-view-id="${id}"]`
      ),
      'html:not([data-sherlock-developer-mode="true"]) [data-sherlock-developer-tab="true"]'
    ].join(',\n')} { display: none !important; }`
    document.documentElement.appendChild(style)
  }

  syncDeveloperModeVisibility()
}

function syncDeveloperModeVisibility(): void {
  const settingsRows = document.querySelectorAll<HTMLElement>('[data-settings-section-id]')
  setDeveloperSettingsVisibility(settingsRows, developerMode.isEnabled())
  syncDeveloperConversationTabsVisibility(document, developerMode.isEnabled())
}

function showDeveloperModeNotice(enabled: boolean): void {
  window.clearTimeout(developerModeNoticeTimer)
  document.getElementById(DEVELOPER_MODE_NOTICE_ID)?.remove()

  const notice = document.createElement('div')
  notice.id = DEVELOPER_MODE_NOTICE_ID
  notice.role = 'status'
  notice.setAttribute('aria-live', 'polite')
  notice.textContent = developerModeNoticeText(locale, enabled)
  notice.style.cssText = [
    'position:fixed',
    'left:50%',
    'bottom:28px',
    'z-index:2147483647',
    'transform:translateX(-50%)',
    'pointer-events:none',
    'padding:10px 16px',
    'border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.14))',
    'border-radius:10px',
    'color:var(--dsw-alias-label-primary,#f5f5f5)',
    'background:var(--dsw-alias-bg-layer-2,rgba(38,38,41,.96))',
    'box-shadow:0 10px 30px rgba(0,0,0,.28)',
    'font:500 13px/20px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif'
  ].join(';')
  document.documentElement.appendChild(notice)

  developerModeNoticeTimer = window.setTimeout(() => {
    developerModeNoticeTimer = undefined
    notice.remove()
  }, 2_400)
}

function applyStatus(status: UpdateStatus): void {
  if (status.phase === 'error') window.dispatchEvent(new Event('sherlock:boards:update-resume'))
  sidebarUpdateControl.render(status)
}

ipcRenderer.on('updates:prepare', (_event, requestId: unknown) => {
  if (typeof requestId !== 'string' || requestId.length > 128) return
  void Promise.resolve().then(() => flushWorkspaceEditsForUpdate?.())
    .then(() => requestUpdatePagePreparation(document)).then(
    () => ipcRenderer.send('updates:prepared', requestId),
    (error: unknown) => ipcRenderer.send('updates:prepared', requestId, error instanceof Error ? error.message : String(error))
  )
})

// The main process coalesces focus, reconnect, wake and timer events. These
// signals must never turn a background check into a manual update action.
const signalUpdateActivity = () => {
  void ipcRenderer.invoke('updates:activity').catch(error => console.warn('[updater] activity check failed', error))
}
window.addEventListener('focus', signalUpdateActivity)
window.addEventListener('online', signalUpdateActivity)

ipcRenderer.on('updates:status-changed', (_event, status: UpdateStatus) => {
  receivedStatusEvent = true
  applyStatus(status)
})

void ipcRenderer
  .invoke('updates:status')
  .then((status: UpdateStatus) => {
    if (!receivedStatusEvent) applyStatus(status)
  })
  .catch((error: unknown) => console.warn('[updater] unable to read update status', error))

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', initializeUi, { once: true })
} else {
  initializeUi()
}
}
