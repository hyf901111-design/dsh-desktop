import type { ClientControl } from '../shared/command-navigation'
import { appTitleKey } from '../shared/home-app-labels'
import type { WorkspaceSurfaceHost } from './workspace-surface-host'
import { getFactoryProfile, getFactoryCatalogVersion, listWorkspaceApps } from './app-factory/catalog'
import { nextControlRender } from './command-live'

type CatalogTarget = Extract<ClientControl, {kind:'catalog'}>

// Do not expose a list of installed titles or the profile to the command
// panel. Only a public ID from the current local catalog can reach the opener.
export function bindCatalogApp(request: CatalogTarget) {
  const profile = getFactoryProfile()
  const revision = getFactoryCatalogVersion()
  if (!profile) return 'no-profile'
  if (!('appId' in request) && (!Array.isArray(request.names) || !request.names.length || request.names.length > 4))
    return 'missing-app'
  const matches = listWorkspaceApps().filter(app =>
    'appId' in request ? request.appId === app.id : request.names.includes(appTitleKey(app.name)))
  if (matches.length !== 1) return matches.length ? 'duplicate-app' : 'missing-app'
  const { id } = matches[0]!
  const valid = () => profile === getFactoryProfile() && revision === getFactoryCatalogVersion()
  return { id, valid }
}

export async function confirmCatalogApp(doc: Document, host: Pick<WorkspaceSurfaceHost,'current'|'currentElement'>,
  entry: Exclude<ReturnType<typeof bindCatalogApp>, string>, signal: AbortSignal) {
  // Opening a route is synchronous, reading a published snapshot and
  // mounting its frame are not. Observe only the shell's loading markers.
  const page = host.current()
  const root = host.currentElement()
  if (!root || page?.surface !== 'app-factory' || page.route !== entry.id) return false
  const deadline = Date.now()+3500
  while (entry.valid() && page === host.current() && root === host.currentElement() &&
         !signal.aborted && !doc.querySelector('.VOzbGW_overlay,dialog[open]')) {
    const frame = root.querySelector<HTMLIFrameElement>('iframe[data-factory-preview-frame]')
    if (doc.body.dataset.appFactoryAppId === entry.id && !root.querySelector('[data-factory-opening]') &&
        frame?.checkVisibility({opacityProperty:true,visibilityProperty:true}) && frame.getClientRects().length) return true
    if (Date.now() >= deadline || !root.isConnected || root.querySelector('[role=alert]')) break
    await nextControlRender(root, deadline, signal)
  }
  return false
}
