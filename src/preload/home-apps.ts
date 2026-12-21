import { icons } from './scheduled/icons'
import noteIcon from '../../build/brand/odyssey-app-note.svg?inline'
import researchIcon from '../../build/brand/odyssey-app-research.svg?inline'
import presentationIcon from '../../build/brand/odyssey-app-presentation.svg?inline'
import spreadsheetIcon from '../../build/brand/odyssey-app-spreadsheet.svg?inline'
import knowledgeApp from '../../build/brand/odyssey-knowledge-base.svg?inline'
import cyclopsIcon from '../../build/brand/odyssey-home-cyclops-28.svg?inline'
import ithacaIcon from '../../build/brand/odyssey-home-ithaca-28.svg?inline'
import sirensIcon from '../../build/brand/odyssey-home-sirens-28.svg?inline'
import browserIcon from '../../build/brand/odyssey-home-browser-28.svg?inline'
import scheduledIcon from '../../build/brand/odyssey-home-scheduled-28.svg?inline'
import factoryIcon from './image-factory/assets/factory.svg?inline'
import { messagingAppIcon } from './messaging/icons'
import { navigationApps, panelGames, isFactoryAppId, type HomeApp, type NavigationShortcut } from '../shared/navigation-shortcuts'
import { factoryManagementIcon, factoryPlusIcon, getFactoryApp, listWorkspaceApps } from './app-factory/catalog'

const appIcons = {
  messaging: messagingAppIcon,
  'odyssey-cyclops': cyclopsIcon,
  'odyssey-sirens': sirensIcon,
  'odyssey-ithaca': ithacaIcon,
  'app-factory': factoryPlusIcon,
  'manage-apps': factoryManagementIcon,
  browser: browserIcon,
  knowledge: knowledgeApp,
  'image-factory': factoryIcon,
  plugin: icons.plugin,
  scheduled: scheduledIcon,
  research: researchIcon,
  note: noteIcon,
  spreadsheet: spreadsheetIcon,
  presentation: presentationIcon,
  'new-chat': icons.chat
} as const

export const iconMask = (uri: string) => 'url("' + uri.replaceAll('"', '%22') + '")'

export function navigationAppIconSource(app: NavigationShortcut | HomeApp) {
  return isFactoryAppId(app) ? getFactoryApp(app)?.icon ?? appIcons['app-factory'] : appIcons[app]
}

export function navigationAppIcon(app: NavigationShortcut | HomeApp) {
  return iconMask(navigationAppIconSource(app))
}

const labels = {
  messaging: ['聊天', 'Chat'],
  'odyssey-cyclops': ['独眼巨人之窟', 'Cave of the Cyclops'],
  'odyssey-sirens': ['塞壬之歌', 'Song of the Sirens'],
  'odyssey-ithaca': ['伊萨卡之战', 'Battle for Ithaca'],
  browser: ['浏览器', 'Browser'], knowledge: ['知识库', 'Knowledge Base'],
  'image-factory': ['图像', 'Images'], plugin: ['插件', 'Plugins'], scheduled: ['定时任务', 'Scheduled tasks'],
  research: ['研究看板', 'Research board'], note: ['笔记', 'Notes'], spreadsheet: ['表格', 'Spreadsheet'],
  presentation: ['演示', 'Presentation'], 'manage-apps': ['管理我的应用', 'Manage my apps'],
  'app-factory': ['创建新应用', 'Create new app']
} as const

export function listHomeApps(): HomeApp[] {
  // Panel-only launchers belong to Home and Explore, never the editable shortcuts.
  return [...navigationApps, ...panelGames, ...listWorkspaceApps().map(app => app.id)]
}

export function homeAppLabel(app: HomeApp, english: boolean) {
  return isFactoryAppId(app) ? getFactoryApp(app)?.name ?? '' : labels[app][english ? 1 : 0]
}
