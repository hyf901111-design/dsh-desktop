import { homeAppLabels } from '../shared/home-app-labels'
import { digitalEfundAppId } from '../shared/builtin-workspace-apps'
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

export function listHomeApps(): HomeApp[] {
  // Panel-only launchers belong to Home and Explore, never the editable shortcuts.
  const rest = listWorkspaceApps().map(app => app.id).filter(id => id !== digitalEfundAppId)
  return ['messaging', digitalEfundAppId, ...navigationApps, ...panelGames, ...rest]
}

export function homeAppLabel(app: HomeApp, english: boolean) {
  return isFactoryAppId(app) ? getFactoryApp(app)?.name ?? '' : homeAppLabels[app][english ? 1 : 0]
}
