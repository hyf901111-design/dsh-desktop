import { isFactoryAppId, type FactoryAppId } from './navigation-shortcuts'

export type FactoryApp = {
  id: FactoryAppId
  name: string
  icon: string
  description: string
  releaseId?: string
  rightPanel?: boolean
}

export type FactoryAppListing = FactoryApp & { listed: boolean }
export type FactoryListingSaveResult = boolean | 'changed'

export function parseFactoryAppListing(value: unknown, normalizeIcon: (value: unknown) => string | undefined): FactoryAppListing | undefined {
  const app = value as Partial<FactoryAppListing> | null
  if (!app || !isFactoryAppId(app.id) || typeof app.name !== 'string' || !app.name.trim() || app.name.length > 128 ||
      typeof app.description !== 'string' || app.description.length > 4096 ||
      (app.rightPanel !== undefined && typeof app.rightPanel !== 'boolean') ||
      (app.listed !== undefined && typeof app.listed !== 'boolean')) return
  const icon = normalizeIcon(app.icon)
  if (!icon) return
  const releaseId = app.releaseId
  return {
    id: app.id, name: app.name.trim(), icon, description: app.description, listed: app.listed ?? true,
    ...(app.rightPanel && { rightPanel:true }),
    ...(typeof releaseId === 'string' && isFactoryAppId('factory-app-' + releaseId) ? { releaseId } : {})
  }
}

export function sameFactoryListing(left: FactoryAppListing | undefined, right: FactoryAppListing | undefined): boolean {
  if (!left || !right) return left === right
  return left.id === right.id && left.releaseId === right.releaseId && left.listed === right.listed && !!left.rightPanel === !!right.rightPanel &&
    left.name === right.name && left.icon === right.icon && left.description === right.description
}

export function listingForFactoryRelease(current: FactoryAppListing | undefined, expected: FactoryAppListing | undefined,
  release: FactoryAppListing): FactoryAppListing | undefined {
  if (current && current.releaseId === release.releaseId) return current
  if (!sameFactoryListing(current, expected)) return
  return current ? { ...current, releaseId: release.releaseId, ...(release.rightPanel && {rightPanel:true}) } : release
}
