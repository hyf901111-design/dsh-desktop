import { AthenaService, type AthenaNavigation, type AthenaView } from './messaging/athena'
import { allowsAthenaApp } from '../../packages/dsh-research-task-runtime/athena-intent.js'
import { createClientCapabilityRegistry, type CapabilityCall } from '../../packages/dsh-research-task-runtime/client-capabilities.js'
import { HistorySearch } from './history/search'
import { retrySessionRead } from './history/retry-session-read'
import { KnowledgeSearch } from './knowledge/search'
import { KnowledgeEmbedding } from './knowledge/embedding'
import {prepareFactoryGoalView} from './app-factory-goal'
import { KnowledgeContent } from './knowledge/content'
import { applyLinuxX11TitleBarHint, installDesktopWindowControls } from './desktop-window-controls'
import { beginLinuxUpgradeSwitch } from './linux-upgrade-restart'
import { researchPdfModules } from './research/research-pdf-navigation'
import { KnowledgeSharing } from './knowledge/sharing'
import { KnowledgeViewBridge } from './knowledge/view-bridge'
import { knowledgeCapabilityHandlers, sharedKnowledgeCapabilityHandlers } from './knowledge/capabilities'
import { KnowledgeFilePreview } from './knowledge/file-preview'
import { reportTownImports } from './knowledge/town-uploads'
import { KnowledgeStore } from './knowledge/store'
import { installKnowledgeIpc } from './knowledge/ipc'
import { installCloudKnowledgeIpc, readCloudKnowledgePage, readCloudKnowledgePreview, validCloudKnowledgeId } from './knowledge/cloud-knowledge-ipc'
import { cloudKnowledgeQueryLimit } from '../shared/cloud-knowledge'
import { scanKnowledgeHistory } from './knowledge/history-backfill'
import { researchHasContent } from './knowledge/session-content'
import { isFactoryAppId, workspaceContentViews } from '../shared/navigation-shortcuts'
import { createKnowledgeSessionCopier, knowledgeCopyRetention, retainExistingKnowledgeCopies } from './knowledge/session-copy'
import type { KnowledgeSessionMode } from '../shared/knowledge-sessions'
import { createKnowledgeSessionSnapshot } from './knowledge/session-share'
import type { SessionSummary } from '@deepseek-ai/dsh-host-apiproxy/api'
import {routeBrowserUse} from './browser/route'
import {registerBrowserApp} from './browser/service'
import {ClientCapabilityService,installClientCapabilityBinding} from './state/client-capability-service'
import {ConversationComponentStore} from './state/conversation-components'
import {createConversationComponentService} from './conversation-components/service'
import {installConversationComponentHandlers} from './conversation-components/ipc'
import {registerDeliveryFileClipboard} from './delivery-file-clipboard'
import {registerImageActions} from './image-actions'
import { ImageFactoryCanvases } from './state/image-factory-canvases'
import { canvasUuid, maximumCanvasImageBytes, validCanvasScope, type CanvasScope, type CanvasWrite } from '../shared/image-factory-canvas'
import { PptxEditorService, registerPptxEditorHandlers } from './pptx/service'
import { PptxAnnotationService, registerPptxAnnotationHandlers, type PptxAnnotationHistoryEvent } from './pptx/annotations'
import { createHomeGuideAssetService, registerHomeGuideAssetHandlers } from './home-guide-assets'
import {createPublicFinancialWidgetData} from './financial/public-widget-data'
import {installCalendarService} from './calendar/calendar-service'
import {SharedCalendarStore} from './calendar/shared-calendar-store'
import {installComponentLibrary} from './state/component-library'
import { createComponentDataService } from './component-data/service'
import { legacyConnectionSources } from './integrations/legacy-connections'
import { legacySkillRoots } from './integrations/legacy-skills'
import { IntegrationService } from './integrations/service'
import { maySkipGrantedToolPrompt } from './integrations/granted-tool-approval'
import { startIntegrationBridge } from './integrations/runtime-bridge'
import { registerIntegrationIpc } from './integrations/ipc'
import { MemoryService } from './memory/service'
import { startMemoryBridge } from './memory/bridge'
import { AssistantMemories } from './memory/assistant-memories'
import { registerMemoryIpc } from './memory/ipc'
import { resolveIntegrationContext } from './integrations/context'
import { DependencyIndex } from './integrations/dependency-index'
import { GoogleCalendarAdapter } from './integrations/adapters/google-calendar'
import { NotionAdapter } from './integrations/adapters/notion'
import { IntegrationError } from '../shared/integrations'
import { ScheduledComponentExecutor } from './scheduled/component-executor'
import {ChatAppReviews} from './chat-app-reviews'
import {prepareChatApp} from './chat-app-source'
import type {ChatAppSource} from '../shared/chat-app-publication'
import { installManagementWorkspace } from './state/management-workspace'
import { managementCapabilities, taskRevision, type TaskRequest } from './state/management-capabilities'
import { validateTask, type ScheduledTask } from '../shared/scheduled-tasks'
import { generateTaskTitle } from './scheduled/task-title'
import { TaskStore } from './scheduled/task-store'
import { TaskRunner, harnessRpc } from './scheduled/task-runner'
import { ScheduledMarketWatchExecutor } from './scheduled/market-watch-executor'
import { createScheduledTaskService, groupScheduledInput } from './scheduled/task-service'
import { createPublicDataClient } from '../../packages/dsh-research-task-runtime/public-data-client.js'
import { computerUseExecutableMap, createComputerCandidates } from './computer/candidates'
import { registerConversationBrowser } from './search/conversation-browser'
import {openClientLink} from './search/open-client-link'
import { guardUnexpectedErrorDownloads } from './search/research-web-downloads'
import { readBrowserPage } from './search/browser-page-reader'
import { installWindowResize, usesX11WindowFrame } from './window-resize'
import { registerResearchNativeWeb } from './state/research-native-web'
import { ResearchWebNavigationStore } from './state/research-web-navigation'
import { ResearchWebSessionPersistence } from './state/research-web-session'
import { registerResearchYoutubeNative } from './state/research-youtube-native'
import { registerCanvasUseWeb } from './state/canvas-use-web'
import {createGenerationDeliveryLog,GENERATION_DELIVERY_PREFIX} from './state/generation-delivery-log'
import {createNotesGuideDiagnosticLog,recordNotesGuideConsoleMessage} from './state/notes-guide-diagnostics'
import {NOTES_GUIDE_DIAGNOSTIC_PREFIX} from '../shared/notes-guide-diagnostics'
import {createHomeGuideEntryDiagnosticLog,recordHomeGuideEntryConsoleMessage} from './state/home-guide-entry-diagnostics'
import {HOME_GUIDE_ENTRY_DIAGNOSTIC_PREFIX} from '../shared/home-guide-entry-diagnostics'
import { copyResearchFile } from './state/research-owned-files'
import { admitKnowledgeResearchFile } from './state/research-knowledge-files'
import {createHash, randomUUID} from 'node:crypto'
import { ResearchBoardIntegration } from './research-board-integration'
import { createQuitDisposers, finishQuitCleanup, releaseQuitService } from './quit-cleanup'
import { AccountService } from './account-service'
import { AccountAvatars, isAccountAvatarAction } from './account-avatars'
import { registerMessaging } from './messaging/ipc'
import { limitedResponse, packageAttachment, readAttachment } from './messaging/attachments'
import { classifyResearchCreationRequest } from '../../packages/dsh-research-task-runtime/component-delivery-intent.js'
import { requestedVideo } from '../../packages/dsh-research-task-runtime/seedance-profile.js'
import { readAssistantDeliverables, runAssistantWork, settleGroupWork } from './messaging/assistant-work'
import { workRequest } from './messaging/group-assistant-turn'
import { MessagingCloud } from './messaging/cloud'
import { DesktopNotifications } from './desktop-notifications'
import { isMessagingAssistant, MESSAGING_OPEN_CONVERSATION, type MessagingNotificationTarget } from '../shared/messaging'
import { knowledgeFileCitationUrl } from '../shared/knowledge-library'
import { MENU_BAR_OPEN, MENU_BAR_RECENCY, type MenuBarTarget } from '../shared/menu-bar-tasks'
import { MenuBarStatus, menuBarTasks } from './menu-bar-status'
import { CollaborationClient } from './collaboration-client'
import { ResearchBoardsStore } from './state/research-boards-store'
import { OPEN_NOTIFICATION_CENTER, type NotificationCenterTarget } from '../shared/research-boards'
import { notificationBannerText } from './notification-center-banners'
import { talkKey, talkLabels, talkTime } from '../shared/theater-talks'
import {
  ResearchBoardsService,
  registerResearchBoardsHandlers
} from './research-boards-service'
import { installPresentation } from './presentation/service'
import { PresentationStore } from './presentation/store'
import { assistantPresentation } from './presentation/assistant-presentation'
import { renderPresentationArchive } from './presentation/archive-renderer'
import { agentTheaterClient } from './agent-theater-client'
import { createAgentTheater } from './agent-theater'
import { theaterSessions } from './theater-sessions'
import { projectResearchBoard } from './theater-board-window'
import { historySessionId } from '../shared/history-search'
import { handleEditorAsset } from './presentation/protocol'
import { installSpreadsheet } from './spreadsheet/ipc'
import { SpreadsheetStore } from './spreadsheet/store'
import { writeWorkbookFile } from './spreadsheet/files'
import { createCashFlowGuideWorkbook } from '../shared/spreadsheet/cash-flow-guide'
import { HOME_SPREADSHEET_GUIDE_FILE } from '../../packages/dsh-research-task-runtime/home-spreadsheet-guide-contract.js'
import { noteSessionTitle } from '../shared/workspace-notes'
import { OfficeSessionAccess } from './state/office-session-access'
import { isTrustedMainWindowEvent, registerTrustedMainWindowHandler, registerTrustedMainWindowListener } from './ipc-trust'
import { spawn } from 'node:child_process'
import { homedir, tmpdir } from 'node:os'
import { localAcceptanceOrigin } from './local-acceptance-services'
import { dirname, isAbsolute, join, normalize, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { parse } from 'yaml'
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  Notification,
  powerMonitor,
  powerSaveBlocker,
  systemPreferences,
  safeStorage,
  net,
  protocol,
  session,
  shell,
  type BrowserWindowConstructorOptions,
  type SaveDialogOptions
} from 'electron'
import {
  extractDuplicateLoaderEntryId,
  extractFailureCause,
  extractPluginFailureReferences,
  extractSlotConflictName,
  HarnessRuntime
} from './runtime/harness-runtime'
import { removeProfilePluginWithDsh } from './runtime/profile-plugin-command'
import { secureWindow } from './security'
import { ensureLaunchRoot } from './state/launch-root'
import {
  resetPluginProfile,
  resolveProfileRecoveryPlugins,
  uninstallPluginFromProfile
} from './state/plugin-recovery'
import { isAbortedNavigationError, shouldLoadHarnessUrl } from './window-navigation'
import {
  checkForUpdates,
  initializeLocalUpdateChecks,
  initializeWindowsPreviewUpdates,
  onDesktopUpdateAvailable,
  registerUpdateHandlers,
  setUpdateRestartPreparation,
  startUpdateManager,
  stopUpdateManager
} from './update/update-manager'
import { prepareUpdateRestart } from './update/restart-preparation'
import type { RuntimeSnapshot } from '../shared/contracts'
import { resolveHarnessLocale } from './application-locale'
import { installContextMenu } from './context-menu'
import { isDeveloperModeEnabled, setDeveloperModeEnabled } from './developer-mode-state'
import {
  desktopComputerActivityChannel,
  desktopComputerStateChannel,
  isDesktopMenuCommand,
  type DesktopMenuCommand
} from '../shared/desktop-menu'
import { developerModeArgument } from '../shared/developer-mode'
import { appVersionArgument } from '../shared/app-info'
import { POST_UPDATE_INTRO_CLAIM_CHANNEL, TOWN_PREVIEW_CHANNEL } from '../shared/post-update-intro'
import { claimPostUpdateIntro, preparePostUpdateIntro } from './post-update-intro'
import { buildPluginRecoveryViewModel } from './plugin-recovery-view'
import { configureDesktopName, resolveDesktopBuild, resolveDesktopIdentity } from './app-identity'
import { migrateLegacyUserData } from './app-data-migration'
import { bundledPluginProfileVersion, installBundledPluginProfile, type WindowsProfilePreparation } from './bundled-plugin-profile'
import { synchronizeBundledESkillOverrides } from './bundled-skill-sync'
import {
  configureBrowserSearchSecurity,
  type BrowserSearchWindow
} from './search/browser-search-controller'
import { isAllowedSearchLocation } from './search/search-engines'
import {
  startLocalSearchRuntime,
  type LocalSearchRuntime
} from './search/local-search-runtime'
import { isLastWorkspaceMode, lastWorkspaceModePrefix, ResearchCanvasStorage } from './state/research-canvas-storage'
import { migrateLegacySidebarPanels } from './state/sidebar-panel-upgrade-migration'
import { registerFactoryPreviewLibraries } from './app-factory-preview-libraries'
import { registerFactoryAi } from './app-factory-ai'
import { createDigitalOffice } from './digital-office'
import { relayTheater } from './theater-relay'
import { audioUpdate, type TwinSpeech, type TwinSpeechResult } from '../shared/twin-voice'
import { allowsTroyMicrophone, createTroyService } from './troy-night'
import { registerFactoryProjects } from './app-factory-projects'
import { registerAppFactoryAssets } from './app-factory-assets'
import { FACTORY_BUNDLE_SCHEME } from '../shared/app-factory-bundle'
import { registerFactoryBundles } from './app-factory-bundles'
import { registerFactoryDeployments } from './app-factory-deployment'
import { ithacaRecord } from './ithaca-record'
import { cyclopsRecord } from './cyclops-records'
import { registerNavigationShortcutPreferences } from './navigation-shortcut-preferences'
import { CustomHomeWallpaperStore, registerCustomHomeWallpapers } from './custom-home-wallpapers'
import { initializeFirstLaunchAppearance, registerHomeThemePreferences } from './home-theme-preferences'
import {PowerPreferenceStore, PowerSettingsController} from './power/controller'
import {LinuxLidGuard, linuxSleepPreventionSafe} from './power/linux-lid-guard'
import {MacOSLidGuard} from './power/macos-lid-guard'
import {registerPowerSettingsIpc} from './power/ipc'
import { registerCommandPanel } from './quick-command/panel'
import { createWorkHost } from './quick-command/workspace-host'
import { SirenReader } from './state/siren-reader'
import { ResearchVoiceController, registerResearchVoiceHandlers } from './state/research-voice'
import { ResearchCanvasClipboard, registerResearchClipboardHandlers } from './state/research-canvas-clipboard'
import { CanvasActionBridge, registerCanvasActionHandlers } from './state/canvas-action-bridge'
import { installNotesService } from './notes/service'
import { NotesStore } from './notes/store'
import { findNoteComponent } from './notes/component-library'
import { NoteNativeMenu } from './notes/native-menu'
import { NoteFiles, noteFileOwnerPrefix } from './notes/files'
import { ResearchContextBridge, readStoredResearchCanvas, readActiveResearchCanvas, registerResearchContextHandlers } from './state/research-context-bridge'
import { ResearchPdfRenderer } from './research/research-pdf'
import {
  assertTrustedMainWindowEvent,
  registerPrivilegedMainWindowHandlers
} from './ipc-trust'
import {
  FileResearchPreviewAuthorizationStorage,
  HarnessWorkspaceFileResolver,
  RESEARCH_PREVIEW_SCHEME,
  ResearchFilePreviewRegistry,
  handleResearchFilePreviewProtocolRequest,
  registerResearchFilePreviewHandlers
} from './state/research-file-preview'
import {
  installResearchCanvasWheelRouter,
  registerResearchCanvasWheelIpc,
  type ResearchCanvasWheelRouter
} from './state/research-canvas-wheel'
import {
  ResearchLinkFrameRegistry,
  registerResearchLinkFrameHandlers
} from './state/research-link-frame'
import { registerResearchWebReaderHandlers } from './state/research-web-reader'
import {createResearchRssService,registerResearchRssHandlers} from './state/research-rss'
import {
  registerResearchCanvasExportHandlers,
  researchCanvasExportFileOperations
} from './state/research-canvas-export'

protocol.registerSchemesAsPrivileged([{scheme:FACTORY_BUNDLE_SCHEME, privileges:{standard:true, secure:true, supportFetchAPI:true, corsEnabled:true, stream:true}}, {scheme:'odyssey-presentation',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}, {
  scheme: RESEARCH_PREVIEW_SCHEME,
  privileges: {
    standard: true,
    secure: true,
    supportFetchAPI: true,
    corsEnabled: true,
    stream: true
  }
}])

type PluginRecoveryAction = 'uninstall' | 'show-log' | 'quit' | 'restart'

const PLUGIN_RECOVERY_ACTIONS = new Set<PluginRecoveryAction>([
  'uninstall',
  'show-log',
  'quit'
])

let accountService: AccountService | undefined
let researchBoardsService: ResearchBoardsService | undefined
let disposeResearchBoardsHandlers: (() => void) | undefined
let mainWindow: BrowserWindow | undefined
let windowsStartupWindow: BrowserWindow | undefined
let profileAbort: AbortController | undefined
let profileInstall: Promise<void> | undefined
let factoryBundles: ReturnType<typeof registerFactoryBundles> | undefined
let componentDataService: Awaited<ReturnType<typeof createComponentDataService>> | undefined
let noteComponentDataService: Awaited<ReturnType<typeof createComponentDataService>> | undefined
let integrationService: IntegrationService | undefined
let integrationEndpoint: Awaited<ReturnType<typeof startIntegrationBridge>> | undefined
let memoryService: MemoryService | undefined
let memoryEndpoint: Awaited<ReturnType<typeof startMemoryBridge>> | undefined
let stopIntegrationIdentity = () => {}
let startupProfile: { upgraded: boolean; installed: boolean; durationMs: number } | undefined
let runtime: HarnessRuntime
let desktopComputer: ReturnType<typeof createComputerCandidates> | undefined
let localSearchRuntime: LocalSearchRuntime | undefined
let researchBoardIntegration:ResearchBoardIntegration|undefined
let researchClipboardService:ResearchCanvasClipboard|undefined
let factoryGoalScope: ((sessionId:string)=>{owner:string;projectId:string}|undefined) | undefined
let athenaFactory: Pick<ReturnType<typeof registerFactoryProjects>, 'athenaDrafts' | 'createAthenaDraft' | 'conversationLocation' | 'officeStore'> | undefined
let researchContextBridge: ResearchContextBridge | undefined
let disposeResearchContextHandlers: (() => void) | undefined
let launchDirectory: string
let flushImageFactoryCanvases: (() => Promise<unknown>) | undefined
let quitting = false
let failureRecoveryVisible = false
let harnessLaunchOperation: Promise<void> | undefined
let pluginRecoveryActionResolver: ((action: PluginRecoveryAction) => void) | undefined
let mainWindowNavigationVersion = 0
let rendererPluginFailureLogs: string[] = []
let pluginRecoveryRemovedPlugins: string[] = []
let pluginRecoveryResetTimer: ReturnType<typeof setTimeout> | undefined
let harnessThemePreferenceSyncTimer: ReturnType<typeof setInterval> | undefined
let researchFilePreviewRegistry: ResearchFilePreviewRegistry | undefined
let researchCanvasWheelRouter: ResearchCanvasWheelRouter | undefined
const researchVoiceController = new ResearchVoiceController({
  getMainWindow: () => mainWindow,
  isPackaged: app.isPackaged,
  resourcesPath: process.resourcesPath,
  appPath: app.getAppPath(),
  locale: 'zh-CN',
  cloudAvailable: () => accountService?.composerVoiceAvailable === true,
  commandSession: () => accountService?.commandVoiceSession,
  createCommandReader: process.platform === 'darwin'
    ? () => new SirenReader(join(__dirname, 'siren-reader-process.cjs'), bundledNodePath())
    : undefined,
  openComposerCloud: (signal, receive, retryOpening) => accountService?.openComposerVoice(signal, receive, retryOpening) ?? Promise.resolve(undefined)
})
const researchLinkFrameRegistry = new ResearchLinkFrameRegistry()

function cancelPluginRecoverySessionReset(): void {
  if (pluginRecoveryResetTimer) clearTimeout(pluginRecoveryResetTimer)
  pluginRecoveryResetTimer = undefined
}

function schedulePluginRecoverySessionReset(): void {
  cancelPluginRecoverySessionReset()
  pluginRecoveryResetTimer = setTimeout(() => {
    pluginRecoveryResetTimer = undefined
    pluginRecoveryRemovedPlugins = []
  // Keep the chain alive long enough for slower Windows machines to finish
  // rendering a frontend plugin failure after the backend reports ready.
  }, 60_000)
}

function appendRendererPluginRecoveryLog(logs: readonly string[]): void {
  if (logs.length === 0) return

  try {
    const evidence = logs
      .slice(-50)
      .join('\n')
      .slice(-20_000)
      .split(/\r?\n/)
      .map((line) => `[renderer] ${line}`)
      .join('\n')
    appendFileSync(
      join(app.getPath('logs'), 'harness.log'),
      `\n[desktop] frontend plugin recovery ${new Date().toISOString()}\n${evidence}\n`,
      'utf8'
    )
  } catch (error) {
    console.warn('[desktop] failed to persist frontend plugin recovery evidence', error)
  }
}

const { channel: desktopChannel, localTestBuild } = resolveDesktopBuild(app.isPackaged ? app.getAppPath() : undefined)
const developmentBuild = desktopChannel === 'development'
const desktopAppId = desktopChannel === 'notarized' || desktopChannel === 'linux'
  ? 'com.evanarts.sherlock'
  : developmentBuild ? 'io.dsh.desktop.dev' : 'io.dsh.desktop'

function startHarnessThemePreferenceSync(): void {
  if (harnessThemePreferenceSyncTimer) return
  const sync = (): void => {
    const preference = harnessThemePreference()
    if (nativeTheme.themeSource !== preference) nativeTheme.themeSource = preference
  }
  sync()
  harnessThemePreferenceSyncTimer = setInterval(sync, 250)
  harnessThemePreferenceSyncTimer.unref?.()
}

function stopHarnessThemePreferenceSync(): void {
  if (harnessThemePreferenceSyncTimer) clearInterval(harnessThemePreferenceSyncTimer)
  harnessThemePreferenceSyncTimer = undefined
}

function applyWindowChromeTheme(window: BrowserWindow, isDark: boolean): void {
  if (window.isDestroyed()) return
  if (process.platform === 'darwin') {
    if (window.isFullScreen()) window.setBackgroundColor(isDark ? '#101010' : '#e6e6e6')
    return
  }

  window.setBackgroundColor(isDark ? '#141416' : '#ffffff')
}

function configureAppIdentity(): (windowsPreparation?: WindowsProfilePreparation) => Promise<void> {
  // Keep the historical lowercase directory stable across product-name and
  // branding changes. Harness stores workspaces, sessions, credentials, and
  // custom presets below userData, so deriving this path from app.getName()
  // would make an ordinary upgrade look like a fresh installation.
  const explicitAppDataPath = app.commandLine.getSwitchValue('sherlock-app-data-dir').trim()
  if (explicitAppDataPath && !isAbsolute(explicitAppDataPath)) {
    throw new Error('The EWork Odyssey app-data path must be absolute.')
  }
  const appDataPath = explicitAppDataPath ? normalize(explicitAppDataPath) : app.getPath('appData')
  if (explicitAppDataPath) app.setPath('appData', appDataPath)
  const explicitUserDataPath = app.commandLine.getSwitchValue('sherlock-user-data-dir')
  const identity = resolveDesktopIdentity(appDataPath, desktopChannel, explicitUserDataPath)
  configureDesktopName(app, identity.name)
  // Installed NSIS shortcuts use the packaged app ID. Match it to route native toasts.
  if (process.platform === 'win32' && app.isPackaged) app.setAppUserModelId(desktopAppId)
  app.setPath('userData', identity.userData)
  // Resolve the shared lock directory first. Only its owning instance may
  // migrate data or replace plugins and skills used by a running renderer.
  return async windowsPreparation => {
    if (
      !explicitUserDataPath &&
      (desktopChannel === 'legacy-bridge' || desktopChannel === 'notarized')
    ) {
      try {
        migrateLegacyUserData(join(appDataPath, 'dsh-desktop'), identity.userData)
      } catch (error) {
        console.warn('[desktop] failed to migrate legacy EWork Odyssey user data', error)
      }
    }
    if (app.isPackaged) {
      try {
        preparePostUpdateIntro(identity.userData, app.getVersion())
      } catch (error) {
        console.warn('[desktop] could not prepare the introduction', error)
      }
    }
    try {
      ResearchBoardsStore.prepareFreshInstallation(identity.userData)
    } catch (error) {
      console.warn('[research-boards] unable to register starter board', error)
    }
    try {
      initializeFirstLaunchAppearance(identity.userData)
    } catch (error) {
      console.warn('[desktop] failed to initialize first-launch appearance', error)
    }
    if (app.isPackaged) {
      try {
        const agentsHome = resolve(
          process.env.DSH_AGENTS_HOME?.trim() || join(homedir(), '.agents')
        )
        const result = synchronizeBundledESkillOverrides({
          bundledSkillDirectory: join(process.resourcesPath, 'sherlock-skills'),
          overrideSkillDirectories: [
            join(identity.userData, 'harness', 'skills'),
            join(agentsHome, 'skills')
          ]
        })
        for (const upgrade of result.upgraded) {
          console.info(
            `[desktop] upgraded official skill ${upgrade.slug} from ${upgrade.fromVersion} to ${upgrade.toVersion}`
          )
        }
      } catch (error) {
        console.warn('[desktop] failed to synchronize bundled EWork Odyssey skills', error)
      }

      const bundledProfilePath = join(process.resourcesPath, 'sherlock-plugin-profile')
      try {
        const previousVersion = bundledPluginProfileVersion(identity.userData)
        const profileStarted = Date.now()
        const result = await installBundledPluginProfile({
          userDataPath: identity.userData,
          bundledProfilePath,
          appVersion: app.getVersion(),
          signal: profileAbort?.signal
        }, windowsPreparation)
        startupProfile = {
          upgraded: !!previousVersion && previousVersion !== app.getVersion(),
          installed: result.installed,
          durationMs: Date.now() - profileStarted
        }
        if (result.installed) {
          console.info('[desktop] installed bundled EWork Odyssey plugin profile', result.plugins)
        }
      } catch (error) {
        if (!profileAbort?.signal.aborted) console.error('[desktop] failed to install bundled EWork Odyssey plugin profile', error)
        throw error
      }
    }
  }
}

async function syncNativeTheme(window: BrowserWindow): Promise<void> {
  if (window.isDestroyed()) return

  // The sidebar already reserves enough room for the traffic lights. Read
  // Harness's resolved theme before showing the window so the native surface
  // matches the first rendered frame. The transparent drag strip restores the
  // native window gesture without adding a visual titlebar or covering the
  // traffic lights and right-side header actions.
  const isDark = await window.webContents.executeJavaScript(
    `(() => {
      if (${process.platform === 'darwin' || process.platform === 'linux'}) {
        let dragRegion = document.getElementById('dsh-desktop-drag-region')
        if (!dragRegion) {
          dragRegion = document.createElement('div')
          dragRegion.id = 'dsh-desktop-drag-region'
          dragRegion.setAttribute('aria-hidden', 'true')
          Object.assign(dragRegion.style, {
            position: 'fixed',
            zIndex: '18',
            top: '0',
            left: '80px',
            right: 'max(220px, var(--dsh-sidebar-width, 0px))',
            height: '24px',
            background: 'transparent',
            pointerEvents: 'auto',
            userSelect: 'none'
          })
          dragRegion.style.setProperty('-webkit-app-region', 'drag')
          document.body.appendChild(dragRegion)
        }
      }
      if (document.body.hasAttribute('data-ds-dark-theme')) return true
      const color = getComputedStyle(document.body).backgroundColor
      const channels = color.match(/[\\d.]+/g)?.slice(0, 3).map(Number)
      if (!channels || channels.length < 3) {
        return matchMedia('(prefers-color-scheme: dark)').matches
      }
      const [red, green, blue] = channels
      return red * 0.2126 + green * 0.7152 + blue * 0.0722 < 128
    })()`
  )
  applyWindowChromeTheme(window, isDark)
}

function dshEntryPath(): string {
  if (app.isPackaged) {
    return join(
      process.resourcesPath,
      'app',
      'node_modules',
      '@deepseek-ai',
      'dsh',
      'lib',
      'bin.js'
    )
  }
  return join(app.getAppPath(), 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
}

function bundledNodePath(): string {
  const executable = process.platform === 'win32' ? 'node.exe' : 'node'
  return join(app.getAppPath(), 'node_modules', 'node', 'bin', executable)
}

function bundledPnpmEntryPath(): string {
  const root = join(app.getAppPath(), 'node_modules', 'pnpm', 'bin')
  const candidates = [join(root, 'pnpm.cjs'), join(root, 'pnpm.mjs')]
  return candidates.find((candidate) => existsSync(candidate)) ?? join(root, 'pnpm.cjs')
}

function harnessNodeEntryPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'harness-node-entry.mjs')
    : join(app.getAppPath(), 'build', 'harness-node-entry.mjs')
}

function desktopResourcePath(name: string): string {
  return app.isPackaged ? join(process.resourcesPath, name) : join(app.getAppPath(), 'build', name)
}

function bundledSkillDirectory(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'sherlock-skills')
    : join(app.getAppPath(), 'skills')
}

function bundledWebSearchEntry(): string {
  return pathToFileURL(
    join(app.getAppPath(), 'node_modules', 'dsh-web-search-session-model', 'index.js')
  ).href
}

function bundledMarketInstallerEntry(): string {
  return pathToFileURL(
    join(app.getAppPath(), 'node_modules', 'dsh-desktop-market-installer', 'index.js')
  ).href
}

function bundledResearchTaskEntry(): string {
  return pathToFileURL(
    join(app.getAppPath(), 'node_modules', 'dsh-research-task-runtime', 'index.js')
  ).href
}

function bundledFundResearchEntry(): string {
  return pathToFileURL(
    join(app.getAppPath(), 'node_modules', 'dsh-fund-research-runtime', 'index.js')
  ).href
}

function desktopIconPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'icon.png')
    : join(app.getAppPath(), 'build', 'app-icon.png')
}

function harnessLocale(): 'en' | 'zh' {
  try {
    const settings = parse(
      readFileSync(join(app.getPath('userData'), 'harness', 'settings.yaml'), 'utf8')
    ) as { locale?: { preference?: unknown } }
    return resolveHarnessLocale(
      settings.locale?.preference,
      app.getPreferredSystemLanguages()
    )
  } catch {
    return resolveHarnessLocale(undefined, app.getPreferredSystemLanguages())
  }
}

function configureApplicationLocale(): void {
  app.commandLine.appendSwitch('lang', harnessLocale() === 'zh' ? 'zh-CN' : 'en-US')
}

function harnessThemePreference(): 'light' | 'dark' | 'system' {
  try {
    const settings = parse(
      readFileSync(join(app.getPath('userData'), 'harness', 'settings.yaml'), 'utf8')
    ) as { 'ui-theme'?: { preference?: unknown } }
    const preference = settings['ui-theme']?.preference
    return preference === 'light' || preference === 'dark' || preference === 'system'
      ? preference
      : 'system'
  } catch {
    return 'system'
  }
}

function isPluginRecoveryPage(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'file:' && parsed.pathname.endsWith('/plugin-recovery.html')
  } catch {
    return false
  }
}

function resolvePluginRecoveryAction(action: PluginRecoveryAction): void {
  const resolve = pluginRecoveryActionResolver
  pluginRecoveryActionResolver = undefined
  resolve?.(action)
}

function installPluginRecoveryNavigation(window: BrowserWindow): void {
  window.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith('dsh-recovery://')) return
    event.preventDefault()
    if (!isPluginRecoveryPage(window.webContents.getURL())) return

    try {
      const action = new URL(targetUrl).hostname as PluginRecoveryAction
      if (PLUGIN_RECOVERY_ACTIONS.has(action)) resolvePluginRecoveryAction(action)
    } catch {
      // Ignore malformed recovery actions and keep the current recovery page visible.
    }
  })
}

function createWindow(): BrowserWindow {
  const isMacOS = process.platform === 'darwin'
  const isWindows = process.platform === 'win32'
  const isLinux = process.platform === 'linux'
  const useDesktopWindowControls = isWindows || isLinux
  const x11Frame = isLinux && usesX11WindowFrame(app.commandLine.getSwitchValue('ozone-platform'), process.env)
  const window = new BrowserWindow({
    width: 1380,
    height: 900,
    minWidth: 800,
    minHeight: 640,
    show: false,
    title: '',
    icon: desktopIconPath(),
    frame: !isMacOS && !useDesktopWindowControls,
    // X11 reserves a GTK resize border even with the shadow off. Let the opaque
    // content fill the window and handle resizing inside its edges instead.
    ...(isLinux ? { hasShadow: false, transparent: x11Frame } : {}),
    ...(useDesktopWindowControls ? { titleBarStyle: 'hidden' as const, titleBarOverlay: false } : {}),
    ...(isWindows ? { autoHideMenuBar: true } : {}),
    ...(isMacOS
      ? {
          acceptFirstMouse: true,
          vibrancy: 'menu' as const,
          visualEffectState: 'active' as const,
          backgroundColor: '#00000000'
        }
      : {
          backgroundColor: nativeTheme.shouldUseDarkColors ? '#141416' : '#f8f8f6'
        }),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      additionalArguments: [
        developerModeArgument(isDeveloperModeEnabled(app.getPath('userData'))),
        appVersionArgument(app.getVersion())
      ],
      sandbox: true,
      webSecurity: true
    }
  })
  if (process.platform === 'darwin') {
    // Native fullscreen has no desktop behind the window to sample. Give the
    // renderer an opaque backing for the entire display and restore material on exit.
    const syncFullscreenSurface = () => {
      window.webContents.send('desktop-window:native-fullscreen', window.isFullScreen())
    }
    window.on('enter-full-screen', () => {
      applyWindowChromeTheme(window, nativeTheme.shouldUseDarkColors)
      window.setVibrancy(null)
      syncFullscreenSurface()
    })
    window.on('leave-full-screen', () => {
      window.setVibrancy('menu')
      window.setBackgroundColor('#00000000')
      syncFullscreenSurface()
    })
    window.webContents.on('dom-ready', syncFullscreenSurface)
    installWindowResize(window)
    window.setWindowButtonVisibility(true)
    window.setWindowButtonPosition({ x: 12, y: 9 })
  } else {
    window.setMenuBarVisibility(false)
    if (x11Frame) {
      installWindowResize(window, 'edges-only')
      const python = app.isPackaged ? desktopResourcePath('task-python/bin/python3') : '/usr/bin/python3'
      applyLinuxX11TitleBarHint(window, python, desktopResourcePath('linux/hide-x11-titlebar.py'))
    }
    if (useDesktopWindowControls) installDesktopWindowControls(window)
  }
  window.on('page-title-updated', (event) => {
    event.preventDefault()
    window.setTitle('')
  })
  const generationDeliveryLog=createGenerationDeliveryLog(app.getPath('logs'))
  const notesGuideDiagnosticLog=createNotesGuideDiagnosticLog(app.getPath('logs'))
  const homeGuideEntryDiagnosticLog=createHomeGuideEntryDiagnosticLog(app.getPath('logs'))
  window.webContents.on('console-message', (details) => {
    if(details.level==='info'&&details.message.startsWith(HOME_GUIDE_ENTRY_DIAGNOSTIC_PREFIX))recordHomeGuideEntryConsoleMessage(homeGuideEntryDiagnosticLog,details,isTrustedMainWindowEvent({sender:window.webContents,senderFrame:details.frame},window))
    if(details.level==='info'&&details.message.startsWith(NOTES_GUIDE_DIAGNOSTIC_PREFIX))recordNotesGuideConsoleMessage(notesGuideDiagnosticLog,details,isTrustedMainWindowEvent({sender:window.webContents,senderFrame:details.frame},window))
    if(details.level==='info'&&details.message.startsWith(GENERATION_DELIVERY_PREFIX)&&isTrustedMainWindowEvent({sender:window.webContents,senderFrame:details.frame},window))generationDeliveryLog.write(details.message)
    if (details.level !== 'error') return
    const sourceUrl = details.sourceId || window.webContents.getURL()
    if (!sourceUrl.startsWith('http://127.0.0.1:')) return
    const message = details.message.trim()
    if (!message) return
    rendererPluginFailureLogs.push(`[stderr] ${message}`)
    rendererPluginFailureLogs = rendererPluginFailureLogs.slice(-50)
  })
  installPluginRecoveryNavigation(window)
  secureWindow(window, {
    allowsComposerMicrophone: () => researchVoiceController.allowsComposerMicrophone(window) || allowsTroyMicrophone(window,factoryProfile()),
    openWebLink:url=>{void openClientLink(window,url).catch(()=>{})},
    youtubeAppId: app.isPackaged ? desktopAppId : undefined,
    allowsFactoryWidget: (parent,target) => factoryBundles?.allowsWidget(parent,target) ?? false,
    allowsFactoryBundleUrl: url => factoryBundles?.allowsNavigation(url) ?? false,
    allowsResearchFrameUrl: (url) => researchLinkFrameRegistry.allows(url),
    ownsResearchFrame: (frame) => researchLinkFrameRegistry.ownsFrame(frame),
    researchFrameUrl: (frame) => researchLinkFrameRegistry.authorizedFrameUrl(frame)
  })
  const canvasWheelRouter = installResearchCanvasWheelRouter(window)
  researchCanvasWheelRouter = canvasWheelRouter
  installContextMenu(window, harnessLocale, (sessionId) => new HarnessWorkspaceFileResolver(join(app.getPath('userData'), 'harness')).resolveRoot(sessionId))
  window.on('closed', () => {
    canvasWheelRouter.dispose()
    if (researchCanvasWheelRouter === canvasWheelRouter) researchCanvasWheelRouter = undefined
    if (mainWindow === window) mainWindow = undefined
    resolvePluginRecoveryAction('quit')
  })
  mainWindow = window
  researchVoiceController.attachWindow(window)
  return window
}

function createLocalSearchWindow(
  options: BrowserWindowConstructorOptions
): BrowserSearchWindow {
  const window = new BrowserWindow(options)
  const owner = mainWindow
  const closeWithOwner = (): void => {
    if (!window.isDestroyed()) window.destroy()
  }
  owner?.once('closed', closeWithOwner)
  window.once('closed', () => {
    owner?.removeListener('closed', closeWithOwner)
  })
  const partition = options.webPreferences?.partition
  if (!partition) throw new Error('Local search browser requires an isolated partition.')
  configureBrowserSearchSecurity(window, session.fromPartition(partition))
  window.on('page-title-updated', (event) => {
    event.preventDefault()
  })
  window.webContents.on('will-navigate', (event, url) => {
    if (
      isAllowedSearchLocation('bing', url) ||
      isAllowedSearchLocation('duckduckgo', url)
    ) {
      return
    }
    event.preventDefault()
  })
  return window
}

async function openHarness(url: string): Promise<void> {
  const window = mainWindow && !mainWindow.isDestroyed() ? mainWindow : createWindow()
  if (shouldLoadHarnessUrl(window.webContents.getURL(), url)) {
    const navigationVersion = ++mainWindowNavigationVersion
    rendererPluginFailureLogs = []
    window.webContents.stop()
    try {
      await window.loadURL(url)
    } catch (error) {
      if (navigationVersion !== mainWindowNavigationVersion) return
      if (isAbortedNavigationError(error)) return
      const snapshot = runtime.snapshot()
      if (snapshot.phase !== 'ready' || snapshot.url !== url) return
      throw error
    }
    if (navigationVersion !== mainWindowNavigationVersion) return
  }
  if (runtime.snapshot().url !== url || window.isDestroyed()) return
  await syncNativeTheme(window)
  if (quitting || window.isDestroyed()) return
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
  dismissWindowsStartupWindow()
}

async function showWindowsStartupWindow(): Promise<void> {
  const window = new BrowserWindow({
    width: 800,
    height: 520,
    title: 'EWork Odyssey',
    icon: desktopIconPath(),
    autoHideMenuBar: true,
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#141416' : '#f8f8f6',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  })
  windowsStartupWindow = window
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', event => event.preventDefault())
  window.once('closed', () => {
    if (windowsStartupWindow !== window) return
    windowsStartupWindow = undefined
    app.quit()
  })
  await window.loadFile(desktopResourcePath('splash.html'))
  if (!window.isDestroyed() && !profileAbort?.signal.aborted) window.show()
}

function dismissWindowsStartupWindow(): void {
  const window = windowsStartupWindow
  windowsStartupWindow = undefined
  if (window && !window.isDestroyed()) window.destroy()
}

async function showSplash(): Promise<void> {
  const window = mainWindow && !mainWindow.isDestroyed() ? mainWindow : createWindow()
  const navigationVersion = ++mainWindowNavigationVersion
  window.webContents.stop()
  await window.loadFile(desktopResourcePath('splash.html'))
  if (window.isDestroyed() || navigationVersion !== mainWindowNavigationVersion) return
  window.show()
  window.focus()
}

function launchHarness(): Promise<void> {
  if (quitting) return Promise.resolve()
  if (harnessLaunchOperation) return harnessLaunchOperation

  harnessLaunchOperation = (async () => {
    if (!windowsStartupWindow) await showSplash()
    if (!quitting) await runtime.start(launchDirectory)
  })().finally(() => {
    harnessLaunchOperation = undefined
  })
  return harnessLaunchOperation
}

function restartHarness(): Promise<void> {
  if (failureRecoveryVisible) resolvePluginRecoveryAction('restart')
  return launchHarness()
}

let scheduledRunner: TaskRunner | undefined

let flushResearchNativeWeb:(()=>Promise<void>)|undefined
const navigationOwner = () => accountService?.authenticated ? accountService.accountId ?? null : 'local'
const factoryProfile = () => {
  const owner = navigationOwner()
  return owner === null ? null : createHash('sha256').update(owner).digest('hex')
}
function registerHarnessHandlers(researchCanvasStorage: ResearchCanvasStorage, imageCanvases: ImageFactoryCanvases, chatReviews:ChatAppReviews,
  messaging: Pick<ReturnType<typeof registerMessaging>['service'], 'primaryTownAvatar' | 'townStudioAgents' | 'primaryVoice' | 'refreshAnnouncements'>,
  knowledge: KnowledgeStore) {
  const userData = app.getPath('userData')
  const wallpapers = new CustomHomeWallpaperStore(userData)
  registerHomeThemePreferences(ipcMain, () => mainWindow, userData, id => wallpapers.has(id))
  registerCustomHomeWallpapers(ipcMain, () => mainWindow, wallpapers, async (input, signal) => {
    if (!accountService) throw Error('EWork 壁纸生成服务暂时不可用。')
    return accountService.generateHomeWallpaper(input, signal)
  })
  ipcMain.removeHandler('conversation:standalone-directory')
  registerTrustedMainWindowHandler(ipcMain, 'conversation:standalone-directory', () => mainWindow, async () => {
    const today = new Date()
    const date = [today.getFullYear(), today.getMonth() + 1, today.getDate()].map(part => String(part).padStart(2, '0')).join('-')
    const day = join(app.getPath('documents'), 'EWork Odyssey', date)
    await mkdir(day, { recursive: true })
    const output = join(await mkdtemp(join(day, '对话-')), 'outputs')
    await mkdir(output)
    return output
  })
  ipcMain.removeAllListeners('ithaca:record')
  registerTrustedMainWindowListener(ipcMain, 'ithaca:record', () => mainWindow,
    (_event, update?: unknown) => ithacaRecord(userData, factoryProfile(), update), null)
  ipcMain.removeAllListeners('cyclops:record')
  registerTrustedMainWindowListener(ipcMain, 'cyclops:record', () => mainWindow,
    (_event, hard: unknown, score?: unknown) => cyclopsRecord(userData, factoryProfile(), hard, score), null)
  const factoryProjects = registerFactoryProjects(ipcMain, () => mainWindow, app.getPath('userData'), factoryProfile, chatReviews,
    (owner,id)=>factoryBundles?.releaseProject(owner,id,session.defaultSession,mainWindow?.webContents).catch(()=>{
      // The project was already deleted. The catalog must still drop the entry.
      console.warn('无法清理已删除应用的浏览器存储。')
    }))
  athenaFactory = factoryProjects
  registerFactoryAi(ipcMain, () => mainWindow, () => accountService, factoryProjects.allowsAi)
  // The two chat surfaces and both preview buttons share one playback channel.
  // Only the trusted preload can use it. Never expose it to an app iframe.
  let twinRequest: { id: string; controller: AbortController } | undefined
  registerTrustedMainWindowHandler(ipcMain, 'digital-office:twin-speech', () => mainWindow,
    async (_event, id: string, request: TwinSpeech): Promise<TwinSpeechResult> => {
      if (!accountService?.accountId || request?.owner !== accountService.accountId) return { error: 'login' }
      if (typeof id !== 'string' || !id || id.length > 64) return { error: 'unavailable' }
      twinRequest?.controller.abort()
      const controller = new AbortController()
      twinRequest = { id, controller }
      try { return await accountService.speakTwin(request, controller.signal) }
      finally { if (twinRequest?.controller === controller) twinRequest = undefined }
    })
  registerTrustedMainWindowHandler(ipcMain, 'digital-office:cancel-twin-speech', () => mainWindow,
    (_event, id: string) => { if (twinRequest && twinRequest.id === id) twinRequest.controller.abort() })
  ipcMain.removeAllListeners('digital-office:twin-audio')
  registerTrustedMainWindowListener(ipcMain, 'digital-office:twin-audio', () => mainWindow,
    (_event, id: unknown, change?: unknown) => {
      const owner = factoryProfile()
      if (!owner || !accountService?.authenticated || typeof id !== 'string' || !id || id !== accountService.accountId) return null
      try {
        const update = audioUpdate(change)
        if (change !== undefined && !update) return null
        // Only the preset follows the account. The listener's mute switch
        // remains private to this device, including on older services.
        const audio = factoryProjects.officeStore().audio(owner, update && 'readAloud' in update ? update : undefined)
        if (!audio) return null
        const voice = messaging.primaryVoice(id, update && 'voice' in update ? update.voice : undefined)
        return voice ? { voice, readAloud: audio.readAloud } : null
      } catch { return null }
    }, null)
  const digitalOffice = accountService && createDigitalOffice(
    accountService, factoryProfile, id => messaging.primaryTownAvatar(id), factoryProjects.officeStore,
    () => knowledge.syncTownUploads(), id => messaging.townStudioAgents(id),
  )
  app.once('will-quit', () => digitalOffice?.dispose())
  ipcMain.removeAllListeners('digital-office:theater')
  ipcMain.on('digital-office:theater', (event, value:{owner?:unknown;session?:unknown}) => {
    const [port] = event.ports
    try {
      assertTrustedMainWindowEvent(event, mainWindow)
      const account = accountService
      if (!port || event.ports.length!==1 || !digitalOffice || !account) return port?.close()
      relayTheater(port, () => digitalOffice.theaterScope(value?.owner,value?.session),
        scope => account.connectTheater(scope), fn => account.subscribeSessionChanged(fn),
        signal => account.theaterAvailable(signal))
    } catch { port?.close() }
  })
  registerTrustedMainWindowHandler(ipcMain, 'app-factory:digital-office', () => mainWindow, async () => {
    const [html, conversation] = await Promise.all([
      readFile(join(__dirname, 'digital-efund.html'), 'utf8'),
      readFile(join(__dirname, 'digital-efund-conversation.html'), 'utf8')
    ])
    return { html, conversation }
  })
  registerTrustedMainWindowHandler(ipcMain, 'app-factory:digital-office-request', () => mainWindow,
    async (_event, owner: unknown, data: unknown) => {
      if (!digitalOffice) return { status: 503, body: { error: '当前 EWork 服务不可用。' } }
      const result = await digitalOffice.request(owner, data)
      if (result.status === 200 && data && typeof data === 'object' && 'action' in data &&
          (data.action === 'reserve-talk' || data.action === 'cancel-talk')) messaging.refreshAnnouncements()
      return result
    })
  const troyService = createTroyService(join(userData, 'harness'), factoryProfile, () => mainWindow)
  registerTrustedMainWindowHandler(ipcMain, 'app-factory:troy-night', () => mainWindow,
    (_event, owner: unknown, job: Parameters<typeof troyService>[1]) => troyService(owner, job))
  registerTrustedMainWindowHandler(ipcMain, 'app-factory:troy', () => mainWindow, () =>
    readFile(join(__dirname, 'odyssey-troy.html'), 'utf8'))
  registerTrustedMainWindowHandler(ipcMain, 'app-factory:document-compare-template', () => mainWindow, () =>
    readFile(join(__dirname, 'document-compare.html'), 'utf8'))
  ipcMain.removeAllListeners('history:workspace-mode')
  registerTrustedMainWindowListener(ipcMain, 'history:workspace-mode', () => mainWindow, (_event, id: unknown, mode?: unknown) => {
    const owner = factoryProfile()
    if (!owner || typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,256}$/.test(id)) return null
    const key = lastWorkspaceModePrefix + owner + ':' + id
    if (mode !== undefined) return isLastWorkspaceMode(mode) && researchCanvasStorage.setItem(key, mode)
    const saved = researchCanvasStorage.getItem(key)
    if (isLastWorkspaceMode(saved) && saved !== 'app-factory') return { mode: saved }
    const location = factoryProjects.conversationLocation(owner, id)
    if (location) return { mode: 'app-factory', location, legacy: saved === null }
    if (saved === 'app-factory') return { mode: 'chat' }
    return imageCanvases.hasSavedCanvas(id) ? { mode: 'image', legacy: true } : null
  }, null)
  factoryGoalScope=factoryProjects.goalScope
  registerNavigationShortcutPreferences(ipcMain, () => mainWindow, app.getPath('userData'), navigationOwner, factoryProjects.pendingReleaseNumber)
  registerFactoryPreviewLibraries(ipcMain,()=>mainWindow,desktopResourcePath('app-factory-libraries'))
  registerAppFactoryAssets(ipcMain, () => mainWindow, app.getPath('userData'), factoryProfile)
  const bundleRoot = join(app.getPath('userData'), 'app-factory', 'bundles')
  factoryBundles = registerFactoryBundles(ipcMain, protocol, () => mainWindow, bundleRoot, factoryProfile,
    request => factoryProjects.allowsBundle(request) || chatReviews.allowsBundle(request), bundledNodePath())
  app.once('before-quit',()=>factoryBundles?.dispose())
  registerFactoryDeployments(ipcMain, () => mainWindow, factoryProfile, bundleRoot, bundledNodePath())
  ipcMain.removeHandler('harness:restart')
  ipcMain.handle('harness:restart', async (event) => {
    assertTrustedMainWindowEvent(event, mainWindow)
    if (runtime.snapshot().phase !== 'ready') {
      throw new Error('Harness is not ready to restart.')
    }

    await restartHarness()
    return { ok: runtime.snapshot().phase === 'ready' }
  })

  ipcMain.removeHandler('desktop-menu:execute')
  ipcMain.handle('desktop-menu:execute', async (event, command: unknown) => {
    assertTrustedMainWindowEvent(event, mainWindow)
    if (!isDesktopMenuCommand(command)) {
      throw new Error('Unknown EWork Odyssey menu command.')
    }
    await executeDesktopMenuCommand(command)
    return { ok: true }
  })

  if (process.platform === 'win32') {
    ipcMain.removeHandler(desktopComputerStateChannel)
    registerTrustedMainWindowHandler(ipcMain, desktopComputerStateChannel, () => mainWindow, () => desktopComputer?.active() === true)
  }

  ipcMain.removeHandler('desktop-scrollbars:always-show')
  ipcMain.handle('desktop-scrollbars:always-show', event => {
    assertTrustedMainWindowEvent(event, mainWindow)
    return process.platform === 'darwin' && systemPreferences.getUserDefault('AppleShowScrollBars', 'string') === 'Always'
  })

  ipcMain.removeHandler('desktop-titlebar:set-theme')
  ipcMain.handle('desktop-titlebar:set-theme', (event, isDark: unknown) => {
    assertTrustedMainWindowEvent(event, mainWindow)
    if (typeof isDark !== 'boolean') {
      throw new Error('The EWork Odyssey titlebar theme must be a boolean.')
    }
    if (mainWindow) {
      applyWindowChromeTheme(mainWindow, isDark)
    }
    return { ok: true }
  })

  registerDeliveryFileClipboard({ipcMain,getMainWindow:()=>mainWindow,writeText:value=>clipboard.writeText(value)})
  registerImageActions(() => mainWindow)
  registerPrivilegedMainWindowHandlers({
    ipcMain,
    getMainWindow: () => mainWindow,
    showHarnessLog: () => {
      shell.showItemInFolder(join(app.getPath('logs'), 'harness.log'))
    },
    openDirectory: async () => {
      const window = mainWindow
      if (!window) throw new Error('The main EWork Odyssey window is unavailable.')
      const result = await dialog.showOpenDialog(window, {
        title: harnessLocale() === 'zh' ? '选择工作区目录' : 'Select Workspace Directory',
        properties: ['openDirectory', 'createDirectory']
      })
      return result.canceled ? null : result.filePaths[0] ?? null
    },
    showItemInFolder: (path: unknown) => {
      if (typeof path !== 'string' || !isAbsolute(path) || !existsSync(path)) {
        throw new Error('Finder reveal requires an existing absolute filesystem path.')
      }
      shell.showItemInFolder(path)
      return { ok: true }
    },
    researchFilesAvailable: async (paths: unknown) => {
      const rejected = Array.isArray(paths)
        ? Array.from({ length: Math.min(paths.length, 64) }, () => false)
        : []
      const values = Array.isArray(paths) ? Array.from(paths) : []
      if (
        !Array.isArray(paths) ||
        values.length > 64 ||
        values.some((path) =>
          typeof path !== 'string' || path.length === 0 || path.length > 512
        )
      ) {
        return rejected
      }
      return Promise.all(values.map((path) =>
        stat(path).then((value) => value.isFile()).catch(() => false)
      ))
    },
    researchSidebarProjection: (id: string) => researchBoardsService
      ? researchBoardsService.sidebarProjection(id) : researchCanvasStorage.sidebarProjection(id),
    researchCanvasStorageGet: (key: unknown) => typeof key === 'string' && key.startsWith(lastWorkspaceModePrefix) ? null
      : researchBoardsService ? researchBoardsService.readCanvasStorage(key) : researchCanvasStorage.getItem(key),
    researchCanvasStorageSet: (key: unknown, value: unknown) =>
      typeof key === 'string' && key.startsWith(lastWorkspaceModePrefix) ? false : researchBoardsService
        ? researchBoardsService.writeCanvasStorage(key, value)
        : researchCanvasStorage.setItem(key, value),
    onStorageReadRejected: (error) =>
      console.warn('[research-canvas] rejected storage read', error),
    onStorageWriteRejected: (error) =>
      console.warn('[research-canvas] rejected storage write', error)
  })
  if (!researchFilePreviewRegistry) {
    throw new Error('Research preview registry is unavailable.')
  }
  registerResearchFilePreviewHandlers({
    ipcMain,
    getMainWindow: () => mainWindow,
    registry: researchFilePreviewRegistry,
    importFinder: async (value) => {
      const input = value as { path?: unknown; sessionId?: unknown; nodeId?: unknown }
      if (!input || typeof input.path !== 'string' || typeof input.sessionId !== 'string' || typeof input.nodeId !== 'string') return null
      if (researchBoardsService?.isSharedSession(input.sessionId)) return researchFilePreviewRegistry!.admitFinder(value, true)
      const favorite = researchBoardsService?.getSnapshot().favorites.find(f => f.sessionId === input.sessionId)
      const directory = favorite?.cwd ?? await new HarnessWorkspaceFileResolver(join(app.getPath('userData'), 'harness')).resolveRoot(input.sessionId)
      if (!directory) throw Error('画板目录尚未就绪，请稍后重试')
      const path = await copyResearchFile(input.path, directory)
      const descriptor = await researchFilePreviewRegistry!.admitFinder({ ...input, path }, true)
      if (!descriptor) throw Error('文件已复制，但暂时无法添加到画板，请重试')
      return { ...descriptor, path }
    }
  })
  registerResearchClipboardHandlers({
    ipcMain,
    getMainWindow: () => mainWindow,
    service: researchClipboardService = new ResearchCanvasClipboard({
      userDataPath: app.getPath('userData'), clipboard,
      registry: researchFilePreviewRegistry,
      revealFile: (target) => shell.showItemInFolder(target)
    })
  })
  registerResearchVoiceHandlers({ ipcMain, getMainWindow: () => mainWindow, controller: researchVoiceController })
  registerResearchCanvasWheelIpc({
    ipcMain,
    getMainWindow: () => mainWindow,
    getRouter: () => researchCanvasWheelRouter,
    onRejected: (error) => console.warn('[research-canvas] rejected wheel region update', error)
  })
  guardUnexpectedErrorDownloads(session.defaultSession)
  const nativeResearchWeb = registerResearchNativeWeb({ipcMain,getMainWindow:()=>mainWindow,registry:researchLinkFrameRegistry,locale:harnessLocale,navigation:new ResearchWebNavigationStore(join(app.getPath('userData'),'research-web-navigation.bin'),safeStorage),browserSession:new ResearchWebSessionPersistence(session.fromPartition('persist:research-web-pages'),join(app.getPath('userData'),'research-web-session-cookies.bin'),safeStorage)})
  flushResearchNativeWeb=()=>nativeResearchWeb.flush()
  const nativeResearchYoutube = registerResearchYoutubeNative({ipcMain,getMainWindow:()=>mainWindow,registry:researchLinkFrameRegistry,appId:desktopAppId})
  registerCanvasUseWeb({ipcMain,getMainWindow:()=>mainWindow,registry:researchLinkFrameRegistry,native:nativeResearchWeb.contents,authorize:(id,write)=>{if(!researchBoardsService)throw Error('画板服务尚未就绪');researchBoardsService.authorizeCanvasUse(id,write)}})
  registerResearchLinkFrameHandlers({
    ipcMain,
    getMainWindow: () => mainWindow,
    registry: researchLinkFrameRegistry,
    inspectNative: nativeResearchWeb.inspect,
    releaseNative: (identity) => { nativeResearchWeb.release(identity);nativeResearchYoutube.release(identity) }
  })
  registerResearchWebReaderHandlers({
    ipcMain,
    getMainWindow: () => mainWindow,
    registry: researchLinkFrameRegistry,
    dependencies: {
      fetch: (input, init) => net.fetch(input, init),
      createTimeoutSignal: (milliseconds) => AbortSignal.timeout(milliseconds)
    }
  })
  const exportFileOperations = researchCanvasExportFileOperations()
  registerResearchCanvasExportHandlers({
    ipcMain,
    getMainWindow: () => mainWindow,
    dependencies: {
      showSaveDialog: async (options) => {
        const window = mainWindow
        return !window || window.isDestroyed()
          ? { canceled: true }
          : dialog.showSaveDialog(window, options as SaveDialogOptions)
      },
      writeFile: exportFileOperations.writeFile,
      copyFile: exportFileOperations.copyFile,
      fetchOriginal: (url, options) => net.fetch(url, options),
      resolveExportSource: (value) => researchFilePreviewRegistry!.resolveExportSource(value)
    }
  })
  return digitalOffice
}

async function executeDesktopMenuCommand(command: DesktopMenuCommand): Promise<void> {
  const window = mainWindow
  if (!window || window.isDestroyed()) return
  const contents = window.webContents

  switch (command) {
    case 'restart-harness':
      await restartHarness()
      break
    case 'show-harness-log':
      shell.showItemInFolder(join(app.getPath('logs'), 'harness.log'))
      break
    case 'stop-computer-use':
      await desktopComputer?.cancel()
      break
    case 'check-for-updates':
      await checkForUpdates(true)
      break
    case 'undo':
      contents.undo()
      break
    case 'redo':
      contents.redo()
      break
    case 'cut':
      contents.cut()
      break
    case 'copy':
      contents.copy()
      break
    case 'paste':
      contents.paste()
      break
    case 'select-all':
      contents.selectAll()
      break
    case 'reload':
      contents.reload()
      break
    case 'toggle-devtools':
      contents.toggleDevTools()
      break
    case 'zoom-reset':
      contents.setZoomLevel(0)
      break
    case 'zoom-in':
      contents.setZoomLevel(Math.min(3, contents.getZoomLevel() + 0.5))
      break
    case 'zoom-out':
      contents.setZoomLevel(Math.max(-3, contents.getZoomLevel() - 0.5))
      break
    case 'toggle-fullscreen':
      window.setFullScreen(!window.isFullScreen())
      break
    case 'about':
      await dialog.showMessageBox(window, {
        type: 'info',
        title: 'EWork Odyssey',
        message: `EWork Odyssey ${app.getVersion()}`,
        detail: 'A local-first desktop knowledge assistant.',
        buttons: ['OK'],
        noLink: true
      })
      break
    case 'quit':
      app.quit()
      break
  }
}

async function waitForPluginRecoveryAction(options: {
  snapshot: RuntimeSnapshot
  plugins: readonly string[]
  removedPlugins: readonly string[]
  notice?: string
}): Promise<PluginRecoveryAction> {
  const window = mainWindow && !mainWindow.isDestroyed() ? mainWindow : createWindow()
  const state = buildPluginRecoveryViewModel({
    ...options,
    locale: harnessLocale()
  })
  const actionPromise = new Promise<PluginRecoveryAction>((resolve) => {
    pluginRecoveryActionResolver = resolve
  })
  const navigationVersion = ++mainWindowNavigationVersion
  window.webContents.stop()

  try {
    await window.loadFile(desktopResourcePath('plugin-recovery.html'), {
      query: {
        state: JSON.stringify(state),
        icon: app.isPackaged ? 'icon.png' : 'app-icon.png',
        theme: harnessThemePreference()
      }
    })
  } catch (error) {
    pluginRecoveryActionResolver = undefined
    throw error
  }

  if (window.isDestroyed() || navigationVersion !== mainWindowNavigationVersion) return 'quit'
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
  dismissWindowsStartupWindow()
  return actionPromise
}

function showUnexpectedError(error: unknown): void {
  const message = error instanceof Error ? error.stack ?? error.message : String(error)
  dialog.showErrorBox('EWork Odyssey encountered an error', message)
}

async function showPluginRecovery(options?: {
  message?: string
  logs?: readonly string[]
}): Promise<void> {
  if (failureRecoveryVisible || quitting) return
  failureRecoveryVisible = true

  const dshHome = join(app.getPath('userData'), 'harness')
  const isChinese = harnessLocale() === 'zh'
  cancelPluginRecoverySessionReset()
  const removedPlugins = pluginRecoveryRemovedPlugins
  let notice: string | undefined

  try {
    while (!quitting) {
      let snapshot = runtime.snapshot()
      const logs = options?.logs ?? snapshot.logs
      const message = options?.message ?? snapshot.message
      const offendingPlugins = await resolveProfileRecoveryPlugins(
        dshHome,
        extractPluginFailureReferences(logs),
        extractDuplicateLoaderEntryId(logs),
        extractSlotConflictName(logs),
        removedPlugins
      )
      const action = await waitForPluginRecoveryAction({
        snapshot: {
          ...snapshot,
          message: message || snapshot.message
        },
        plugins: offendingPlugins,
        removedPlugins,
        notice
      })
      notice = undefined

      if (action === 'uninstall' && offendingPlugins.length > 0) {
        const failedPlugins: string[] = []
        for (const plugin of offendingPlugins) {
          const removed = await uninstallPluginFromProfile(dshHome, plugin, async (pluginName) => {
            const result = await removeProfilePluginWithDsh(
              {
                dshHome,
                dshEntryPath: dshEntryPath(),
                nodeExecutablePath: bundledNodePath(),
                pnpmEntryPath: bundledPnpmEntryPath(),
                environment: process.env
              },
              pluginName
            )
            if (!result.ok) {
              console.warn(
                `[plugin-recovery] Failed to remove ${pluginName}: ${result.detail ?? 'unknown error'}`
              )
            }
            return result.ok
          })
          if (removed) {
            if (!removedPlugins.includes(plugin)) removedPlugins.push(plugin)
          } else {
            failedPlugins.push(plugin)
          }
        }

        if (failedPlugins.length === offendingPlugins.length) {
          notice = isChinese
            ? '未能修改插件配置。请打开 Harness 日志查看详情，或选择其他恢复方式。'
            : 'The plugin profile could not be updated. Open the Harness log for details or choose another recovery option.'
          continue
        }
        if (failedPlugins.length > 0) {
          notice = isChinese
            ? `以下插件未能移除：${failedPlugins.join('、')}`
            : `These plugins could not be removed: ${failedPlugins.join(', ')}`
        }
        await launchHarness()
        if (runtime.snapshot().phase === 'ready') {
          schedulePluginRecoverySessionReset()
          return
        }
        continue
      } else if (action === 'restart') {
        await launchHarness()
        if (runtime.snapshot().phase === 'ready') {
          schedulePluginRecoverySessionReset()
          return
        }
        continue
      } else if (action === 'show-log') {
        shell.showItemInFolder(join(app.getPath('logs'), 'harness.log'))
        continue
      } else {
        app.quit()
        return
      }
    }
  } catch (error) {
    showUnexpectedError(error)
  } finally {
    failureRecoveryVisible = false
  }
}

async function showRuntimeFailure(snapshot: RuntimeSnapshot): Promise<void> {
  await showPluginRecovery({ message: snapshot.message, logs: snapshot.logs })
}

function installMenu(): void {
  const isChinese = app.getLocale().toLowerCase().startsWith('zh')
  const canCheckForUpdates = !localTestBuild || app.commandLine.hasSwitch('sherlock-local-update-feed')
  const checkForUpdatesLabel = isChinese
    ? '检查更新…'
    : 'Check for Updates…'
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(process.platform === 'darwin'
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' as const },
              {
                label: checkForUpdatesLabel,
                enabled: canCheckForUpdates,
                accelerator: 'CmdOrCtrl+U',
                click: () => void checkForUpdates(true).catch(showUnexpectedError)
              },
              { type: 'separator' as const },
              { role: 'hide' as const },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              { role: 'quit' as const }
            ]
          }
        ]
      : []),
    {
      label: 'Harness',
      submenu: [
        {
          label: isChinese ? '重启 Harness' : 'Restart Harness',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: () => void restartHarness().catch(showUnexpectedError)
        },
        {
          label: isChinese ? '查看 Harness 日志' : 'Show Harness Log',
          click: () => shell.showItemInFolder(join(app.getPath('logs'), 'harness.log'))
        },
        ...(process.platform === 'linux' || process.platform === 'win32' ? [{
          label: isChinese ? '停止电脑控制' : 'Stop Desktop Control',
          click: () => void desktopComputer?.cancel()
        }] : []),
        ...(process.platform === 'darwin'
          ? []
          : [
              { type: 'separator' as const },
              {
                label: checkForUpdatesLabel,
                enabled: canCheckForUpdates,
                accelerator: 'CmdOrCtrl+U',
                click: () => void checkForUpdates(true).catch(showUnexpectedError)
              }
            ]),
        ...(process.platform === 'darwin'
          ? []
          : [{ type: 'separator' as const }, { role: 'quit' as const }])
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload', registerAccelerator: process.platform !== 'linux' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'close', registerAccelerator: process.platform !== 'linux' }] }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
  if (process.platform !== 'darwin' && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setMenuBarVisibility(false)
  }
}

async function bootstrap(): Promise<void> {
  const onServiceQuit = createQuitDisposers(app, message => console.warn('[shutdown]', message))
  if (process.platform === 'darwin') app.dock?.setIcon(desktopIconPath())
  if (process.platform === 'darwin') {
    const powerStore = new PowerPreferenceStore(app.getPath('userData'))
    const powerSettings = new PowerSettingsController({store: powerStore, blocker: powerSaveBlocker, guard: new MacOSLidGuard({helperSource: app.isPackaged ? join(process.resourcesPath, 'native', 'sherlock-power-helper') : join(app.getAppPath(), 'build/native/sherlock-power-helper'), onDiagnostic: value => powerStore.recordDiagnostic(value)}), canPreventSleep: () => !['serious', 'critical'].includes(powerMonitor.getCurrentThermalState())})
    registerPowerSettingsIpc(ipcMain, () => mainWindow, powerSettings)
    void powerSettings.initialize().catch(error => console.warn('[power-settings] unable to restore saved preference', error))
    const thermalChanged = ({state}: {state: string}) => {
      if (state === 'serious' || state === 'critical') void powerSettings.safetyStop()
    }
    powerMonitor.on('thermal-state-change', thermalChanged)
    thermalChanged({state: powerMonitor.getCurrentThermalState()})
    const powerPoll = setInterval(() => {void powerSettings.refresh().catch(error => console.warn('[power-settings]', error))}, 5000)
    powerPoll.unref()
    onServiceQuit(() => {clearInterval(powerPoll); powerMonitor.removeListener('thermal-state-change', thermalChanged); powerSettings.dispose()})
  } else if (process.platform === 'linux') {
    const store = new PowerPreferenceStore(app.getPath('userData'))
    const python = app.isPackaged ? desktopResourcePath('task-python/bin/python3') : '/usr/bin/python3'
    const guard = LinuxLidGuard.forHelper(python, desktopResourcePath('linux/power-inhibit.py'))
    const powerSettings = new PowerSettingsController({ store, blocker: powerSaveBlocker, guard, canPreventSleep: linuxSleepPreventionSafe })
    registerPowerSettingsIpc(ipcMain, () => mainWindow, powerSettings)
    void powerSettings.initialize().catch(error => console.warn('[power-settings] unable to restore saved preference', error))
    const powerPoll = setInterval(() => {
      const state = powerSettings.get()
      if (!state.keepAwakeWhenLidClosed && !state.preventAutoSleep && !state.busy) return
      const check = linuxSleepPreventionSafe() ? powerSettings.refresh() : powerSettings.safetyStop()
      void check.catch(error => console.warn('[power-settings]', error))
    }, 5000)
    powerPoll.unref()
    onServiceQuit(() => { clearInterval(powerPoll); powerSettings.dispose() })
  }
  launchDirectory = await ensureLaunchRoot(app.getPath('userData'))
  const acceptanceOrigin = localAcceptanceOrigin({
    origin: app.commandLine.getSwitchValue('sherlock-local-acceptance-origin'),
    userData: app.commandLine.getSwitchValue('sherlock-user-data-dir'),
    appData: app.commandLine.getSwitchValue('sherlock-app-data-dir')
  }, tmpdir())
  await initializeLocalUpdateChecks({
    acceptanceOrigin,
    feed: app.commandLine.getSwitchValue('sherlock-local-update-feed'),
    feedRequested: app.commandLine.hasSwitch('sherlock-local-update-feed'),
    downloadRequested: app.commandLine.hasSwitch('sherlock-local-update-download'),
    userData: app.getPath('userData'),
    appData: app.getPath('appData')
  }, tmpdir(), localTestBuild)
  const previewUpdates = developmentBuild && process.platform === 'win32' && await initializeWindowsPreviewUpdates()
  registerUpdateHandlers(() => mainWindow)
  registerTrustedMainWindowHandler(ipcMain, POST_UPDATE_INTRO_CLAIM_CHANNEL, () => mainWindow,
    () => app.isPackaged && claimPostUpdateIntro(app.getPath('userData')))
  registerTrustedMainWindowHandler(ipcMain, TOWN_PREVIEW_CHANNEL, () => mainWindow,
    (_event, theme: unknown) => readFile(join(__dirname, theme === 'dark' ? 'town-dark.webm' : 'town-light.webm')))
  setUpdateRestartPreparation(() => prepareUpdateRestart(mainWindow, ipcMain, async () => {
    if (!researchBoardsService) throw Error('研究服务尚未就绪，应用尚未退出。')
    await researchBoardsService.prepareForUpdateRestart()
  }))
  if (process.platform === 'darwin' || process.platform === 'linux') startHarnessThemePreferenceSync()
  const dshHome = join(app.getPath('userData'), 'harness')
  researchFilePreviewRegistry = new ResearchFilePreviewRegistry({
    canReadAuthorization:record=>!record.sessionId.startsWith('note-files:')||record.sessionId.startsWith(noteFileOwnerPrefix(accountService?.authenticated?accountService.accountId||'local':'local')),
    storage: new FileResearchPreviewAuthorizationStorage(app.getPath('userData')),
    workspaceResolver: new HarnessWorkspaceFileResolver(dshHome)
  })
  const homeGuideAssets = createHomeGuideAssetService({
    registry: researchFilePreviewRegistry,
    companyPresentationPath: app.isPackaged ? join(process.resourcesPath, 'sherlock-skills/efund-ppt-maker/assets/efund-ework-onepage.pptx') : join(app.getAppPath(), 'skills/efund-ppt-maker/assets/efund-ework-onepage.pptx')
  })
  registerHomeGuideAssetHandlers({ ipcMain, getMainWindow: () => mainWindow, service: homeGuideAssets })
  onServiceQuit(() => homeGuideAssets.dispose())
  let knowledgeFilePreview: KnowledgeFilePreview | undefined
  let messagingPreview: ReturnType<typeof registerMessaging>['preview'] | undefined
  registerPptxEditorHandlers({ ipcMain, getMainWindow: () => mainWindow, service: new PptxEditorService({
    resolveWorkspace: id => new HarnessWorkspaceFileResolver(dshHome).resolveRoot(id),
    resolveCapability: url => knowledgeFilePreview?.registry.ownsUrl(url)
      ? knowledgeFilePreview.resolveCapability(url) : homeGuideAssets.resolveEditableCapability(url),
    resolveEditIdentity: identity => identity.sessionId.startsWith('knowledge-preview:')
      ? knowledgeFilePreview?.editSource(identity) ?? Promise.resolve(null) : homeGuideAssets.resolveEditableIdentity(identity),
    refreshPreview: async identity => {
      const registry = identity.sessionId.startsWith('knowledge-preview:')
        ? knowledgeFilePreview?.registry : researchFilePreviewRegistry
      return (await registry?.restore(identity))?.url ?? null
    },
    commitManaged: async (identity, path, version, bytes) => identity.sessionId.startsWith('knowledge-preview:')
      ? knowledgeFilePreview?.savePresentation(identity, path, version, bytes) ?? false : undefined
  }) })
  const researchCanvasStorage = new ResearchCanvasStorage(app.getPath('userData'))
  const sidebarPanelMigration = migrateLegacySidebarPanels(app.getPath('userData'), researchCanvasStorage)
    .catch(() => console.warn('[sidebar] unable to import legacy panel state'))
  const canvasActions = new CanvasActionBridge({
    send: value => { if(!mainWindow || mainWindow.isDestroyed())throw Error('画板窗口不可用'); mainWindow.webContents.send('research:canvas-actions:request',value) },
    residentLease:(chat,board)=>researchBoardsService?.isSharedSession(board)||researchBoardsService?.isSharedSession(chat)?undefined:clientCapabilities.researchCanvasLease(chat,board),
    canRead: sessionId => { try { if(researchBoardsService?.isSharedSession(sessionId))researchBoardsService.readSharedCanvas(sessionId);return true }catch{return false} }
  })
  const disposeCanvasActions = registerCanvasActionHandlers({ipcMain,getMainWindow:()=>mainWindow,bridge:canvasActions})
  onServiceQuit(disposeCanvasActions.stop)
  app.once('will-quit', disposeCanvasActions)
  const noteComponentActions = new CanvasActionBridge({
    send:value=>{if(!mainWindow||mainWindow.isDestroyed())throw Error('笔记窗口不可用。');mainWindow.webContents.send('notes:component-data-action',{...(value as object),owner:integrationOwner()||'local'})},
    canRead:sessionId=>canReadNoteSession(sessionId)
  })
  onServiceQuit(()=>noteComponentActions.dispose())
  const rssService=createResearchRssService({canvas:canvasActions,isShared:id=>researchBoardsService?.isSharedSession(id)===true})
  onServiceQuit(registerResearchRssHandlers({ipcMain,getMainWindow:()=>mainWindow,service:rssService}))
  let isScheduledSession = (_id: string) => false
  let workspaceTasks: TaskRequest = async () => { throw Error('定时任务服务未就绪。') }
  let scheduledTaskRequest = (_value: unknown): Promise<unknown> => Promise.reject(Error('定时任务服务未就绪。'))
  const notifiedSessionTurns = new Map<string, number>()
  const clientWindowAction=async(action:string,args:any)=>{
    if(!mainWindow||mainWindow.isDestroyed())throw Error('客户端窗口不可用。')
    if(action==='fullscreen'){if(mainWindow.isFullScreen()!==args.enabled){await executeDesktopMenuCommand('toggle-fullscreen');const until=Date.now()+4000;while(mainWindow&&!mainWindow.isDestroyed()&&mainWindow.isFullScreen()!==args.enabled&&Date.now()<until)await new Promise(r=>setTimeout(r,20));if(!mainWindow||mainWindow.isDestroyed()||mainWindow.isFullScreen()!==args.enabled)throw Error('全屏状态尚未确认。')}}
    else if(['zoom-reset','zoom-in','zoom-out'].includes(action))await executeDesktopMenuCommand(action as any)
    else throw Error('不支持的窗口操作。')
    return{zoomLevel:mainWindow.webContents.getZoomLevel(),fullscreen:mainWindow.isFullScreen()}
  }
  let notesDocumentAdapter:import('./notes/document-capability-adapter').NoteDocumentAdapter|undefined
  let conversationComponentsService:ReturnType<typeof createConversationComponentService>|undefined
  let conversationComponentsReady=false
  const integrationOwner = () => accountService!.authenticated ? accountService!.accountId : 'local'
  const knowledgeIdentity = () => ({ owner: integrationOwner() || 'local', generation: accountService!.generation })
  let historyScanChangeTimer: ReturnType<typeof setTimeout> | undefined
  let historyScanInProgress = false
  const sendKnowledgeChange = () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('knowledge:changed')
  }
  let knowledgeSearch: KnowledgeSearch | undefined
  const knowledge = new KnowledgeStore(join(app.getPath('userData'), 'knowledge-library'), knowledgeIdentity, () => {
    knowledgeSearch?.schedule()
    if (!historyScanInProgress) { sendKnowledgeChange(); return }
    historyScanChangeTimer ??= setTimeout(() => {
      historyScanChangeTimer = undefined
      sendKnowledgeChange()
    }, 150)
  }, (identity,receipts) => reportTownImports(accountService!)(identity,receipts))
  registerTrustedMainWindowHandler(ipcMain, 'knowledge:document-compare-guide-sources', () => mainWindow, async () => {
    const identity = knowledgeIdentity()
    const seeds = await Promise.all((['old', 'new'] as const).map(side =>
      readFile(join(__dirname, 'document-compare-guide-' + side + '.pdf'))))
    const names = ['文档比对演示－制度旧稿.pdf', '文档比对演示－制度新稿.pdf']
    const result = []
    for (const [index, bytes] of seeds.entries()) {
      const current = knowledgeIdentity()
      if (identity.owner !== current.owner || identity.generation !== current.generation) throw Error('当前账号已变化，请重试。')
      const name = names[index]!
      const source = await knowledge.ensureDocumentCompareGuideSource(name, bytes)
      result.push({ name, ...source })
    }
    return result
  })
  registerTrustedMainWindowHandler(ipcMain, 'knowledge:presentation-guide-source', () => mainWindow, async (_event, asset?: unknown) => {
    const identity = knowledgeIdentity()
    const companyDeck = asset === 'delivered-pptx'
    const directory = join(app.getAppPath(), 'node_modules/dsh-research-task-runtime/assets/home-presentation')
    const [manifest, source] = await Promise.all([
      readFile(join(directory, 'source-metadata.json'), 'utf8'),
      readFile(join(directory, companyDeck ? 'company-research-briefing.pptx' : 'source-report.pdf'))
    ])
    const metadata = JSON.parse(manifest)
    if ((!companyDeck && source.subarray(0, 5).toString() !== '%PDF-') ||
        createHash('sha256').update(source).digest('hex') !== (companyDeck ? metadata.presentationSha256 : metadata.sourceSha256))
      throw Error(companyDeck ? '公司风格演示文稿校验失败。' : '演示参考 PDF 校验失败。')
    const current = knowledgeIdentity()
    if (identity.owner !== current.owner || identity.generation !== current.generation) throw Error('当前账号已变化，请重试。')
    return knowledge.ensurePresentationGuideSource(companyDeck ? '人工智能周期与资产配置.pptx' : 'Vanguard-2026经济与市场展望.pdf', source, companyDeck)
  })
  registerTrustedMainWindowHandler(ipcMain, 'knowledge:spreadsheet-guide-source', () => mainWindow, async () => {
    const identity = knowledgeIdentity(), locale = harnessLocale()
    const example = createCashFlowGuideWorkbook('cash-flow-example', locale)
    const bytes = await writeWorkbookFile(example, 'xlsx', example.sheetOrder[0]!)
    const current = knowledgeIdentity()
    if (identity.owner !== current.owner || identity.generation !== current.generation) throw Error('当前账号已变化，请重试。')
    return knowledge.ensureSpreadsheetGuideSource(HOME_SPREADSHEET_GUIDE_FILE[locale], bytes)
  })
  const factoryCanvases = new ImageFactoryCanvases(join(app.getPath('userData'), 'image-factory-canvases'), () => {
    const owner = integrationOwner()
    if (!owner) throw Error('账号正在读取，请重新打开「图像」应用。')
    return { owner, generation: accountService!.generation }
  })
  flushImageFactoryCanvases = () => factoryCanvases.drain()
  registerTrustedMainWindowHandler(ipcMain, 'image-factory:canvas-read', () => mainWindow, (_event, scope: CanvasScope) =>
    factoryCanvases.read(scope))
  registerTrustedMainWindowHandler(ipcMain, 'image-factory:canvas-write', () => mainWindow, (_event, value: CanvasWrite) =>
    factoryCanvases.write(value))
  registerTrustedMainWindowHandler(ipcMain, 'image-factory:canvas-adopt', () => mainWindow, (_event, sessionId: string, epoch: number) =>
    factoryCanvases.adopt(sessionId, epoch))
  registerTrustedMainWindowHandler(ipcMain, 'image-factory:tabs-read', () => mainWindow, () => factoryCanvases.readTabs())
  registerTrustedMainWindowHandler(ipcMain, 'image-factory:task-has-canvas', () => mainWindow, (_event, id: string, epoch: number) => factoryCanvases.hasCanvas(id, epoch))
  registerTrustedMainWindowHandler(ipcMain, 'image-factory:tabs-write', () => mainWindow, (_event, value: unknown) => factoryCanvases.writeTabs(value))
  registerTrustedMainWindowHandler(ipcMain, 'image-factory:save-to-library', () => mainWindow, async (_event, value: unknown) => {
    const input = value as { sceneId?: string; scope?: CanvasScope; epoch?: number; data?: Uint8Array } | undefined
    const owner = knowledgeIdentity()
    const check = () => {
      const current = knowledgeIdentity()
      if (current.owner !== owner.owner || current.generation !== owner.generation) throw Error('当前账号已变化，请重试。')
    }
    if (typeof input?.sceneId !== 'string' || !canvasUuid.test(input.sceneId) || !validCanvasScope(input.scope) ||
        input.epoch !== owner.generation || !(input.data instanceof Uint8Array) ||
        input.data.byteLength < 24 || input.data.byteLength > maximumCanvasImageBytes) throw Error('保存图像的参数无效。')
    const data = Buffer.from(input.data)
    const snapshot = await factoryCanvases.read(input.scope)
    check()
    const canvas = snapshot.canvas
    if (snapshot.epoch !== owner.generation || !canvas || canvas.id !== input.sceneId) throw Error('画板已变化，请重新保存。')
    if (data.toString('hex', 0, 8) !== '89504e470d0a1a0a' || data.toString('ascii', 12, 16) !== 'IHDR' ||
        data.readUInt32BE(16) !== canvas.width || data.readUInt32BE(20) !== canvas.height) throw Error('图像预览无法保存。')
    return knowledge.saveImageProject(data, { canvas, image: snapshot.image }, input.scope, check)
  })
  let historyScan: Promise<unknown> | undefined
  let rescanAll = false
  let knowledgeHistoryTimer: ReturnType<typeof setTimeout> | undefined
  const scanPendingSessions = new Set<string>()
  const queueKnowledgeHistory = (sessionId?: string) => {
    if (sessionId) scanPendingSessions.add(sessionId)
    else rescanAll = true
    if (historyScan || knowledgeHistoryTimer) return
    // Let the host flush the completed turn before reading the durable log.
    knowledgeHistoryTimer = setTimeout(() => {
      knowledgeHistoryTimer = undefined
      const snapshot = runtime?.snapshot()
      if (snapshot?.phase !== 'ready' || (accountService?.authenticated && !accountService.accountId)) return
      const { owner, generation } = knowledgeIdentity()
      const only = rescanAll ? undefined : new Set(scanPendingSessions)
      rescanAll = false
      scanPendingSessions.clear()
      const check = () => {
        const current = knowledgeIdentity()
        if (current.owner !== owner || current.generation !== generation || runtime?.snapshot().url !== snapshot.url) {
          throw Error('Knowledge history scan context changed')
        }
      }
      historyScanInProgress = true
      historyScan = scanKnowledgeHistory({ sessionRoot: join(dshHome, 'sessions'), store: knowledge, only, check,
        allowSession: id => !researchBoardsService?.isSharedSession(id) && !isScheduledSession(id)
      }).then(result => {
        if (!only || result.failed) console.info('[knowledge] historical file collection', result)
      }).catch(error => {
        try { check() } catch { return }
        console.warn('[knowledge] historical file collection failed', error)
      }).finally(() => {
        historyScanInProgress = false
        historyScan = undefined
        if (rescanAll || scanPendingSessions.size) queueKnowledgeHistory(scanPendingSessions.values().next().value)
      })
    }, sessionId ? 1200 : 0)
  }
  onServiceQuit(() => {
    clearTimeout(knowledgeHistoryTimer)
    clearTimeout(historyScanChangeTimer)
  })
  let knowledgeShared: KnowledgeSharing
  const knowledgeContent = new KnowledgeContent(() => researchPdfModules({
    packaged: app.isPackaged, resourcesPath: process.resourcesPath, appPath: app.getAppPath()
  }))
  const memoryEmbeddingConfig = {
    node: join(app.getAppPath(), 'node_modules/node/bin/node'),
    worker: join(app.getAppPath(), 'node_modules/dsh-memory-runtime/local/worker.js'),
    model: app.isPackaged ? join(process.resourcesPath, 'memory-model') : join(app.getAppPath(), 'build/memory-model')
  }
  const knowledgeEmbedding = new KnowledgeEmbedding(memoryEmbeddingConfig)
  knowledgeSearch = new KnowledgeSearch({
    directory: join(app.getPath('userData'), 'knowledge-search'), identity: knowledgeIdentity,
    store: knowledge, content: knowledgeContent, embed: knowledgeEmbedding.embed,
    cloud: (owner, texts, signal) => accountService!.embedKnowledge(owner, texts, signal)
  })
  knowledgeSearch.schedule(5000)
  onServiceQuit(() => { knowledgeSearch?.close(); knowledgeEmbedding.close() })
  const knowledgeView = new KnowledgeViewBridge(value => {
    if (!mainWindow || mainWindow.isDestroyed()) throw Error('知识库工作区不可用。')
    mainWindow.webContents.send('knowledge:view-action', value)
  })
  registerTrustedMainWindowHandler(ipcMain, 'knowledge:view-reply', () => mainWindow, (_event, value) => knowledgeView.reply(value))
  const canWriteSpreadsheet=(sessionId:string)=>{try{researchBoardsService?.authorizeCanvasUse(sessionId,true);return true}catch{return false}}
  protocol.handle('odyssey-presentation', request=>handleEditorAsset(app.getAppPath(),request))
  const presentationStore=new PresentationStore(join(app.getPath('userData'),'presentation-v1'),join(app.getAppPath(),'out/presentation-editor/layout-art'))
  const calendarNotes = new NotesStore(join(app.getPath('userData'), 'workspace-notes'))
  const knowledgeWorkbooks = new SpreadsheetStore(app.getPath('userData'))
  const boardsStore = new ResearchBoardsStore(app.getPath('userData'))
  const officeSessions = new OfficeSessionAccess(integrationOwner, (owner, sessionId, mode) => {
    if (mode === 'note') return calendarNotes.hasRecord(owner, sessionId)
    if (mode === 'spreadsheet') return knowledgeWorkbooks.hasRecord({owner, sessionId})
    return presentationStore.hasRecord({owner, sessionId})
  }, () => boardsStore.accountIds(), (owner, sessionId, mode) => {
    if (mode === 'note') {
      const {draft,saved} = calendarNotes.load(owner, sessionId), note = draft ?? saved
      return noteSessionTitle(note.title, note.blocks) || '新笔记'
    }
    if (mode === 'spreadsheet') return knowledgeWorkbooks.load({owner, sessionId}).workbook?.name || '新表格'
    return presentationStore.activeTitle({owner, sessionId})
  }, id => researchCanvasStorage.getItem('ework.session.view.v1:' + id))
  registerTrustedMainWindowListener(ipcMain, 'office-sessions:identity', () => mainWindow, () => officeSessions.identity(), null)
  registerTrustedMainWindowListener(ipcMain, 'office-sessions:check', () => mainWindow, (_event, rows) => officeSessions.check(rows), null)
  const presentation:ReturnType<typeof installPresentation>=installPresentation({ipcMain,assertAccess:id=>officeSessions.assert(id,'presentation'),narrate:(owner,text,signal)=>accountService!.narratePresentation(owner,text,signal),getWindow:()=>mainWindow,store:presentationStore,library:knowledge,knowledgeSource:async(id,signal)=>{
    if(/^[a-f0-9]{32}$/u.test(id)){const {document,data}=await knowledgeShared.read(id,signal);return {document,source:data}}
    const {document,path}=await knowledge.file(id);return {document,source:path}
  },workspaceRoot:id=>new HarnessWorkspaceFileResolver(dshHome).resolveRoot(id),runtimeUrl:()=>runtime?.snapshot().url,visible:()=>clientCapabilities.currentVisibleContext('document'),canWrite:canWriteSpreadsheet})
  onServiceQuit(()=>presentationStore.close())
  const spreadsheet:ReturnType<typeof installSpreadsheet>=installSpreadsheet({ipcMain,assertAccess:id=>officeSessions.assert(id,'spreadsheet'),getWindow:()=>mainWindow,visible:()=>clientCapabilities.currentVisibleContext('document'),canWrite:canWriteSpreadsheet,dataPath:app.getPath('userData'),locale:harnessLocale,library:()=>noteComponentLibrary,runtimeUrl:()=>runtime?.snapshot().url,owner:()=>integrationOwner()||'local',
    knowledgeFile:id=>id.length===32?knowledgeShared.read(id,AbortSignal.timeout(20_000)):knowledge.file(id),
    canPlayCashFlowGuide:({owner,sessionId})=>{
      const scope=owner==='local'?'local':'account:'+owner
      const raw=researchCanvasStorage.peekItem('sherlock.home-guide.sessions.v1:'+encodeURIComponent(scope))
      return !!raw&&JSON.parse(raw).entries.some((entry:{sessionId:string;kind:string})=>entry.sessionId===sessionId&&entry.kind==='spreadsheet')
    }})
  const historySearch = new HistorySearch({
    rpc: harnessRpc(() => runtime?.snapshot().url),
    identity: () => JSON.stringify([knowledgeIdentity(), runtime?.snapshot().url]),
    allowed: id => !id.startsWith('athena-') && !researchBoardsService?.isSharedSession(id) && !isScheduledSession(id),
    progress: {
      path: join(dshHome, 'session-search-progress.json'),
      publish: percentage => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('history:index-progress', percentage)
      }
    }
  })
  registerTrustedMainWindowHandler(ipcMain, 'history:index-progress', () => mainWindow, () => historySearch.indexPercentage())
  registerTrustedMainWindowHandler(ipcMain, 'history:search', () => mainWindow, (_event, query: unknown) =>
    historySearch.search(query, { limit: 12 }))
  registerTrustedMainWindowHandler(ipcMain, 'history:open-source', () => mainWindow, (_event, id: unknown, seq: unknown) =>
    historySearch.open(id, seq))
  let messagingService: ReturnType<typeof registerMessaging>['service'] | undefined
  let menuBar: MenuBarStatus | undefined
  let messageUnread = 0, centerUnread = 0
  const refreshMenuBarBadge = () => menuBar?.setUnread(messageUnread, centerUnread)
  const sessionNotifications = new DesktopNotifications()
  const messagingNotifications = new DesktopNotifications()
  const centerNotifications = new DesktopNotifications()
  const updateNotifications = new DesktopNotifications()
  const revealNotificationWindow = async (): Promise<BrowserWindow | undefined> => {
    if (quitting) return
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isLoadingMainFrame()) {
      const snapshot = runtime?.snapshot()
      if (snapshot?.phase !== 'ready' || !snapshot.url) return
      // macOS continues checking messages after its last window was closed.
      // The app's activate event can also be loading that window already.
      await openHarness(snapshot.url)
    }
    const window = mainWindow
    if (!window || window.isDestroyed() || quitting) return
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
    return window
  }
  const openNotificationCenter = async (target?: NotificationCenterTarget) => {
    const generation = accountService?.generation
    const current = () => !target || (accountService?.authenticated && accountService.accountId === target.accountId && accountService.generation === generation)
    if (!current()) return
    const window = await revealNotificationWindow()
    if (current() && window && !window.isDestroyed() && !window.webContents.isDestroyed())
      window.webContents.send(OPEN_NOTIFICATION_CENTER, target)
  }
  let announcedUpdate = ''
  onDesktopUpdateAvailable(version => {
    if (version === announcedUpdate) return
    announcedUpdate = version
    const english = harnessLocale() === 'en'
    updateNotifications.show(english ? 'Update available' : '发现新版本',
      english ? `EWork Odyssey ${version} is available.` : `EWork Odyssey ${version} 已可更新。`, () => openNotificationCenter())
  })
  const workspaceRequest=installManagementWorkspace(ipcMain,()=>mainWindow)
  const clientCapabilities:ClientCapabilityService=new ClientCapabilityService({presentation,spreadsheet,
    management:(instruction,current) => managementCapabilities({
      tasks:workspaceTasks,
      workspace:(command,signal)=>workspaceRequest(command,current,signal),
      review:async request=>{
        const host=mainWindow
        if(!host||host.isDestroyed()||!current()) return false
        const answer=await dialog.showMessageBox(host,{type:request.danger?'warning':'question',
          message:request.title,detail:request.detail,buttons:[harnessLocale()==='en'?'Cancel':'取消',request.accept],
          defaultId:0,cancelId:0,noLink:true})
        return answer.response===1 && current() && host===mainWindow
      },
      integrations:command => {
        if(!integrationService) throw Error('插件服务暂不可用。')
        return integrationService.request(command)
      },
      changed:(app,saved) => { if (current()) mainWindow?.webContents.send('management:changed',app,saved) }
    },instruction,current),
    messaging: id => messagingService?.capabilityScope(id),history: (query, sessionId, projectSessionId, scope, limit, signal) => {
    if (researchBoardsService?.isSharedSession(sessionId)) throw Error('共享会话无法读取个人聊天历史。')
    return historySearch.search(query, { currentId: sessionId, projectSessionId, projectOnly: scope === 'project', limit, waitForIndex: true }, signal)
  },sharedKnowledge:(current,id)=>!accountService?.authenticated||researchBoardsService?.isSharedSession(id)?{}:sharedKnowledgeCapabilityHandlers(knowledgeShared,knowledgeContent,current),knowledge:(current,id)=>researchBoardsService?.isSharedSession(id)?{}:knowledgeCapabilityHandlers(knowledge,knowledgeShared,knowledgeContent,knowledgeView,current,knowledgeSearch),get conversationComponents(){return conversationComponentsReady?conversationComponentsService:undefined},notes:()=>notesDocumentAdapter,owner:()=>integrationOwner()||'local',windowIdentity:()=>mainWindow,canWrite:canWriteSpreadsheet,canRead:sessionId=>{try{if(researchBoardsService?.isSharedSession(sessionId))researchBoardsService.readSharedCanvas(sessionId);return true}catch{return false}},scheduled:id=>isScheduledSession(id),send:value=>{if(!mainWindow||mainWindow.isDestroyed())throw Error('客户端窗口不可用。');mainWindow.webContents.send('client-capabilities:navigate',value)},canvasAvailable:id=>canvasActions.isAvailable(id),
    visibleCanvas:(chat,id,method,args,signal)=>canvasActions.executeVisible(chat,id,method,args,signal),
    canvas:(sessionId,method,args,signal)=>canvasActions.execute({sessionId,method,args},signal),window:clientWindowAction})
  const closeCapabilityBinding = installClientCapabilityBinding({ipcMain,getWindow:()=>mainWindow,service:clientCapabilities})
  onServiceQuit(closeCapabilityBinding.stop)
  app.once('will-quit', closeCapabilityBinding)

  const researchPdfRenderer = new ResearchPdfRenderer()
  onServiceQuit(() => researchPdfRenderer.dispose())
  let athena: AthenaService | undefined
  let athenaView: AthenaView | undefined
  let athenaWindow: BrowserWindow | undefined
  type AthenaNavigationResult = { ok: boolean; sessionId?: string }
  const athenaNavigation = new Map<string, (result: AthenaNavigationResult) => void>()
  registerTrustedMainWindowHandler(ipcMain, 'athena:navigation-result', () => mainWindow, (_event, id: string, value: unknown) => {
    const data = value as Partial<AthenaNavigationResult> | undefined
    athenaNavigation.get(id)?.({ ok: data?.ok === true, ...(typeof data?.sessionId === 'string' && { sessionId: data.sessionId }) })
  })
  registerTrustedMainWindowHandler(ipcMain, 'athena:view-lost', () => mainWindow, (_event, id: unknown) => {
    if (athenaView?.token === id) athenaView = undefined
  })
  const visibleAthenaView = (view: AthenaView, owner: string) => {
    if (athenaView !== view || mainWindow !== athenaWindow || integrationOwner() !== owner || !mainWindow?.isFocused()) return false
    if (!view.generation) return true
    const binding = clientCapabilities.currentVisibleContext('document')
    return binding?.generation === view.generation && binding.sessionId === view.sessionId && binding.ownerAccountId === owner
  }
  async function athenaNavigate(command: AthenaNavigation | { operation: 'flush'; app: 'presentation'; from: AthenaView }, signal: AbortSignal) {
    const window = mainWindow
    if (!window || window.isDestroyed()) throw Error('客户端窗口不可用。')
    const id = randomUUID()
    const acknowledged = await new Promise<AthenaNavigationResult>((resolve, reject) => {
      signal.throwIfAborted()
      const abort = () => reject(Error('未能确认客户端操作结果。'))
      signal.addEventListener('abort', abort, { once: true })
      athenaNavigation.set(id, result => {
        signal.removeEventListener('abort', abort)
        resolve(result)
      })
      window.webContents.send('athena:navigate', { id, ...command })
    }).finally(() => athenaNavigation.delete(id))
    if (!acknowledged.ok) throw Error(command.operation === 'use' ? '找不到当前项目，请先选择项目或新建草稿。' : '客户端操作未完成。')
    return { token: id, sessionId: acknowledged.sessionId }
  }
  researchContextBridge = new ResearchContextBridge({
    athenaAction: (value, signal) => {
      if (!athena) throw Error('Athena 服务尚未就绪。')
      return athena.action(value, signal)
    },
    appFactoryGoal: (sessionId,signal)=>{
      if(!factoryGoalScope)throw Error('应用项目服务尚未就绪。')
      return prepareFactoryGoalView(sessionId,signal,()=>mainWindow,()=>factoryGoalScope?.(sessionId))
    },
    workbenchDocumentFor: id => canvasActions.residentTarget(id)?.sessionId,
    visibleDocumentFor: id => clientCapabilities.visibleDocumentFor(id, 'research'),
    researchPdf: (html, signal) => researchPdfRenderer.render(html, signal),
    scheduledTask: value => scheduledTaskRequest(value),
    clientCapability:(value,signal)=>clientCapabilities.request(value,signal),
    sessionCompleted: ({ sessionId, seq, title, preview, publication }) => {
      if (sessionId.startsWith('athena-') || isScheduledSession(sessionId) || seq <= (notifiedSessionTurns.get(sessionId) ?? -1)) return
      queueKnowledgeHistory(sessionId)
      notifiedSessionTurns.delete(sessionId)
      notifiedSessionTurns.set(sessionId, seq)
      if (publication) {
        const visible = clientCapabilities.currentVisibleContext()
        if (visible?.mode==='conversation' && visible.sessionId===sessionId && visible.ownerAccountId===navigationOwner() &&
            !researchBoardsService?.isSharedSession(sessionId) && mainWindow && !mainWindow.isDestroyed())
          mainWindow.webContents.send('app-factory:chat-review', {sessionId,owner:factoryProfile(),...publication})
      }
      if (notifiedSessionTurns.size > 1000) notifiedSessionTurns.delete(notifiedSessionTurns.keys().next().value!)
      const english = harnessLocale() === 'en'
      sessionNotifications.show(title || (english ? 'Session task completed' : '会话任务已完成'),
        preview || (english ? 'Task completed. Open EWork Odyssey to view the result.' : '任务已完成，打开 EWork Odyssey 查看结果。'),
        async () => { await revealNotificationWindow() })
    },
    canvasAction: (value:any,signal) => {
      if(value?.method!=='data')return canvasActions.execute(value,signal)
      if(!componentDataService)return Promise.reject(Error('数据刷新服务不可用'))
      const target=canvasActions.residentTarget(value.sessionId,signal)
      return componentDataService.request(target?.sessionId??value.sessionId,value.args,target&&{signal:target.signal})
    },
    imageTitleEvidence: id => factoryCanvases.titleEvidence(id),
    isSharedSession:id=>researchBoardsService?.isSharedSession(id)===true,
    additionalSources:id=>researchBoardIntegration?.personalContext(id)??[],
    readCanvas: (sessionId) => readActiveResearchCanvas(researchCanvasStorage, sessionId, researchBoardsService?.isSharedSession(sessionId)
      ? researchBoardsService.readSharedCanvas(sessionId)
      : readStoredResearchCanvas(researchCanvasStorage, sessionId)),
    canReadSession: (sessionId) => {
      if (!researchBoardsService?.isSharedSession(sessionId)) return true
      try {
        researchBoardsService.readSharedCanvas(sessionId)
        return true
      } catch { return false }
    },
    resolveFile: (identity) => researchFilePreviewRegistry!.resolveExportSource(identity)
  })
  const researchContext = await researchContextBridge.start()
  disposeResearchContextHandlers = registerResearchContextHandlers({
    ipcMain, getMainWindow: () => mainWindow, bridge: researchContextBridge
  })
  protocol.handle(
    RESEARCH_PREVIEW_SCHEME,
    (request) => handleResearchFilePreviewProtocolRequest(
      messagingPreview?.registry.ownsUrl(request.url) ? messagingPreview.registry :
        knowledgeFilePreview?.registry.ownsUrl(request.url) ? knowledgeFilePreview.registry : researchFilePreviewRegistry!,
      () => mainWindow,
      request
    )
  )
  accountService = new AccountService(join(app.getPath('userData'), 'accounts'), {
    origin: acceptanceOrigin,
    clientVersion: app.getVersion(),
    onCyclopsOpened: () => { void researchBoardsService?.refreshNotifications() },
    onHostedQuotaChanged: () => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('account:quota-changed')
    }
  })
  const accountEndpoint = await accountService.start()
  // Start the authenticated directory read in parallel with local runtime startup.
  if (accountService.accountId) void accountService.hostedCatalogStatus().catch(() => {})
  async function syncHostedModels(signal: AbortSignal) {
    const runtimeUrl = runtime?.snapshot().url
    if (!runtimeUrl) return
    const response = await fetch(new URL('/sherlock/hosted-ai/account-changed', runtimeUrl), {
      method: 'POST', headers: { authorization: 'Bearer ' + accountEndpoint.token },
      redirect: 'error', signal
    })
    await response.body?.cancel()
  }
  const assistantKnowledgeGuard = (owner: string, signal: AbortSignal) => {
    const { generation } = knowledgeIdentity()
    const check = () => {
      signal.throwIfAborted()
      const current = knowledgeIdentity()
      if (!accountService?.authenticated || current.owner !== owner || current.generation !== generation) throw Error('知识库账号已变化。')
    }
    check()
    return check
  }
  let saveGroupSchedule: ConstructorParameters<typeof AthenaService>[0]['groupSchedule']
  let saveMessagingSchedule: ConstructorParameters<typeof AthenaService>[0]['scheduleMessage']
  let isGroupScheduledSession = (_id: unknown) => false
  const assistantMemories = new AssistantMemories(join(app.getPath('userData'), 'assistant-memory'), safeStorage)
  let theaterTasks: ReturnType<typeof createAgentTheater> | undefined
  athena = new AthenaService({
    async theater(owner, operationId, args, signal, view, authored) {
      if (!theaterTasks || integrationOwner() !== owner) throw Error('请先登录并打开客户端。')
      if (view?.app === 'presentation' && args.action !== 'status') {
        if (!visibleAthenaView(view, owner)) throw Error('演示文稿已切换，请先保存。')
        await athenaNavigate({ operation: 'flush', app: 'presentation', from: view }, AbortSignal.any([signal, AbortSignal.timeout(7000)]))
        if (authored && (!view.sessionId || !visibleAthenaView(view, owner) ||
            presentationStore.read({ owner, sessionId: view.sessionId }).deck?.id !== authored.id))
          throw Error('本轮新建的演示文稿已切换，尚未预约。')
      }
      return theaterTasks.execute(owner, operationId, args, signal, authored ? view?.sessionId : undefined)
    },
    root: join(app.getPath('userData'), 'athena'),
    runtime: () => runtime?.snapshot().url,
    token: researchContext.token,
    skills(owner) {
      if (!integrationService) throw Error('技能服务尚未就绪。')
      return integrationService.assistantSkills(owner)
    },
    async readSkill(owner, id, work) {
      if (!integrationService) throw Error('技能服务尚未就绪。')
      return integrationService.readAssistantSkill(owner, id, work)
    },
    async readSkillInstructions(owner, id) {
      if (!integrationService) throw Error('技能服务尚未就绪。')
      return integrationService.readAssistantSkillInstructions(owner, id)
    },
    async knowledgeFolders(owner, signal) {
      const check = assistantKnowledgeGuard(owner, signal)
      const { folders } = await knowledge.snapshot()
      check()
      return folders
    },
    async searchKnowledgeFolder(folderId, query, offset, owner, signal) {
      const check = assistantKnowledgeGuard(owner, signal)
      const result = await knowledgeSearch!.search(query, offset, 8, signal, { folderId })
      check()
      return result
    },
    async readKnowledgeFolder(folderId, id, offset, owner, signal) {
      const check = assistantKnowledgeGuard(owner, signal)
      const { document, path } = await knowledge.file(id)
      check()
      if (document.folderId !== folderId || document.received) throw Error('文件不在当前智能体所选的知识库中。')
      const result = await knowledgeContent.read(document, path, signal)
      const { documents } = await knowledge.snapshot()
      check()
      if (!documents.some(file => file.id === id && file.folderId === folderId && !file.received && file.updatedAt === document.updatedAt))
        throw Error('文件已移动或更新，请重新检索。')
      if (!result) throw Error('该格式的正文暂时无法读取。')
      const end = offset + 24000
      return { document, citation: knowledgeFileCitationUrl(id), text: result.text.slice(offset, end), offset,
        nextOffset: end < result.text.length ? end : null, truncated: result.truncated }
    },
    async retrieveCloudKnowledge(source, query, offset, owner, signal) {
      const check = assistantKnowledgeGuard(owner, signal)
      if (source === 'document' && !validCloudKnowledgeId(query)) throw Error('所选云端文档标识无效。')
      const route = source === 'document' ? `/cloud-knowledge/${query}` as const :
        `/cloud-knowledge?q=${encodeURIComponent(query.slice(0, cloudKnowledgeQueryLimit))}&offset=${offset}` as const
      const response = await accountService!.messagingRequest(route, {}, signal)
      if (!response.ok) {
        await response.body?.cancel().catch(() => {})
        throw Error(response.status === 404 ? '云端知识库中的文档或服务暂不可用。' : '云端知识库暂时无法完成请求。')
      }
      const bytes = await limitedResponse(response, 2 * 1024 * 1024)
      check()
      const value: unknown = JSON.parse(bytes.toString('utf8'))
      if (source === 'document') {
        const { document, text, truncated } = readCloudKnowledgePreview(value, query)
        if (!document.indexed) throw Error('这份云端文件暂未建立正文索引。')
        const end = offset + 24000
        return { document, text: text.slice(offset, end), offset, nextOffset: end < text.length ? end : null, truncated }
      }
      const page = readCloudKnowledgePage(value, offset)
      const documents = page.items.filter(item => item.indexed)
      const limit = 8
      const end = documents[limit - 1]
      return { scope: 'cloud', documents: documents.slice(0, limit),
        nextOffset: documents.length > limit && end ? offset + page.items.indexOf(end) + 1 : page.nextOffset }
    },
    async retrieve(source, query, offset, sessionId, signal) {
      const identity = knowledgeIdentity()
      const current = () => {
        const now = knowledgeIdentity()
        return accountService?.authenticated === true && identity.owner === now.owner && identity.generation === now.generation
      }
      if (!current()) throw Error('EWork 账号已切换。')
      const context = { owner: identity.owner, sessionId, documentId: sessionId, mode: 'knowledge' as const, editable: false, selectedBlockIds: [] }
      const handlers = knowledgeCapabilityHandlers(knowledge, knowledgeShared, knowledgeContent, knowledgeView, current, knowledgeSearch)
      if (source === 'knowledge') return (await handlers.searchLocalKnowledge!({ query, offset, limit: 8, scope: 'content' }, context, signal)).data
      if (source === 'shared') return (await handlers.searchSharedKnowledge!({ query, offset, scope: 'content' }, context, signal)).data
      if (source === 'document') return (await handlers.readKnowledgeDocument!({ id: query, offset }, context, signal)).data
      if (source === 'sessions') return historySearch.search(query, { currentId: sessionId, limit: 10, waitForIndex: true }, signal)
      const memory = await (await assistantMemories.forSession(sessionId))?.recall({ sessionId, query })
      signal.throwIfAborted()
      if (!current()) throw Error('EWork 账号已切换。')
      return { items: memory?.candidates.slice(0, 10).map(({ title, content }) => ({ title, content })) ?? [] }
    },
    async navigate(command, turnSignal, authored) {
      const window = mainWindow
      const owner = integrationOwner()
      const signal = AbortSignal.any([turnSignal, AbortSignal.timeout(12_000)])
      const destination = await athenaNavigate(command, signal)
      const view: AthenaView = { app: command.app, ...destination }
      if (view.sessionId && (command.operation !== 'open' || command.app === 'knowledge')) {
        const mode = command.app === 'note' ? 'notes' : command.app
        while (!signal.aborted && integrationOwner() === owner) {
          const binding = clientCapabilities.currentVisibleContext('document')
          if (binding?.sessionId === view.sessionId && binding.mode === mode && binding.ownerAccountId === owner) {
            view.generation = binding.generation
            break
          }
          await new Promise(resolve => setTimeout(resolve, 35))
        }
        if (!view.generation) throw Error('项目编辑器尚未就绪。')
      }
      signal.throwIfAborted()
      if (!owner || integrationOwner() !== owner || mainWindow !== window) throw Error('EWork 账号或窗口已切换。')
      if (command.operation === 'create' && command.app === 'presentation' && command.title && view.sessionId && view.generation) {
        presentation.createAthenaPresentation(view.sessionId, view.generation, owner, command.title, signal, authored)
      }
      if (command.operation === 'create' && command.app === 'spreadsheet' && command.title && view.sessionId && view.generation) {
        spreadsheet.createAthenaWorkbook(view.sessionId, view.generation, owner, command.title, signal)
      }
      athenaView = view
      athenaWindow = window
      return view
    },
    isWorkspaceCurrent: visibleAthenaView,
    async work(turn) {
      const signal = turn.signal
      const generation = accountService?.generation
      const check = () => {
        signal.throwIfAborted()
        if (!turn.isCurrent() || !accountService?.authenticated ||
            generation !== accountService.generation || integrationOwner() !== turn.owner) throw Error('当前聊天任务的授权已结束。')
      }
      const task = turn.text.trim().replace(workRequest, '').trim()
      if (!task) return { text: '请在「用工作模式」后填写要执行的任务。', files: [],
        ...(turn.group && { groupWorkResult: { completed: false } }) }
      check()
      const path = join(app.getPath('userData'), 'assistant-workspaces', createHash('sha256').update(turn.owner).digest('hex'))
      const outputFolder = '交付-' + turn.id
      await mkdir(join(path, outputFolder), { recursive: true, mode: 0o700 })
      const workspaceRoot = await realpath(path)
      check()
      const { workspace, created } = await taskRpc<{ workspace: { workspaceId: string }; created: boolean }>('workspace.create', { path }, undefined, signal)
      check()
      if (created) await taskRpc('workspace.rename', { workspaceId: workspace.workspaceId, title: '来自聊天的工作' }, undefined, signal)
      const memorySessionId = turn.group && turn.groupMemory
        ? 'athena-work-' + createHash('sha256').update(randomUUID()).digest('hex') : undefined
      if (memorySessionId) assistantMemories.bindWork(turn.sessionId, memorySessionId)
      const inputs: Array<{ path: string; name: string; mime: string }> = []
      if (turn.files.length) {
        const inputFolder = '素材-' + turn.id
        await mkdir(join(path, inputFolder), { mode: 0o700 })
        for (const { attachment, bytes } of turn.files) {
          check()
          const name = attachment.name.replace(/[\\/:*?"<>|\p{Cc}]/gu, '_').replace(/^\.+/u, '').slice(0, 100) || '附件'
          const relative = inputFolder + '/' + (inputs.length + 1) + '-' + name
          await writeFile(join(path, relative), bytes, { flag: 'wx', mode: 0o600, signal })
          inputs.push({ path: relative, name: attachment.name, mime: attachment.mime })
        }
      }
      const reference = [turn.source, inputs.length && '本轮可读取的附件 ' + JSON.stringify(inputs)].filter(Boolean).join('\n')
      const result = await runAssistantWork(taskRpc, workspace.workspaceId, task, check, signal, turn.progress,
        { outputFolder, sessionId: memorySessionId, model: turn.model,
          ...(!turn.group && turn.workRevision && { revision: turn.workRevision, finalize: turn.finalizeWork,
            async prepareRevision(revision) {
              check()
              const folder = '交付-' + revision.id
              await mkdir(join(workspaceRoot, folder), { recursive: true, mode: 0o700 })
              return folder
            } }),
          bindGroupContext: (sessionId, requestId, revisedFolder) => {
            check()
            const revisedReference = revisedFolder
              ? [reference, '原始任务：' + task, '本轮用户消息为最新要求。'].filter(Boolean).join('\n') : reference
            return athena!.bindGroupWorkContext(requestId, {
              owner: turn.owner, workspaceId: workspace.workspaceId, skillIds: turn.skillIds,
              sessionId, outputFolder: revisedFolder ?? outputFolder, reference: revisedReference, isCurrent: turn.isCurrent, signal,
              ...(turn.group ? { readHistory: turn.readGroupHistory } : { privateProfile: turn.profile ?? { name: 'Athena', persona: '' } })
            })
          }
        })
      check()
      const root = join(workspaceRoot, result.outputFolder ?? outputFolder)
      const { files, omitted } = result.completed ? await readAssistantDeliverables(root, check) : { files: [], omitted: false }
      const delivery = settleGroupWork(result.revision?.text ?? task, result, files, omitted,
        !!result.revision && (classifyResearchCreationRequest(task, 'file') || requestedVideo(task)))
      if (turn.group) return delivery
      return { files: delivery.files, text: delivery.groupWorkResult.completed
        ? '工作已完成。' + (delivery.files.length ? '\n' + delivery.text : '') + '\n\n' + result.text
        : delivery.text }
    },
    async groupPresentation(input, check) {
      const deck = assistantPresentation(input)
      check()
      const bytes = await renderPresentationArchive(deck, 'pptx')
      check()
      return packageAttachment(deck.title.replace(/[\/:*?"<>|\p{Cc}]/gu, ' ').slice(0, 110) + '.pptx', bytes)
    },
    groupSchedule(input, assertCurrent, signal) {
      if (!saveGroupSchedule) throw Error('定时任务服务尚未就绪。')
      return saveGroupSchedule(input, assertCurrent, signal)
    },
    scheduleMessage(input, assertCurrent, signal) {
      if (!saveMessagingSchedule) throw Error('定时任务服务尚未就绪。')
      return saveMessagingSchedule(input, assertCurrent, signal)
    },
    async workspace(view, action, turn, signal) {
      if (view.app === 'presentation' && view.generation) {
        await athenaNavigate({ operation: 'flush', app: 'presentation', from: view }, AbortSignal.any([signal, AbortSignal.timeout(7000)]))
      }
      if (!visibleAthenaView(view, turn.owner)) throw Error('当前工作区已变化。')
      if (view.generation) return clientCapabilities.athenaWorkspace(view, action, turn, signal)
      const writable = allowsAthenaApp(turn.text, view.app, 'write', turn.primary && turn.ownerApps)
      const management = clientCapabilities.athenaManagement(view, turn,
        () => turn.isCurrent() && visibleAthenaView(view, turn.owner), signal)
      if (management && action.operation === 'execute' &&
          management.capabilities.some(entry => entry.id === action.capability)) return management.execute(action)
      if (view.app === 'knowledge') {
        const context = { owner: turn.owner, sessionId: turn.sessionId, documentId: turn.sessionId, mode: 'knowledge' as const,
          editable: writable, selectedBlockIds: [] }
        const registry = createClientCapabilityRegistry(knowledgeCapabilityHandlers(knowledge, knowledgeShared, knowledgeContent,
          knowledgeView, () => visibleAthenaView(view, turn.owner), knowledgeSearch))
        if (action.operation === 'catalog') return { mode: 'knowledge', capabilities: registry.catalog(context).filter(item => item.available) }
        if (action.capability.startsWith('knowledge.')) return registry.execute(action as CapabilityCall, context, signal)
      }
      const capability = (id: string, description: string, properties: Record<string, unknown> = {}, required: string[] = []) =>
        ({ id, description, parameters: { type: 'object', properties, required, additionalProperties: false } })
      if (view.app === 'image-factory') {
        if (action.operation === 'catalog') return { mode: view.app, capabilities: [capability('image.tabs.list', '列出当前账号图像应用的项目。')],
          guidance: '实际生成请使用 image_generate 或 video_generate，复用聊天图片先用 images。' }
        if (action.capability === 'image.tabs.list' && !Object.keys(action.arguments).length) {
          const data = await factoryCanvases.readTabs()
          if (!visibleAthenaView(view, turn.owner)) throw Error('图像应用已切换。')
          return { status: 'succeeded', data }
        }
      }
      if (view.app === 'plugin' && integrationService) {
        if (action.operation === 'catalog') return { mode: view.app, capabilities: [
          ...(management?.capabilities ?? []), capability('plugins.list', '查看当前账号和客户端内置插件的名称、版本及状态。')] }
        if (action.capability === 'plugins.list' && !Object.keys(action.arguments).length) {
          const plugins = Object.values(integrationService.store.snapshot().plugins)
            .filter(item => item.owner === 'bundled' || item.ownerAccountId === turn.owner).slice(0, 50)
            .map(({ name, version, enabled, installState }) => ({ name, version, enabled, installState }))
          return { status: 'succeeded', data: plugins }
        }
      }
      if (view.app === 'app-factory' && athenaFactory) {
        if (action.operation === 'catalog') return { mode: view.app, capabilities: [capability('factory.drafts.list', '列出当前账号的应用项目。'),
          ...(writable ? [capability('factory.drafts.create', '保存新的应用草稿，包含可在应用工厂预览的完整单文件 HTML。',
            { name: { type: 'string' }, description: { type: 'string' }, html: { type: 'string' } }, ['name', 'html'])] : [])] }
        if (action.capability === 'factory.drafts.list' && !Object.keys(action.arguments).length)
          return { status: 'succeeded', data: athenaFactory.athenaDrafts() }
        if (writable && action.capability === 'factory.drafts.create')
          return { status: 'succeeded', message: '应用草稿已保存。', data: athenaFactory.createAthenaDraft(action.arguments) }
      }
      if (view.app === 'scheduled') {
        const sessionId = 'athena-watch-' + createHash('sha256').update(turn.owner).digest('hex')
        if (action.operation === 'catalog') return { mode: view.app, capabilities: [...(management?.capabilities ?? []),
          capability('scheduled.watch.list', '列出此账号从 Athena 创建的行情提醒。'),
          ...(writable ? [capability('scheduled.watch.create', '按用户明确给出的沪深证券代码、涨跌幅阈值和检查间隔创建行情提醒。',
            { symbols: { type: 'array', items: { type: 'string' } }, thresholdPercent: { type: 'number' }, intervalMinutes: { type: 'integer' }, title: { type: 'string' } },
            ['symbols', 'thresholdPercent'])] : [])] }
        if (action.capability === 'scheduled.watch.list' && !Object.keys(action.arguments).length)
          return { status: 'succeeded', data: await scheduledTaskRequest({ sessionId, action: 'list' }) }
        if (writable && action.capability === 'scheduled.watch.create') {
          const { symbols, thresholdPercent, intervalMinutes, title } = action.arguments
          const data = await scheduledTaskRequest({ action: 'create', sessionId, humanRequest: turn.text,
            requestId: turn.id + ':' + action.requestId, symbols, thresholdPercent, intervalMinutes, title })
          return { status: 'succeeded', data }
        }
      }
      if (view.app === 'browser' && browserApp.isActive()) {
        if (action.operation === 'catalog') return { mode: 'browser', capabilities: [
          { id: 'browser.inspect', description: '查看当前公开网页正文及页面信息。', parameters: { type: 'object', additionalProperties: false } },
          ...(writable ? [{ id: 'browser.bookmark', description: '收藏当前普通网页。', parameters: { type: 'object', additionalProperties: false } }] : [])
        ] }
        const { tabs, activeId } = browserApp.snapshot()
        const tab = tabs.find(item => item.id === activeId)
        if (!tab || tab.private || !/^https?:\/\//iu.test(tab.url) || Object.keys(action.arguments).length) throw Error('当前网页不可操作。')
        if (action.capability === 'browser.inspect') {
          const data = await browserApp.request('context', {})
          if (!visibleAthenaView(view, turn.owner)) throw Error('当前浏览器已变化。')
          return { status: 'succeeded', data }
        }
        if (writable && action.capability === 'browser.bookmark') {
          await browserApp.request('bookmark', { url: tab.url, title: tab.title })
          return { status: 'succeeded', message: '已收藏当前网页。' }
        }
      }
      if (action.operation === 'catalog') return { mode: view.app, capabilities: [],
        guidance: turn.ownerApps && turn.groupTools?.includes('computer_use')
          ? '当前页面没有专用接口。仅用 computer_use 核对并操作用户指定的可见控件，核实结果后反馈。'
          : '当前仅确认已打开应用入口。文档操作需先 use 或 create 进入具体项目。其他操作需要相应工具回执，不能将打开视为已完成。' }
      throw Error('当前应用没有这项读写能力。')
    },
    async insertImage(view, file, page, turn, signal) {
      if (!view.sessionId || !view.generation) throw Error('请先打开或新建演示文稿。')
      await athenaNavigate({ operation: 'flush', app: 'presentation', from: view }, AbortSignal.any([signal, AbortSignal.timeout(7000)]))
      if (!visibleAthenaView(view, turn.owner)) throw Error('当前演示文稿已切换。')
      const receipt = presentation.insertAthenaImage(view.sessionId, view.generation, turn.owner, { mime: file.attachment.mime, bytes: file.bytes }, page, signal)
      clientCapabilities.refreshAthenaPresentation(view, turn, receipt.data.documentId)
      return receipt
    },
    finish(turn) { clientCapabilities.finishAthenaTurn(turn.id, turn.owner) }
  })
  const disposeMessaging = registerMessaging({
    ipcMain, account: accountService, athena, assistantMemories, root: join(app.getPath('userData'), 'messaging'), getWindow: () => mainWindow,
    legacyVoice(accountId) {
      const owner = factoryProfile()
      if (!owner || accountId !== accountService?.accountId) return
      try { return athenaFactory?.officeStore().audio(owner)?.voice } catch { return }
    },
    async readKnowledgeAttachment(id, signal) {
      if (id.length === 32) {
        const { document, data } = await knowledgeShared.read(id, AbortSignal.any([signal, AbortSignal.timeout(20_000)]))
        return packageAttachment(document.name, data)
      }
      const { document, path } = await knowledge.file(id)
      signal.throwIfAborted()
      return readAttachment(path, document.name)
    },
    unreadChanged(count) { messageUnread = count; refreshMenuBarBadge() },
    receivedAnnouncement(accountId, talk) {
      const title = harnessLocale() === 'en' ? 'Fangda Theater' : '方达剧院 · ' + talkLabels[talk.kind]
      const target = { accountId, notificationId: talkKey(talk) }
      centerNotifications.show(title, talk.title + ' · ' + talkTime(talk) + ' (UTC+8)', () => openNotificationCenter(target))
    },
    received: ({ accountId, count, title, message }) => {
      const english = harnessLocale() === 'en'
      const fallback = english ? 'New message' : '新消息'
      const preview = message.text.trim().replace(/\s+/g, ' ').slice(0, 160) || message.attachments[0]?.name || fallback
      const sender = message.roomId ? `${message.senderName}${english ? ': ' : '：'}` : ''
      const unread = count > 1 ? (english ? `${count} new messages · ` : `${count} 条新消息 · `) : ''
      const generation = accountService?.generation
      const target: MessagingNotificationTarget = { accountId, conversationId: message.conversationId }
      const currentAccount = () => accountService?.authenticated && accountService.accountId === accountId && accountService.generation === generation
      messagingNotifications.show(title || fallback, unread + sender + preview, async () => {
        if (!currentAccount()) return
        const window = await revealNotificationWindow()
        if (currentAccount() && window && !window.isDestroyed() && !window.webContents.isDestroyed())
          window.webContents.send(MESSAGING_OPEN_CONVERSATION, target)
      })
    }
  })
  messagingService = disposeMessaging.service
  messagingPreview = disposeMessaging.preview
  const prepareMessagingNotifications = () => {
    if (process.platform !== 'darwin' || !accountService?.authenticated) return
    // Electron initializes the macOS permission request when it first creates
    // the presenter. Do this at sign-in so the first message isn't racing it.
    try { Notification.isSupported() }
    catch (error) { console.warn('[desktop-notification] native initialization failed', error) }
  }
  prepareMessagingNotifications()
  const unsubscribeMessagingNotifications = accountService.subscribeSessionChanged(() => {
    messagingNotifications.clear()
    centerNotifications.clear()
    centerUnread = 0
    menuBar?.resetTasks()
    refreshMenuBarBadge()
    prepareMessagingNotifications()
  })
  onServiceQuit(() => {
    unsubscribeMessagingNotifications()
    messagingNotifications.clear()
    centerNotifications.clear()
    updateNotifications.clear()
    menuBar?.dispose()
    menuBar = undefined
    disposeMessaging()
  })
  const collaborationClient=new CollaborationClient(accountService, { origin: acceptanceOrigin })
  knowledgeShared = new KnowledgeSharing({ client: collaborationClient, authenticated: () => accountService?.authenticated === true })
  const knowledgePreviewCache = await mkdtemp(join(tmpdir(), 'ework-knowledge-preview-'))
  knowledgeFilePreview = new KnowledgeFilePreview(knowledgePreviewCache, knowledgeIdentity, knowledge, knowledgeShared)
  void knowledge.syncTownUploads()
  accountService.subscribeSessionChanged(() => {
    void knowledge.syncTownUploads()
    canvasActions.resetResident()
    knowledgeFilePreview?.reset()
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('knowledge:account-changed')
  })
  app.once('will-quit', () => { void rm(knowledgePreviewCache, { recursive: true, force: true }).catch(() => {}) })
  const boardsToken=randomUUID()
  researchBoardIntegration=new ResearchBoardIntegration({root:join(app.getPath('userData'),'research-board-runtime'),storage:researchCanvasStorage,registry:researchFilePreviewRegistry,clipboard:()=>researchClipboardService,client:collaborationClient,service:()=>researchBoardsService!,runtimeUrl:()=>runtime?.snapshot().url,runtimeToken:boardsToken,revealFile:target=>shell.showItemInFolder(target),invalidate:id=>researchContextBridge?.invalidateSession(id)})
  researchBoardsService = new ResearchBoardsService({
    store: boardsStore,
    storage: researchCanvasStorage,
    account: accountService,
    client: collaborationClient,
    hooks: researchBoardIntegration.hooks,
    receivedNotification: (accountId, notice) => {
      const { title, body } = notificationBannerText(notice, harnessLocale() === 'en')
      centerNotifications.show(title, body, () => openNotificationCenter({ accountId, notificationId: notice.notificationId }))
    }
  })
  disposeResearchBoardsHandlers = registerResearchBoardsHandlers({
    ipcMain,
    getMainWindow: () => mainWindow,
    service: researchBoardsService
  })
  researchBoardsService.subscribe(event => {
    if (event.type === 'state') {
      centerUnread = event.state.account.user ? event.state.notifications.unreadCount : 0
      refreshMenuBarBadge()
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('research:boards:event', event)
    }
  })
  void researchBoardsService.start().catch(error =>
    console.warn('[research-boards] unable to start collaboration', error)
  )
  const accountAvatars = new AccountAvatars(join(app.getPath('userData'), 'accounts', 'avatars'), accountService,
    new MessagingCloud(accountService.messagingRequest.bind(accountService)))
  registerTrustedMainWindowHandler(ipcMain, 'account:invoke', () => mainWindow, async (_event, action: string, input: unknown) => {
    if (isAccountAvatarAction(action)) return accountAvatars.invoke(action, input)
    const account = accountService!
    const generation = account.generation
    const result = await account.invoke(action, input)
    if (generation !== account.generation) {
      try {
        await syncHostedModels(AbortSignal.timeout(12_000))
      } catch {
        // The runtime's catalog poll will recover if its server is restarting.
      }
    }
    return result
  })
  createWindow()
  desktopComputer = createComputerCandidates({
    onActiveChanged: active => {
      if (process.platform === 'win32' && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(desktopComputerActivityChannel, active)
      }
    }
  })
  const computerUseExecutables = computerUseExecutableMap(desktopResourcePath('native'))
  const browserApp = registerBrowserApp({
  runtimeUrl: () => runtime?.snapshot().url,ipcMain,getMainWindow:()=>mainWindow,root:join(app.getPath('userData'),'browser-app'),materialDirectory:async sessionId=>{const root=await new HarnessWorkspaceFileResolver(join(app.getPath('userData'),'harness')).resolveRoot(sessionId);if(!root)throw Error('会话工作区不可用。');return join(root,'浏览器工作材料')}})
  const conversationBrowser = registerConversationBrowser({ipcMain,getMainWindow:()=>mainWindow,locale:harnessLocale})
  const taskRpc = harnessRpc(() => runtime?.snapshot().url)
  ipcMain.removeHandler('conversation:retry-session-read')
  registerTrustedMainWindowHandler(ipcMain, 'conversation:retry-session-read', () => mainWindow, async (event, method: unknown, id: unknown) => {
    const owner = integrationOwner(), base = runtime?.snapshot().url
    if (!base || !event.senderFrame || new URL(event.senderFrame.url).origin !== new URL(base).origin)
      throw Error('会话服务尚未就绪。')
    const value = await retrySessionRead(taskRpc, method, id)
    assertTrustedMainWindowEvent(event, mainWindow)
    if (integrationOwner() !== owner || runtime?.snapshot().url !== base) throw Error('会话环境已变化。')
    return value
  })
  const commandPanel = registerCommandPanel(() => mainWindow, researchVoiceController, taskRpc, integrationOwner,
    async signal => {
      if (!accountService?.accountId) return 'inactive'
      // A stopped command should not wait behind the shared catalog fetch.
      let abort!: () => void
      const stopped = new Promise<never>((_, reject) => {
        abort = () => reject(signal.reason)
        signal.addEventListener('abort', abort, {once:true})
      })
      const status = await Promise.race([accountService.hostedCatalogStatus(), stopped])
        .finally(() => signal.removeEventListener('abort', abort))
      signal.throwIfAborted()
      if (status.catalogStatus === 'ready' || status.catalogStatus === 'stale') await syncHostedModels(signal)
      return status.catalogStatus
    }, {
      warm() {
        if (!integrationService || process.platform !== 'darwin') return
        try {
          integrationService.assertComputerUseAccess({ownerAccountId: integrationOwner(), runtimeEpoch: integrationService.runtimeEpoch})
          desktopComputer?.warmCommand()
        } catch { /* disabled or still starting */ }
      },
      cool() { desktopComputer?.coolCommand() }
    }, async (prompt,signal) => {
      const account = accountService
      if (!account?.accountId) return ''
      const model = await account.factoryAiModel(signal)
      return (await account.completeFactoryAi(prompt,model,signal)).text
    },createWorkHost({
      capabilities:clientCapabilities,undoPresentation:presentation.undoSiren,
      model:async(prompt,signal)=>{
        if(!accountService?.accountId)throw Error('请先登录后再使用 Siren 编辑文档')
        return accountService.completeSirenWork(prompt,signal)
      }
    }))
  localSearchRuntime = await startLocalSearchRuntime({
    createWindow: createLocalSearchWindow,
    searchHosted: (query, maxResults, signal) => accountService!.searchHosted(query, maxResults, signal),
    readPage: readBrowserPage,
    browserUse: (input, signal) => {
      const { sessionId } = input as { sessionId?: unknown }
      if (typeof sessionId === 'string' && sessionId.startsWith('athena-'))
        return athena!.groupBrowser(input, signal, browserApp)
      return routeBrowserUse(input, signal, browserApp, (value, abort) => conversationBrowser.run(value, abort))
    },
    computerUse: (input, signal) => {
      if (!integrationService) throw Error('Computer Use 插件服务不可用')
      integrationService.assertComputerUseAccess(input)
      const { agentSessionId, op } = input as { agentSessionId?: unknown; op?: string }
      if (op !== 'release' && isGroupScheduledSession(agentSessionId))
        throw Error('定时任务需要本机前台操作时，请在群聊里重新 @ 自己的智能体。')
      if (op !== 'release' && typeof agentSessionId === 'string' && agentSessionId.startsWith('quick-command-'))
        return commandPanel.runTool(agentSessionId, signal, input, (current, pinned) => desktopComputer!.run(pinned, current))
      return desktopComputer!.run(input, athena!.groupComputerSignal(input, signal))
    }
  })
  // Integrations are isolated from core startup: a damaged registry must never hide conversations.
  let scheduledStoreForIntegrations: TaskStore | undefined
  const knowledgeWorkspaceFiles = new HarnessWorkspaceFileResolver(dshHome)
  registerTrustedMainWindowHandler(ipcMain, 'research:preview:admit-knowledge', () => mainWindow, (_event, input) =>
    admitKnowledgeResearchFile(input, {
      registry: researchFilePreviewRegistry!,
      read: id => id.length === 32 ? knowledgeShared.read(id, AbortSignal.timeout(20_000)) : knowledge.file(id),
      directory: async sessionId => {
        const existing = researchBoardsService?.getSnapshot().favorites.find(f => f.sessionId === sessionId)?.cwd ??
          await knowledgeWorkspaceFiles.resolveRoot(sessionId)
        if (existing) return existing
        const result = await researchBoardsService?.invoke('local.directory', { mode: 'ensure', sessionId })
        const path = result?.ok && (result.value as { path?: string })?.path
        if (!path || !isAbsolute(path)) throw Error('画板目录尚未就绪，请稍后重试。')
        return path
      },
      guard: sessionId => {
        const initial = clientCapabilities.currentVisibleContext('document'), { owner, generation } = knowledgeIdentity()
        const boardScope = researchBoardsService?.fileImportScope(sessionId)
        return () => {
          const visible = clientCapabilities.currentVisibleContext('document'), account = knowledgeIdentity()
          if (!initial || !visible || initial.generation !== visible.generation || visible.sessionId !== sessionId ||
              visible.mode !== 'research' || visible.ownerAccountId !== owner || account.owner !== owner || account.generation !== generation ||
              researchBoardsService?.fileImportScope(sessionId) !== boardScope) throw Error('画布或账号已切换，请重新拖入。')
        }
      }
    }))
  const retainKnowledgeCopy = knowledgeCopyRetention(() => runtime?.snapshot().url, id => {
    const mode = researchCanvasStorage.getItem('ework.session.view.v1:' + id), owner = integrationOwner()
    if (owner && (mode === 'notes' || mode === 'spreadsheet' || mode === 'presentation'))
      return {mode:mode === 'notes' ? 'note' : mode, owner}
  })
  const knowledgeSessionEvidence = (owner: string, id: string, mode: KnowledgeSessionMode) => {
    let hasContent = false
    try {
      const shared = researchBoardsService?.isSharedSession(id)
      if (mode === 'research') {
        const canvas = shared ? researchBoardsService!.readSharedCanvas(id)
          : readStoredResearchCanvas({ getItem: key => researchCanvasStorage.peekItem(key) }, id)
        hasContent = researchHasContent(canvas)
      } else if (!shared) {
        hasContent = mode === 'notes' ? calendarNotes.hasContent(owner, id)
          : knowledgeWorkbooks.hasContent({ owner, sessionId: id })
      }
    } catch { /* Unavailable or corrupt sessions stay out of the directory. */ }
    return { id, hasContent }
  }
  const sessionCatalog = (profile: string, owner: string, active: string, check: () => void) => {
    return theaterSessions({
      rpc: taskRpc,
      allowed: id => !isScheduledSession(id),
      access: officeSessions, office: athenaFactory?.officeStore(),
      project: (profile, id) => athenaFactory?.conversationLocation(profile, id)?.projectId,
      view: id => researchCanvasStorage.peekItem('ework.session.view.v1:' + id),
      notes: calendarNotes, sheets: knowledgeWorkbooks, decks: presentationStore, images: factoryCanvases,
      shared: id => !!researchBoardsService?.isSharedSession(id),
      hasResearch: id => researchBoardsService?.isSharedSession(id)
        ? knowledgeSessionEvidence(owner, id, 'research').hasContent
        : ['artifacts', 'files'].some(kind => (researchCanvasStorage.peekItem('sherlock.research.canvas.' + kind + '.v1:' + id)?.length ?? 0) > 2),
      research: id => {
        const shared = researchBoardsService?.isSharedSession(id)
        const canvas = shared ? researchBoardsService!.readSharedCanvas(id)
          : readStoredResearchCanvas({ getItem: key => researchCanvasStorage.peekItem(key) }, id)
        const prefix = shared ? 'ework.research.shared-grid.v1:' : 'ework.research.grid.v1:'
        return {
          ...canvas,
          grid: suffix => researchCanvasStorage.peekItem(prefix + id + suffix),
          calendar: shared ? undefined : nodeId => calendarStore.list({ sessionId: id, nodeId }).events,
          attachment: shared ? undefined : async (nodeId, authorizationId) =>
            researchFilePreviewRegistry?.resolveExportSource({ sessionId: id, nodeId, authorizationId }) ?? null,
          authorize: shared ? () => {
            if (!researchBoardsService?.isSharedSession(id)) throw Error('共享看板已关闭。')
            researchBoardsService.authorizeCanvasUse(id, false)
          } : undefined,
        }
      },
      pdf: deck => renderPresentationArchive(deck, 'pdf')
    }, { profile, owner, active, check })
  }
  registerTrustedMainWindowHandler(ipcMain, 'app-factory:theater-sessions', () => mainWindow,
    async (_event, profile: string, active: string, source) => {
      const { owner, generation } = knowledgeIdentity()
      const check = () => {
        if (!profile || profile !== factoryProfile() || owner !== knowledgeIdentity().owner || generation !== knowledgeIdentity().generation)
          throw Error('当前账号已切换，请重新进入方达剧院。')
      }
      check()
      if (typeof active !== 'string' || !historySessionId.test(active) || source !== undefined &&
          (!source || typeof source.id !== 'string' || !historySessionId.test(source.id) || typeof source.kind !== 'string'))
        throw Error('会话标识无效。')
      const sessions = sessionCatalog(profile, owner, active, check)
      const result = source === undefined ? await sessions.catalog() : await sessions.read(source)
      check()
      return result
    })
  // Project membership includes explicitly created blank documents. Keep
  // the content-only check below separate for export and content indicators.
  registerTrustedMainWindowHandler(ipcMain, 'workspace-views:sidebar', () => mainWindow, async (_event, app, ids) => {
    const view = app === 'note' ? 'notes' : app
    if ((!workspaceContentViews.includes(view) && !isFactoryAppId(app)) ||
        !Array.isArray(ids) || ids.length > 48 || ids.some(id => !id || !validCanvasScope(id))) return []
    const identity = knowledgeIdentity()
    const profile = isFactoryAppId(app) && integrationOwner() ? createHash('sha256').update(identity.owner).digest('hex') : null
    const populated = ids.filter(id => {
      try {
        if (isFactoryAppId(app)) return profile && athenaFactory?.conversationLocation(profile, id)?.projectId === app
        if (view === 'image-factory') return factoryCanvases.hasSavedCanvas(id)
        if (view === 'presentation' || view === 'spreadsheet' || view === 'notes')
          return officeSessions.hasDocument(id, view === 'notes' ? 'note' : view)
        if (view === 'research' && researchCanvasStorage.peekItem('sherlock.research.session-engaged.v1:' + id) === '1') return true
        return knowledgeSessionEvidence(identity.owner, id, view).hasContent
      } catch { return false }
    })
    return identity.generation === knowledgeIdentity().generation ? populated : []
  })
  registerTrustedMainWindowHandler(ipcMain, 'workspace-views:content', () => mainWindow, async (_event, scope, views) => {
    if (!validCanvasScope(scope) || !Array.isArray(views) || views.length > workspaceContentViews.length ||
      views.some(view => !workspaceContentViews.includes(view))) throw Error('应用内容状态请求无效。')
    const identity = knowledgeIdentity()
    const populated = await Promise.all(workspaceContentViews.filter(view => views.includes(view)).map(async view => {
      if (view === 'presentation') return scope && presentationStore.recent({owner:integrationOwner()||'local',sessionId:scope}).length ? view : undefined
      if (view === 'image-factory') {
        return scope && await factoryCanvases.hasEditedCanvas(scope).catch(() => false) ? view : undefined
      }
      return scope && knowledgeSessionEvidence(identity.owner, scope, view).hasContent ? view : undefined
    }))
    if (knowledgeIdentity().generation !== identity.generation) return []
    return populated.filter(view => view !== undefined)
  })
  const recoverKnowledgeCopies = async (url: string) => {
    const { owner, generation } = knowledgeIdentity()
    await retainExistingKnowledgeCopies({
      rpc: taskRpc, retain: retainKnowledgeCopy,
      getMode: id => researchCanvasStorage.peekItem('ework.session.view.v1:' + id),
      hasContent: (id, mode) => !researchBoardsService?.isSharedSession(id) && knowledgeSessionEvidence(owner, id, mode).hasContent,
      check: () => runtime?.snapshot().url === url && knowledgeIdentity().generation === generation
    }).catch(error => console.warn('[knowledge] unable to check saved copies', error))
  }
  installCloudKnowledgeIpc({ account: accountService, window: () => mainWindow, content: knowledgeContent, filePreview: knowledgeFilePreview })
  installKnowledgeIpc({
    store: knowledge, sharing: knowledgeShared, content: knowledgeContent, window: () => mainWindow,
    identity: knowledgeIdentity, filePreview: knowledgeFilePreview, imageCanvases: factoryCanvases,
    messagingPreview: {
      preview: disposeMessaging.preview,
      download: id => disposeMessaging.service.request({ action: 'save-attachment', attachmentId: id })
    },
    copySession: createKnowledgeSessionCopier({
      rpc: taskRpc, retain: retainKnowledgeCopy, notes: calendarNotes, workbooks: knowledgeWorkbooks, research: researchCanvasStorage,
      canvases: factoryCanvases, presentations: presentationStore,
      fallbackWorkspacePath: join(app.getPath('userData'), 'knowledge-workspaces', '知识库副本')
    }),
    sessionEvidence: knowledgeSessionEvidence,
    sessionSnapshot: async (owner, id, mode, displayTitle, check) => {
      const catalog = await taskRpc<{ items: SessionSummary[] }>('session.list', {})
      check()
      const session = catalog.items.find(item => item.sessionId === id && !item.parentSessionId && item.origin !== 'subagent')
      if (!session || isScheduledSession(id)) throw Error('只能共享当前工作区的会话。')
      const projectedTitle = session.projections?.values.title
      const title = typeof projectedTitle === 'string' && projectedTitle.trim() ? projectedTitle : displayTitle
      const shared = researchBoardsService?.isSharedSession(id)
      if (shared) {
        const binding = researchBoardsService?.getBinding(id)
        if (mode !== 'research' || !binding ||
            researchBoardsService?.taskAuthority(owner, binding.boardId).snapshot.board.role !== 'owner') {
          throw Error('只有研究看板所有者可以发布快照。')
        }
      }
      if (mode === 'notes') return createKnowledgeSessionSnapshot({ mode, note: calendarNotes.load(owner, id).saved }, title)
      if (mode === 'spreadsheet') return createKnowledgeSessionSnapshot({ mode, workbook: knowledgeWorkbooks.workbookWithContent({ owner, sessionId: id }) }, title)
      const canvas = shared ? researchBoardsService!.readSharedCanvas(id)
        : readStoredResearchCanvas({ getItem: key => researchCanvasStorage.peekItem(key) }, id)
      return createKnowledgeSessionSnapshot({ mode, canvas, readLayout: (prefix, suffix) =>
        (shared && prefix === 'ework.research.grid.v1:' ? researchCanvasStorage.peekItem('ework.research.shared-grid.v1:' + id + suffix) : null) ??
        researchCanvasStorage.peekItem(prefix + id + suffix)
      }, title)
    },
    generatedWorkspace: sessionId => researchBoardsService?.isSharedSession(sessionId) || isScheduledSession(sessionId)
      ? Promise.resolve(null) : knowledgeWorkspaceFiles.resolveRoot(sessionId)
  })
  try {
    memoryService = await MemoryService.open({
      root: join(app.getPath('userData'), 'memory'), encryption: safeStorage,
      owner: () => integrationOwner() || 'local',
      cloudMemory: (owner,query,remember) => accountService!.openVikingMemory(owner,query,remember),
      captureCloudMemory: process.env.EWORK_OPENVIKING_AUTO_CAPTURE === '1'
        ? (owner, evidence) => accountService!.captureOpenVikingMemory(owner, evidence) : undefined,
      isShared: id => researchBoardsService?.isSharedSession(id) === true,
      workspaceRoot: id => new HarnessWorkspaceFileResolver(dshHome).resolveRoot(id),
      legacyRoot: join(dshHome, 'memories'),
      semanticConfig: memoryEmbeddingConfig,
      changed: () => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('memory:changed') }
    })
    memoryEndpoint = await startMemoryBridge(memoryService, assistantMemories)
  } catch { console.error('[memory] 本地记忆暂不可用，原数据已保留') }
  registerMemoryIpc(ipcMain, () => mainWindow, memoryService ?? {request: async () => { throw Error('本地记忆暂不可用，原数据已保留。') }})
  registerTrustedMainWindowHandler(ipcMain,'memory:open-directory',()=>mainWindow,async()=>{
    if(!memoryService)throw Error('记忆目录暂不可用。')
    const location=await memoryService.directory(),error=await shell.openPath(location.directory)
    if(error)throw Error('记忆目录暂时无法打开，请稍后重试。')
    return {ok:true}
  })
  registerTrustedMainWindowHandler(ipcMain, 'memory:open-source', () => mainWindow, async (_event, input) => {
    const source = input as import('../shared/memory').MemorySource
    if(!memoryService||typeof source?.sessionId!=='string'||typeof source.excerpt!=='string')throw Error('SOURCE_UNAVAILABLE')
    const snapshot=await memoryService.request({type:'snapshot'})
    if(!snapshot.rows.some(row=>row.sources.some(s=>s.sessionId===source.sessionId&&s.excerpt===source.excerpt&&s.seq===source.seq&&s.kind===source.kind&&s.noteId===source.noteId&&s.noteRevision===source.noteRevision&&s.messageId===source.messageId)))throw Error('SOURCE_UNAVAILABLE')
    if(source.kind==='note'){
      if(!source.noteId||!Number.isSafeInteger(source.noteRevision))throw Error('SOURCE_UNAVAILABLE')
      const note=calendarNotes.load(integrationOwner()||'local',source.sessionId).saved
      const blocks=(items:any[]):any[]=>items.flatMap(b=>[b,...blocks(b.children??[])])
      const block=blocks(note.blocks).find(b=>b.id===source.noteId)
      if(note.revision!==source.noteRevision||!block)throw Error('SOURCE_UNAVAILABLE')
    }else if(source.kind!=='conversation'||!Number.isSafeInteger(source.seq)&&!source.messageId)throw Error('SOURCE_UNAVAILABLE')
    const response=await taskRpc<{items:{sessionId:string}[]}>('session.list',{})
    if(!response.items.some(s=>s.sessionId===source.sessionId))throw Error('SOURCE_UNAVAILABLE')
    return {ok:true}
  })
  let noteComponentLibrary:Awaited<ReturnType<typeof installComponentLibrary>>
  const canReadNoteSession = (sessionId:string) => { try { if (researchBoardsService?.isSharedSession(sessionId)) researchBoardsService.readSharedCanvas(sessionId); return true } catch { return false } }
  const noteFiles = new NoteFiles({
    root:join(app.getPath('userData'),'workspace-notes','files'),registry:researchFilePreviewRegistry!,
    owner:()=>integrationOwner()||'local',canRead:canReadNoteSession,
    workspaceRoot:sessionId=>new HarnessWorkspaceFileResolver(join(app.getPath('userData'),'harness')).resolveRoot(sessionId),
    reveal:path=>shell.showItemInFolder(path),
    knowledge:{store:knowledge,sharing:knowledgeShared,generation:()=>knowledgeIdentity().generation}
  })
  registerPptxAnnotationHandlers({ ipcMain, getMainWindow: () => mainWindow, service: new PptxAnnotationService({
    root: join(app.getPath('userData'), 'pptx-annotations'), owner: () => integrationOwner() || 'local',
    presentationSkill: async id => integrationService?.getPresentationSkill(id) ?? null,
    resolveWorkspace: sessionId => canReadNoteSession(sessionId) ? new HarnessWorkspaceFileResolver(dshHome).resolveRoot(sessionId) : Promise.resolve(null),
    resolveAuthorizedSource: async (sessionId, source) => {
      if (!canReadNoteSession(sessionId)) return null
      if (source.kind === 'knowledge-file') return knowledgeFilePreview?.annotationSource(source.nodeId) ?? null
      if (source.kind === 'note-file') {
        const file = await noteFiles.reference(integrationOwner() || 'local', sessionId, { nodeId: source.nodeId, authorizationId: source.authorizationId })
        return { path: file.path, root: dirname(file.path) }
      }
      return researchFilePreviewRegistry!.resolvePptxEditIdentity({ sessionId, nodeId: source.nodeId, authorizationId: source.authorizationId })
    },
    previewSource: async (sessionId, source) => {
      if (!canReadNoteSession(sessionId)) return null
      if (source.kind === 'knowledge-file') {
        const result = await knowledgeFilePreview?.open(source.nodeId, sessionId)
        const file = await knowledgeFilePreview?.annotationSource(source.nodeId)
        return file && result?.kind === 'media' && result.editablePresentation
          ? { url: result.url, path: file.path } : null
      }
      const previewSessionId = source.kind === 'note-file'
        ? (await noteFiles.bind(integrationOwner() || 'local', sessionId, source)).previewSessionId
        : sessionId
      const preview = await researchFilePreviewRegistry!.restore({ sessionId: previewSessionId, nodeId: source.nodeId, authorizationId: source.authorizationId })
      if (!preview) return null
      const resolved = await researchFilePreviewRegistry!.resolvePptxEditSource(preview.url)
      return resolved ? { url: preview.url, path: resolved.path } : null
    },
    readHistory: async input => {
      const history = await taskRpc<{ events: Array<{ event: PptxAnnotationHistoryEvent }>; hasMore: boolean }>('session.history', input)
      return { events: history.events.map(item => item.event), hasMore: history.hasMore }
    },
  }) })
  const noteNativeMenu = new NoteNativeMenu({getWindow:()=>mainWindow,owner:()=>integrationOwner()||'local',canRead:canReadNoteSession})
  const componentExportFiles={
    showSaveDialog:async(options:Record<string,unknown>)=>{
      const window=mainWindow
      return !window||window.isDestroyed()?{canceled:true}:dialog.showSaveDialog(window,options as SaveDialogOptions)
    },
    writeFile:researchCanvasExportFileOperations().writeFile
  }
  const closeNotes = installNotesService({ ipcMain, assertAccess:id=>officeSessions.assert(id,'note'), getWindow: () => mainWindow, onDocumentAdapter:adapter=>{notesDocumentAdapter=adapter},
    root: join(app.getPath('userData'), 'workspace-notes'), owner: () => integrationOwner() || 'local',
    runtimeUrl: () => runtime?.snapshot().url, clipboard: () => researchClipboardService,
    canRead:canReadNoteSession,canWrite:sessionId=>!researchBoardsService?.isSharedSession(sessionId),canvasAvailable:sessionId=>canvasActions.isAvailable(sessionId),inspectCanvas:(sessionId,signal,args)=>canvasActions.execute({sessionId,method:'inspect',args:args??{}},signal),resetZoom:()=>executeDesktopMenuCommand('zoom-reset'),windowAction:clientWindowAction,nativeMenu:noteNativeMenu,library:()=>noteComponentLibrary,
    componentData:{request:(sessionId,args,control)=>{if(!noteComponentDataService)throw Error('组件数据刷新服务暂不可用。');return noteComponentDataService.request(sessionId,args,control)},visible:(sessionId,active)=>noteComponentDataService?.engine.setVisible(sessionId,active),reply:value=>noteComponentActions.respond(value)},
    captureSources:(sessionId,sources)=>{if(!researchContextBridge)throw Error('笔记资料服务暂不可用。');return researchContextBridge.captureSources(sessionId,sources)},
    files:noteFiles,exportFiles:componentExportFiles,documentContent:knowledgeContent
  })
  onServiceQuit(closeNotes.stop)
  app.once('will-quit', closeNotes)
  try {
    integrationService = await IntegrationService.open({
      root: join(app.getPath('userData'), 'integrations'), encryption: safeStorage,
      getOwnerId: integrationOwner, bundledCatalogRoot: desktopResourcePath('integration-catalog'),
      bundledSkillDirectory: bundledSkillDirectory(),
      bundledComputerUseRoot: computerUseExecutables ? join(app.getAppPath(), 'node_modules/dsh-integration-runtime') : undefined,
      onComputerUseRevoked: () => desktopComputer?.cancel(),
      bundledDatapro: { request: (body, signal) => accountService!.dataproMcpRequest(body, signal), authenticated: () => accountService!.authenticated },
      bundledTushare:{request:(body,signal)=>accountService!.tushareMcpRequest(body,signal),authenticated:()=>accountService!.authenticated},
      clientVersion: app.getVersion(),
      legacySkillRoots: legacySkillRoots({ userDataRoot: app.getPath('userData'), bundledSkillDirectory: bundledSkillDirectory() }),
      legacyConnectionSources: legacyConnectionSources({userDataRoot:app.getPath('userData')}),
      selectSkill: async () => {
        if (!mainWindow) return null
        const result = await dialog.showOpenDialog(mainWindow, { title: '导入技能', properties: ['openFile', 'openDirectory'], filters: [{ name: '技能定义', extensions: ['md'] }] })
        return result.canceled ? null : result.filePaths[0] ?? null
      },
      resolveContext: context => resolveIntegrationContext(context, {
        ownerId: integrationOwner(), tasks: [...(scheduledStoreForIntegrations?.list() ?? []),...(componentDataService?.contextTasks() ?? []),...(noteComponentDataService?.contextTasks() ?? [])],
        workspaces: async () => (await taskRpc('workspace.list', {})).items,
        sessions: async sessionId => (await taskRpc('session.list', { identitySessionId: sessionId })).items,
      }),
      approveWrite: async (_call, tool, connection) => {
        return maySkipGrantedToolPrompt(tool, connection)
      },
    })
    integrationService.providers['google-calendar'] = new GoogleCalendarAdapter(integrationService.vault, { openExternal: url => shell.openExternal(url) })
    integrationService.providers.notion = new NotionAdapter(integrationService.vault)
    void integrationService.scanLegacySkills()
  } catch (error) { console.error('[integrations] registry unavailable; preserving existing files', error instanceof IntegrationError ? error.code : 'STORAGE_UNAVAILABLE') }
  const unavailableIntegration = () => { throw new IntegrationError('STORAGE_UNAVAILABLE', '连接数据暂时不可用，原数据已保留，请检查日志') }
  registerIntegrationIpc(ipcMain, () => mainWindow, integrationService ?? { request: async () => unavailableIntegration() })
  integrationEndpoint = await startIntegrationBridge(integrationService ?? {
    runtimeSnapshot: () => ({ revision: 0, runtimeEpoch: 'unavailable', ownerAccountId: 'unavailable', connections: [], tools: [], skills: [], plugins: [] }),
    execute: async () => unavailableIntegration(), readSkill: async () => unavailableIntegration(),
  })
  stopIntegrationIdentity = accountService.subscribeSessionChanged(() => {
    commandPanel.close()
    memoryService?.rotateIdentity()
    knowledgeSearch?.reset()
    knowledgeEmbedding.close()
    knowledgeSearch?.schedule()
    noteNativeMenu.close()
    integrationService?.rotateIdentity()
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('integrations:identity-changed')
    void integrationService?.scanLegacySkills()
    if (accountService?.authenticated && !accountService.accountId) void accountService.invoke('me', undefined).catch(() => {})
    const snapshot = runtime?.snapshot()
    if (snapshot?.phase === 'ready' && snapshot.url) {
      void recoverKnowledgeCopies(snapshot.url)
      queueKnowledgeHistory()
    }
  })
  if (accountService.authenticated && !accountService.accountId) void accountService.invoke('me', undefined).catch(() => {})
  const dependencyIndex = integrationService ? new DependencyIndex(integrationService.store) : undefined
  runtime = new HarnessRuntime({
    startupProfile,
    dshEntryPath: dshEntryPath(),
    nodeExecutablePath: bundledNodePath(),
    nodeEntryPath: harnessNodeEntryPath(),
    dshPatchPath: desktopResourcePath('dsh-desktop.patch.yml'),
    bundledSkillDirectory: bundledSkillDirectory(),
    bundledWebSearchEntry: bundledWebSearchEntry(),
    bundledMarketInstallerEntry: bundledMarketInstallerEntry(),
    bundledResearchTaskEntry: bundledResearchTaskEntry(),
    bundledFundResearchEntry: bundledFundResearchEntry(),
    imageSubjectsBinary: process.platform !== 'darwin' ? undefined : app.isPackaged
      ? join(process.resourcesPath, 'native', 'sherlock-image-subjects')
      : join(app.getAppPath(), 'build/native/sherlock-image-subjects'),
    computerUseBinary: computerUseExecutables?.['builtin:computer-use-peekaboo'],
    computerUseExecutables,
    bundledIntegrationEntry: pathToFileURL(join(app.getAppPath(), 'node_modules/dsh-integration-runtime/index.js')).href,
    bundledMemoryEntry: pathToFileURL(join(app.getAppPath(), 'node_modules/dsh-memory-runtime/index.js')).href,
    memoryEndpoint,
    integrationEndpoint,
    accountEndpoint,
    localSearchUrl: localSearchRuntime.endpoint.url,
    localSearchToken: localSearchRuntime.endpoint.token,
    researchContext: {...researchContext,boardsToken},
    dshHome,
    logPath: join(app.getPath('logs'), 'harness.log'),
    launchProcess: (executablePath, args, options) => spawn(executablePath, args, options),
    onChanged: (snapshot) => {
      if (snapshot.phase === 'starting') integrationService?.rotateRuntime()
      if (snapshot.phase === 'ready' && snapshot.url) {
        void researchBoardsService?.installStarterBoard(launchDirectory)
        void openHarness(snapshot.url).catch(showUnexpectedError)
        void recoverKnowledgeCopies(snapshot.url)
        queueKnowledgeHistory()
      } else if (snapshot.phase === 'failed') {
        void showRuntimeFailure(snapshot)
      }
    }
  })
  const chatReviews=new ChatAppReviews((owner,id)=>{
    const visible=clientCapabilities.currentVisibleContext()
    if (visible?.mode==='conversation' && visible.sessionId===id && visible.ownerAccountId===navigationOwner() &&
        owner===factoryProfile() && !isScheduledSession(id) && !researchBoardsService?.isSharedSession(id) && canReadNoteSession(id))
      return visible.generation
  },(owner,id)=>{
    void factoryBundles?.releaseDraft(owner,id,session.defaultSession,mainWindow?.webContents)?.catch(()=>console.warn('无法清理临时应用预览。'))
  })
  onServiceQuit(()=>chatReviews.cancel())
  const digitalOffice = registerHarnessHandlers(researchCanvasStorage, factoryCanvases, chatReviews, disposeMessaging.service, knowledge)
  const scheduledStore = new TaskStore(join(app.getPath('userData'), 'scheduled-tasks.json'), Date.now, prompt => generateTaskTitle(runtime.snapshot().url, prompt))
  isScheduledSession = id => scheduledStore.list().some(task => task.sessionId === id || task.runs.some(run => run.sessionId === id))
  let scheduledLoadError: unknown
  try { await scheduledStore.load() } catch (error) { scheduledLoadError = error; console.error('[scheduled-tasks]', error) }
  if (digitalOffice) {
    const client = agentTheaterClient({
      account: accountService, window: () => mainWindow, profile: factoryProfile, scope: digitalOffice.theaterScope,
    })
    registerTrustedMainWindowHandler(ipcMain, 'athena:theater-result', () => mainWindow, (_event, value) => client.result(value))
    theaterTasks = createAgentTheater({
      root: join(app.getPath('userData'), 'athena', 'theater'), account: accountService,
      enter: client.enter, present: client.present,
      prepare(owner, title, createdSession) {
        const profile = factoryProfile()
        const generation = accountService!.generation
        const check = () => {
          if (!profile || integrationOwner() !== owner || generation !== accountService!.generation)
            throw Error('请在当前账号下重新选择演示。')
        }
        check()
        return sessionCatalog(profile!, owner, '', check).prepare(title, createdSession)
      },
      notify: (owner, message) => disposeMessaging.service.reportTheaterTask(owner, message),
    })
    onServiceQuit(() => theaterTasks?.dispose())
  }
  scheduledStoreForIntegrations = scheduledStore
  const taskVisible = (task: ScheduledTask, owner: string) =>
    (!task.watch || task.watch.ownerAccountId === owner) && (!task.groupOrigin || task.groupOrigin.ownerAccountId === owner) &&
    (!task.messagingDelivery || task.messagingDelivery.ownerAccountId === owner)
  isGroupScheduledSession = id => typeof id === 'string' && scheduledStore.list(true).some(task =>
    task.groupOrigin && (task.sessionId === id || task.runs.some(run => run.sessionId === id)))
  saveGroupSchedule = async (value, assertCurrent, signal) => {
    const authorized = () => {
      assertCurrent()
      if (!accountService?.authenticated || integrationOwner() !== value.owner) throw Error('账户已切换。')
    }
    authorized()
    if (scheduledLoadError) throw Error('定时任务数据读取失败。')
    const input = groupScheduledInput(value, 'pending')
    if (value.groupReminder) {
      const result = await messagingService?.groupReminder({
        action: 'create', id: value.messageId, roomId: value.groupReminder.roomId,
        assistantId: value.groupReminder.assistantId, title: input.title,
        body: value.groupReminder.body, schedule: input.schedule
      }, value.owner, signal)
      authorized()
      const task = result?.task
      if (!task || task.nextRun === null) throw Error('群聊提醒未能确认保存。')
      return { taskId: task.id, nextRun: task.nextRun, timezone: task.schedule.timezone, groupReminder: true }
    }
    const path = join(app.getPath('userData'), 'scheduled-workspaces', createHash('sha256').update(value.owner).digest('hex'))
    await mkdir(path, { recursive: true, mode: 0o700 })
    authorized()
    const { workspace } = await taskRpc<{ workspace: { workspaceId: string } }>('workspace.create', { path }, undefined, signal)
    const task = await scheduledStore.save({ ...input, workspaceId: workspace.workspaceId }, undefined, authorized)
    if (task.nextRun === null) throw Error('此请求已保存，可在本机定时任务中查看。')
    return { taskId: task.id, nextRun: task.nextRun, timezone: task.schedule.timezone }
  }
  saveMessagingSchedule = async (value, assertCurrent) => {
    const authorized = () => {
      assertCurrent()
      if (!accountService?.authenticated || integrationOwner() !== value.owner) throw Error('账户已切换。')
    }
    authorized()
    if (scheduledLoadError) throw Error('定时任务数据读取失败。')
    const { schedule } = value
    if (schedule?.frequency === 'weekly' && schedule.weekday === undefined)
      throw Error('请指定每周的星期几。')
    const defaultTitle = `定时发消息给${value.targetName}`.slice(0, 120)
    const input = validateTask({
      title: typeof value.title === 'string' && value.title.trim() ? value.title.trim().slice(0, 120) : defaultTitle,
      prompt: `向「${value.targetName}」发送消息：${value.text}`,
      workspaceId: '',
      notification: 'always',
      messagingDelivery: {
        ownerAccountId: value.owner,
        targetId: value.targetId,
        targetName: value.targetName,
        kind: value.kind,
        text: value.text,
        requestId: value.requestId,
        ...(value.assistantName ? { assistantName: value.assistantName } : {})
      },
      schedule: {
        frequency: schedule?.frequency,
        time: schedule?.time ?? (schedule?.frequency === 'interval' ? '00:00' : ''),
        timezone: schedule?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
        date: schedule?.date ?? '',
        weekday: schedule?.weekday ?? 1,
        ...(schedule?.frequency === 'interval' && { intervalMinutes: schedule.intervalMinutes })
      }
    })
    const task = await scheduledStore.save(input, undefined, authorized)
    if (task.nextRun === null) throw Error('定时发送时间已过或无效，请重新指定未来的时间。')
    return { taskId: task.id, nextRun: task.nextRun, timezone: task.schedule.timezone }
  }
  for (const task of scheduledStore.list()) {
    if (task.deletedAt) await dependencyIndex?.removeTask(task.id)
    else try{await dependencyIndex?.syncBindings(task.id, task.integrationBindings ?? [])}catch{console.warn('[integrations] task dependency index update unavailable')}
  }
  try { if (integrationService) componentDataService = await createComponentDataService({file:join(app.getPath('userData'),'component-data-bindings.json'),skillDirectory:bundledSkillDirectory(),integrations:integrationService,canvas:canvasActions,rpc:taskRpc,owner:integrationOwner,isShared:id=>researchBoardsService?.isSharedSession(id)===true,personalBoard:id=>researchBoardsService?.getSnapshot().favorites.find(board=>board.sessionId===id&&board.dedicated),onStatusChange:(sessionId,rows)=>{if(mainWindow&&!mainWindow.isDestroyed())mainWindow.webContents.send('component-data:status',{sessionId,rows})}}) } catch(error) { console.error('[component-data] 配置读取失败，原文件已保留',error) }
  try { if(integrationService) noteComponentDataService=await createComponentDataService({file:join(app.getPath('userData'),'note-component-data-bindings.json'),skillDirectory:bundledSkillDirectory(),integrations:integrationService,canvas:noteComponentActions,rpc:taskRpc,owner:integrationOwner,isShared:id=>researchBoardsService?.isSharedSession(id)===true,onStatusChange:(sessionId,rows)=>{if(mainWindow&&!mainWindow.isDestroyed())mainWindow.webContents.send('notes:component-data-status',{owner:integrationOwner()||'local',sessionId,rows})}}) } catch(error) { console.error('[notes-component-data] 配置读取失败，原文件已保留',error) }
  const financialIdentity=()=>accountService?.authenticated?accountService.accountId??null:null
  const financialWidgetData=createPublicFinancialWidgetData({identity:financialIdentity,networkSession:session.fromPartition('financial-public-data',{cache:false}),accountSources:{
    tushare:(body,signal)=>accountService!.tushareMcpRequest(body,signal),
    datapro:(body,signal)=>accountService!.dataproMcpRequest(body,signal),
    doubao:(query,count,signal)=>accountService!.doubaoSearch(query,count,signal)
  }})
  registerTrustedMainWindowHandler(ipcMain,'research:financial-widget',()=>mainWindow,(_event,args:unknown)=>financialWidgetData.query(args))
  registerTrustedMainWindowHandler(ipcMain, 'app-factory:theater-board', () => mainWindow,
    (_event, token, action) => projectResearchBoard(token, action, args => financialWidgetData.query(args)))
  registerTrustedMainWindowHandler(ipcMain,'research:financial-open-link',()=>mainWindow,(_event,url:unknown)=>openClientLink(mainWindow,url))
  noteComponentLibrary=await installComponentLibrary({ipcMain,getWindow:()=>mainWindow,file:join(app.getPath('userData'),'component-library.json'),readCanvas:id=>researchBoardsService?.isSharedSession(id)?researchBoardsService.readSharedCanvas(id):readStoredResearchCanvas(researchCanvasStorage,id),getBinding:(sessionId,nodeId)=>componentDataService?.engine.list(sessionId).find((b:any)=>b.nodeId===nodeId),owner:integrationOwner})
  const conversationComponentStore=new ConversationComponentStore(join(app.getPath('userData'),'conversation-components.json'))
  try{await conversationComponentStore.load();conversationComponentsReady=true}catch(error){console.error('[conversation-components] 读取失败，原文件已保留',error)}
  conversationComponentsService=createConversationComponentService({
    store:conversationComponentStore,owner:()=>integrationOwner()||'local',
    canReadSession:id=>!isScheduledSession(id)&&canReadNoteSession(id),
    canWriteSession:id=>!researchBoardsService?.isSharedSession(id),
    currentVisibleContext:()=>clientCapabilities.currentVisibleContext(),
    nativeQuery:query=>financialWidgetData.query(query),
    clipboard:()=>researchClipboardService,library:()=>noteComponentLibrary,exportFiles:componentExportFiles
  })
  onServiceQuit(installConversationComponentHandlers({ipcMain,getWindow:()=>mainWindow,service:conversationComponentsService}))
  registerTrustedMainWindowHandler(ipcMain,'app-factory:chat-cancel',()=>mainWindow,(_event,id:string)=>{
    if (isFactoryAppId(id)) chatReviews.cancel(id)
  })
  registerTrustedMainWindowHandler(ipcMain,'app-factory:chat-prepare',()=>mainWindow,
    (_event,owner:string,sessionId:string,id:string,source:ChatAppSource)=>
      chatReviews.prepare(owner,sessionId,id,signal=>prepareChatApp({
        owner,sessionId,signal,nodePath:bundledNodePath(),bundleRoot:join(app.getPath('userData'),'app-factory','bundles'),
        resolveRoot:()=>new HarnessWorkspaceFileResolver(dshHome).resolveRoot(sessionId),
        component:async componentId=>{
          if (!conversationComponentsReady || !conversationComponentsService) throw Error('对话组件服务不可用。')
          const view=await conversationComponentsService.read({sessionId,componentId})
          const spec=view.node.containerSpec
          if (view.readOnly || !spec || typeof spec!=='object' || Array.isArray(spec) || spec.type!=='html' || typeof spec.html!=='string')
            throw Error('请选择可编辑的 HTML 组件。')
          return {title:typeof view.node.title==='string' ? view.node.title : undefined,html:spec.html}
        },
        onProgress:text=>{
          if(!signal.aborted && mainWindow && !mainWindow.isDestroyed())
            mainWindow.webContents.send('app-factory:chat-progress',id,text.slice(0,160))
        }
      },source)))
  const calendarStore = await installCalendarService({shared:researchBoardsService?new SharedCalendarStore(researchBoardsService):undefined,getWindow:()=>mainWindow,ensureWindow:async()=>{const url=runtime.snapshot().url;if(url)await openHarness(url)},isShared:id=>researchBoardsService?.isSharedSession(id)===true,english:()=>harnessLocale()==='en',exists:target=>{
    if(readStoredResearchCanvas(researchCanvasStorage,target.sessionId).artifacts.some((n:any)=>n.id===target.nodeId&&n.containerSpec?.type==='calendar-tool'))return true
    try{return canReadNoteSession(target.sessionId)&&findNoteComponent(calendarNotes.load(integrationOwner()||'local',target.sessionId).saved.blocks,target.nodeId)?.containerSpec?.type==='calendar-tool'}catch{return false}
  }})
  ipcMain.handle('component-data:request',async(event,sessionId:string,args:any)=>{
    assertTrustedMainWindowEvent(event,mainWindow)
    if(!componentDataService)throw Error('数据刷新服务不可用')
    if(args?.action==='recheck')return componentDataService.recheck(sessionId,args.nodeId,args.revision)
    return componentDataService.request(sessionId,args)
  })
  ipcMain.handle('component-data:visibility',(event,sessionId:string,active:boolean)=>{
    assertTrustedMainWindowEvent(event,mainWindow)
    componentDataService?.engine.setVisible(sessionId,active)
  })
  const componentExecutor = new ScheduledComponentExecutor(scheduledStore, async (target, method, args) => {
    canvasActions.bind({sessionId:target.sessionId,selectedIds:[target.nodeId]})
    return canvasActions.execute({sessionId:target.sessionId,method,args,scheduled:true})
  }, async target => {if(!componentDataService)throw Error('数据刷新服务不可用');const result=await componentDataService.request(target.sessionId,{action:'refresh',nodeId:target.nodeId});if(Array.isArray(result))throw Error('刷新结果无效');return result})
  const watchExecutor = new ScheduledMarketWatchExecutor({owner: () => integrationOwner() || 'local', publicData: createPublicDataClient({root: bundledSkillDirectory()})})
  scheduledRunner = new TaskRunner(scheduledStore, taskRpc, () => !scheduledLoadError && runtime.snapshot().phase === 'ready', (task, run) => {
    if (Notification.isSupported()) new Notification({ title: task.title, body: run.watchResult?.summary ?? (run.status === 'success' ? (task.messagingDelivery ? `已向「${task.messagingDelivery.targetName}」发送定时消息` : task.component ? '组件已按计划更新' : '定时任务已完成，打开专属对话查看结果') : `定时任务需要处理：${run.error}`) }).show()
  }, Date.now, componentExecutor, async task => {
    if (!task.integrationBindings?.length) return { ready: true, issues: [] }
    if (!dependencyIndex || !integrationService) return { ready: false, issues: [{ message: '连接检查服务暂不可用' }] }
    const state = integrationService.store.snapshot(), owner = integrationOwner()
    if (task.integrationBindings.some(binding => {
      const entity = binding.kind === 'connection' ? state.connections[binding.entityId] : binding.kind === 'plugin' ? state.plugins[binding.entityId] : state.skills[binding.entityId]
      return entity?.ownerAccountId && entity.ownerAccountId !== owner
    })) return { ready: false, issues: [{ message: '任务绑定的能力属于其他账户，请切回原账户或重新配置' }] }
    const tools = task.integrationBindings.flatMap(binding => binding.toolIds).map(id => state.tools[id]).filter(Boolean)
    if (tools.some(tool => { const connection = state.connections[tool!.connectionId]; return !connection || connection.ownerAccountId !== owner || connection.workspaceGrant.mode === 'selected' && !connection.workspaceGrant.workspaceIds.includes(task.workspaceId) })) {
      return { ready: false, issues: [{ message: '部分工具未获当前账户或任务工作区授权，请重新选择连接范围' }] }
    }
    return dependencyIndex.preflight(task.id, task.integrationBindings)
  }, watchExecutor, integrationOwner, async task => {
    const delivery = task.messagingDelivery
    if (!delivery) return
    if (!messagingService || !accountService?.authenticated || integrationOwner() !== delivery.ownerAccountId)
      throw Error('当前未登录对应 EWork 账号，无法发送定时消息。')
    await messagingService.sendProactiveMessage(delivery.ownerAccountId, delivery.targetId, delivery.text, undefined, delivery.assistantName)
  })
  const scheduledTaskService = createScheduledTaskService({store: scheduledStore, runner: scheduledRunner, owner: () => integrationOwner() || 'local', readCanvas: id => readStoredResearchCanvas(researchCanvasStorage, id), isShared: id => researchBoardsService?.isSharedSession(id) === true})
  if (process.platform === 'darwin') {
    const recency = new Map<string, number>()
    registerTrustedMainWindowHandler(ipcMain, MENU_BAR_RECENCY, () => mainWindow, (_event, values: unknown) => {
      if (!Array.isArray(values) || values.length > 60) return
      recency.clear()
      for (const pair of values) if (Array.isArray(pair) && typeof pair[0] === 'string' && pair[0].length <= 128 &&
          typeof pair[1] === 'number' && Number.isSafeInteger(pair[1]) && pair[1] > 0) recency.set(pair[0], pair[1])
    })
    const openTask = async (target: MenuBarTarget) => {
      const generation = accountService?.generation
      const window = await revealNotificationWindow()
      if (!window || window.isDestroyed() || window.webContents.isDestroyed() || generation !== accountService?.generation) return
      const accountId = accountService?.accountId
      if (target.kind === 'messaging' && isMessagingAssistant(target.id) && accountId) {
        window.webContents.send(MESSAGING_OPEN_CONVERSATION, { accountId, conversationId: target.id })
      } else window.webContents.send(MENU_BAR_OPEN, target)
    }
    try {
      menuBar = new MenuBarStatus({
        iconPath: desktopResourcePath('brand/odyssey-menu-bar.png'),
        english: () => harnessLocale() === 'en',
        openApp: () => void revealNotificationWindow().catch(showUnexpectedError),
        openCenter: () => void openNotificationCenter().catch(showUnexpectedError),
        openMessaging: () => void openTask({ kind: 'messaging', id: '' }).catch(showUnexpectedError),
        openTask: target => void openTask(target).catch(showUnexpectedError),
        async tasks() {
          const owner = integrationOwner() || 'local'
          const generation = accountService?.generation
          const scheduled = scheduledStore.list().filter(task => taskVisible(task, owner))
          const signal = AbortSignal.timeout(4500)
          const [catalog, workspaces] = await Promise.all([
            taskRpc<{ items: SessionSummary[] }>('session.list', {}, undefined, signal),
            taskRpc<{ archivedSessionIds: string[] }>('workspace.list', {}, undefined, signal)
          ])
          if (generation !== accountService?.generation) return []
          const tasks = menuBarTasks(catalog.items, new Set(workspaces.archivedSessionIds), recency, scheduled, harnessLocale() === 'en')
          tasks.unshift(...disposeMessaging.service.pendingAssistants().map(({ id, title }) => ({
            target: { kind: 'messaging' as const, id }, title, time: Date.now(), running: true
          })))
          return tasks
        }
      })
      refreshMenuBarBadge()
    } catch (error) { console.warn('[menu-bar] unable to mount status item', error) }
  }
  scheduledTaskRequest = value => scheduledLoadError ? Promise.reject(Error('定时任务数据读取失败，原数据已保留，请检查日志')) : scheduledTaskService.request(value)
  const taskCommand = async (method: unknown, payload: any, current?: () => boolean) => {
    if (scheduledLoadError) throw new Error('定时任务数据读取失败，原数据已保留，请检查日志')
    const owner = integrationOwner() || 'local'
    // Run inside the serialized store mutation as well, after workspace validation.
    const checkTask = current ? () => {
      if (!current() || owner !== (integrationOwner() || 'local')) throw Error('应用或账号已变化。')
      if (payload?.id) {
        const task = scheduledStore.list().find(item => item.id === payload.id)
        if (!task || !taskVisible(task, owner) || taskRevision(task) !== payload.expectedRevision)
          throw Error('任务已发生变化，请重新读取列表。')
      }
    } : undefined
    const requestGroupReminder = async (input: Record<string, unknown>) => {
      if (!messagingService || !accountService?.authenticated) throw Error('请先登录聊天。')
      return messagingService.groupReminder(input, owner, input.action === 'list' ? AbortSignal.timeout(2500) : undefined)
    }
    const checkReminder=async()=>{
      if(!current)return
      const remote=await requestGroupReminder({action:'list'})
      const task=remote?.tasks?.find(item=>item.id===payload.id)
      if(!current() || owner!==(integrationOwner()||'local') || !task?.cloudGroupReminder || taskRevision(task)!==payload.expectedRevision)
        throw Error('群聊提醒或账户已变化，请重新查看。')
    }
    if (method === 'list') {
      const local = scheduledStore.list().filter(task => taskVisible(task, owner))
      const remote = await requestGroupReminder({ action: 'list' }).catch(() => undefined)
      if (owner !== (integrationOwner() || 'local')) return []
      return [...local, ...(remote?.tasks ?? [])].sort((a, b) => b.createdAt - a.createdAt)
    }
    if (method === 'workspaces') return (await taskRpc('workspace.list', {})).items
    if (method === 'save') {
      const target = typeof payload?.id === 'string' ? scheduledStore.list().find(task => task.id === payload.id) : undefined
      if (target && !taskVisible(target, owner)) throw Error('任务不存在或没有管理权限')
      if (!target && typeof payload?.id === 'string' && payload?.input?.cloudGroupReminder === true) {
        await checkReminder()
        const result = await requestGroupReminder({
          action: 'save', id: payload.id, title: payload.input.title, body: payload.input.prompt, schedule: payload.input.schedule
        })
        if (!result.task) throw Error('群聊提醒未能确认保存。')
        return result.task
      }
      const input = validateTask({ ...payload?.input, groupOrigin: target?.groupOrigin, messagingDelivery: target?.messagingDelivery })
      if (input.watch) {
        if (typeof payload.id !== 'string' || !scheduledStore.list().some(task => task.id === payload.id && task.watch?.ownerAccountId === owner)) throw Error('行情提醒请通过原会话创建或编辑')
      } else if (input.component) await componentExecutor.target(input.component)
      else if (input.messagingDelivery) {
        if (input.messagingDelivery.ownerAccountId !== owner) throw Error('任务不存在或没有管理权限')
      }
      else {
        const workspaces = (await taskRpc('workspace.list', {})).items
        if (!workspaces.some((w: any) => w.workspaceId === input.workspaceId)) throw new Error('工作区不存在')
      }
      // Saving a draft does not silently repair or broaden stale integration grants.
      const task = await scheduledStore.save(input, payload.id, checkTask, !!current)
      await dependencyIndex?.syncBindings(task.id, task.integrationBindings ?? [])
      return task
    }
    if (typeof payload?.id !== 'string') throw new Error('任务标识无效')
    const targetTask = scheduledStore.list().find(task => task.id === payload.id)
    if (targetTask && !taskVisible(targetTask, owner)) throw Error('任务不存在或没有管理权限')
    if (!targetTask && ['run', 'pause', 'resume', 'delete'].includes(String(method))) {
      await checkReminder()
      await requestGroupReminder({ action: method, id: payload.id, requestId: method === 'run' ? randomUUID() : undefined })
      return
    }
    if (method === 'run') return scheduledRunner!.run(payload.id,false,checkTask)
    if (method === 'pause' || method === 'resume' || method === 'delete') {
      const component=scheduledStore.list().find(t=>t.id===payload.id)?.component
      const result = await scheduledStore.action(payload.id, method, checkTask)
      if(component && method!=='resume' && componentDataService){const bound=componentDataService.engine.list(component.sessionId).find(b=>b.nodeId===component.nodeId);if(bound)await componentDataService.engine.configure(bound.id,{enabled:false})}
      if (method === 'delete') await dependencyIndex?.removeTask(payload.id)
      return result
    }
    throw new Error('未知任务操作')
  }
  workspaceTasks = taskCommand
  ipcMain.handle('scheduled-tasks:request', (event, method: unknown, payload: any) => {
    assertTrustedMainWindowEvent(event, mainWindow)
    return taskCommand(method,payload)
  })
  scheduledRunner.start()
  ipcMain.handle('developer-mode:set-enabled', (event, enabled: unknown) => {
    assertTrustedMainWindowEvent(event, mainWindow)
    if (typeof enabled !== 'boolean') {
      throw new Error('Developer mode state must be a boolean.')
    }
    setDeveloperModeEnabled(app.getPath('userData'), enabled)
    return { ok: true }
  })
  ipcMain.removeHandler('harness:open-recovery')
  ipcMain.handle('harness:open-recovery', async (event, frontendErrorMessage?: unknown) => {
    assertTrustedMainWindowEvent(event, mainWindow)
    const message = typeof frontendErrorMessage === 'string' ? frontendErrorMessage : undefined
    const logs = [
      ...rendererPluginFailureLogs,
      ...(message ? [`[stderr] ${message}`] : [])
    ]
    appendRendererPluginRecoveryLog(logs)
    void showPluginRecovery({ message, logs })
    return { ok: true }
  })
  ipcMain.removeHandler('recovery:action')
  ipcMain.handle('recovery:action', (event, action: unknown) => {
    assertTrustedMainWindowEvent(event, mainWindow)
    if (typeof action === 'string' && PLUGIN_RECOVERY_ACTIONS.has(action as PluginRecoveryAction)) {
      resolvePluginRecoveryAction(action as PluginRecoveryAction)
      return { ok: true }
    }
    return { ok: false }
  })
  ipcMain.removeHandler('harness:reset-plugins')
  ipcMain.handle('harness:reset-plugins', async (event, pluginName?: unknown) => {
    assertTrustedMainWindowEvent(event, mainWindow)
    if (pluginName !== undefined && typeof pluginName !== 'string') {
      throw new Error('The failing plugin name must be a string.')
    }
    const dshHome = join(app.getPath('userData'), 'harness')
    await resetPluginProfile(dshHome, pluginName)
    await launchHarness()
    return { ok: runtime.snapshot().phase === 'ready' }
  })
  installMenu()
  await sidebarPanelMigration
  await launchHarness()
  if ((!developmentBuild || previewUpdates) && !acceptanceOrigin) {
    startUpdateManager()
  }
}

const initializeAppData = configureAppIdentity()
configureApplicationLocale()

// On Apple silicon the Graphite tile cache, transfer buffers and WebGL
// attachments can coexist across several map / desktop transitions.
// Raster ordinary page tiles straight into shared surfaces. Keep Metal
// compositing and WebGL enabled, including the town's MSAA and HDR passes.
// These process-wide switches must be set before Chromium starts the GPU.
if (process.platform === 'darwin' && process.arch === 'arm64' &&
    !app.commandLine.hasSwitch('enable-gpu-rasterization') &&
    !app.commandLine.hasSwitch('disable-zero-copy') &&
    !app.commandLine.hasSwitch('enable-skia-graphite')) {
  app.commandLine.appendSwitch('disable-gpu-rasterization')
  app.commandLine.appendSwitch('enable-zero-copy')
  app.commandLine.appendSwitch('disable-skia-graphite')
}

const upgradeSwitch = beginLinuxUpgradeSwitch(app, dialog, harnessLocale)
if (upgradeSwitch) {
  void upgradeSwitch.finally(() => app.quit())
} else if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (windowsStartupWindow && !windowsStartupWindow.isDestroyed()) {
      if (windowsStartupWindow.isMinimized()) windowsStartupWindow.restore()
      windowsStartupWindow.show()
      windowsStartupWindow.focus()
      return
    }
    const snapshot = runtime?.snapshot()
    if (snapshot?.phase === 'ready' && snapshot.url) {
      void openHarness(snapshot.url).catch(showUnexpectedError)
    }
  })
  app.whenReady().then(async () => {
    if (app.isPackaged) {
      profileAbort = new AbortController()
      profileInstall = initializeAppData(process.platform === 'win32' ? {
        signal: profileAbort.signal,
        showStartupWindow: showWindowsStartupWindow,
        installationDirectory: dirname(app.getPath('exe'))
      } : undefined)
      try {
        await profileInstall
      } finally {
        profileInstall = undefined
      }
      if (profileAbort.signal.aborted) return
    } else {
      await initializeAppData()
    }
    if (!quitting) await bootstrap()
  }).catch(async (error: unknown) => {
    if (quitting || profileAbort?.signal.aborted) return
    showUnexpectedError(error)
    await localSearchRuntime?.stop()
    disposeResearchContextHandlers?.()
    researchBoardsService?.stop()
    researchBoardIntegration?.stop()
    await researchContextBridge?.stop()
    app.quit()
  })
  app.on('activate', () => {
    const snapshot = runtime?.snapshot()
    if (snapshot?.phase === 'ready' && snapshot.url) {
      void openHarness(snapshot.url).catch(showUnexpectedError)
    } else if (snapshot?.phase === 'idle') {
      void launchHarness().catch(showUnexpectedError)
    }
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
  // Renderers still query shared-session status during the final save.
  // Stop accepting edits in before-quit but keep IPC until windows close.
  app.once('will-quit', () => disposeResearchBoardsHandlers?.())
  let quitCleanupComplete = false
  app.on('before-quit', (event) => {
    // Hold the single-instance lock until the cancelled copy has unwound and
    // its own staging directory has been removed, even on a repeated Quit.
    if (profileInstall && profileAbort) {
      event.preventDefault()
      if (!profileAbort.signal.aborted) {
        profileAbort.abort()
        void profileInstall.then(() => app.quit(), () => app.quit())
      }
      return
    }
    if (quitting) {
      if (!quitCleanupComplete) event.preventDefault()
      return
    }
    event.preventDefault()
    quitting = true
    for (const stop of [
      () => researchBoardsService?.stop(),
      stopIntegrationIdentity,
      () => accountService?.stop(),
      () => scheduledRunner?.stop(),
      () => researchVoiceController.dispose(),
      stopHarnessThemePreferenceSync,
      () => disposeResearchContextHandlers?.()
    ]) releaseQuitService(stop, message => console.warn('[shutdown]', message))
    void finishQuitCleanup(
      [() => flushImageFactoryCanvases?.(), () => flushResearchNativeWeb?.(), () => componentDataService?.dispose(), () => noteComponentDataService?.dispose(), () => integrationService?.dispose(), () => integrationEndpoint?.dispose(), () => memoryEndpoint?.dispose(), () => memoryService?.close(), () => desktopComputer?.dispose(), () => stopUpdateManager(), () => runtime?.stop(), () => localSearchRuntime?.stop(), () => researchContextBridge?.stop()],
      () => {
        quitCleanupComplete = true
        app.quit()
      },
      message => console.warn('[shutdown]', message)
    )
  })
}
